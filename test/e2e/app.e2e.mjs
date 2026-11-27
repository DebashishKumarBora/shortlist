// End-to-end check of the dashboard in a real browser: every screen, every key flow,
// phone to desktop, light and dark. Fails on JavaScript errors or sideways scrolling.
// Run: npm run build && npm run sample && node test/e2e/app.e2e.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/npm-tools/node_modules/playwright'));
}

const PORT = 4179;
const BASE = 'http://localhost:' + PORT + '/';
const server = spawn(process.execPath, ['scripts/serve.mjs', String(PORT)], { stdio: 'ignore' });
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(BASE + 'data/meta.json')).ok) break;
  } catch {
    /* server still starting */
  }
  await new Promise((r) => setTimeout(r, 100));
}

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
};

const browser = await chromium.launch();
try {
  // 1. Every screen at every width, light and dark: no errors, no sideways scroll.
  for (const theme of ['light', 'dark']) {
    for (const width of [360, 390, 768, 1024, 1280, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: 860 }, colorScheme: theme });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      const bad = [];
      for (const route of ['home', 'jobs', 'ats', 'sources', 'settings']) {
        await page.goto(BASE + '#/' + route);
        await page.waitForSelector('.view-' + route, { timeout: 8000 });
        await page.waitForTimeout(350);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (ov > 0) bad.push(route + ' +' + ov + 'px');
      }
      check('screens ' + theme + ' ' + width, !bad.length && !errors.length, [...bad, ...errors].join('; '));
      await ctx.close();
    }
  }

  // 2. Key flows on a phone and on a desktop.
  for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 860 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const ov = async () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    await page.goto(BASE + '#/jobs');
    await page.waitForSelector('.job-card', { timeout: 10000 });
    const total = await page.textContent('.result-line b');
    check(width + ' jobs list loads', /\d+ jobs/.test(total || ''), total || '');

    await page.fill('input[aria-label="Search jobs"]', 'analyst');
    await page.waitForTimeout(700);
    const searched = await page.$$eval('.jc-title', (els) => els.slice(0, 10).map((e) => e.textContent || ''));
    check(width + ' keyword search', searched.length > 0 && searched.every((t) => /analyst/i.test(t)), searched.slice(0, 3).join(' | '));
    await page.fill('input[aria-label="Search jobs"]', '');
    await page.waitForTimeout(600);

    await page.click('.filter-btn');
    await page.click('.sheet button.chip:has-text("India")');
    await page.click('.sheet button.chip:has-text("Data and AI")');
    await page.click('.sheet-foot button:has-text("Show jobs")');
    await page.waitForTimeout(900);
    const locs = await page.$$eval('.jc-meta span:first-child', (els) => els.map((e) => e.textContent || ''));
    check(width + ' filters: India + Data and AI', locs.length > 0 && locs.every((l) => /India|Remote/.test(l)), locs.length + ' jobs');

    await page.click('.chip.add');
    await page.click('.sheet button:has-text("Save search")');
    await page.waitForTimeout(400);
    check(width + ' save a search', (await page.$$('.chip-row.sets .chip.on')).length === 1);

    await page.click('.job-card');
    await page.waitForSelector('.sheet .detail-sec', { timeout: 5000 });
    await page.waitForTimeout(700);
    const href = await page.getAttribute('.sheet a.btn.primary', 'href');
    check(width + ' job detail opens with a posting link', !!href && href !== '#', href || '');
    await page.click('button[data-act="close-sheet"]');
    await page.waitForTimeout(300);

    await page.goto(BASE + '#/ats');
    await page.click('text=Two-column CV');
    await page.waitForSelector('.score-cards', { timeout: 20000 });
    const twoCol = Number(await page.textContent('.score-card .ring b'));
    const firstFix = await page.textContent('.finding h3');
    check(width + ' ATS flags the two-column layout', twoCol < 85 && /loses/.test(firstFix || ''), twoCol + ', ' + firstFix);

    await page.click('button:has-text("Remove")');
    await page.click('text=Single-column CV');
    await page.waitForSelector('.score-cards', { timeout: 20000 });
    const oneCol = Number(await page.textContent('.score-card .ring b'));
    check(width + ' ATS single-column scores high', oneCol >= 95, String(oneCol));

    await page.click('.seg:has-text("What ATS sees")');
    await page.waitForSelector('.timeline', { timeout: 5000 });
    const name = await page.textContent('.facts li:first-child b');
    check(width + ' ATS reads the name', name === 'Priya Sharma', name || '');
    await page.click('.seg:has-text("Parser test")');
    await page.waitForSelector('.parser', { timeout: 5000 });
    check(width + ' parser test shows 3 readings', (await page.$$('.parser')).length === 3);
    await page.click('.seg:has-text("Job match")');
    await page.waitForSelector('select[aria-label="Pick a job"]', { timeout: 5000 });
    const options = await page.$$eval('select[aria-label="Pick a job"] option', (os) => os.map((o) => [o.value, o.textContent || '']));
    const pick = options.find((o) => /Data Analyst/.test(o[1])) || options[1];
    await page.selectOption('select[aria-label="Pick a job"]', pick[0]);
    await page.waitForSelector('.match-head', { timeout: 8000 });
    const m = Number(await page.textContent('.match-head .ring b'));
    check(width + ' job match for a data analyst job', m >= 70, pick[1] + ' = ' + m);
    check(width + ' no sideways scroll on ATS match', (await ov()) <= 0, String(await ov()));

    await page.goto(BASE + '#/home');
    await page.waitForSelector('.score-pair', { timeout: 5000 });
    await page.waitForTimeout(300);
    check(width + ' home shows the CV and saved search', (await page.$$('.score-pair .ring')).length === 2 && (await page.$$('.set-item')).length === 1);

    await page.goto(BASE + '#/sources');
    await page.fill('input[aria-label="Careers page link"]', 'https://jobs.lever.co/acme-robotics');
    await page.waitForTimeout(200);
    const det = await page.textContent('.detect-row');
    check(width + ' sources detects a Lever board', /Lever board/.test(det || '') && /Acme Robotics/.test(det || ''), det || '');

    await page.goto(BASE + '#/settings');
    await page.click('.seg:has-text("Dark")');
    await page.waitForTimeout(200);
    check(width + ' theme switch', (await page.getAttribute('html', 'data-theme')) === 'dark');
    check(width + ' no JavaScript errors in flows', !errors.length, errors.join('; '));
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
}
const failed = results.filter((r) => !r.ok);
console.log('\n' + (results.length - failed.length) + ' of ' + results.length + ' checks passed');
assert.equal(failed.length, 0);
