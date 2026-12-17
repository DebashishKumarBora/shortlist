// Builds a realistic Shortlist in a browser for the handbook's pictures: a CV, matches, a tracker with jobs at each
// stage, facts, a tailored kit, a connected mailer with a sent email and a reply, a practised interview question.
// Uses the sample data and the pretend Google account from the tests. Shared by scripts/guide-shots.mjs.
import { createWorld, serveWorld } from '../test/mailer/gas-world.mjs';

export async function startMailer() {
  const world = createWorld({ start: Date.now() });
  const { server, url } = await serveWorld(world);
  const open = () => {
    world.ctx.reset_();
    const c = world.ctx.cfg_();
    c.window = { start: 0, end: 24, days: [0, 1, 2, 3, 4, 5, 6] };
    c.gapMin = 3;
    c.lastSent = 0;
    world.ctx.saveCfg_(c);
  };
  return { world, server, url, open };
}

export async function buildState(page, BASE, mailer, shots = {}) {
  const snap = async (name) => shots[name] && (await shots[name](page));
  await page.goto(BASE + '#/home');
  await page.waitForSelector('.work-ask', { timeout: 15000 });
  await snap('first');
  await page.click('.work-ask .btn.primary');
  await page.waitForSelector('.welcome', { timeout: 8000 });
  await page.waitForTimeout(300);
  await snap('welcome');
  await page.click('.welcome button:has-text("Single-column CV")');
  await page.waitForSelector('.fy-hero', { timeout: 30000 });
  await page.waitForTimeout(800);
  // Save four picks and move them along the tracker.
  for (let i = 0; i < 4; i++) {
    const b = await page.$$('.feed-sec .jcard .icon-btn[aria-label="Save job"]');
    if (b[i]) await b[i].click();
    await page.waitForTimeout(150);
  }
  await page.goto(BASE + '#/tracker');
  await page.waitForSelector('.tcol.st-saved .tcard', { timeout: 8000 });
  const wide = (page.viewportSize()?.width || 0) >= 900;
  for (const st of ['applied', 'applied', 'interview']) {
    if (!wide) await page.click('.stage-tabs .chip:has-text("Saved")').catch(() => {});
    await page.selectOption('.tcol.st-saved .tcard .tc-move', st);
    await page.waitForTimeout(300);
  }
  // Facts and a job pasted from elsewhere, with an address in it.
  await page.goto(BASE + '#/studio');
  await page.click('button:has-text("Use my CV")');
  await page.waitForSelector('input[aria-label="Name"]', { timeout: 8000 });
  await page.goto(BASE + '#/studio?tab=tailor&paste=1');
  await page.waitForSelector('textarea[aria-label="Job description"]', { timeout: 8000 });
  await page.fill('input[aria-label="Job title"]', 'Data Analyst');
  await page.fill('input[aria-label="Company"]', 'Acme Labs');
  await page.fill('textarea[aria-label="Job description"]', 'Acme Labs is hiring a Data Analyst in Bengaluru. Requirements: 3+ years of SQL and Python, dashboards in Tableau or Power BI, A/B testing, and clear writing for product and marketing teams. To apply, send your CV to careers@acmelabs.example.');
  await page.click('button:has-text("Tailor my CV")');
  await page.waitForSelector('.kit-head', { timeout: 15000 });
  await page.waitForTimeout(500);
  // The mailer.
  await page.goto(BASE + '#/outreach');
  await page.waitForSelector('.ox-setup', { timeout: 8000 });
  await snap('setup');
  await page.fill('.ox-setup input[aria-label="Web app URL"]', mailer.url);
  await page.click('.ox-setup button:has-text("Connect")');
  await page.waitForSelector('.ox-tiles', { timeout: 10000 });
  mailer.open();
  const vid = await page.evaluate(() => JSON.parse(localStorage.getItem('shortlist.variants') || '[]')[0].id);
  await page.goto(BASE + '#/studio?v=' + vid);
  if (!wide) await page.click('.kit-tabs .seg:has-text("Email")');
  await page.waitForSelector('.st-email-card', { timeout: 10000 });
  await page.click('.st-email-card button:has-text("Send from my Gmail")');
  await page.waitForSelector('.compose-sheet .cx-who.on', { timeout: 10000 });
  await page.waitForTimeout(500);
  await snap('compose');
  await page.click('.compose-sheet .cx-actions .btn.primary');
  await page.waitForFunction(() => !document.querySelector('.compose-sheet'), null, { timeout: 10000 });
  mailer.world.set(Date.now());
  mailer.world.tick();
  const sent = mailer.world.sentTo('careers@acmelabs.example');
  mailer.world.advance(60000);
  mailer.world.receive(sent[0].threadId, { from: 'Asha Rao <careers@acmelabs.example>', body: 'Hi Priya,\n\nThanks for applying. Could we set up a call this week? What times work for you?\n\nAsha' });
  mailer.world.tick();
  await page.goto(BASE + '#/outreach');
  await page.waitForSelector('.ox-tiles', { timeout: 8000 });
  await page.click('.page-head button:has-text("Check now")');
  await page.waitForTimeout(1500);
  // Interview details and one practised question.
  await page.goto(BASE + '#/prep');
  await page.waitForSelector('.prep-qs', { timeout: 10000 });
  await page.fill('.prep-interview input[aria-label="Interview date and time"]', localInput(Date.now() + 3 * 86400000));
  await page.fill('.prep-interview input[aria-label="Who you meet"]', 'Asha Rao');
  await page.fill('.prep-interview input[aria-label="Their email"]', 'asha@acmelabs.example');
  await page.click('.prep-interview button:has-text("Save")');
  await page.waitForTimeout(800);
  await page.click('.prep-q button:has-text("Practise")');
  await page.waitForSelector('.prep-practice textarea', { timeout: 5000 });
  await page.fill('.prep-practice textarea', 'At my last job our weekly report took two days by hand. My task was to make it faster. I wrote SQL queries and built a Tableau dashboard, and I trained the team to use it. As a result reporting went from two days to 20 minutes and the sales team used it in every weekly review.');
  await page.click('.prep-practice button:has-text("Get feedback")');
  await page.waitForSelector('.prep-fb', { timeout: 5000 });
  await snap('practice');
  await page.click('button[data-act="close-sheet"]');
  await page.waitForTimeout(500);
  return { vid };
}

function localInput(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T11:00';
}
