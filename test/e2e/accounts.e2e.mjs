// Accounts end to end, in real browsers against the real accounts server code (Node's SQLite instead of
// Cloudflare's): the first account becomes the admin, an invite, a request the admin approves, the same account on
// a laptop and a phone staying in sync, pausing, a reset link and signing out. Run after npm run build && npm run sample.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/npm-tools/node_modules/playwright'));
}

const SITE_PORT = 4185;
const API_PORT = 8788;
const SITE = 'http://localhost:' + SITE_PORT + '/';
const API = 'http://localhost:' + API_PORT;
let pass = 0;
let fail = 0;
const check = (name, ok, info = '') => {
  if (ok) pass++;
  else fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  ' + info));
};

const site = spawn(process.execPath, ['scripts/serve.mjs', String(SITE_PORT)], { stdio: 'ignore' });
const api = spawn(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/dev.ts', String(API_PORT)], { stdio: 'ignore' });
const up = async (url) => {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
await up(SITE + 'data/meta.json');
await up(API + '/health');

const browser = await chromium.launch();
const errorsOf = (page) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  // Answers like 401 from the server are expected in some steps; only real script errors count.
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  return errs;
};
async function device(width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  await ctx.route('**/cloud.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: API }) }));
  const page = await ctx.newPage();
  return { ctx, page, errors: errorsOf(page) };
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

try {
  // 1. Deb sets up Shortlist on his laptop: the first account is the admin.
  const laptop = await device(1280);
  await laptop.page.goto(SITE + '#/home');
  await laptop.page.waitForSelector('.auth h1', { timeout: 10000 });
  check('first visit offers to set up the admin account', /Set up Shortlist/.test(await laptop.page.textContent('.auth h1')));
  await laptop.page.fill('input[aria-label="Your name"]', 'Deb');
  await laptop.page.fill('input[aria-label="Email"]', 'deb@example.com');
  await laptop.page.fill('#pw', 'correct horse battery');
  await laptop.page.fill('input[aria-label="Password again"]', 'correct horse battery');
  await laptop.page.click('button:has-text("Create the admin account")');
  await laptop.page.waitForSelector('.view-home', { timeout: 20000 });
  check('the app opens after sign up', true);
  check('the admin tab shows for the admin', !!(await laptop.page.$('.side-tab[data-tab="admin"]')));
  await laptop.page.waitForFunction(() => /Synced/.test(document.querySelector('.side-account')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  check('the side bar shows who is signed in and that it synced', /Deb\. Synced/.test((await laptop.page.textContent('.side-account')) || ''), await laptop.page.textContent('.side-account'));
  // Some data on the laptop: where Deb can work and a saved job.
  await laptop.page.click('.work-ask .btn.primary');
  await laptop.page.waitForTimeout(600);
  await laptop.page.goto(SITE + '#/jobs');
  await laptop.page.waitForSelector('.job-list .jcard', { timeout: 10000 });
  const savedTitle = ((await laptop.page.textContent('.job-list .jcard .jc-title')) || '').trim();
  await laptop.page.click('.job-list .jcard .icon-btn[aria-label="Save job"]');
  await laptop.page.waitForTimeout(1600);

  // 2. Deb invites Ravi.
  await laptop.page.goto(SITE + '#/admin');
  await laptop.page.waitForSelector('.invite-card', { timeout: 8000 });
  check('admin lists Deb as the only person', (await laptop.page.$$eval('.admin-row.person', (els) => els.length)) === 1);
  await laptop.page.fill('.invite-card input[type="email"]', 'ravi@example.com');
  await laptop.page.fill('.invite-card input[aria-label="Note (optional)"]', 'Ravi from college');
  await laptop.page.click('button:has-text("Create invite link")');
  await laptop.page.waitForSelector('.invite-ready .link-box', { timeout: 8000 });
  const invite = ((await laptop.page.textContent('.invite-ready .link-box')) || '').trim();
  check('an invite link is made', /#\/join\?code=[A-Z2-9]{12}$/.test(invite), invite);

  // 3. Ravi joins from his phone with the link.
  const ravi = await device(390);
  await ravi.page.goto(invite);
  await ravi.page.waitForSelector('.auth .notice.ok', { timeout: 10000 });
  check('the invite is recognised and the email is filled in', (await ravi.page.inputValue('input[aria-label="Email"]')) === 'ravi@example.com');
  check('no sideways scroll on the sign-up screen', (await overflow(ravi.page)) <= 0);
  await ravi.page.fill('input[aria-label="Your name"]', 'Ravi');
  await ravi.page.fill('#pw', 'ravi password 1');
  await ravi.page.fill('input[aria-label="Password again"]', 'ravi password 1');
  await ravi.page.click('button:has-text("Create account")');
  await ravi.page.waitForSelector('.view-home', { timeout: 20000 });
  check('Ravi is in straight away with the invite', true);
  check('Ravi sees none of Deb\'s data', !(await ravi.page.$('.fy-hero')) && (await ravi.page.$$eval('.tcard', (els) => els.length)) === 0);
  await ravi.page.goto(SITE + '#/settings');
  await ravi.page.waitForSelector('.account-card', { timeout: 8000 });
  check('Ravi has no admin access', !(await ravi.page.$('.account-card button:has-text("Admin")')) && !/Admin/.test(await ravi.page.textContent('.account-card .card-head')));
  await ravi.page.goto(SITE + '#/admin');
  await ravi.page.waitForTimeout(400);
  check('the admin page is closed to Ravi', !(await ravi.page.$('.invite-card')));

  // 4. Deb's phone: same account, same data, and changes flow both ways.
  const phone = await device(390);
  await phone.page.goto(SITE + '#/home');
  await phone.page.waitForSelector('.auth h1', { timeout: 10000 });
  check('a new device asks to sign in', /Sign in/.test(await phone.page.textContent('.auth h1')));
  await phone.page.fill('input[aria-label="Email"]', 'deb@example.com');
  await phone.page.fill('#pw', 'wrong password here');
  await phone.page.click('button:has-text("Sign in")');
  await phone.page.waitForSelector('.auth-error:not([hidden])', { timeout: 10000 });
  check('a wrong password says so', /do not match/.test(await phone.page.textContent('.auth-error')));
  await phone.page.fill('#pw', 'correct horse battery');
  await phone.page.click('button:has-text("Sign in")');
  await phone.page.waitForSelector('.view-home', { timeout: 20000 });
  await phone.page.goto(SITE + '#/tracker');
  await phone.page.waitForSelector('.tcard', { timeout: 8000 });
  const onPhone = await phone.page.$$eval('.tcard h3', (els) => els.map((e) => e.textContent || ''));
  check('the job saved on the laptop is on the phone', onPhone.includes(savedTitle), onPhone.join(' | '));
  check('where Deb can work came across too', await phone.page.evaluate(() => JSON.parse(localStorage.getItem('shortlist.work') || 'null')?.countries?.includes('IN')));
  // The phone moves the job to Interview and adds a note; the laptop sees it after a pull.
  await phone.page.selectOption('.tcard .tc-move', 'interview');
  await phone.page.waitForTimeout(1800);
  await laptop.page.goto(SITE + '#/tracker');
  await laptop.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await laptop.page.waitForSelector('.tcol.st-interview .tcard', { timeout: 10000 }).catch(() => {});
  const lapInterview = await laptop.page.$$eval('.tcol.st-interview .tcard h3', (els) => els.map((e) => e.textContent || ''));
  check('the laptop sees the move made on the phone', lapInterview.includes(savedTitle), lapInterview.join(' | '));

  // 5. Someone asks without an invite; Deb approves them.
  const asha = await device(1280);
  await asha.page.goto(SITE + '#/home');
  await asha.page.waitForSelector('.auth h1', { timeout: 10000 });
  await asha.page.click('button:has-text("Create an account")');
  await asha.page.fill('input[aria-label="Your name"]', 'Asha');
  await asha.page.fill('input[aria-label="Email"]', 'asha@example.com');
  await asha.page.fill('#pw', 'asha password 1');
  await asha.page.fill('input[aria-label="Password again"]', 'asha password 1');
  await asha.page.click('button:has-text("Create account")');
  await asha.page.waitForSelector('.auth h1:has-text("Waiting for approval")', { timeout: 20000 });
  check('without an invite the account waits for approval', true);
  await laptop.page.goto(SITE + '#/admin');
  await laptop.page.click('button:has-text("Refresh")');
  await laptop.page.waitForSelector('.admin-pending', { timeout: 8000 });
  check('the request shows for the admin', /asha@example\.com/.test(await laptop.page.textContent('.admin-pending')));
  await laptop.page.click('.admin-pending button:has-text("Approve")');
  await laptop.page.waitForTimeout(800);
  await asha.page.click('button:has-text("Check again")');
  await asha.page.waitForSelector('.view-home', { timeout: 20000 });
  check('once approved, Asha gets in', true);

  // 6. Deb pauses Ravi: Ravi is signed out and cannot sign back in.
  await laptop.page.goto(SITE + '#/admin');
  await laptop.page.waitForSelector('.admin-row.person', { timeout: 8000 });
  const raviRow = laptop.page.locator('.admin-row.person', { hasText: 'ravi@example.com' });
  await raviRow.locator('button:has-text("Pause")').click();
  await laptop.page.click('.sheet button:has-text("Pause account")');
  await laptop.page.waitForTimeout(800);
  await ravi.page.goto(SITE + '#/home');
  await ravi.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await ravi.page.waitForSelector('.auth', { timeout: 15000 });
  check('a paused account is signed out', true);
  await ravi.page.waitForSelector('input[aria-label="Email"]', { timeout: 10000 });
  await ravi.page.fill('input[aria-label="Email"]', 'ravi@example.com');
  await ravi.page.fill('#pw', 'ravi password 1');
  await ravi.page.click('button:has-text("Sign in")');
  await ravi.page.waitForSelector('.auth-error:not([hidden])', { timeout: 10000 });
  check('and cannot sign in while paused', /paused/.test(await ravi.page.textContent('.auth-error')));

  // 7. Unpause and send Ravi a reset link: he sets a new password and is in.
  await laptop.page.locator('.admin-row.person', { hasText: 'ravi@example.com' }).locator('button:has-text("Unpause")').click();
  await laptop.page.waitForTimeout(800);
  await laptop.page.locator('.admin-row.person', { hasText: 'ravi@example.com' }).locator('button:has-text("Reset link")').click();
  await laptop.page.waitForSelector('.sheet .link-box', { timeout: 8000 });
  const reset = ((await laptop.page.textContent('.sheet .link-box')) || '').trim();
  check('a reset link is made', /#\/reset\?e=ravi%40example\.com&t=[A-Za-z0-9_-]{43}$/.test(reset), reset);
  await laptop.page.click('button[data-act="close-sheet"]');
  await ravi.page.goto(reset);
  await ravi.page.reload();
  await ravi.page.waitForSelector('.auth h1:has-text("Set a new password")', { timeout: 10000 });
  await ravi.page.fill('#pw', 'ravi new password');
  await ravi.page.fill('input[aria-label="New password again"]', 'ravi new password');
  await ravi.page.click('button:has-text("Save new password")');
  await ravi.page.waitForSelector('.view-home', { timeout: 20000 });
  check('the reset link sets a new password and signs in', true);

  // 8. Signing out leaves nothing personal behind.
  await phone.page.goto(SITE + '#/settings');
  await phone.page.waitForSelector('.account-card', { timeout: 8000 });
  await phone.page.click('.account-card button:has-text("Sign out")');
  await phone.page.waitForSelector('.auth', { timeout: 15000 });
  const left = await phone.page.evaluate(() => Object.keys(localStorage).filter((k) => /saved|work|cv|facts|variants|cloud\.session/.test(k)));
  check('signing out clears personal data from the device', left.length === 0, left.join(', '));

  for (const [n, d] of [['laptop', laptop], ['ravi', ravi], ['phone', phone], ['asha', asha]]) check(n + ': no script errors', !d.errors.length, d.errors.join('; '));
  for (const d of [laptop, ravi, phone, asha]) await d.ctx.close();
} catch (e) {
  check('accounts flow finished', false, e.message);
} finally {
  await browser.close();
  site.kill();
  api.kill();
}
console.log('\n' + pass + ' of ' + (pass + fail) + ' checks passed');
process.exit(fail ? 1 : 0);
