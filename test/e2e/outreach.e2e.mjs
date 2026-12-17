// End-to-end check of Outreach, interview prep and insights in a real browser, against the real mailer code
// (mailer/Code.gs and Engine.gs) running in a pretend Google account behind a local web server.
// Run: npm run build && npm run sample && node test/e2e/outreach.e2e.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorld, serveWorld } from '../mailer/gas-world.mjs';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/npm-tools/node_modules/playwright'));
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 4193;
const BASE = 'http://localhost:' + PORT + '/';
const SHOTS = process.env.OUTREACH_SHOTS || '';
const app = spawn(process.execPath, ['scripts/serve.mjs', String(PORT)], { cwd: root, stdio: 'ignore' });
const world = createWorld({ start: Date.now() });
const { server: mailer, url: MAILER } = await serveWorld(world);
// The pretend account's clock follows the real one; the mailer sends at any hour in this test.
const openAllHours = () => {
  world.ctx.reset_();
  const c = world.ctx.cfg_();
  c.window = { start: 0, end: 24, days: [0, 1, 2, 3, 4, 5, 6] };
  c.gapMin = 3;
  c.lastSent = 0;
  world.ctx.saveCfg_(c);
};
const tick = () => {
  world.set(Date.now());
  world.tick();
};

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
    console.log('  FAIL ' + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 400) : ''));
  }
}

for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(BASE + 'data/meta.json')).ok) break;
  } catch {
    /* starting */
  }
  await new Promise((r) => setTimeout(r, 150));
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Kolkata', acceptDownloads: true });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE.replace(/\/$/, '') });
// Without accounts: everything stays in this browser.
await ctx.route('**/cloud.json', (r) => r.fulfill({ status: 404, body: '' }));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
const shot = async (name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
};
const text = async (sel) => (await page.textContent(sel)) || '';
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

try {
  console.log('Your CV, facts and a job that takes applications by email');
  await page.goto(BASE + '#/home');
  await page.waitForSelector('.work-ask', { timeout: 15000 });
  await page.click('.work-ask .btn.primary');
  await page.waitForTimeout(400);
  await page.click('.welcome button:has-text("Single-column CV")');
  await page.waitForSelector('.fy-hero', { timeout: 30000 });
  await page.goto(BASE + '#/studio');
  await page.click('button:has-text("Use my CV")');
  await page.waitForSelector('input[aria-label="Name"]', { timeout: 8000 });
  const paste = async (title, company, desc) => {
    await page.goto(BASE + '#/studio?tab=tailor&paste=1');
    await page.waitForSelector('textarea[aria-label="Job description"]', { timeout: 8000 });
    await page.fill('input[aria-label="Job title"]', title);
    await page.fill('input[aria-label="Company"]', company);
    await page.fill('textarea[aria-label="Job description"]', desc);
    await page.click('button:has-text("Tailor my CV")');
    await page.waitForSelector('.kit-head', { timeout: 15000 });
  };
  await paste('Data Analyst', 'Acme Labs', 'Acme Labs is hiring a Data Analyst in Bengaluru. Requirements: 3+ years of SQL and Python, dashboards in Tableau or Power BI, A/B testing, and clear writing for product and marketing teams. To apply, send your CV to careers@acmelabs.example.');

  console.log('Writing from a kit before the mailer is set up');
  await page.click('.st-email-card button:has-text("Send from my Gmail")');
  await page.waitForSelector('.compose-sheet .cx-who', { timeout: 10000 });
  const who = await text('.compose-sheet .cx-to');
  check('the address in the posting is found and marked as taking applications', /careers@acmelabs\.example/.test(who) && /Takes applications/.test(who), who);
  check('it is picked by default', (await page.getAttribute('.compose-sheet .cx-who.on input', 'value')) === 'careers@acmelabs.example');
  const subject = await page.inputValue('.compose-sheet input[aria-label="Subject"]');
  const body = await page.inputValue('.compose-sheet textarea[aria-label="Email"]');
  check('an application email from your facts', /^Application for Data Analyst: Priya Sharma$/.test(subject) && /^Hello Acme Labs hiring team,/.test(body) && /My CV is attached/.test(body), subject + ' | ' + body.slice(0, 120));
  check('the truth check passes', /Truth check passes/.test(await text('.compose-sheet .st-check')));
  check('two follow-ups are written', (await page.inputValue('.compose-sheet textarea[aria-label="Follow-up 1"]')).includes('follow up') && (await page.inputValue('.compose-sheet textarea[aria-label="Follow-up 2"]')).length > 40);
  const people = await page.$$eval('.compose-sheet .cx-person a[href*="linkedin.com/search"]', (a) => a.length);
  check('people to find on LinkedIn are searches you open', people === 3, people);
  await page.fill('.compose-sheet textarea[aria-label="Email"]', body.replace('My CV is attached.', 'My CV is attached. I led a team of 40 engineers at Google.'));
  await page.waitForTimeout(200);
  check('a claim not in your facts is stopped', /truth check stops this email/i.test(await text('.compose-sheet .st-check')));
  await page.click('.compose-sheet button:has-text("Write it again")');
  check('writing it again brings back the truthful email', /Truth check passes/.test(await text('.compose-sheet .st-check')));
  await shot('compose');
  const sendLabel = await text('.compose-sheet .cx-actions .btn.primary');
  check('without a mailer it offers to set one up', /Set up sending from Gmail/.test(sendLabel), sendLabel);
  await page.click('.compose-sheet .cx-actions .btn.primary');
  await page.waitForSelector('.view-outreach .ox-setup', { timeout: 8000 });

  console.log('Setting up the mailer');
  await page.click('.ox-setup button:has-text("Copy Code.gs")');
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check('Copy Code.gs copies the mailer', clip.includes("var MAILER_VERSION = '0.5.0'") && clip.includes('function doPost'), clip.slice(0, 80));
  await page.click('.ox-setup button:has-text("Copy Engine.gs")');
  await page.waitForTimeout(300);
  check('Copy Engine.gs copies the engine', (await page.evaluate(() => navigator.clipboard.readText())).includes('var ShortlistEngine'));
  await page.fill('.ox-setup input[aria-label="Web app URL"]', 'https://script.google.com/macros/s/short/exec');
  await page.click('.ox-setup button:has-text("Connect")');
  await page.waitForTimeout(300);
  check('a link that is not a web app is explained', /not a web app link/.test(await text('.ox-setup .form-error')));
  await page.fill('.ox-setup input[aria-label="Web app URL"]', MAILER + '?foo=1');
  await page.click('.ox-setup button:has-text("Connect")');
  await page.waitForSelector('.ox-tiles', { timeout: 10000 });
  check('connected, with its sending numbers', /Sent today/.test(await text('.ox-tiles')) && /0 of 15/.test(await text('.ox-tiles')));
  check('the mailer knows this device and installed its timer', world.triggers.length === 1 && world.ctx.cfg_().keys.length === 1);
  const key = await page.evaluate(() => JSON.parse(localStorage.getItem('shortlist.mailer.device') || '{}').key || '');
  const synced = await page.evaluate(() => localStorage.getItem('shortlist.mailer') || '');
  check('the device key stays on this device, never in what syncs', key.length === 64 && !synced.includes(key));
  openAllHours();

  console.log('Sending from Gmail');
  const vid = await page.evaluate(() => JSON.parse(localStorage.getItem('shortlist.variants') || '[]')[0].id);
  await page.goto(BASE + '#/studio?v=' + vid);
  await page.waitForSelector('.st-email-card', { timeout: 10000 });
  await page.click('.st-email-card button:has-text("Send from my Gmail")');
  await page.waitForSelector('.compose-sheet .cx-who.on', { timeout: 10000 });
  check('the send button now sends from Gmail', /Send from my Gmail/.test(await text('.compose-sheet .cx-actions .btn.primary')));
  await page.click('.compose-sheet .cx-actions .btn.primary');
  await page.waitForFunction(() => !document.querySelector('.compose-sheet'), null, { timeout: 10000 });
  const drafts = Array.from(world.drafts.values());
  check('the email waits in Gmail drafts with the tailored CV attached', drafts.length === 1 && drafts[0].to === 'careers@acmelabs.example' && /Priya-Sharma-CV-Acme-Labs\.pdf$/.test(drafts[0].opts.attachments?.[0]?.name || ''), drafts.map((d) => [d.to, d.opts.attachments?.[0]?.name]));
  const pdf = drafts[0] ? Buffer.from(drafts[0].opts.attachments[0].bytes.map((b) => b & 255)) : Buffer.alloc(0);
  check('the attachment is a real PDF', pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 2000, pdf.length);
  check('sending the application by email marks the job applied', await page.evaluate(() => (JSON.parse(localStorage.getItem('shortlist.saved') || '[]')[0] || {}).stage === 'applied'));
  tick();
  const sent = world.sentTo('careers@acmelabs.example');
  check('the mailer sends it from your Gmail, with your name', sent.length === 1 && sent[0].from === '"Priya Sharma" <deb.test@gmail.com>', sent.map((m) => m.from));
  await page.goto(BASE + '#/outreach');
  await page.waitForSelector('.ox-tiles', { timeout: 8000 });
  await page.click('.page-head button:has-text("Check now")');
  await page.waitForTimeout(900);
  await page.click('.ox-mails .chip:has-text("Sent")');
  await page.waitForSelector('.ox-mail', { timeout: 8000 });
  const row = await text('.ox-mail');
  check('Outreach shows it sent, with the next follow-up', /Sent/.test(row) && /Next follow-up/.test(row) && /careers@acmelabs\.example/.test(row), row.slice(0, 200));
  check('the side bar and tiles agree', /1 of 15/.test(await text('.ox-tiles')));

  console.log('A reply that asks to talk');
  world.advance(60000);
  world.receive(sent[0].threadId, { from: 'Asha Rao <careers@acmelabs.example>', body: 'Hi Priya,\n\nThanks for applying. Could we set up a call this week? What times work for you?\n\nAsha\n\nOn Mon, Priya Sharma wrote:\n> I would like to apply' });
  world.tick();
  await page.click('.page-head button:has-text("Check now")');
  await page.waitForTimeout(1200);
  const stage = await page.evaluate(() => (JSON.parse(localStorage.getItem('shortlist.saved') || '[]')[0] || {}).stage);
  check('an interview reply moves the job to Interview', stage === 'interview', stage);
  await page.click('.ox-mails .chip:has-text("Replies")');
  await page.waitForTimeout(200);
  const reply = await text('.ox-mails .ox-list');
  const quote = await text('.ox-reply');
  check('the reply shows, sorted, without the quoted text', /Wants to talk/.test(reply) && /set up a call/.test(quote) && !/I would like to apply/.test(quote), quote.slice(0, 200));
  check('it offers interview prep', (await page.$$('.ox-mail button:has-text("Prepare")')).length === 1);
  await shot('outreach-replies');
  tick();
  world.set(Date.now() + 10 * 86400000);
  world.tick();
  check('no follow-up after the reply', world.sentTo('careers@acmelabs.example').length === 1);
  world.set(Date.now());

  console.log('Do not contact, and cancelling');
  await page.fill('input[aria-label="Address or domain to never email"]', 'spam.example');
  await page.click('.card:has(input[aria-label="Address or domain to never email"]) button:has-text("Add")');
  await page.waitForTimeout(300);
  check('a domain goes on the list', /@spam\.example/.test(await text('.ox-dnc')) && world.ctx.dncList_().includes('@spam.example'));

  console.log('Autopilot after you apply');
  await page.click('.ox-auto input[type="checkbox"]');
  await page.waitForTimeout(300);
  check('Autopilot turns on', await page.evaluate(() => JSON.parse(localStorage.getItem('shortlist.outreach') || '{}').auto === true));
  await paste('Marketing Analyst', 'Globex', 'Globex is hiring a Marketing Analyst. You will run reporting in SQL and Tableau, A/B testing for campaigns, and work with product and marketing teams. 2+ years. Questions? Write to our recruiter at ravi@globex.example');
  await page.click('.kit-head .chip:has-text("Applied")');
  await page.waitForTimeout(300);
  await page.goto(BASE + '#/outreach');
  await page.waitForSelector('.ox-tiles', { timeout: 8000 });
  await page.click('.ox-mails .chip:has-text("Going out")');
  await page.click('.page-head button:has-text("Check now")');
  const t0 = Date.now();
  await page.waitForFunction(() => /ravi@globex\.example/.test(document.querySelector('.ox-mails .ox-list')?.textContent || ''), null, { timeout: 12000 }).catch(() => null);
  if (process.env.DEBUG_AUTO) console.log('autopilot showed after ' + (Date.now() - t0) + ' ms');
  const going = await text('.ox-mails .ox-list');
  if (process.env.DEBUG_AUTO) console.log('AUTO LOG:', await text('.ox-log').catch(() => 'none'), '\nSAVED:', await page.evaluate(() => localStorage.getItem('shortlist.saved')), '\nOUT:', await page.evaluate(() => localStorage.getItem('shortlist.outreach')), '\nMAILS:', await page.evaluate(() => (localStorage.getItem('shortlist.mails') || '').slice(0, 600)));
  check('Autopilot wrote to the recruiter and holds it for your check', /Autopilot/.test(going) && /ravi@globex\.example/.test(going) && /after your check window|Waits until/.test(going), going.slice(0, 240) + ' | ' + (await text('.ox-auto')) + ' | ' + (await page.evaluate(() => localStorage.getItem('shortlist.saved'))).slice(0, 400));
  tick();
  check('it does not go before the check window', world.sentTo('ravi@globex.example').length === 0);
  await page.click('.ox-mail button:has-text("Cancel")');
  await page.waitForTimeout(800);
  check('cancelling deletes the waiting draft', !Array.from(world.drafts.values()).some((d) => d.to === 'ravi@globex.example'));
  world.set(Date.now() + 3 * 3600000);
  world.tick();
  check('nothing went out after cancelling', world.sentTo('ravi@globex.example').length === 0);
  world.set(Date.now());

  console.log('Job details, the tracker, prep and insights');
  await page.goto(BASE + '#/jobs');
  await page.waitForSelector('.jcard', { timeout: 10000 });
  await page.click('.jcard');
  await page.waitForSelector('.dh-reach', { timeout: 8000 });
  await page.waitForTimeout(600);
  check('a job shows who to contact', /Who to contact/.test(await text('.dh-reach')) && (await page.$$('.dh-reach a[href*="linkedin.com/search"]')).length >= 1);
  await page.goto(BASE + '#/tracker');
  await page.waitForSelector('.tcard', { timeout: 8000 });
  check('tracker cards show the reply', /Wants to talk/.test(await text('.view-tracker')));
  check('the tracker leads to Outreach', /Outreach/.test(await text('.view-tracker .apply-strip:has-text("Outreach")').catch(() => '')));
  await page.goto(BASE + '#/prep');
  await page.waitForSelector('.prep-qs', { timeout: 10000 });
  const qs = await text('.prep-qs');
  check('prep picks the interview and its likely questions', /Tell me about yourself/.test(qs) && /Why do you want to work at Acme Labs\?/.test(qs) && /Data Analyst/.test(await text('.prep-head')), qs.slice(0, 160));
  await page.click('.prep-q button:has-text("Practise")');
  await page.waitForSelector('.prep-practice textarea', { timeout: 5000 });
  await page.fill('.prep-practice textarea', 'At my last job our weekly report took two days by hand. My task was to make it faster. I wrote SQL queries and built a Tableau dashboard, and I trained the team. As a result reporting went from two days to 20 minutes and the team used it every week.');
  await page.click('.prep-practice button:has-text("Get feedback")');
  await page.waitForSelector('.prep-fb', { timeout: 5000 });
  check('practice gives a score and tips', /Strong answer|Good, with a few fixes|Worth another go/.test(await text('.prep-fb')));
  await page.click('button[data-act="close-sheet"]');
  await page.waitForTimeout(500);
  await page.waitForSelector('.prep-last', { timeout: 5000 }).catch(() => null);
  check('the score shows beside the question', (await page.$$('.prep-last')).length >= 1);
  await page.fill('.prep-interview input[aria-label="Interview date and time"]', '2027-01-06T11:00');
  await page.fill('.prep-interview input[aria-label="Who you meet"]', 'Asha Rao');
  await page.fill('.prep-interview input[aria-label="Their email"]', 'asha@acmelabs.example');
  await page.click('.prep-interview button:has-text("Save")');
  await page.waitForSelector('.prep-interview', { timeout: 8000 });
  const dl = page.waitForEvent('download', { timeout: 8000 });
  await page.click('.prep-interview button:has-text("Add to my calendar")');
  const file = await dl;
  const ics = fs.readFileSync(await file.path(), 'utf8');
  check('the interview goes in your calendar', /^BEGIN:VCALENDAR/.test(ics) && /DTSTART:20270106T053000Z/.test(ics) && /SUMMARY:Interview: Data Analyst at Acme Labs/.test(ics), ics.slice(0, 300));
  await page.click('.prep-thanks button:has-text("Schedule the thank-you")');
  await page.waitForTimeout(1200);
  const thanks = Array.from(world.drafts.values()).find((d) => d.to === 'asha@acmelabs.example');
  check('the thank-you waits until after the interview', !!thanks && /Thank you: Data Analyst interview/.test(thanks.subject) && world.ctx.items_().find((i) => i.to === 'asha@acmelabs.example').af >= Date.UTC(2027, 0, 6, 8, 30), thanks && thanks.subject);
  await page.goto(BASE + '#/insights');
  await page.waitForSelector('.ins-tiles', { timeout: 8000 });
  const ins = await text('.view-insights');
  check('insights count applications, interviews and replies', /Interviews/.test(ins) && /Replies/.test(ins) && /1\s*Replies/.test(ins.replace(/\s+/g, ' ')), ins.slice(0, 300));

  console.log('The handbook');
  {
    const tabs = await page.$$eval('.side-tab[data-tab]', (e) => e.map((x) => x.dataset.tab));
    check('the handbook is the last page in the side list', tabs[tabs.length - 1] === 'guide' && tabs.indexOf('settings') === tabs.length - 2, tabs);
    const label = await text('.side-tab[data-tab="guide"]');
    check('its name says what it is', /How to use Shortlist/.test(label), label);
    await page.goto(BASE + '#/guide');
    await page.waitForSelector('.gd-hero', { timeout: 8000 });
    const cards = await page.$$eval('.gd-card', (e) => e.map((x) => x.textContent || ''));
    check('the index lists every chapter, without Admin for a normal user', cards.length >= 18 && !cards.some((t) => /Admin/.test(t)), cards.length);
    await page.goto(BASE + '#/guide?c=jobs');
    await page.waitForSelector('.gd-frame img', { timeout: 8000 });
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.gd-frame img')).every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10000 });
    await page.waitForTimeout(500);
    const figs = await page.$$eval('.gd-fig', (f) => f.map((x) => [x.querySelectorAll('.gd-badge').length, x.querySelectorAll('.gd-legend li[data-n]').length]));
    check('pictures load with a numbered arrow for every note', figs.length >= 2 && figs.every(([a, b]) => a > 0 && a === b), figs);
    await page.hover('.gd-legend li[data-n="1"]');
    const lit = await page.$$eval('.gd-mk.on', (e) => e.length);
    check('pointing at a note lights up its part of the picture', lit >= 1, lit);
    await page.fill('input.gd-search', 'follow-up');
    await page.waitForTimeout(500);
    const hits = await page.$$eval('.gd-hit', (e) => e.length);
    check('searching the handbook finds places', hits > 0, hits);
    await page.click('.gd-hit');
    await page.waitForSelector('.gd-sec', { timeout: 8000 });
    check('a search result opens its chapter', /guide\?c=/.test(page.url()), page.url());
  }

  console.log('Phones, light and dark');
  for (const theme of ['light', 'dark']) {
    const p2 = await ctx.newPage();
    await p2.setViewportSize({ width: 375, height: 800 });
    await p2.emulateMedia({ colorScheme: theme });
    const bad = [];
    for (const route of ['outreach', 'prep', 'insights', 'tracker', 'guide']) {
      await p2.goto(BASE + '#/' + route);
      await p2.waitForSelector('.view-' + route, { timeout: 8000 });
      await p2.waitForTimeout(700);
      const ov = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (ov > 0) bad.push(route + ' +' + ov);
      if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, 'phone-' + route + '-' + theme + '.png'), fullPage: true });
    }
    await p2.goto(BASE + '#/guide?c=outreach');
    await p2.waitForSelector('.gd-frame img', { timeout: 8000 });
    await p2.waitForTimeout(900);
    const gov = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (gov > 0) bad.push('guide chapter +' + gov);
    const phoneShots = await p2.$$eval('.gd-frame img', (e) => e.every((i) => /-m\.webp/.test(i.getAttribute('src') || '')));
    check('the handbook shows phone pictures on a phone, ' + theme, phoneShots);
    const profileLit = await p2.$$eval('nav.nav .tab.on, nav.nav .tab[aria-current="page"]', (e) => e.map((x) => x.textContent || ''));
    check('on a phone the handbook sits under Profile, ' + theme, profileLit.some((t) => /Profile/.test(t)), profileLit);
    if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, 'phone-guide-' + theme + '.png') });
    await p2.goto(BASE + '#/studio?v=' + vid);
    await p2.waitForSelector('.kit-tabs', { timeout: 10000 });
    await p2.click('.kit-tabs button:has-text("Email")');
    await p2.waitForSelector('.st-email-card', { timeout: 10000 });
    await p2.click('.st-email-card button:has-text("Send from my Gmail")');
    await p2.waitForSelector('.compose-sheet .cx-who', { timeout: 10000 });
    await p2.waitForTimeout(400);
    const ov = await p2.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, ...Array.from(document.querySelectorAll('.compose-sheet .sheet-body > *')).map((e) => e.scrollWidth - e.clientWidth)));
    if (ov > 0) bad.push('compose +' + ov);
    if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, 'phone-compose-' + theme + '.png') });
    check('no sideways scrolling on a phone, ' + theme, !bad.length, bad);
    await p2.close();
  }
  check('no JavaScript errors', !errors.length, errors);
} catch (e) {
  check('the run finished', false, String(e && e.stack || e));
} finally {
  await browser.close();
  app.kill();
  mailer.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed' + (fails.length ? ': ' + fails.join('; ') : ''));
process.exit(fail ? 1 : 0);
