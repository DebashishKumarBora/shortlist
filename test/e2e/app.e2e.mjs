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

// E2E_ONLY=2,4 runs only those sections while working on them.
const only = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const run = (n) => !only.length || only.includes(String(n));

const browser = await chromium.launch();
try {
  // 1. Every screen at every width, light and dark: no errors, no sideways scroll.
  for (const theme of run(1) ? ['light', 'dark'] : []) {
    for (const width of [360, 390, 768, 1024, 1280, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: 860 }, colorScheme: theme });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      const bad = [];
      for (const route of ['home', 'jobs', 'tracker', 'studio', 'ats', 'sources', 'settings', 'company?name=Nimbus%20AI']) {
        await page.goto(BASE + '#/' + route);
        await page.waitForSelector('.view-' + route.split('?')[0], { timeout: 8000 });
        await page.waitForTimeout(350);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (ov > 0) bad.push(route + ' +' + ov + 'px');
      }
      check('screens ' + theme + ' ' + width, !bad.length && !errors.length, [...bad, ...errors].join('; '));
      await ctx.close();
    }
  }

  // 2. Key flows on a phone and on a desktop.
  for (const width of run(2) ? [390, 1280] : []) {
    const ctx = await browser.newContext({ viewport: { width, height: 860 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const ov = async () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    // Wide screens show a job beside the list; phones open it as a sheet.
    const wide = width >= 1200;
    const detail = wide ? '.jobs-pane' : '.sheet';
    const closeDetail = async () => {
      if (await page.$('button[data-act="close-sheet"]')) {
        await page.click('button[data-act="close-sheet"]');
        await page.waitForTimeout(300);
      }
    };

    await page.goto(BASE + '#/jobs');
    await page.waitForSelector('.jcard', { timeout: 10000 });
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
    const locs = await page.$$eval('.job-list .jc-loc', (els) => els.map((e) => e.textContent || ''));
    check(width + ' filters: India + Data and AI', locs.length > 0 && locs.every((l) => /India|Remote/.test(l)), locs.length + ' jobs');

    await page.click('.chip.add');
    await page.click('.sheet button:has-text("Save search")');
    await page.waitForTimeout(400);
    check(width + ' save a search', (await page.$$('.chip-row.sets .chip.on')).length === 1);

    await page.click('.job-list .jcard');
    await page.waitForSelector(detail + ' .detail-sec', { timeout: 5000 });
    await page.waitForTimeout(700);
    const href = await page.getAttribute(detail + ' .dh-actions a.btn', 'href');
    check(width + ' job detail opens with a posting link', !!href && href !== '#', href || '');
    await closeDetail();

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

    // Where you can work: India plus remote jobs open to India.
    await page.goto(BASE + '#/home');
    await page.waitForSelector('.work-ask', { timeout: 8000 });
    await page.click('.work-ask .btn.primary');
    await page.waitForFunction(() => /openings you can apply to/.test(document.querySelector('.fy-hero .lead')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
    const hero = (await page.textContent('.fy-hero .lead')) || '';
    check(width + ' home counts jobs you can apply to', /openings you can apply to in India/.test(hero) && Number(hero.replace(/\D/g, '')) > 0, hero.trim());
    await page.goto(BASE + '#/jobs');
    await page.waitForSelector('.jcard', { timeout: 10000 });
    await page.click('.chip-row.sets .chip:has-text("All jobs")');
    await page.waitForTimeout(900);
    const fitOn = await page.$$eval('.chip-row.quick .chip.on', (els) => els.map((e) => e.textContent || ''));
    const mine = Number(((await page.textContent('.result-line b')) || '').replace(/\D/g, ''));
    const outside = await page.$$eval('.tag.bad', (els) => els.length);
    check(width + ' jobs default to Can apply', fitOn.some((t) => /Can apply/.test(t)) && mine > 0 && outside === 0, mine + ' jobs, ' + outside + ' not open');
    await page.click('.chip-row.quick .chip:has-text("Can apply")');
    await page.waitForTimeout(900);
    const all = Number(((await page.textContent('.result-line b')) || '').replace(/\D/g, ''));
    check(width + ' switching Can apply off shows more jobs', all > mine, mine + ' -> ' + all);
    // A remote job that rules India out says so, in the list and in the detail.
    await page.click('.chip-row.quick .chip:has-text("Remote")');
    await page.waitForTimeout(700);
    const notOpen = await page.$('.job-list .jcard:has(.tag.bad:has-text("Not open to India"))');
    if (notOpen) {
      await notOpen.click();
      await page.waitForSelector(detail + ' .fit-box', { timeout: 5000 });
      const noText = (await page.textContent(detail + ' .fit-box')) || '';
      check(width + ' a job that rules India out says so', /Not open to you/.test(noText) && /not open to India/.test(noText), noText.slice(0, 90));
      if (width === 390) {
        await page.waitForTimeout(600);
        await page.screenshot({ path: 'dist/e2e-not-open-390.png' });
      }
      await closeDetail();
    } else check(width + ' a job that rules India out says so', false, 'no such card in the first page');
    await page.click('.chip-row.quick .chip:has-text("Remote")');
    await page.waitForTimeout(500);
    await page.click('.chip-row.quick .chip:has-text("Can apply")');
    await page.waitForTimeout(700);
    const remoteCard = await page.$('.job-list .jcard:has(.tag.good)');
    if (remoteCard) {
      await remoteCard.click();
      await page.waitForSelector(detail + ' .fit-box', { timeout: 5000 });
      const fitText = await page.textContent(detail + ' .fit-box');
      check(width + ' job detail says who can apply', /You can apply/.test(fitText || ''), (fitText || '').slice(0, 80));
      await closeDetail();
    }

    // CV studio: facts, tailoring, the truth check, a verified PDF and a letter.
    await page.goto(BASE + '#/studio');
    await page.click('button:has-text("Use my CV")');
    await page.waitForSelector('input[aria-label="Name"]', { timeout: 5000 });
    check(width + ' studio facts come from the CV', (await page.inputValue('input[aria-label="Name"]')) === 'Priya Sharma');
    await page.goto(BASE + '#/studio?tab=tailor');
    await page.waitForSelector('.pick-row .btn', { timeout: 8000 });
    await page.click('.pick-row .btn');
    await page.waitForSelector('.paper .p-name', { timeout: 10000 });
    const truthOk = await page.textContent('.st-truth b');
    check(width + ' studio tailors with a passing truth check', /Truth check passed/.test(truthOk || ''), truthOk || '');
    await page.click('.paper .p-bullet.p-edit');
    await page.waitForSelector('.sheet textarea', { timeout: 5000 });
    await page.fill('.sheet textarea', 'Grew revenue by 999% for 77 clients');
    await page.waitForTimeout(200);
    const warn = await page.textContent('.sheet .st-check');
    check(width + ' an invented number is blocked', /999/.test(warn || '') && /not in your facts/.test(warn || ''), (warn || '').slice(0, 90));
    await page.click('button[data-act="close-sheet"]');
    await page.waitForTimeout(300);
    const dl = page.waitForEvent('download', { timeout: 30000 });
    await page.click('button:has-text("Download PDF")');
    const file = await dl;
    await page.waitForFunction(() => /PDF 100/.test(document.querySelector('.st-verify')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
    const verify = await page.textContent('.st-verify');
    check(width + ' downloaded PDF reads back at 100', /\.pdf$/.test(file.suggestedFilename()) && /PDF 100/.test(verify || ''), file.suggestedFilename() + ' ' + (verify || '').replace(/\s+/g, ' ').slice(-40));
    if (!wide) await page.click('.kit-tabs .seg:has-text("Letter")');
    await page.click('.st-letter .seg:has-text("Formal")');
    await page.waitForTimeout(500);
    const letter = await page.textContent('.st-letter .letter');
    check(width + ' formal cover letter', /^\s*Dear Hiring Team at/.test(letter || '') && !/\u2014/.test(letter || ''), (letter || '').slice(0, 60));
    check(width + ' no sideways scroll on the studio', (await ov()) <= 0, String(await ov()));
    await page.goto(BASE + '#/studio?tab=saved');
    await page.waitForSelector('.saved-item', { timeout: 5000 });
    check(width + ' tailored CV is saved', (await page.$$('.saved-item')).length === 1);

    // Moving to another device: a backup from this browser restores facts and tailored CVs in a fresh one.
    await page.goto(BASE + '#/settings');
    const bdl = page.waitForEvent('download', { timeout: 10000 });
    await page.click('button:has-text("Download my data")');
    const backupPath = await (await bdl).path();
    const ctx2 = await browser.newContext({ viewport: { width, height: 860 } });
    const page2 = await ctx2.newPage();
    await page2.goto(BASE + '#/settings');
    await page2.waitForSelector('input[type="file"][accept*="json"]', { state: 'attached', timeout: 8000 });
    await page2.setInputFiles('input[type="file"][accept*="json"]', backupPath);
    await page2.waitForTimeout(2600);
    await page2.goto(BASE + '#/studio?tab=saved');
    await page2.waitForSelector('.saved-item', { timeout: 8000 }).catch(() => {});
    const restored = (await page2.$$('.saved-item')).length;
    await page2.goto(BASE + '#/studio?tab=facts');
    await page2.waitForSelector('input[aria-label="Name"]', { timeout: 8000 }).catch(() => {});
    const restoredName = await page2.inputValue('input[aria-label="Name"]').catch(() => '');
    check(width + ' backup restores facts and tailored CVs on another device', restored === 1 && restoredName === 'Priya Sharma', restored + ' saved, ' + restoredName);
    await ctx2.close();

    await page.goto(BASE + '#/settings');
    await page.click('.seg:has-text("Dark")');
    await page.waitForTimeout(200);
    check(width + ' theme switch', (await page.getAttribute('html', 'data-theme')) === 'dark');
    check(width + ' no JavaScript errors in flows', !errors.length, errors.join('; '));
    await ctx.close();
  }

  // 3. The tailored CV screen at every width, light and dark.
  for (const theme of run(3) ? ['light', 'dark'] : []) {
    for (const width of [360, 768, 1024, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: 860 }, colorScheme: theme });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(BASE + '#/ats');
      await page.click('text=Single-column CV');
      await page.waitForSelector('.score-cards', { timeout: 20000 });
      await page.goto(BASE + '#/studio');
      await page.click('button:has-text("Use my CV")');
      await page.goto(BASE + '#/studio?tab=tailor');
      await page.waitForSelector('.pick-row .btn', { timeout: 8000 });
      await page.click('.pick-row .btn');
      await page.waitForSelector('.paper .p-name', { timeout: 10000 });
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check('studio result ' + theme + ' ' + width, over <= 0 && !errors.length, (over > 0 ? '+' + over + 'px ' : '') + errors.join('; '));
      await ctx.close();
    }
  }

  // 4. For you: the CV read step by step, today's top picks, the tracker, a company page and the one-tap apply kit.
  for (const width of run(4) ? [390, 1280] : []) {
    const ctx = await browser.newContext({ viewport: { width, height: 860 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const wide = width >= 1200;
    const detail = wide ? '.jobs-pane' : '.sheet';
    await page.goto(BASE + '#/home');
    await page.waitForSelector('.work-ask', { timeout: 8000 });
    await page.click('.work-ask .btn.primary');
    await page.waitForTimeout(600);
    await page.click('.welcome button:has-text("Single-column CV")');
    await page.waitForSelector('.cv-progress', { timeout: 5000 });
    const steps = await page.$$eval('.cvp-steps li', (els) => els.length);
    check(width + ' CV steps show while it is read', steps === 4, steps + ' steps');
    await page.waitForSelector('.fy-hero', { timeout: 30000 });
    const hello = (await page.textContent('.fy-hero h1')) || '';
    const picks = await page.$$eval('.feed-sec .jcard', (els) => els.length);
    const firstRing = await page.$('.feed-sec .jcard .jc-match .ring');
    const why = (await page.textContent('.feed-sec .jcard .jc-why')) || '';
    check(width + ' for you greets and ranks ten picks with reasons', /Priya/.test(hello) && picks === 10 && !!firstRing && /key skill/.test(why), hello + ', ' + picks + ' picks, ' + why.slice(0, 50));
    const scores = await page.$$eval('.feed-sec .jcard .jc-match .ring b', (els) => els.map((e) => Number(e.textContent)));
    check(width + ' top picks are in match order', scores.length === 10 && scores.every((x, i) => i === 0 || scores[i - 1] >= x), scores.join(' '));
    const stats = await page.$$eval('.fy-stat b', (els) => els.map((e) => e.textContent || ''));
    check(width + ' strong and good counts show', stats.length === 4 && stats.every((x) => /^\d[\d,]*$/.test(x)), stats.join(' | '));

    // Save the first pick, then move it along the tracker.
    const title = ((await page.textContent('.feed-sec .jcard .jc-title')) || '').trim();
    await page.click('.feed-sec .jcard .icon-btn[aria-label="Save job"]');
    await page.goto(BASE + '#/tracker');
    await page.waitForSelector('.tcard', { timeout: 5000 });
    await page.waitForSelector('.tcol.st-saved .tcard', { timeout: 5000 });
    const saved = await page.$$eval('.tcol.st-saved .tcard h3', (els) => els.map((e) => e.textContent || ''));
    check(width + ' a saved job lands on the tracker', saved.includes(title), saved.join(' | '));
    await page.selectOption('.tcol.st-saved .tcard .tc-move', 'interview');
    await page.waitForTimeout(400);
    if (!wide) await page.click('.stage-tabs .chip:has-text("Interview")');
    await page.waitForTimeout(300);
    const interview = await page.$$eval('.tcol.st-interview .tcard h3', (els) => els.map((e) => e.textContent || ''));
    check(width + ' moving a card changes its stage', interview.includes(title), interview.join(' | '));
    await page.click('.tcol.st-interview .tcard .icon-btn[aria-label="Add a note"]');
    await page.fill('.sheet textarea', 'Second round on Monday');
    await page.click('.sheet button:has-text("Save note")');
    await page.waitForTimeout(300);
    check(width + ' a note saves on the card', /Second round on Monday/.test((await page.textContent('.tcol.st-interview .tc-note')) || ''));

    // A company page from a job card, and following it.
    await page.goto(BASE + '#/jobs');
    await page.waitForSelector('.job-list .jcard', { timeout: 10000 });
    const co = ((await page.textContent('.job-list .jcard .jc-coname')) || '').trim();
    await page.click('.job-list .jcard .jc-coname');
    await page.waitForSelector('.co-head h1', { timeout: 5000 });
    await page.waitForTimeout(500);
    const coName = ((await page.textContent('.co-head h1')) || '').trim();
    const coJobs = await page.$$eval('.view-company .jcard', (els) => els.length);
    check(width + ' company page lists its jobs', coName === co && coJobs > 0, coName + ', ' + coJobs + ' jobs');
    await page.click('.co-actions .btn:has-text("Follow")');
    await page.waitForTimeout(300);
    const following = await page.$('.co-actions .btn.on:has-text("Following")');
    await page.goto(BASE + '#/home');
    await page.waitForSelector('.set-item', { timeout: 8000 });
    const sets = await page.$$eval('.set-item b', (els) => els.map((e) => e.textContent || ''));
    check(width + ' following a company keeps a saved search', !!following && sets.includes(co), sets.join(' | '));

    // One tap from a job to its apply kit: facts come from the CV, the truth check passes, and Applied reaches the tracker.
    // The second pick: the first one is already at the interview stage, and marking a kit applied never moves a job back.
    await page.click('.feed-sec .jcard:nth-child(2)');
    await page.waitForSelector('.sheet .dh-actions', { timeout: 5000 });
    const kitFor = ((await page.textContent('.sheet .sheet-head h2')) || '').trim();
    await page.click('.sheet button:has-text("Apply kit")');
    await page.waitForSelector('.paper .p-name', { timeout: 15000 });
    const kitTitle = ((await page.textContent('.kit-head h2')) || '').trim();
    const truth = (await page.textContent('.st-truth b')) || '';
    const auto = await page.$('.notice:has-text("Made from your CV in one tap")');
    check(width + ' apply kit opens in one tap with a passing truth check', kitTitle === kitFor && /Truth check passed/.test(truth) && !!auto, kitTitle + ', ' + truth);
    if (!wide) await page.click('.kit-tabs .seg:has-text("Email")');
    const subject = (await page.textContent('.st-email-card .email-subject')) || '';
    check(width + ' recruiter email is ready', /Subject:/.test(subject) && subject.length > 20, subject.slice(0, 70));
    await page.click('.kit-head .chip:has-text("Applied")');
    await page.waitForTimeout(400);
    await page.goto(BASE + '#/tracker?stage=applied');
    await page.waitForSelector('.tcol.st-applied .tcard', { timeout: 5000 });
    const applied = await page.$$eval('.tcol.st-applied .tcard h3', (els) => els.map((e) => e.textContent || ''));
    check(width + ' marking a kit applied puts it on the tracker', applied.includes(kitTitle), applied.join(' | '));
    check(width + ' no sideways scroll in the new screens', (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    check(width + ' no errors in the new flows', !errors.length, errors.join('; '));
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
}
const failed = results.filter((r) => !r.ok);
console.log('\n' + (results.length - failed.length) + ' of ' + results.length + ' checks passed');
assert.equal(failed.length, 0);
