// Outreach, interview prep and insights: the pure parts the app and the mailer share. Finding addresses, writing
// truthful emails, timing, reading replies, the do-not-contact list, likely questions, practice feedback and stats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readCv } from '../src/ats/read.ts';
import { analyze } from '../src/ats/report.ts';
import { factsFromCv, type Facts } from '../src/studio/facts.ts';
import { buildKit } from '../src/studio/kit.ts';
import { checkText } from '../src/studio/truth.ts';
import { emailsIn, guesses, siteDomain, personas, mergeContacts, bestContact, isRoleAddress, usable, normEmail, unmask, nameFromAddress } from '../src/outreach/contacts.ts';
import { firstEmail, followUps, thankYou, linkedInNote, kindFor, WRONG_INBOX } from '../src/outreach/compose.ts';
import { nextSlot, addWorkingDays, localTime, tzFor, atLocal, DEFAULT_WINDOW } from '../src/outreach/schedule.ts';
import { readReply, newText, bouncedAddress, stopsSequence } from '../src/outreach/replies.ts';
import { normEntry, listed, fingerprint, fingerprintsFor } from '../src/outreach/dnc.ts';
import { questionsFor, questionsToAsk, themesFor, suggestStories, storiesFor, bank } from '../src/prep/questions.ts';
import { feedback } from '../src/prep/feedback.ts';
import { insights, type JobFact, type MailFact } from '../src/insights/stats.ts';
import { careersIn, contactsPass, contactsFile } from '../src/crawler/contacts.ts';
import { createHttp } from '../src/sources/http.ts';

const NOW = new Date('2026-12-14');
let cached: Facts | null = null;
async function priya(): Promise<Facts> {
  if (cached) return cached;
  const file = 'priya-txt.txt';
  const report = analyze(await readCv(new Uint8Array(fs.readFileSync(path.resolve(import.meta.dirname, 'cvs', file))), file, pdfjs), NOW);
  return (cached = factsFromCv(report.profile, file));
}

const JOB = {
  title: 'Senior Data Analyst',
  company: 'Acme Pay Pvt Ltd',
  text: 'Join our growth analytics team.\nRequirements\n- 3+ years of experience in data analytics\n- SQL, Python, Tableau or Power BI\n- A/B testing and stakeholder management\nTo apply, send your CV to careers@acmepay.in. Questions? Reach out to our recruiter at asha.rao@acmepay.in',
};

test('contacts: finds the addresses in a posting, "apply here" first, and skips the ones nobody reads', () => {
  const text = JOB.text + '\nPlease do not reply to noreply@acmepay.in. Our ATS is jobs@greenhouse.io. Data protection: privacy@acmepay.in. hr [at] acmepay [dot] in handles visas.';
  const found = emailsIn(text);
  assert.deepEqual(found.map((c) => c.email), ['careers@acmepay.in', 'asha.rao@acmepay.in', 'hr@acmepay.in']);
  assert.equal(found[0].apply, true);
  assert.equal(found[0].role, 'careers');
  assert.equal(found[1].role, 'recruiter');
  assert.equal(found[1].apply, false, '"send your CV" belongs to the sentence before');
  assert.match(found[0].from || '', /send your CV/);
  // The same address twice, and many addresses, never loop forever.
  const many = Array.from({ length: 200 }, (_, i) => 'contact person' + i + '@firm' + (i % 7) + '.com').join(' and ') + ' careers@acmepay.in careers@acmepay.in';
  assert.ok(emailsIn(many).length > 100);
  assert.equal(unmask('hr(at)acme(dot)com'), 'hr@acme.com');
  assert.equal(usable('john@example.com'), false);
  assert.equal(usable('talent@acme.io'), true);
  assert.equal(isRoleAddress('recruitment.india@acme.io'), true);
  assert.equal(isRoleAddress('priya@acme.io'), false);
  assert.equal(normEmail(' Mailto:HR@Acme.IO?subject=x '), 'hr@acme.io');
  assert.equal(normEmail('logo@2x.png'), '');
  assert.deepEqual(['ravi@globex.io', 'asha.rao@acme.io', 'careers@acme.io', 'info@acme.io', 'rk@acme.io', 'john123@acme.io', 'hr.team@acme.io'].map(nameFromAddress), ['Ravi', 'Asha', '', '', '', '', '']);
});

test('contacts: guesses from a name are marked as guesses and never chosen by default', () => {
  const g = guesses('Dr. Asha Rao-Menon', 'https://www.acmepay.in/careers');
  assert.equal(g[0].email, 'asha.raomenon@acmepay.in');
  assert.ok(g.every((c) => c.guess && c.src === 'guess'));
  assert.equal(siteDomain('https://boards.greenhouse.io/acme'), '');
  assert.equal(siteDomain('www2.Acme.co.uk/about'), 'acme.co.uk');
  const list = mergeContacts(g, [{ email: 'Careers@acmepay.in', role: 'careers', src: 'site' }], [{ email: 'asha.raomenon@acmepay.in', role: 'recruiter', src: 'you', name: 'Asha' }]);
  assert.equal(list.find((c) => c.email === 'asha.raomenon@acmepay.in')?.guess, false, 'a guess you confirm is yours');
  assert.equal(bestContact(g), null);
  assert.equal(bestContact(list)?.email, 'asha.raomenon@acmepay.in');
  const people = personas({ title: 'Senior Data Analyst (Hybrid)', company: 'Acme Pay Pvt Ltd', family: 'data' });
  assert.deepEqual(people.map((p) => p.role), ['recruiter', 'hiring', 'peer']);
  assert.ok(people.every((p) => p.linkedin.startsWith('https://www.linkedin.com/search/results/people/?keywords=')));
  assert.match(decodeURIComponent(people[1].linkedin), /Analytics Manager Acme Pay$/);
});

test('compose: truthful emails from your facts, with a way to say "wrong inbox", and polite follow-ups', async () => {
  const f = await priya();
  const kit = buildKit(f, { job: JOB, opts: {}, tone: 'warm' });
  const ctx = { jobTitle: JOB.title, company: JOB.company, allowJobTitle: true };
  for (const kind of ['apply-by-email', 'after-apply', 'hiring', 'referral'] as const) {
    const d = firstEmail(f, kit.t, kind, { name: 'Asha Rao', role: kind === 'hiring' ? 'hiring' : 'recruiter' });
    assert.ok(d.body.startsWith('Hi Asha,'), kind);
    assert.ok(d.body.includes(WRONG_INBOX), kind);
    assert.ok(d.body.includes('Priya Sharma'), kind);
    assert.doesNotMatch(d.body + d.subject, /\u2014|`|\{|undefined|null/, kind);
    assert.ok(checkText(d.body, f, ctx).ok, kind + ': ' + JSON.stringify(checkText(d.body, f, ctx).issues.slice(0, 2)));
    assert.ok(d.body.length < 1400, kind + ' is short');
  }
  assert.equal(firstEmail(f, kit.t, 'apply-by-email', { role: 'careers' }).subject, 'Application for Senior Data Analyst: Priya Sharma');
  assert.ok(firstEmail(f, kit.t, 'after-apply', { role: 'careers' }).body.startsWith('Hello Acme Pay hiring team,'));
  const [one, two] = followUps(f, kit.t, { name: 'asha', role: 'recruiter' });
  assert.ok(one.body.startsWith('Hi Asha,'));
  assert.match(two.body, /no need to reply/);
  for (const x of [one, two]) assert.ok(checkText(x.body, f, ctx).ok);
  const ty = thankYou(f, { title: 'Senior Data Analyst', company: 'Acme Pay' }, { name: 'Ravi' }, 'The new pricing dashboard.');
  assert.match(ty.body, /our conversation about the new pricing dashboard\./);
  assert.ok(linkedInNote(f, kit.t, 'peer', 'Neha').length <= 300);
  assert.equal(kindFor('careers', true, false), 'apply-by-email');
  assert.equal(kindFor('recruiter', false, true), 'after-apply');
  assert.equal(kindFor('hiring', false, true), 'hiring');
  assert.equal(kindFor('peer', false, false), 'referral');
});

test('schedule: emails wait for the recipient\'s working hours, and follow-ups count working days', () => {
  // Saturday 13 December 2026, 22:00 in India.
  const sat = Date.UTC(2026, 11, 13, 16, 30);
  const slot = nextSlot(sat, 'Asia/Kolkata', DEFAULT_WINDOW);
  const l = localTime(slot, 'Asia/Kolkata');
  assert.deepEqual([l.dow, l.hh, l.mm], [1, 9, 0], 'Monday 09:00 in India');
  const inside = Date.UTC(2026, 11, 15, 6, 0); // Tuesday 11:30 in India
  assert.equal(nextSlot(inside, 'Asia/Kolkata'), inside);
  const ny = nextSlot(inside, 'America/New_York');
  assert.deepEqual([localTime(ny, 'America/New_York').dow, localTime(ny, 'America/New_York').hh], [2, 9]);
  // Friday plus three working days is Wednesday.
  const fri = atLocal(2026, 12, 18, 10, 0, 'Europe/London');
  assert.equal(localTime(addWorkingDays(fri, 3, 'Europe/London'), 'Europe/London').dow, 3);
  assert.equal(tzFor('in', 'Etc/UTC'), 'Asia/Kolkata');
  assert.equal(tzFor('ZZ', 'Europe/Paris'), 'Europe/Paris');
  // A clock change in between keeps the local time.
  const before = atLocal(2026, 3, 27, 10, 0, 'Europe/Berlin');
  assert.equal(localTime(addWorkingDays(before, 1, 'Europe/Berlin'), 'Europe/Berlin').hh, 10);
});

test('replies: interviews, polite no, opt-outs, out of office and bounces are told apart', () => {
  const r = (body: string, subject = 'Re: Application for Data Analyst', from = 'Asha <asha@acme.io>') => readReply({ body, subject, from }).kind;
  assert.equal(r('Hi Priya, thanks for reaching out! Could we set up a quick call on Thursday? Here is my calendly: https://calendly.com/asha'), 'interview');
  assert.equal(r('Please complete the HackerRank assessment by Friday.'), 'interview');
  assert.equal(r('Unfortunately we have decided to move forward with other candidates.'), 'negative');
  assert.equal(r('Please remove me from your list.'), 'optout');
  assert.equal(r('I no longer work at Acme. Please contact hr@acme.io instead.'), 'optout');
  assert.equal(r('I am out of the office until 5 January with limited access to email.'), 'auto');
  assert.equal(r('Thanks', 'Automatic reply: Application for Data Analyst'), 'auto');
  assert.equal(r('Thanks for your note, I have forwarded your CV to the hiring manager.'), 'positive');
  assert.equal(r('Got it.'), 'other');
  assert.equal(r("Address not found. Your message wasn't delivered to typo@acme.io because the address couldn't be found.", 'Delivery Status Notification (Failure)', 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>'), 'bounce');
  assert.equal(r('Sounds great, let us talk next week.\n\nOn Mon, 14 Dec 2026, Priya wrote:\n> Unfortunately I cannot make it'), 'interview', 'the quoted part does not count');
  assert.equal(newText('New words\n> old words\nOn Tue, Asha wrote:\nolder'), 'New words');
  assert.equal(bouncedAddress('could not be delivered to <typo@acme.io>.'), 'typo@acme.io');
  assert.equal(stopsSequence('auto'), false);
  assert.equal(stopsSequence('negative'), true);
});

test('do not contact: addresses and whole domains, and fingerprints that hide the address', async () => {
  assert.equal(normEntry('acme.io'), '@acme.io');
  assert.equal(normEntry(' HR@Acme.io '), 'hr@acme.io');
  assert.equal(normEntry('not valid'), '');
  assert.equal(listed('jobs@eu.acme.io', ['@acme.io']), true);
  assert.equal(listed('jobs@notacme.io', ['@acme.io']), false);
  assert.equal(listed('hr@acme.io', ['hr@acme.io']), true);
  const fp = await fingerprintsFor('Asha@Acme.io');
  assert.match(fp.email, /^[0-9a-f]{64}$/);
  assert.equal(fp.email, await fingerprint('asha@acme.io'));
  assert.equal(fp.domain, await fingerprint('@acme.io'));
  assert.notEqual(fp.email, fp.domain);
});

test('prep: likely questions for a job, your skills first, and the themes its description stresses', () => {
  const b = bank();
  assert.ok(b.motivation.length >= 6 && b.ask.length >= 10 && b.behavior.size >= 9 && b.skills.length >= 20);
  const job = { title: 'Senior Data Analyst', company: 'Acme Pay', family: 'data', seniority: 'senior', skills: ['sql', 'python', 'tableau', 'stakeholder management'], text: 'Work closely with product and marketing. Present findings to executives. Fast-paced, with multiple projects.' };
  const qs = questionsFor(job, ['SQL', 'Python']);
  assert.equal(qs[0].text, 'Tell me about yourself.');
  assert.ok(qs.some((q) => q.text === 'Why do you want to work at Acme Pay?'));
  assert.ok(qs.filter((q) => q.group === 'skills').length >= 3);
  assert.ok(qs.some((q) => q.skill === 'sql'));
  const themes = themesFor(job);
  assert.ok(['impact', 'failure', 'teamwork', 'stakeholders', 'priorities'].every((t) => themes.includes(t)), themes.join());
  assert.ok(qs.filter((q) => q.group === 'work').every((q) => q.theme));
  assert.ok(qs.some((q) => q.group === 'field'));
  assert.equal(new Set(qs.map((q) => q.id)).size, qs.length);
  assert.ok(qs.every((q) => !/\{|\}/.test(q.text)));
  assert.ok(themesFor({ ...job, seniority: 'manager', text: '' }).includes('leadership'));
  const ask = questionsToAsk(job, 5);
  assert.equal(ask.length, 5);
  assert.ok(ask.every((q) => !q.includes('{')));
  assert.deepEqual(questionsFor(job), questionsFor(job), 'the same job always gets the same questions');
});

test('prep: story ideas come from your results, and never invent the situation', async () => {
  const f = await priya();
  const ideas = suggestStories(f);
  assert.ok(ideas.length >= 2);
  for (const s of ideas) {
    assert.equal(s.situation, '');
    assert.match(s.action, /\d/);
    assert.ok(f.roles.some((r) => r.bullets.some((b) => b.text.trim() === s.action)));
  }
  assert.ok(storiesFor('impact', ideas).length >= 1);
  assert.equal(suggestStories(f, ideas).length < ideas.length || suggestStories(f, ideas).every((s) => !ideas.some((i) => i.from === s.from)), true);
});

test('prep: feedback on an answer rewards structure, a number, your part, and a calm pace', () => {
  const good = 'At my last job, our weekly sales report took two days to build by hand. My task was to make it faster. I wrote SQL queries and built a Tableau dashboard that refreshed every morning, and I trained the team to use it. As a result, reporting time went from two days to twenty minutes, and the sales leads used it in every weekly review.';
  const f1 = feedback(good, 40, { behavioral: true, skills: ['sql', 'tableau', 'python'] });
  assert.deepEqual(f1.star, { situation: true, task: true, action: true, result: true });
  assert.ok(f1.numbers >= 1);
  assert.deepEqual(f1.skills, ['sql', 'tableau']);
  assert.ok(f1.score >= 80, String(f1.score));
  const weak = 'Um so like we basically did a project and um it went well I guess, you know, we were all like happy with it.';
  const f2 = feedback(weak, 9, { behavioral: true, skills: ['sql'] });
  assert.ok(f2.score < 50, String(f2.score));
  assert.ok(f2.tips.some((t) => /filler/.test(t)));
  assert.ok(f2.tips.some((t) => /number/.test(t)));
  assert.ok(f2.fillers[0].n >= 2);
  const fast = feedback(good, 20, {});
  assert.ok(fast.wpm > 185 && fast.tips.some((t) => /Slow down/.test(t)));
  assert.equal(feedback('I like working with data and I would like to learn more about your team and how it works every day.', 0).fillers.length, 1, '"I like" still counts once as a word, not a habit');
});

test('insights: rates and comparisons only speak with enough behind them', () => {
  const DAY = 86400000;
  const now = Date.UTC(2026, 11, 14);
  const jobs: JobFact[] = [];
  for (let i = 0; i < 20; i++) {
    const tailored = i < 10;
    jobs.push({ id: 'j' + i, stage: tailored && i < 4 ? 'interview' : i === 15 ? 'interview' : 'applied', reached: tailored && i < 4 ? 'interview' : i === 15 ? 'interview' : 'applied', appliedAt: now - (i + 1) * DAY, postedAt: now - (i + 2) * DAY, match: tailored ? 82 : 60, tailored, emailed: i % 2 === 0 });
  }
  jobs.push({ id: 'o', stage: 'closed', reached: 'offer', tailored: true, emailed: true, appliedAt: now - 30 * DAY });
  jobs.push({ id: 's', stage: 'saved', reached: 'saved', tailored: false, emailed: false });
  const mails: MailFact[] = [];
  for (let i = 0; i < 12; i++) mails.push({ jobId: 'j' + i, role: i < 6 ? 'recruiter' : 'careers', named: i < 6, status: i < 4 ? 'replied' : 'sent', sentAt: now - 10 * DAY + i, replyAt: i < 4 ? now - 9 * DAY : undefined, replyKind: i === 0 ? 'interview' : i < 4 ? 'positive' : undefined, followAt: i === 1 ? now - 9.5 * DAY : undefined });
  const r = insights(jobs, mails, now);
  assert.deepEqual(r.funnel, { tracked: 22, applied: 21, interview: 6, offer: 1 });
  assert.equal(Math.round(r.interviewRate! * 100), 29);
  assert.equal(r.email.sent, 12);
  assert.equal(r.email.replied, 4);
  assert.equal(r.email.interviews, 1);
  assert.equal(r.email.afterFollowUp, 1);
  const tailored = r.findings.find((x) => x.id === 'tailored')!;
  assert.ok(tailored && tailored.a.rate > tailored.b.rate);
  assert.match(tailored.text, /times as often|more often/);
  assert.ok(r.findings.some((x) => x.id === 'named'));
  assert.equal(r.weeks.length, 8);
  assert.equal(r.weeks.reduce((n, w) => n + w.applied, 0), 21);
  // Too little to compare: nothing is said.
  const few = insights(jobs.slice(0, 3), [], now);
  assert.equal(few.findings.length, 0);
  assert.equal(few.interviewRate, null);
});

test('crawler: careers inboxes from company sites, robots respected, rechecked monthly', async () => {
  const pages: Record<string, string> = {
    'https://acmepay.in/robots.txt': 'User-agent: *\nDisallow: /contact',
    'https://acmepay.in/careers': '<p>Join us! Write to <a href="mailto:careers@acmepay.in?subject=CV">us</a> or talent&#64;acmepay.in. Our CEO: ravi@acmepay.in. Partner: jobs@otherco.com</p><script>var x="hr@acmepay.in"</script>',
    'https://globex.io/robots.txt': '',
    'https://globex.io/careers': '<p>No emails here</p>',
    'https://globex.io/contact': '<p>hello@globex.io</p>',
    'https://globex.io/jobs': '<p>jobs@globex.io</p>',
  };
  let calls = 0;
  const http = createHttp({ userAgent: 'test', timeoutMs: 2000, perHost: 2, retries: 0, fetchImpl: (async (u: string | URL | Request) => {
    calls++;
    const url = String(u instanceof Request ? u.url : u);
    return pages[url] !== undefined ? new Response(pages[url], { status: 200 }) : new Response('no', { status: 404 });
  }) as typeof fetch });
  assert.deepEqual(careersIn(pages['https://acmepay.in/careers'], 'acmepay.in'), ['careers@acmepay.in', 'talent@acmepay.in']);
  const jobs = [
    { company: 'Acme Pay', url: 'https://careers.acmepay.in/jobs/1' },
    { company: 'Globex', url: 'https://globex.io/jobs/2', applyUrl: 'https://boards.greenhouse.io/globex/jobs/2' },
    { company: 'Initech', url: 'https://boards.greenhouse.io/initech/jobs/3' },
  ];
  const now = 1_800_000_000;
  const r = await contactsPass({ jobs, known: {}, http, now, deadline: Date.now() + 10000, max: 10 });
  assert.equal(r.checked, 2);
  assert.deepEqual(r.contacts['acmepay.in'].e, ['careers@acmepay.in', 'talent@acmepay.in']);
  assert.deepEqual(r.contacts['globex.io'].e, ['jobs@globex.io'], 'hello@ is not a careers inbox; /jobs has one');
  assert.deepEqual(contactsFile(r.contacts, now).domains, { 'acmepay.in': ['careers@acmepay.in', 'talent@acmepay.in'], 'globex.io': ['jobs@globex.io'] });
  const before = calls;
  const again = await contactsPass({ jobs, known: r.contacts, http, now: now + 86400, deadline: Date.now() + 10000, max: 10 });
  assert.equal(again.checked, 0, 'read again only after a month');
  assert.equal(calls, before);
  const gone = await contactsPass({ jobs: jobs.slice(1), known: r.contacts, http, now: now + 86400, deadline: Date.now() + 10000, max: 10 });
  assert.equal(gone.contacts['acmepay.in'], undefined, 'companies no longer hiring drop off');
});
