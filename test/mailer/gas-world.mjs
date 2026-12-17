// A pretend Google account for the Shortlist mailer: Gmail, drafts, threads, properties, triggers and a clock, close
// enough to Apps Script that mailer/Code.gs and mailer/Engine.gs run unchanged. Unit tests drive it directly; the
// outreach end-to-end test puts it behind a small web server that answers like an Apps Script web app.
import vm from 'node:vm';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DAY = 86400000;
const VALUE_LIMIT = 9 * 1024;
const STORE_LIMIT = 500 * 1024;

const signed = (buf) => Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
const bytesOf = (data) => (typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data.map((b) => b & 255)));
const addr = (s) => {
  const m = String(s || '').match(/<([^>]+)>/);
  return String(m ? m[1] : s || '').trim().toLowerCase();
};

function propertyStore(name, counts) {
  const map = new Map();
  const size = () => {
    let n = 0;
    for (const [k, v] of map) n += k.length + v.length;
    return n;
  };
  const put = (k, v) => {
    v = String(v);
    if (Buffer.byteLength(v) > VALUE_LIMIT) throw new Error('Argument too large: value (' + name + ' ' + k + ')');
    map.set(k, v);
  };
  const svc = {
    getProperties() {
      counts.reads++;
      return Object.fromEntries(map);
    },
    getProperty(k) {
      counts.reads++;
      return map.has(k) ? map.get(k) : null;
    },
    setProperty(k, v) {
      counts.writes++;
      put(k, v);
      if (size() > STORE_LIMIT) throw new Error('You have exceeded the property storage quota (' + name + ').');
      return svc;
    },
    setProperties(obj, deleteOthers) {
      counts.writes++;
      if (deleteOthers) map.clear();
      for (const k of Object.keys(obj)) put(k, obj[k]);
      if (size() > STORE_LIMIT) throw new Error('You have exceeded the property storage quota (' + name + ').');
      return svc;
    },
    deleteProperty(k) {
      counts.writes++;
      map.delete(k);
      return svc;
    },
  };
  return { svc, map, size };
}

/**
 * Builds the pretend account and loads the mailer into it.
 * start: the clock in ms. me: the account's address. gmailService: whether the Gmail advanced service is on.
 * fetch: (url) => { code, text } for UrlFetchApp.
 */
export function createWorld(o = {}) {
  let clock = o.start ?? Date.UTC(2026, 11, 14, 3, 30);
  const me = (o.me || 'deb.test@gmail.com').toLowerCase();
  let n = 0;
  const nid = (p) => p + (++n).toString(16).padStart(8, '0');
  const threads = new Map();
  const drafts = new Map();
  const sent = [];
  const emails = [];
  const triggers = [];
  const counts = { reads: 0, writes: 0 };
  const script = propertyStore('script', counts);
  const user = propertyStore('user', counts);
  let quota = 100;

  class FakeDate extends Date {
    constructor(...a) {
      if (a.length === 0) super(clock);
      else super(...a);
    }
    static now() {
      return clock;
    }
  }

  const fromHeader = (name) => (name ? '"' + name + '" <' + me + '>' : me);

  function msgObj(m) {
    return {
      getId: () => m.id,
      getThread: () => threadObj(threads.get(m.threadId)),
      getHeader: (name) => m.headers[name] || '',
      getFrom: () => m.from,
      getTo: () => m.to,
      getDate: () => new FakeDate(m.at),
      getPlainBody: () => m.body,
      getSubject: () => m.subject,
      createDraftReplyAll: (body) => {
        const rcpts = [m.from, ...String(m.to || '').split(',')].map(addr).filter((a) => a && a !== me);
        const subject = /^re:/i.test(m.subject) ? m.subject : 'Re: ' + m.subject;
        return draftObj(newDraft({ to: Array.from(new Set(rcpts)).join(', '), subject, body, threadId: m.threadId, opts: {} }));
      },
    };
  }
  function threadObj(t) {
    return { getId: () => t.id, getMessages: () => t.msgs.map(msgObj) };
  }
  function newDraft(d) {
    const rec = { id: nid('r-'), ...d };
    drafts.set(rec.id, rec);
    return rec;
  }
  function addMessage(threadId, m) {
    const tid = threadId && threads.has(threadId) ? threadId : nid('t');
    if (!threads.has(tid)) threads.set(tid, { id: tid, msgs: [] });
    const msg = { id: nid('m'), threadId: tid, at: clock, headers: {}, ...m };
    if (!msg.headers['Message-ID']) msg.headers['Message-ID'] = '<' + nid('x') + '@mail.example>';
    threads.get(tid).msgs.push(msg);
    return msg;
  }
  function draftObj(d) {
    return {
      getId: () => d.id,
      getMessage: () => ({ getTo: () => d.to }),
      update: (to, subject, body) => {
        d.to = to;
        d.subject = subject;
        d.body = body;
        return draftObj(d);
      },
      deleteDraft: () => {
        drafts.delete(d.id);
      },
      send: () => {
        if (!drafts.has(d.id)) throw new Error('Draft not found.');
        drafts.delete(d.id);
        quota--;
        const m = addMessage(d.threadId, { from: fromHeader(d.opts && d.opts.name), to: d.to, subject: d.subject, body: d.body, attachments: (d.opts && d.opts.attachments) || [], mine: true });
        sent.push(m);
        return msgObj(m);
      },
    };
  }

  const sandbox = {
    Date: FakeDate,
    console,
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => {
        const out = { content: s, setMimeType: () => out, getContent: () => s };
        return out;
      },
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    PropertiesService: { getScriptProperties: () => script.svc, getUserProperties: () => user.svc },
    Session: { getEffectiveUser: () => ({ getEmail: () => me }) },
    MailApp: { getRemainingDailyQuota: () => quota },
    ScriptApp: {
      getProjectTriggers: () => triggers.map((t) => ({ getHandlerFunction: () => t.fn, id: t.id })),
      deleteTrigger: (t) => {
        const i = triggers.findIndex((x) => x.id === t.id);
        if (i >= 0) triggers.splice(i, 1);
      },
      newTrigger: (fn) => ({ timeBased: () => ({ everyMinutes: (m) => ({ create: () => triggers.push({ id: nid('g'), fn, every: m }) }) }) }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => signed(crypto.createHash('sha256').update(String(s), 'utf8').digest()),
      base64Encode: (data) => bytesOf(data).toString('base64'),
      base64EncodeWebSafe: (data) => bytesOf(data).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: (s) => signed(Buffer.from(String(s), 'base64')),
      newBlob: (bytes, type, name) => ({ bytes, type, name, getName: () => name }),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, fmt) => {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((p) => [p.type, p.value]));
        return fmt === 'EEE d MMM, HH:mm' ? parts.weekday + ' ' + parts.day + ' ' + parts.month + ', ' + parts.hour + ':' + parts.minute : d.toISOString();
      },
    },
    UrlFetchApp: {
      fetch: (url) => {
        const r = o.fetch ? o.fetch(url) : { code: 404, text: '' };
        return { getResponseCode: () => r.code, getContentText: () => r.text };
      },
    },
    GmailApp: {
      getAliases: () => [],
      createDraft: (to, subject, body, opts) => draftObj(newDraft({ to, subject, body, opts: opts || {} })),
      getDraft: (id) => {
        const d = drafts.get(id);
        if (!d) throw new Error('Invalid argument: id');
        return draftObj(d);
      },
      getThreadById: (id) => (threads.has(id) ? threadObj(threads.get(id)) : null),
      search: (q, start, max) => {
        let list = Array.from(threads.values());
        if (/mailer-daemon/.test(q)) list = list.filter((t) => t.msgs.some((m) => /mailer-daemon|postmaster/i.test(m.from) && m.at > clock - 3 * DAY));
        else if (/newer_than:2d/.test(q)) list = list.filter((t) => t.msgs.some((m) => !m.mine && m.at > clock - 2 * DAY));
        list.sort((a, b) => b.msgs[b.msgs.length - 1].at - a.msgs[a.msgs.length - 1].at);
        return list.slice(start, start + max).map(threadObj);
      },
      sendEmail: (to, subject, body, opts) => {
        quota--;
        emails.push({ to, subject, body, opts, at: clock });
      },
    },
  };
  if (o.gmailService !== false) {
    sandbox.Gmail = {
      Users: {
        Messages: {
          send: (res) => {
            const mime = Buffer.from(String(res.raw).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
            const cut = mime.indexOf('\r\n\r\n');
            const head = {};
            for (const line of mime.slice(0, cut).split('\r\n')) {
              const i = line.indexOf(':');
              head[line.slice(0, i)] = line.slice(i + 1).trim();
            }
            const body = Buffer.from(mime.slice(cut + 4).replace(/\r\n/g, ''), 'base64').toString('utf8');
            const subject = head.Subject.replace(/=\?UTF-8\?B\?([^?]+)\?=/g, (x, b) => Buffer.from(b, 'base64').toString('utf8'));
            // Gmail keeps a reply in the thread when it names the message it answers.
            const tid = res.threadId && head['In-Reply-To'] ? res.threadId : null;
            quota--;
            const m = addMessage(tid, { from: head.From || me, to: head.To, subject, body, headers: { 'In-Reply-To': head['In-Reply-To'] || '' }, mine: true });
            sent.push(m);
            return { id: m.id, threadId: m.threadId };
          },
        },
      },
    };
  }
  const ctx = vm.createContext(sandbox);
  for (const f of ['Engine.gs', 'Code.gs']) vm.runInContext(fs.readFileSync(path.join(root, 'mailer', f), 'utf8'), ctx, { filename: f });

  const world = {
    ctx,
    me,
    threads,
    drafts,
    sent,
    emails,
    triggers,
    counts,
    stores: { script, user },
    now: () => clock,
    set: (ms) => {
      clock = ms;
    },
    advance: (ms) => {
      clock += ms;
    },
    setQuota: (q) => {
      quota = q;
    },
    /** One request to the web app, the way Shortlist sends it. */
    post(body) {
      const out = ctx.doPost({ postData: { contents: JSON.stringify(body) } });
      return JSON.parse(out.getContent());
    },
    tick() {
      ctx.tick();
    },
    /** Runs the trigger every ten minutes until "until", or until fn returns true. */
    runUntil(until, fn) {
      while (clock < until) {
        clock += 10 * 60000;
        ctx.tick();
        if (fn && fn()) return true;
      }
      return false;
    },
    /** A message arriving in one of your threads, from someone else. */
    receive(threadId, m) {
      return addMessage(threadId, { from: m.from, to: me, subject: m.subject || 'Re: ' + (threads.get(threadId)?.msgs[0]?.subject || ''), body: m.body, at: m.at ?? clock });
    },
    /** A bounce from the mail system for an address you wrote to, in a new thread. */
    bounce(to, inThread) {
      return addMessage(inThread || null, { from: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>', to: me, subject: 'Delivery Status Notification (Failure)', body: "Address not found\n\nYour message wasn't delivered to " + to + ' because the address couldn\'t be found, or is unable to receive mail.\n', at: clock });
    },
    sentTo(address) {
      return sent.filter((m) => addr(m.to) === address.toLowerCase());
    },
    events(since = 0, key) {
      return this.post({ op: 'events', key, since }).events;
    },
  };
  return world;
}

/**
 * Serves the pretend mailer like an Apps Script web app: a POST answers with a redirect, and the JSON comes from the
 * page it points to, with an open CORS header, the way script.googleusercontent.com answers.
 */
export function serveWorld(world, port = 0) {
  const pending = new Map();
  let n = 0;
  const server = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (req.method === 'OPTIONS') {
      // Apps Script does not answer preflight requests: Shortlist must never need one.
      res.writeHead(405, {});
      res.end();
      return;
    }
    if (req.method === 'POST' && req.url.startsWith('/macros/s/')) {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const out = world.ctx.doPost({ postData: { contents: body } }).getContent();
        const id = String(++n);
        pending.set(id, out);
        res.writeHead(302, { Location: '/macros/echo?user_content_key=' + id, ...cors });
        res.end();
      });
      return;
    }
    if (req.method === 'GET' && req.url.startsWith('/macros/echo')) {
      const id = new URL(req.url, 'http://x').searchParams.get('user_content_key');
      const out = pending.get(id);
      pending.delete(id);
      res.writeHead(out ? 200 : 404, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
      res.end(out || '{}');
      return;
    }
    res.writeHead(404, cors);
    res.end();
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, url: 'http://127.0.0.1:' + server.address().port + '/macros/s/TEST/exec' })));
}
