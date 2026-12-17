// The Shortlist mailer (mailer/Code.gs with mailer/Engine.gs) in a pretend Google account: connecting devices,
// sending in the recipient's working hours, follow-ups in the same thread, replies, opt-outs, bounces, limits and
// the morning email.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error plain JavaScript helper shared with the end-to-end test
import { createWorld } from './mailer/gas-world.mjs';
import { runRadar } from '../src/crawler/run.ts';
import { sampleBoards, sampleFetch } from '../scripts/sample-world.ts';

const KEY = 'k'.repeat(40);
const KEY2 = 'j'.repeat(40);
const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;
// Monday 14 December 2026, 09:00 in India and 22:30 on Sunday in New York.
const MON = Date.UTC(2026, 11, 14, 3, 30);

type World = ReturnType<typeof createWorld>;

function paired(o: Record<string, unknown> = {}): World {
  const w = createWorld({ start: MON, ...o });
  const r = w.post({ op: 'pair', key: KEY, device: 'Laptop', tz: 'Asia/Kolkata' });
  assert.equal(r.ok, true, r.error);
  return w;
}

function item(id: string, to: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    to,
    subject: 'Application for Data Analyst: Priya Sharma',
    body: 'Hi Asha,\n\nI applied for the Data Analyst role at Acme today.\n\nBest,\nPriya Sharma',
    tz: 'Asia/Kolkata',
    follow: [
      { days: 3, body: 'Hi Asha,\n\nJust following up on my note about the Data Analyst role.\n\nPriya' },
      { days: 5, body: 'Hi Asha,\n\nClosing the loop on this one. Thank you for reading.\n\nPriya' },
    ],
    ...extra,
  };
}

function queue(w: World, items: unknown[], fromName = 'Priya Sharma') {
  const r = w.post({ op: 'queue', key: KEY, items, fromName });
  assert.equal(r.ok, true, r.error);
  return r;
}

const kinds = (w: World, type: string) => w.events(0, KEY).filter((e: { t: string }) => e.t === type);

test('connects the first device with its key, and later devices only with a code from a connected one', () => {
  const w = createWorld({ start: MON });
  const hello = w.post({ op: 'hello' });
  assert.equal(hello.paired, false);
  assert.equal(hello.account, 'd***@gmail.com');
  assert.equal(w.post({ op: 'pair', key: 'short' }).code, 'key');
  const first = w.post({ op: 'pair', key: KEY, device: 'Laptop', tz: 'Asia/Kolkata' });
  assert.equal(first.ok, true);
  assert.equal(first.status.account, 'deb.test@gmail.com');
  assert.equal(first.status.tz, 'Asia/Kolkata');
  assert.deepEqual(w.triggers.map((t: { fn: string; every: number }) => [t.fn, t.every]), [['tick', 10]]);
  assert.equal(w.post({ op: 'pair', key: KEY }).ok, true, 'pairing again with the same key is fine');
  assert.equal(w.post({ op: 'hello' }).paired, true);

  const noCode = w.post({ op: 'pair', key: KEY2, device: 'Phone' });
  assert.equal(noCode.ok, false);
  assert.equal(noCode.code, 'code');
  assert.equal(w.post({ op: 'status', key: KEY2 }).code, 'key');

  const inv = w.post({ op: 'invite', key: KEY });
  assert.match(inv.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.match(w.post({ op: 'pair', key: KEY2, code: 'AAAA-AAAA' }).error, /not right/);
  const second = w.post({ op: 'pair', key: KEY2, code: inv.code.toLowerCase(), device: 'Phone' });
  assert.equal(second.ok, true, second.error);
  const third = w.post({ op: 'pair', key: 'm'.repeat(40), code: inv.code });
  assert.equal(third.code, 'code', 'a code connects one device only');

  const devs = w.post({ op: 'devices', key: KEY }).devices;
  assert.deepEqual(devs.map((d: { name: string; you: boolean }) => [d.name, d.you]), [['Laptop', true], ['Phone', false]]);
  const left = w.post({ op: 'forget', key: KEY, device: devs[1].id }).devices;
  assert.equal(left.length, 1);
  assert.equal(w.post({ op: 'status', key: KEY2 }).code, 'key');

  // Five wrong codes end the invitation.
  const inv2 = w.post({ op: 'invite', key: KEY });
  for (let i = 0; i < 5; i++) w.post({ op: 'pair', key: KEY2, code: 'ZZZZ-ZZZZ' });
  assert.equal(w.post({ op: 'pair', key: KEY2, code: inv2.code }).ok, false);
  assert.equal(w.post({ op: 'status', key: 'x'.repeat(40) }).code, 'key');
  assert.equal(w.post({ op: 'nope', key: KEY }).code, 'op');
});

test('checks every email before it waits as a Gmail draft', () => {
  const w = paired();
  w.post({ op: 'dnc', key: KEY, add: ['@blocked.example', 'someone@other.example'] });
  const r = queue(w, [
    item('bad id!', 'a@acme.example'),
    item('m1', 'not an address'),
    item('m2', 'DEB.TEST@gmail.com'),
    item('m3', 'hr@jobs.blocked.example'),
    item('m4', 'someone@other.example'),
    item('m5', 'asha@acme.example', { attach: { name: 'Priya-Sharma-CV-Acme.pdf', type: 'application/pdf', b64: Buffer.from('%PDF-1.4 test').toString('base64') } }),
    item('m6', 'asha@acme.example'),
    { id: 'm7', to: 'b@acme.example', subject: '', body: 'x' },
  ]);
  assert.deepEqual(r.rejected.map((x: { why: string }) => x.why), ['bad-id', 'address', 'self', 'dnc', 'dnc', 'recent', 'empty']);
  assert.deepEqual(r.accepted.map((x: { id: string }) => x.id), ['m5']);
  assert.equal(w.drafts.size, 1);
  const d = Array.from(w.drafts.values())[0] as { to: string; opts: { name: string; attachments: { name: string }[] } };
  assert.equal(d.to, 'asha@acme.example');
  assert.equal(d.opts.name, 'Priya Sharma');
  assert.equal(d.opts.attachments[0].name, 'Priya-Sharma-CV-Acme.pdf');
  const again = queue(w, [item('m5', 'asha@acme.example')]);
  assert.equal(again.accepted[0].again, true);
  assert.equal(w.drafts.size, 1, 'sending the same email twice keeps one draft');
  assert.equal(kinds(w, 'queued').length, 1);
});

test('sends in the recipient\'s working hours, one at a time, within your daily limit', () => {
  const w = paired();
  queue(w, [item('in1', 'asha@acme.example'), item('us1', 'sam@globex.example', { tz: 'America/New_York' })]);
  w.runUntil(MON + 20 * MIN);
  assert.equal(w.sentTo('asha@acme.example').length, 1, 'India is at work');
  assert.equal(w.sentTo('sam@globex.example').length, 0, 'New York is asleep on Sunday night');
  const first = w.sentTo('asha@acme.example')[0];
  assert.equal(first.from, '"Priya Sharma" <deb.test@gmail.com>');
  const sent = kinds(w, 'sent')[0];
  assert.equal(sent.id, 'in1');
  assert.ok(sent.nextAt > w.now());
  // Monday 09:00 in New York is 14:00 UTC.
  w.runUntil(Date.UTC(2026, 11, 14, 14, 30), () => w.sentTo('sam@globex.example').length > 0);
  const us = w.sentTo('sam@globex.example')[0];
  assert.ok(us && us.at >= Date.UTC(2026, 11, 14, 14, 0), 'sent after 09:00 in New York');

  // A longer gap between emails, then a daily cap. London is at work in the afternoon.
  const london = { tz: 'Europe/London' };
  w.post({ op: 'settings', key: KEY, settings: { gapMin: 30, cap: 10 } });
  queue(w, [item('c', 'c@initech.example', london), item('d', 'd@initech2.example', london)]);
  const both = () => w.sentTo('c@initech.example').length + w.sentTo('d@initech2.example').length;
  // New York's email just went out, so the next one waits thirty minutes, and the one after another thirty.
  const t0 = w.now();
  w.runUntil(t0 + 20 * MIN);
  assert.equal(both(), 0, 'thirty minutes after the last email');
  w.runUntil(t0 + 40 * MIN);
  assert.equal(both(), 1);
  w.runUntil(t0 + 80 * MIN);
  assert.equal(both(), 2);
  w.post({ op: 'settings', key: KEY, settings: { cap: 4 } });
  queue(w, [item('e', 'e@initech3.example', london)]);
  w.runUntil(w.now() + HOUR);
  const status = w.post({ op: 'status', key: KEY }).status;
  assert.equal(status.sentToday, 4);
  assert.equal(status.counts.scheduled, 1, 'the fifth waits for tomorrow');
});

test('follows up in the same thread, and a reply stops the follow-ups', () => {
  const w = paired();
  queue(w, [item('a', 'asha@acme.example')]);
  w.runUntil(MON + 10 * MIN);
  const first = w.sentTo('asha@acme.example')[0];
  const sent = kinds(w, 'sent')[0];
  // Three working days later: Thursday, same time in India.
  assert.equal(new Date(sent.nextAt).getUTCDay(), 4);
  w.runUntil(sent.nextAt + 10 * MIN);
  const msgs = w.sentTo('asha@acme.example');
  assert.equal(msgs.length, 2);
  assert.equal(msgs[1].threadId, first.threadId, 'the follow-up is in the same thread');
  assert.equal(msgs[1].headers['In-Reply-To'], first.headers['Message-ID']);
  assert.equal(msgs[1].subject, 'Re: Application for Data Analyst: Priya Sharma');
  assert.equal(msgs[1].from, '"Priya Sharma" <deb.test@gmail.com>');
  assert.match(msgs[1].body, /following up/);
  const fu = kinds(w, 'followup')[0];
  assert.equal(fu.step, 1);

  w.advance(2 * HOUR);
  w.receive(first.threadId, { from: 'Asha Rao <asha@acme.example>', body: 'Hi Priya,\n\nThanks for following up. Could we schedule a call this week? What times work for you?\n\nAsha\n\nOn Thu, Priya wrote:\n> Just following up' });
  w.tick();
  const reply = kinds(w, 'reply')[0];
  assert.equal(reply.id, 'a');
  assert.equal(reply.kind, 'interview');
  assert.equal(reply.from, 'asha@acme.example');
  assert.doesNotMatch(reply.snippet, /Just following up/, 'quoted text is left out');
  w.runUntil(fu.nextAt + DAY);
  assert.equal(w.sentTo('asha@acme.example').length, 2, 'no second follow-up after a reply');
  assert.equal(w.post({ op: 'status', key: KEY }).status.counts.replied, 1);

  // A later reply on the same thread still reaches Shortlist.
  w.receive(first.threadId, { from: 'asha@acme.example', body: 'Here is the assessment link: https://www.hackerrank.com/test/abc' });
  w.tick();
  assert.equal(kinds(w, 'reply').length, 2);
});

test('an automatic reply does not stop follow-ups; "please remove me" does, and blocks the address', () => {
  const w = paired();
  queue(w, [item('a', 'asha@acme.example'), item('b', 'ravi@umbrella.example')]);
  w.runUntil(MON + 30 * MIN);
  const ta = w.sentTo('asha@acme.example')[0];
  const tb = w.sentTo('ravi@umbrella.example')[0];
  assert.ok(ta && tb);
  w.receive(ta.threadId, { from: 'asha@acme.example', subject: 'Automatic reply: Application for Data Analyst: Priya Sharma', body: 'I am out of the office until Monday with limited access to email.' });
  w.receive(tb.threadId, { from: 'ravi@umbrella.example', body: 'Please remove me from your mailing list.' });
  w.tick();
  const replies = kinds(w, 'reply');
  assert.deepEqual(replies.map((e: { id: string; kind: string }) => [e.id, e.kind]).sort(), [['a', 'auto'], ['b', 'optout']]);
  const r = queue(w, [item('b2', 'ravi@umbrella.example')]);
  assert.equal(r.rejected[0].why, 'dnc');
  const next = kinds(w, 'sent').find((e: { id: string }) => e.id === 'a').nextAt;
  w.runUntil(next + 30 * MIN);
  assert.equal(w.sentTo('asha@acme.example').length, 2, 'the follow-up still went after the out of office reply');
  assert.equal(w.sentTo('ravi@umbrella.example').length, 1);
});

test('bounces end the sequence, and three in a day pause sending', () => {
  const w = paired();
  w.post({ op: 'settings', key: KEY, settings: { gapMin: 3 } });
  queue(w, [item('x1', 'gone1@acme.example'), item('x2', 'gone2@initech.example'), item('x3', 'gone3@globex.example'), item('x4', 'fine@hooli.example')]);
  w.runUntil(MON + 35 * MIN, () => w.sent.length >= 3);
  const sentTo = w.sent.map((m: { to: string }) => m.to);
  for (const a of sentTo) w.bounce(a);
  w.tick();
  const bounces = kinds(w, 'bounce');
  assert.equal(bounces.length, 3);
  assert.equal(kinds(w, 'paused').length, 1);
  const st = w.post({ op: 'status', key: KEY }).status;
  assert.ok(st.pauseUntil > w.now());
  const before = w.sent.length;
  w.runUntil(w.now() + 2 * HOUR);
  assert.equal(w.sent.length, before, 'nothing goes out while paused');
  w.post({ op: 'settings', key: KEY, settings: { paused: false } });
  w.runUntil(w.now() + 30 * MIN, () => w.sent.length > before);
  assert.equal(w.sent.length, before + 1, 'resuming sends the one still waiting');
});

test('a bounce that lands in the same thread counts too', () => {
  const w = paired();
  queue(w, [item('a', 'typo@acme.example')]);
  w.runUntil(MON + 10 * MIN);
  const m = w.sentTo('typo@acme.example')[0];
  w.bounce('typo@acme.example', m.threadId);
  w.tick();
  assert.equal(kinds(w, 'bounce').length, 1);
  assert.equal(kinds(w, 'reply').length, 0);
});

test('cancels a waiting email, or stops the follow-ups of a sent one', () => {
  const w = paired();
  queue(w, [item('later', 'asha@acme.example', { after: MON + 2 * HOUR }), item('now', 'ravi@umbrella.example')]);
  w.runUntil(MON + 30 * MIN);
  assert.equal(w.sentTo('asha@acme.example').length, 0, 'the two-hour wait holds it back');
  assert.equal(w.sentTo('ravi@umbrella.example').length, 1);
  const r = w.post({ op: 'cancel', key: KEY, ids: ['later', 'now'] });
  assert.deepEqual(r.cancelled.sort(), ['later', 'now']);
  assert.equal(w.drafts.size, 0, 'the waiting draft is deleted');
  assert.equal(kinds(w, 'cancelled')[0].id, 'later');
  assert.equal(kinds(w, 'stopped')[0].id, 'now');
  w.runUntil(MON + 10 * DAY);
  assert.equal(w.sent.length, 1, 'nothing else went out');
});

test('without the Gmail service, follow-ups still reply in the thread, to the recipient only', () => {
  const w = paired({ gmailService: false });
  queue(w, [item('a', 'asha@acme.example')]);
  w.runUntil(MON + 10 * MIN);
  const next = kinds(w, 'sent')[0].nextAt;
  w.runUntil(next + 10 * MIN);
  const msgs = w.sentTo('asha@acme.example');
  assert.equal(msgs.length, 2);
  assert.equal(msgs[1].threadId, msgs[0].threadId);
  const t = w.post({ op: 'test', key: KEY, fromName: 'Priya Sharma' });
  assert.equal(t.sameThread, true);
  assert.equal(t.gmailService, false);
});

test('the test email and its follow-up share one conversation', () => {
  const w = paired();
  const t = w.post({ op: 'test', key: KEY, fromName: 'Priya Sharma' });
  assert.equal(t.ok, true);
  assert.equal(t.sameThread, true);
  assert.equal(w.sentTo('deb.test@gmail.com').length, 2);
});

test('stays inside the Apps Script storage limits under heavy use', () => {
  const w = paired();
  const long = 'x'.repeat(7900);
  let full = 0;
  for (let b = 0; b < 5; b++) {
    const items = [];
    for (let i = 0; i < 25; i++) items.push(item('h' + b + '-' + i, 'p' + b + '-' + i + '@company' + b + i + '.example', { body: long, follow: [{ days: 3, body: 'y'.repeat(2500) }, { days: 5, body: 'z'.repeat(2500) }] }));
    const r = queue(w, items);
    full += r.rejected.filter((x: { why: string }) => x.why === 'full').length;
  }
  assert.ok(full > 0, 'the mailer says when it is full instead of breaking');
  assert.ok(w.stores.script.size() < 500 * 1024);
  for (const [, v] of w.stores.script.map) assert.ok(Buffer.byteLength(v) <= 9 * 1024);
  // Lots of events: the log keeps the newest and says where it starts.
  for (let i = 0; i < 120; i++) w.post({ op: 'dnc', key: KEY, add: ['spam' + i + '@x.example'] });
  w.runUntil(MON + 2 * DAY);
  const ev = w.post({ op: 'events', key: KEY, since: 0 });
  assert.ok(ev.seq > 0);
  assert.ok(ev.events.length <= 150);
  assert.ok(w.stores.user.size() < 500 * 1024);
  // One read of each store and a few writes per run, well under the daily quota.
  const before = { ...w.counts };
  w.tick();
  assert.ok(w.counts.reads - before.reads <= 3, 'reads: ' + (w.counts.reads - before.reads));
  assert.ok(w.counts.writes - before.writes <= 12, 'writes: ' + (w.counts.writes - before.writes));
});

test('the morning email lists new matches, replies and this week\'s interviews, once a day', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mailer-data-'));
  const now = Math.floor(MON / 1000);
  await runRadar({ root: process.cwd(), outDir: dir, stateFile: path.join(dir, 'state.json.gz'), boards: sampleBoards(), fetchImpl: sampleFetch(now), now, sample: true, config: { timeBudgetMinutes: 5, concurrency: 8 }, log: () => {} });
  const files: Record<string, string> = {
    'https://me.github.io/shortlist/data/meta.json': fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'),
    'https://me.github.io/shortlist/data/latest.json': fs.readFileSync(path.join(dir, 'latest.json'), 'utf8'),
  };
  const rows = JSON.parse(files['https://me.github.io/shortlist/data/latest.json']);
  const skills = Array.from(new Set(rows.slice(0, 40).flatMap((r: unknown[]) => r[14] as number[]))).slice(0, 25);
  const w = paired({ fetch: (url: string) => (files[url] ? { code: 200, text: files[url] } : { code: 404, text: '' }) });
  assert.equal(w.post({ op: 'settings', key: KEY, settings: { brief: { on: true, hour: 8 } } }).ok, true);
  w.tick();
  assert.equal(w.emails.length, 0, 'no profile yet, no email');
  queue(w, [item('a', 'asha@acme.example')]);
  w.runUntil(MON + 10 * MIN);
  w.advance(HOUR);
  w.receive(w.sentTo('asha@acme.example')[0].threadId, { from: 'asha@acme.example', body: 'Thanks for reaching out, I will share your profile with the hiring manager.' });
  w.tick();
  const profile = {
    app: 'https://me.github.io/shortlist/#/home',
    data: 'https://me.github.io/shortlist/data/',
    name: 'Priya',
    cv: { skills, titles: ['Data Analyst'], years: 5, degree: 2, families: ['data', 'eng'] },
    countries: [],
    min: 40,
    hidden: [],
    tracked: [],
    jobs: { a: 'Data Analyst at Acme' },
    interviews: [{ title: 'Data Analyst', company: 'Acme', at: MON + 2 * DAY }],
  };
  assert.equal(w.post({ op: 'profile', key: KEY, profile }).ok, true);
  // Tomorrow at 08:00 in India.
  w.runUntil(Date.UTC(2026, 11, 15, 2, 40));
  assert.equal(w.emails.length, 1);
  const e = w.emails[0];
  assert.equal(e.to, 'deb.test@gmail.com');
  assert.match(e.subject, /^Shortlist: \d+ new match(es)?, 1 reply, 1 interview this week$/);
  assert.match(e.opts.htmlBody, /https:\/\/me\.github\.io\/shortlist\/#\/jobs\?job=/);
  assert.match(e.opts.htmlBody, /Friendly reply/);
  assert.match(e.opts.htmlBody, /Data Analyst at Acme/);
  assert.doesNotMatch(e.opts.htmlBody, /<script/i);
  w.runUntil(Date.UTC(2026, 11, 15, 10, 0));
  assert.equal(w.emails.length, 1, 'once a day');
  assert.equal(kinds(w, 'brief').length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
