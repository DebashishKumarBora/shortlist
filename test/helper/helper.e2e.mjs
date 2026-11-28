// The Shortlist helper end to end, with the real extension loaded in Chromium. Stand-in application pages behave
// like Greenhouse, Lever, Ashby, Workable, Workday, an embedded form and a plain company form: values reach them
// only through the events their frameworks listen to. Each test sends a kit the way Shortlist does, checks what
// the page received, answers what is left like a person would, presses Submit, and checks that the helper saw
// the confirmation, saved proof and told Shortlist, including answers it learned.
import { createRequire } from 'node:module';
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

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, 'fixtures');
const EXT = path.resolve(here, '../../extension');
const PORT = Number(process.env.HELPER_PORT || 4190);
const SHOTS = process.env.HELPER_SHOTS || '';
const ONLY = (process.env.HELPER_ONLY || '').split(',').filter(Boolean);

const ROUTES = {
  '/fixtures/kit.js': 'kit.js',
  '/shortlist/': 'shortlist.html',
  '/gh/acme/jobs/123': 'greenhouse.html',
  '/lever/acme/abc/apply': 'lever.html',
  '/lever/acme/abc/thanks': 'lever-thanks.html',
  '/ashby/acme/abc/application': 'ashby.html',
  '/workable/acme/j/ABC123/apply/': 'workable.html',
  '/workday/acme/job/123/apply': 'workday.html',
  '/generic/apply': 'generic.html',
  '/generic/thanks': 'generic-thanks.html',
  '/careers/contoso/42': 'embed.html',
  '/embed/form': 'embed-form.html',
  '/embed/confirmation': 'embed-thanks.html',
};

const server = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  const file = ROUTES[p];
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(fs.readFileSync(path.join(FIX, file)));
});
await new Promise((r) => server.listen(PORT, r));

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

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n').toString('base64');
const PROFILE = {
  firstName: 'Asha', lastName: 'Verma', fullName: 'Asha Verma', email: 'asha.verma@example.com', phone: '+91 98765 43210',
  city: 'Bengaluru', country: 'India', linkedin: 'https://www.linkedin.com/in/ashaverma', github: 'https://github.com/ashav', portfolio: 'https://asha.example.dev',
  currentTitle: 'Senior Data Analyst', currentCompany: 'Northwind', years: '6', school: 'Example Institute of Technology', degree: 'B.Tech in Computer Science',
};
const normQ = (s) => String(s || '').toLowerCase().replace(/[*:?()]/g, ' ').replace(/\s+/g, ' ').trim();
const ANSWERS = {
  workAuth: 'yes', sponsorship: 'no', relocate: 'yes', noticePeriod: '30 days', currentSalary: '18 LPA', expectedSalary: '24 LPA', heardFrom: 'Company website', startDate: '',
  custom: [{ q: normQ("What's your favorite data project?"), label: "What's your favorite data project?", a: 'A churn model that saved a support team two days a week', at: Date.now() }],
};
const LETTER = 'Dear Hiring Team,\n\nI would like to apply for the Data Analyst role at Acme Labs. In six years of analytics work I have built reporting that teams use every day.\n\nKind regards,\nAsha Verma';

let n = 0;
function packet(url, over) {
  n++;
  return Object.assign({
    v: 1,
    id: 'a' + n + Math.random().toString(36).slice(2, 8),
    job: { id: 'job-' + n, kitId: 'kit-' + n, title: 'Data Analyst', company: 'Acme Labs', url, applyUrl: url, location: 'Bengaluru, India' },
    where: ['India'],
    profile: PROFILE,
    answers: ANSWERS,
    letter: LETTER,
    files: { cv: { name: 'Asha_Verma_CV_Acme_Labs.pdf', type: 'application/pdf', b64: PDF }, letter: { name: 'Asha_Verma_Cover_Letter_Acme_Labs.pdf', type: 'application/pdf', b64: PDF } },
  }, over || {});
}

const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shortlist-helper-'));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 900 },
  args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT, '--host-resolver-rules=MAP *.test 127.0.0.1', '--no-proxy-server'],
});
const errors = [];
let sw = ctx.serviceWorkers()[0];
if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const extId = new URL(sw.url()).host;

const shortlist = await ctx.newPage();
await shortlist.goto('http://localhost:' + PORT + '/shortlist/');
await shortlist.waitForFunction(() => window.HELLO, null, { timeout: 8000 }).catch(() => null);

async function applyTo(url, over) {
  const p = packet(url, over);
  const opened = ctx.waitForEvent('page', { timeout: 15000 });
  const reply = await shortlist.evaluate((pk) => window.ask({ type: 'apply', packet: pk }), p);
  const tab = await opened;
  tab.on('pageerror', (e) => errors.push(url + ': ' + e.message));
  await tab.waitForLoadState('domcontentloaded');
  return { tab, p, reply };
}

async function panelText(tab) {
  return tab.evaluate(() => {
    const host = document.querySelector('shortlist-helper');
    const box = host && host.shadowRoot && host.shadowRoot.querySelector('.p');
    return box && host.style.display !== 'none' ? box.innerText : '';
  });
}

async function pushFor(id, ms) {
  await shortlist.waitForFunction((x) => window.PUSHES.some((p) => p.result && p.result.id === x), id, { timeout: ms || 15000 }).catch(() => null);
  return shortlist.evaluate((x) => (window.PUSHES.find((p) => p.result && p.result.id === x) || {}).result || null, id);
}

async function settle(tab, fn, arg, ms) {
  await tab.waitForFunction(fn, arg, { timeout: ms || 20000 }).catch(() => null);
  await tab.waitForTimeout(700);
}

async function shot(tab, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await tab.screenshot({ path: path.join(SHOTS, name + '.png') });
}

const want = (name) => !ONLY.length || ONLY.includes(name);

console.log('Shortlist helper, extension ' + extId);
check('bridge says hello with a version', !!(await shortlist.evaluate(() => window.HELLO && window.HELLO.version)));
const ping = await shortlist.evaluate(() => window.ask({ type: 'ping' }));
check('ping answers with the version', ping && ping.version === '1.0.0', ping);
const bad = await shortlist.evaluate(() => window.ask({ type: 'apply', packet: { v: 1, id: 'x', job: { url: 'javascript:alert(1)' } } }));
check('a kit without a web address is refused', bad && bad.ok === false, bad);

// ---------- Greenhouse ----------
if (want('greenhouse')) {
  console.log('\nGreenhouse');
  const { tab, p, reply } = await applyTo('http://boards.acme.test:' + PORT + '/gh/acme/jobs/123');
  check('Shortlist hears the job opened', reply && reply.ok, reply);
  await settle(tab, () => window.STATE.q4 !== undefined && window.STATE.resume && window.STATE.location);
  const st = await tab.evaluate(() => window.STATE);
  check('first name', st.first_name === 'Asha', st.first_name);
  check('last name', st.last_name === 'Verma', st.last_name);
  check('preferred first name', st.preferred_name === 'Asha', st.preferred_name);
  check('email', st.email === PROFILE.email, st.email);
  check('phone', st.phone === PROFILE.phone, st.phone);
  check('country from the dropdown', st.country === 'India', st.country);
  check('city picked from the list the site shows', st.location === 'Bengaluru, Karnataka, India', st.location);
  check('tailored CV attached', st.resume && st.resume.name === p.files.cv.name && st.resume.size > 50, st.resume);
  check('cover letter attached', st.cover_letter && st.cover_letter.name === p.files.letter.name, st.cover_letter);
  check('LinkedIn', st.q_linkedin === PROFILE.linkedin, st.q_linkedin);
  check('website', st.q_web === PROFILE.portfolio, st.q_web);
  check('work rights in India: yes', st.q3 === 'Yes', st.q3);
  check('sponsorship: no', st.q4 === 'No', st.q4);
  check('work rights in the US left for you', st.q4b === undefined, st.q4b);
  check('notice period', st.q5 === '30 days', st.q5);
  check('expected pay', st.q6 === '24 LPA', st.q6);
  check('how you heard', st.q7 === 'Company website', st.q7);
  check('unknown question left for you', st.q8 === undefined, st.q8);
  check('years with one skill left for you', st.q9 === undefined, st.q9);
  check('gender, ethnicity, veteran and disability untouched', ['gender', 'hispanic', 'veteran', 'disability'].every((k) => st[k] === undefined));
  check('consent box untouched', st.consent === undefined);
  check('site search bar untouched', st.search_q === undefined && st.search_location === undefined);
  const panel = await panelText(tab);
  check('panel counts what it filled and what is yours', /\d+ filled/.test(panel) && /for you/.test(panel), panel.slice(0, 240));
  check('panel names the questions about you', /questions about you/.test(panel), panel.slice(-400));
  check('panel never claims to submit', /never submits/.test(panel));
  await shot(tab, 'helper-greenhouse');
  await tab.fill('#q8', 'I want to build the data platform at Acme Labs.');
  await tab.fill('#q9', '5');
  await tab.fill('#q10', 'K1234567');
  await tab.fill('#q11', '2024001234');
  await tab.check('#consent');
  await tab.waitForTimeout(400);
  const before = await tab.evaluate(() => window.MISSING || null);
  await tab.click('button[type="submit"]');
  const r = await pushFor(p.id);
  check('form accepted every answer', (await tab.evaluate(() => window.MISSING || [])).length === 0, await tab.evaluate(() => window.MISSING));
  check('Shortlist hears the confirmation', !!r, before);
  if (r) {
    check('proof quotes the site', /Thank you for applying/.test(r.text), r.text);
    check('proof keeps the kit and job', r.kitId === p.job.kitId && r.jobId === p.job.id && r.company === 'Acme Labs');
    check('screenshot saved', r.shot === true);
    check('learned your answer to a new question', r.learned.some((l) => /why do you want to work at acme labs/.test(l.q) && /data platform/.test(l.a)), r.learned);
    check('learned the SQL years answer', r.learned.some((l) => /sql/.test(l.q) && l.a === '5'), r.learned);
    check('never learns private answers', !r.learned.some((l) => /gender|veteran|disab|hispanic/.test(l.q)));
    check('never learns a passport number', !r.learned.some((l) => /passport/.test(l.q) || /K1234567/.test(l.a)), r.learned);
    check('never learns anything that looks like an ID number', !r.learned.some((l) => /2024001234/.test(l.a)), r.learned);
  }
  await tab.waitForTimeout(500);
  check('panel shows the application was sent', /Application sent/.test(await panelText(tab)), await panelText(tab));
  await shot(tab, 'helper-greenhouse-sent');
  const pending = await shortlist.evaluate(() => window.ask({ type: 'results' }));
  check('result waits for Shortlist until acknowledged', pending && pending.results.some((x) => x.id === p.id));
  await shortlist.evaluate((id) => window.ask({ type: 'ack', ids: [id] }), p.id);
  const after = await shortlist.evaluate(() => window.ask({ type: 'results' }));
  check('acknowledged result is cleared', after && !after.results.some((x) => x.id === p.id));
  const proofs = await sw.evaluate(async () => (await chrome.storage.local.get('proofs')).proofs || []);
  check('proof kept in the helper with a screenshot', proofs.some((x) => x.id === p.id && /^data:image\/jpeg/.test(x.shot)));
  await tab.close();
}

// ---------- Lever ----------
if (want('lever')) {
  console.log('\nLever');
  const { tab, p } = await applyTo('http://jobs.acme.test:' + PORT + '/lever/acme/abc/apply');
  await settle(tab, () => window.STATE.resume && window.STATE.relocate);
  const st = await tab.evaluate(() => window.STATE);
  check('full name', st.name === 'Asha Verma', st.name);
  check('email', st.email === PROFILE.email);
  check('phone', st.phone === PROFILE.phone);
  check('current location', st.location === 'Bengaluru, India', st.location);
  check('current company', st.org === 'Northwind', st.org);
  check('LinkedIn, GitHub and portfolio', st['urls[LinkedIn]'] === PROFILE.linkedin && st['urls[GitHub]'] === PROFILE.github && st['urls[Portfolio]'] === PROFILE.portfolio);
  check('other website left empty', st['urls[Other]'] === undefined, st['urls[Other]']);
  check('CV attached', st.resume && st.resume.name === p.files.cv.name);
  check('relocation: yes', st.relocate === 'Yes', st.relocate);
  check('notice period from the list', st['cards[abc][field2]'] === '30 days', st['cards[abc][field2]']);
  check('equal opportunity questions untouched', ['eeo[gender]', 'eeo[race]', 'eeo[veteran]'].every((k) => st[k] === undefined));
  check('additional information not filled without asking', st.comments === undefined);
  const btn = tab.locator('shortlist-helper').locator('button', { hasText: 'Add letter' });
  check('panel offers to add the cover letter', (await btn.count()) === 1, await panelText(tab));
  if (await btn.count()) await btn.click();
  await tab.waitForTimeout(300);
  check('cover letter added when asked', (await tab.evaluate(() => window.STATE.comments)) === LETTER);
  await shot(tab, 'helper-lever');
  await tab.check('input[name="consent[store]"]');
  await tab.click('button[type="submit"]');
  await tab.waitForURL(/thanks/, { timeout: 10000 }).catch(() => null);
  const r = await pushFor(p.id);
  check('confirmation seen on the next page', !!r && /Application submitted|Thank you for applying/.test(r.text), r && r.text);
  await tab.close();
}

// ---------- Ashby ----------
if (want('ashby')) {
  console.log('\nAshby');
  const { tab, p } = await applyTo('http://jobs.ashby.test:' + PORT + '/ashby/acme/abc/application');
  await settle(tab, () => window.STATE.spons && window.STATE.location && window.STATE.resume);
  const st = await tab.evaluate(() => window.STATE);
  check('name', st._systemfield_name === 'Asha Verma', st._systemfield_name);
  check('email', st._systemfield_email === PROFILE.email);
  check('phone', st.phone === PROFILE.phone);
  check('CV in the drop zone', st.resume && st.resume.name === p.files.cv.name);
  check('LinkedIn', st.li === PROFILE.linkedin);
  check('location picked from suggestions', st.location === 'Bengaluru, Karnataka, India', st.location);
  check('yes button for work rights', st.auth === 'Yes', st.auth);
  check('no button for sponsorship', st.spons === 'No', st.spons);
  check('notice period', st.notice === '30 days');
  check('salary expectations', st.salary === '24 LPA');
  check('answer you gave on an earlier form', st.fav === ANSWERS.custom[0].a, st.fav);
  check('required question you have not answered left for you', st.proud === undefined);
  check('gender question untouched', st.gender === undefined);
  await shot(tab, 'helper-ashby');
  await tab.fill('#proud', 'Rebuilt our reporting so it loads in seconds.');
  await tab.click('button[type="submit"]');
  const r = await pushFor(p.id);
  check('in-page confirmation seen', !!r && /Application submitted|Thanks for applying/.test(r.text), r && r.text);
  if (r) check('learned the new answer', r.learned.some((l) => /project you are proud of/.test(l.q)), r.learned);
  await tab.close();
}

// ---------- Workable ----------
if (want('workable')) {
  console.log('\nWorkable');
  const { tab, p } = await applyTo('http://apply.workable.test:' + PORT + '/workable/acme/j/ABC123/apply/');
  await settle(tab, () => window.STATE.QA_3 && window.STATE.resume && window.STATE.QA_1);
  const st = await tab.evaluate(() => window.STATE);
  check('first and last name', st.firstname === 'Asha' && st.lastname === 'Verma');
  check('headline is your current title', st.headline === PROFILE.currentTitle, st.headline);
  check('address', st.address === 'Bengaluru, India', st.address);
  check('CV attached', st.resume && st.resume.name === p.files.cv.name);
  check('cover letter typed in', st.cover_letter === LETTER);
  check('right to work radio: yes', st.QA_1 === 'true', st.QA_1);
  check('notice from the list', st.QA_2 === '30 days', st.QA_2);
  check('years as a range', st.QA_3 === '5-10 years', st.QA_3);
  check('education level', st.QA_4 === "Bachelor's degree", st.QA_4);
  check('hidden trap field left empty', st.website_hp === undefined, st.website_hp);
  await tab.click('button[type="submit"]');
  const r = await pushFor(p.id);
  check('confirmation seen', !!r && /Application submitted|Thanks for applying/.test(r.text), r && r.text);
  await tab.close();
}

// ---------- Workday ----------
if (want('workday')) {
  console.log('\nWorkday');
  const { tab, p } = await applyTo('http://acme.wd3.test:' + PORT + '/workday/acme/job/123/apply');
  await tab.waitForTimeout(1500);
  check('before the form: panel says to open it', /Open the application form/.test(await panelText(tab)), await panelText(tab));
  await tab.click('[data-automation-id="applyManually"]');
  await tab.waitForTimeout(1500);
  check('sign in page: panel says passwords are yours', /Sign in or create your account/.test(await panelText(tab)), await panelText(tab));
  check('sign in page: nothing filled', (await tab.evaluate(() => document.getElementById('signin-email').value)) === '');
  await tab.fill('#signin-email', PROFILE.email);
  await tab.fill('#signin-password', 'a-password-the-helper-never-sees');
  await tab.click('[data-automation-id="signInSubmitButton"]');
  await settle(tab, () => window.STATE.phoneCode && window.STATE['phone-number'] && window.STATE.source);
  let st = await tab.evaluate(() => window.STATE);
  check('how you heard, from a listbox', st.source === 'Company Website', st.source);
  check('country listbox', st.country === 'India', st.country);
  check('names', st.legalNameSection_firstName === 'Asha' && st.legalNameSection_lastName === 'Verma');
  check('city', st.addressSection_city === 'Bengaluru');
  check('email', st.email === PROFILE.email);
  check('phone code from your number', st.phoneCode === 'India (+91)', st.phoneCode);
  check('phone number without the code', st['phone-number'] === '98765 43210', st['phone-number']);
  check('phone type left for you', st.deviceType === undefined);
  check('previous employee question left for you', st.previousWorker === undefined);
  const panel = await panelText(tab);
  check('panel lists what is yours on this step', /Phone Device Type/.test(panel) && /previously worked/.test(panel), panel.slice(0, 500));
  await shot(tab, 'helper-workday');
  await tab.click('#phone-device-type');
  await tab.click('.popup [role="option"]:has-text("Mobile")');
  await tab.check('input[name="previousWorker"][value="No"]');
  await tab.click('[data-automation-id="bottom-navigation-next-button"]');
  await settle(tab, () => window.STATE.resume && window.STATE.linkedin);
  st = await tab.evaluate(() => window.STATE);
  check('next step: CV attached', st.resume && st.resume.name === p.files.cv.name, st.resume);
  check('next step: LinkedIn', st.linkedin === PROFILE.linkedin);
  await tab.click('[data-automation-id="bottom-navigation-next-button"]');
  await settle(tab, () => window.STATE.qa1 && window.STATE.qa2 && window.STATE.qa3);
  st = await tab.evaluate(() => window.STATE);
  check('questions: work rights where the job is (India)', st.qa1 === 'Yes', st.qa1);
  check('questions: sponsorship', st.qa2 === 'No', st.qa2);
  check('questions: salary', st.qa3 === '24 LPA', st.qa3);
  await tab.click('[data-automation-id="bottom-navigation-next-button"]');
  await tab.waitForTimeout(1800);
  st = await tab.evaluate(() => window.STATE);
  check('voluntary disclosures untouched', st.gender === undefined && st.ethnicity === undefined && st.veteran === undefined);
  check('terms box untouched', st.terms === undefined);
  await tab.check('#terms');
  await tab.click('[data-automation-id="bottom-navigation-next-button"]');
  await tab.waitForTimeout(500);
  check('review step reached', (await tab.evaluate(() => window.STEP)) === 'review', await tab.evaluate(() => window.STEP));
  await tab.click('main [data-automation-id="bottom-navigation-next-button"]');
  const r = await pushFor(p.id);
  check('confirmation seen after the last step', !!r && /Application Submitted|Thank you for applying/i.test(r.text), r && r.text);
  await tab.close();
}

// ---------- Fill this page, on any form ----------
if (want('generic')) {
  console.log('\nFill this page');
  const shared = await shortlist.evaluate((x) => window.ask({ type: 'profile', profile: x.profile, answers: x.answers, where: ['India'] }), { profile: PROFILE, answers: ANSWERS });
  check('Shortlist shares your details', shared && shared.ok, shared);
  const tab = await ctx.newPage();
  tab.on('pageerror', (e) => errors.push('generic: ' + e.message));
  const url = 'http://careers.northwind.test:' + PORT + '/generic/apply';
  await tab.goto(url);
  await tab.waitForTimeout(800);
  check('nothing runs on a page you did not ask for', (await tab.evaluate(() => !!document.querySelector('shortlist-helper'))) === false);
  const res = await sw.evaluate(async (u) => {
    const tabs = await chrome.tabs.query({});
    const t = tabs.find((x) => x.url === u);
    return fillHere({ tabId: t.id });
  }, url);
  check('Fill this page starts', res && res.ok, res);
  await settle(tab, () => window.STATE.applicant_name && window.STATE.ectc);
  const st = await tab.evaluate(() => window.STATE);
  check('name from the paragraph above the box', st.applicant_name === 'Asha Verma', st.applicant_name);
  check('email', st.contact === PROFILE.email);
  check('mobile', st.mob === PROFILE.phone);
  check('city', st.town === 'Bengaluru', st.town);
  check('total experience in years', st.exp === '6', st.exp);
  check('current and expected pay', st.cctc === '18 LPA' && st.ectc === '24 LPA', [st.cctc, st.ectc]);
  check('no CV without a kit', st.cv === undefined);
  check('trap field left empty', st.hp_field === undefined);
  check('header search left empty', st.keywords === undefined && st.where === undefined);
  const panel = await panelText(tab);
  check('panel says it used your Shortlist details', /your Shortlist details/.test(panel), panel.slice(0, 200));
  check('panel asks you to attach your CV', /Attach your CV yourself/.test(panel), panel);
  const pushes = await shortlist.evaluate(() => window.PUSHES.length);
  await tab.fill('input[name="applicant_name"]', '');
  await tab.click('button[type="submit"]');
  await tab.waitForTimeout(2600);
  check('a form that thanks you for your interest is not a confirmation', (await shortlist.evaluate(() => window.PUSHES.length)) === pushes);
  await tab.fill('input[name="applicant_name"]', 'Asha Verma');
  await tab.click('button[type="submit"]');
  await tab.waitForURL(/thanks/, { timeout: 10000 }).catch(() => null);
  await shortlist.waitForFunction((n0) => window.PUSHES.length > n0, pushes, { timeout: 15000 }).catch(() => null);
  const last = await shortlist.evaluate(() => (window.PUSHES[window.PUSHES.length - 1] || {}).result || null);
  check('confirmation seen for a form you filled from the toolbar', !!last && /Thank you for your application/.test(last.text), last);
  if (last) check('job named cleanly from the page', last.title === 'Data Analyst' && last.company === 'Northwind', [last.title, last.company]);
  await tab.close();
}

// ---------- An embedded form, and a link that opens the form in a new tab ----------
if (want('embed')) {
  console.log('\nEmbedded form');
  const { tab, p } = await applyTo('http://careers.acme.test:' + PORT + '/careers/contoso/42');
  const frameOf = () => tab.frames().find((f) => f.url().includes('/embed/form'));
  await tab.waitForTimeout(800);
  const frame = frameOf();
  check('form frame found', !!frame);
  if (frame) {
    await frame.waitForFunction(() => window.STATE.first_name && window.STATE.resume, null, { timeout: 20000 }).catch(() => null);
    await tab.waitForTimeout(800);
    const st = await frame.evaluate(() => window.STATE);
    check('frame: names and email', st.first_name === 'Asha' && st.last_name === 'Verma' && st.email === PROFILE.email, st);
    check('frame: CV attached', st.resume && st.resume.name === p.files.cv.name);
    check('frame: LinkedIn', st.job_application_answers_attributes_0_text_value === PROFILE.linkedin);
    check('frame: relocation yes', st.job_application_answers_attributes_1_boolean_value === 'Yes', st.job_application_answers_attributes_1_boolean_value);
    check('frame: gender untouched', st.job_application_gender === undefined);
    const panel = await panelText(tab);
    check('top page panel counts the form inside the frame', /\d+ filled/.test(panel), panel.slice(0, 200));
    await shot(tab, 'helper-embed');
    await frame.click('#submit_app');
    const r = await pushFor(p.id, 20000);
    check('confirmation inside the frame seen', !!r && /Thank you for applying to Contoso/.test(r.text), r && r.text);
    await tab.waitForTimeout(600);
    check('top page panel shows it was sent', /Application sent/.test(await panelText(tab)), await panelText(tab));
  }
  await tab.close();

  console.log('\nForm opened in a new tab');
  const second = await applyTo('http://careers.acme.test:' + PORT + '/careers/contoso/42');
  await second.tab.waitForTimeout(600);
  const opened = ctx.waitForEvent('page', { timeout: 10000 });
  await second.tab.click('#newtab');
  const child = await opened;
  await child.waitForLoadState('domcontentloaded');
  await child.waitForFunction(() => window.STATE && window.STATE.first_name, null, { timeout: 15000 }).catch(() => null);
  check('a new tab opened from the job takes the kit along', (await child.evaluate(() => window.STATE.first_name)) === 'Asha');
  await child.close();
  await second.tab.close();
}

// ---------- The helper's own pages ----------
if (want('pages')) {
  console.log('\nPopup and proof page');
  const pop = await ctx.newPage();
  pop.on('pageerror', (e) => errors.push('popup: ' + e.message));
  await pop.goto('chrome-extension://' + extId + '/popup.html');
  await pop.waitForTimeout(600);
  const t = await pop.evaluate(() => document.body.innerText);
  check('popup shows the connection', /Connected to Shortlist|Open Shortlist and sign in/.test(t), t.slice(0, 200));
  check('popup lists confirmed applications', ONLY.length > 0 || /Confirmed applications/.test(t), t.slice(0, 400));
  await pop.setViewportSize({ width: 340, height: 560 });
  await shot(pop, 'helper-popup');
  await pop.goto('chrome-extension://' + extId + '/proof.html');
  await pop.waitForTimeout(600);
  const tp = await pop.evaluate(() => ({ text: document.body.innerText, imgs: document.querySelectorAll('img[src^="data:image"]').length }));
  check('proof page lists applications with screenshots', ONLY.length > 0 || (/confirmed application/.test(tp.text) && tp.imgs > 0), tp.text.slice(0, 200));
  await pop.setViewportSize({ width: 1000, height: 800 });
  await shot(pop, 'helper-proof');
  await pop.close();
}

check('no page errors', errors.length === 0, errors);
await ctx.close();
server.close();
fs.rmSync(userDir, { recursive: true, force: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed' + (fails.length ? ': ' + fails.join('; ') : ''));
process.exit(fail ? 1 : 0);
