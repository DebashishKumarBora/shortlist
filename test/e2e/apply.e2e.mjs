// Apply with approval, end to end: the real Shortlist app and the real helper extension in Chromium. Read a CV,
// paste a job with its link, approve the kit, add your details for forms, press Apply, answer what is left on
// the company's form like a person would, press Submit, and check that Shortlist moved the job to Applied with
// the site's confirmation as proof and kept the answers the helper learned. Run after npm run build && npm run sample.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/npm-tools/node_modules/playwright'));
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIX = path.join(root, 'test', 'helper', 'fixtures');
const EXT = path.join(root, 'extension');
const PORT = 4187;
const FORMS = 4192;
const BASE = 'http://localhost:' + PORT + '/';
const SHOTS = process.env.APPLY_SHOTS || '';
const JOB = 'http://boards.acme.test:' + FORMS + '/gh/acme/jobs/123';

const app = spawn(process.execPath, ['scripts/serve.mjs', String(PORT)], { cwd: root, stdio: 'ignore' });
const forms = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  const file = { '/fixtures/kit.js': 'kit.js', '/gh/acme/jobs/123': 'greenhouse.html' }[p];
  if (!file) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  res.end(fs.readFileSync(path.join(FIX, file)));
}).listen(FORMS);

let pass = 0;
let fail = 0;
const fails = [];
function check(name, ok, detail) {
  if (ok) {
    pass++;
    console.log('  ok   ' + name);
  } else {
    fail++;
    fails.push(name);
    console.log('  FAIL ' + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 300) : ''));
  }
}

async function waitUp() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {
      /* starting */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('app server did not start');
}
await waitUp();

const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shortlist-apply-'));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 900 },
  args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT, '--host-resolver-rules=MAP *.test 127.0.0.1', '--no-proxy-server'],
});
const errors = [];
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
const shot = async (p, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await p.screenshot({ path: path.join(SHOTS, name + '.png') });
};

console.log('Apply with approval, app and helper together');
await page.goto(BASE + '#/home');
await page.waitForSelector('.work-ask', { timeout: 15000 });
await page.click('.work-ask .btn.primary');
await page.waitForTimeout(500);
await page.click('.welcome button:has-text("Single-column CV")');
await page.waitForSelector('.fy-hero', { timeout: 30000 });

// Facts from the CV, then a pasted job with its link.
await page.goto(BASE + '#/studio');
await page.click('button:has-text("Use my CV")');
await page.waitForSelector('input[aria-label="Name"]', { timeout: 8000 });
await page.goto(BASE + '#/studio?tab=tailor&paste=1');
await page.waitForSelector('input[aria-label="Link to the job"]', { timeout: 8000 });
await page.fill('input[aria-label="Job title"]', 'Data Analyst');
await page.fill('input[aria-label="Company"]', 'Acme Labs');
await page.fill('input[aria-label="Link to the job"]', JOB);
await page.fill('textarea[aria-label="Job description"]', 'Acme Labs is hiring a Data Analyst in Bengaluru. Requirements: 3+ years of SQL and Python, dashboards in Tableau or Power BI, A/B testing, and clear writing for product and marketing teams.');
await page.click('button:has-text("Tailor my CV")');
await page.waitForSelector('.kit-head', { timeout: 15000 });
const truth = (await page.textContent('.st-truth b')) || '';
check('kit made with a passing truth check', /Truth check passed/.test(truth), truth);
check('kit keeps the job link', (await page.getAttribute('.kit-head a:has-text("Job posting")', 'href')) === JOB);
await page.click('.kit-head .chip:has-text("Approved")');
await page.waitForTimeout(400);
const applyBtn = page.locator('.kit-head button:has-text("Apply with the helper")');
await applyBtn.waitFor({ timeout: 8000 }).catch(() => null);
check('approved kit offers Apply with the helper', (await applyBtn.count()) === 1);

// The Apply page: the helper is connected, the kit is queued, and your details for forms.
await page.goto(BASE + '#/apply');
await page.waitForSelector('.helper-card', { timeout: 8000 });
check('Apply page sees the helper', /Helper connected/.test((await page.textContent('.helper-card')) || ''));
const queue = (await page.textContent('.view-apply')) || '';
check('approved kit waits in the queue', /Approved, ready to send/.test(queue) && /Data Analyst/.test(queue));
check('side bar counts approved kits', ((await page.textContent('[data-count="apply"]')) || '').trim() === '1');
await page.click('button:has-text("Edit")');
await page.waitForSelector('.sheet input[aria-label="First name"]', { timeout: 5000 });
check('details come from your CV', (await page.inputValue('.sheet input[aria-label="Email"]')) === 'priya.sharma@example.com' && (await page.inputValue('.sheet input[aria-label="First name"]')) === 'Priya', await page.inputValue('.sheet input[aria-label="Email"]'));
await page.fill('.sheet input[aria-label="Notice period"]', '30 days');
await page.fill('.sheet input[aria-label="Expected pay"]', '24 LPA');
await page.selectOption('.sheet select[aria-label^="Can you work in"]', 'yes');
await page.selectOption('.sheet select[aria-label="Do you need visa sponsorship?"]', 'no');
await page.click('.sheet button:has-text("Save details")');
await page.waitForTimeout(400);
await shot(page, 'apply-page');

// Apply: the helper opens the company's form and fills it from the kit.
const opened = ctx.waitForEvent('page', { timeout: 15000 });
await page.click('.apply-row button:has-text("Apply")');
const form = await opened;
form.on('pageerror', (e) => errors.push('form: ' + e.message));
await form.waitForLoadState('domcontentloaded');
await form.waitForFunction(() => window.STATE && window.STATE.q4 && window.STATE.resume, null, { timeout: 25000 }).catch(() => null);
await form.waitForTimeout(800);
const st = await form.evaluate(() => window.STATE);
check('form: your name from the CV', st.first_name === 'Priya' && st.last_name === 'Sharma', [st.first_name, st.last_name]);
check('form: email and phone', st.email === 'priya.sharma@example.com' && st.phone === '+91 98765 43210', [st.email, st.phone]);
check('form: country and city', st.country === 'India' && /^Bengaluru/.test(st.location || ''), [st.country, st.location]);
check('form: the tailored CV PDF is attached', st.resume && /\.pdf$/i.test(st.resume.name) && st.resume.size > 2000, st.resume);
check('form: the cover letter PDF is attached', st.cover_letter && /\.pdf$/i.test(st.cover_letter.name) && st.cover_letter.size > 1000, st.cover_letter);
check('form: LinkedIn from the CV', /linkedin\.com\/in\/priya-sharma-data/.test(st.q_linkedin || ''), st.q_linkedin);
check('form: your saved answers', st.q3 === 'Yes' && st.q4 === 'No' && st.q5 === '30 days' && st.q6 === '24 LPA', [st.q3, st.q4, st.q5, st.q6]);
check('form: questions about you untouched', ['gender', 'hispanic', 'veteran', 'disability', 'consent'].every((k) => st[k] === undefined));
await shot(form, 'apply-form');
await form.fill('#q8', 'I want to build the data platform at Acme Labs.');
await form.fill('#q9', '4');
await form.check('#consent');
await form.click('button[type="submit"]');
await form.waitForFunction(() => /Thank you for applying/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => null);

// Back in Shortlist: Applied, with proof, and the answers it learned.
await page.bringToFront();
await page.waitForFunction(() => /Sent with the helper/.test(document.body.innerText) && document.querySelector('.proof-text'), null, { timeout: 20000 }).catch(() => null);
const sent = (await page.textContent('.view-apply')) || '';
check('Apply page shows the confirmation in the site\'s words', /The site said: "Thank you for applying\./.test(sent), sent.slice(-400));
check('approved queue is empty again', /Nothing approved yet/.test(sent));
await shot(page, 'apply-page-sent');
await page.goto(BASE + '#/tracker?stage=applied');
await page.waitForTimeout(500);
const applied = await page.$$eval('.tcol.st-applied .tcard', (els) => els.map((e) => e.textContent || ''));
check('the job is on the tracker as Applied', applied.some((t) => /Data Analyst/.test(t) && /Acme Labs/.test(t)), applied);
await page.goto(BASE + '#/studio?tab=saved');
await page.waitForTimeout(400);
check('the kit is marked Applied', /Applied/.test((await page.textContent('.view-studio')) || ''));
await page.goto(BASE + '#/apply');
await page.click('button:has-text("Edit")');
await page.waitForSelector('.sheet .learned', { timeout: 5000 });
const learned = (await page.textContent('.sheet .learned')) || '';
check('answers the helper learned are saved', /Why do you want to work at Acme Labs/.test(learned) && /data platform/.test(learned), learned.slice(0, 200));
await page.click('.sheet button:has-text("Cancel")');

// Phones: the Apply page explains where sending happens; the tracker links to the queue.
const phone = await ctx.newPage();
await phone.setViewportSize({ width: 390, height: 844 });
await phone.goto(BASE + '#/tracker');
await phone.waitForTimeout(800);
check('no page errors', errors.length === 0, errors);
await phone.close();

await ctx.close();
forms.close();
app.kill();
fs.rmSync(userDir, { recursive: true, force: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed' + (fails.length ? ': ' + fails.join('; ') : ''));
process.exit(fail ? 1 : 0);
