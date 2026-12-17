/*
 * Shortlist mailer 0.5
 * Sends the emails you approve in Shortlist from your own Gmail, follows up, watches for replies and bounces, keeps
 * your do-not-contact list, and can send you a morning email with new matches. It runs in your own Google account:
 * nothing goes through anyone else's server. Source: https://github.com/debashishkumarbora/shortlist (MIT)
 *
 * Set up (about five minutes): see docs/OUTREACH.md, or the steps on Shortlist's Outreach page.
 * Run "resetPairing" from the editor to disconnect every device, for example to start again.
 */

var MAILER_VERSION = '0.5.0';
var CHUNK = 8000;
var MAX_ITEMS = 300;
var MAX_EVENTS = 300;
var MAX_ITEMS_CHARS = 380000;
var WATCH_DAYS = 30;
var KEEP_DAYS = 35;
var HARD_CAP = 80;

/* ---------- the web app: Shortlist talks to these ---------- */

function doGet() {
  return ContentService.createTextOutput('The Shortlist mailer is running. Open Shortlist to use it.');
}

function doPost(e) {
  reset_();
  var out;
  try {
    var body = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    out = route_(JSON.parse(body));
  } catch (err) {
    out = { ok: false, error: err && err.message ? String(err.message) : String(err), code: err && err.code ? err.code : 'error' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(message, code) {
  var e = new Error(message);
  e.code = code || 'error';
  throw e;
}

function route_(req) {
  var op = String(req && req.op || '');
  if (op === 'hello') return hello_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail_('The mailer is busy for a moment. Try again.', 'busy');
  try {
    if (op === 'pair') return pair_(req);
    var cfg = cfg_();
    if (!cfg.keys.length) fail_('This mailer is not connected to Shortlist yet. Connect it from Shortlist.', 'unpaired');
    var device = deviceOf_(cfg, req.key);
    if (!device) fail_('This device is no longer connected to your mailer. Connect it again from Shortlist.', 'key');
    if (op === 'status') return status_(cfg);
    if (op === 'invite') return invite_(cfg);
    if (op === 'devices') return devices_(cfg, device);
    if (op === 'forget') return forget_(cfg, device, String(req.device || ''));
    if (op === 'settings') return settings_(cfg, req.settings || {});
    if (op === 'queue') return queue_(cfg, req.items || [], req.fromName || '');
    if (op === 'cancel') return cancel_(cfg, req.ids || []);
    if (op === 'events') return events_(Number(req.since) || 0);
    if (op === 'dnc') return dnc_(req.add || [], req.remove || []);
    if (op === 'profile') return profile_(req.profile || null);
    if (op === 'test') return test_(cfg, req.fromName || '');
    if (op === 'check') {
      var summary = work_(cfg, Date.now());
      return { ok: true, summary: summary, status: status_(cfg_()).status };
    }
    fail_('Unknown request.', 'op');
  } finally {
    flushEvents_();
    lock.releaseLock();
  }
}

/* ---------- storage ----------
 * Script Properties hold your settings and the emails in flight; User Properties hold the event log, your
 * do-not-contact list and the morning email profile. Each store allows 500 KB and 9 KB a value, so long values are
 * kept in chunks, and everything is read once per run. */

var STORE = {};
var EV = null;

function reset_() {
  STORE = {};
  EV = null;
}

function where_(key) {
  return key === 'ev' || key === 'seq' || key === 'dnc' || key === 'profile' || key === 'briefSeq' ? 'u' : 's';
}

function store_(which) {
  if (!STORE[which]) {
    var svc = which === 'u' ? PropertiesService.getUserProperties() : PropertiesService.getScriptProperties();
    STORE[which] = { svc: svc, all: svc.getProperties() || {} };
  }
  return STORE[which];
}

function ascii_(s) {
  return s.replace(/[\u0080-\uffff]/g, function (c) {
    return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4);
  });
}

function getRaw_(key) {
  var st = store_(where_(key));
  var n = Number(st.all[key + '#n'] || 0);
  if (n) {
    var parts = [];
    for (var i = 0; i < n; i++) parts.push(st.all[key + '#' + i] || '');
    return parts.join('');
  }
  return st.all[key] === undefined ? null : st.all[key];
}

function setRaw_(key, value) {
  var st = store_(where_(key));
  st.svc.setProperty(key, value);
  st.all[key] = value;
}

function getJson_(key, fallback) {
  var text = getRaw_(key);
  if (text === null || text === '') return fallback;
  try {
    return JSON.parse(text);
  } catch (e) {
    return fallback;
  }
}

function setJson_(key, value) {
  var st = store_(where_(key));
  var s = ascii_(JSON.stringify(value));
  var oldN = Number(st.all[key + '#n'] || 0);
  var batch = {};
  var drop = [];
  if (s.length <= CHUNK) {
    batch[key] = s;
    for (var j = 0; j < oldN; j++) drop.push(key + '#' + j);
    if (oldN) drop.push(key + '#n');
  } else {
    var n = Math.ceil(s.length / CHUNK);
    for (var i = 0; i < n; i++) batch[key + '#' + i] = s.slice(i * CHUNK, (i + 1) * CHUNK);
    batch[key + '#n'] = String(n);
    for (var k = n; k < oldN; k++) drop.push(key + '#' + k);
    if (st.all[key] !== undefined) drop.push(key);
  }
  st.svc.setProperties(batch, false);
  for (var b in batch) st.all[b] = batch[b];
  for (var d = 0; d < drop.length; d++) {
    st.svc.deleteProperty(drop[d]);
    delete st.all[drop[d]];
  }
}

var DEFAULTS = {
  keys: [], invite: null, email: '', aliases: [], fromName: '', tz: 'Etc/UTC', cap: 15, gapMin: 7,
  window: { start: 9, end: 17, days: [1, 2, 3, 4, 5] }, paused: false, pauseUntil: 0,
  brief: { on: false, hour: 8 }, briefDay: '', lastSent: 0, day: { k: '', n: 0, b: 0 }, lastTick: 0, created: 0, seen: []
};

function cfg_() {
  var c = getJson_('cfg', {});
  var out = {};
  for (var k in DEFAULTS) out[k] = c[k] !== undefined ? c[k] : JSON.parse(JSON.stringify(DEFAULTS[k]));
  return out;
}

function saveCfg_(c) {
  setJson_('cfg', c);
}

function items_() {
  return getJson_('items', []);
}

function saveItems_(list) {
  setJson_('items', list);
}

function hash_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'shortlist-mailer:' + s, Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < bytes.length; i++) out += ('0' + (bytes[i] & 255).toString(16)).slice(-2);
  return out;
}

/* ---------- events: what Shortlist reads back ---------- */

function evState_() {
  if (!EV) EV = { list: getJson_('ev', []), seq: Number(getRaw_('seq') || 0), dirty: false };
  return EV;
}

function event_(type, id, extra) {
  var st = evState_();
  st.seq++;
  var e = { s: st.seq, t: type, id: id || '', at: Date.now() };
  if (extra) for (var k in extra) e[k] = extra[k];
  st.list.push(e);
  st.dirty = true;
  return e;
}

function flushEvents_() {
  if (!EV || !EV.dirty) return;
  if (EV.list.length > MAX_EVENTS) EV.list = EV.list.slice(EV.list.length - MAX_EVENTS);
  setJson_('ev', EV.list);
  setRaw_('seq', String(EV.seq));
  EV.dirty = false;
}

function events_(since) {
  var st = evState_();
  var out = [];
  for (var i = 0; i < st.list.length; i++) if (st.list[i].s > since) out.push(st.list[i]);
  return { ok: true, seq: st.seq, first: st.list.length ? st.list[0].s : st.seq + 1, events: out.slice(0, 150), more: out.length > 150 };
}

/* ---------- engine, time and identity ---------- */

function engine_() {
  var E = ShortlistEngine;
  if (!engine_.ready) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric' }).format(new Date());
    } catch (e) {
      E.setPartsFn(function (ms, tz) {
        var a = Utilities.formatDate(new Date(ms), tz, 'yyyy M d H m u').split(' ');
        return { y: +a[0], m: +a[1], d: +a[2], hh: +a[3], mm: +a[4], dow: (+a[5]) % 7 };
      });
    }
    engine_.ready = true;
  }
  return E;
}

function dayKey_(ms, tz) {
  var l = engine_().localTime(ms, tz);
  return l.y + '-' + l.m + '-' + l.d;
}

function owner_() {
  return String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
}

function addressOf_(from) {
  var m = String(from || '').match(/<([^>]+)>/);
  return String(m ? m[1] : from || '').trim().toLowerCase();
}

function isMe_(from, cfg) {
  var a = addressOf_(from);
  if (!a) return false;
  if (a === cfg.email) return true;
  for (var i = 0; i < cfg.aliases.length; i++) if (a === cfg.aliases[i]) return true;
  return false;
}

function mask_(email) {
  var p = String(email || '').split('@');
  if (p.length !== 2) return '';
  return p[0].charAt(0) + '***@' + p[1];
}

function clip_(s, n) {
  return String(s === undefined || s === null ? '' : s).slice(0, n);
}

function int_(v, lo, hi, dflt) {
  var n = Math.round(Number(v));
  if (!isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

/* ---------- connecting ---------- */

function hello_() {
  var c = getJson_('cfg', {});
  return { ok: true, app: 'shortlist-mailer', version: MAILER_VERSION, paired: !!(c.keys && c.keys.length), account: mask_(owner_()) };
}

function deviceOf_(cfg, key) {
  var h = hash_(String(key || ''));
  for (var i = 0; i < cfg.keys.length; i++) if (cfg.keys[i].h === h) return cfg.keys[i];
  return null;
}

/** The first device connects with its key alone. Every later one also needs a code from a connected device. */
function pair_(req) {
  var key = String(req.key || '');
  if (key.length < 32) fail_('That connection key is too short.', 'key');
  var cfg = cfg_();
  var name = clip_(req.device, 40).replace(/[^\w .,()'-]/g, '') || 'Device';
  if (deviceOf_(cfg, key)) return status_(cfg);
  var me = owner_();
  if (cfg.keys.length) {
    var inv = cfg.invite;
    var code = String(req.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var how = 'To connect another device, open Outreach on a device that is already connected, choose Connect another device, and type the code it shows here.';
    if (!inv || inv.until < Date.now() || !code) fail_(how, 'code');
    if (hash_('code:' + code) !== inv.h) {
      inv.tries = (inv.tries || 0) + 1;
      if (inv.tries >= 5) cfg.invite = null;
      saveCfg_(cfg);
      fail_(inv.tries >= 5 ? 'That code was wrong too many times. Get a new one from a connected device.' : 'That code is not right. Check it and try again.', 'code');
    }
    cfg.invite = null;
  } else {
    var asked = String(req.email || '').trim().toLowerCase();
    if (asked && me && asked !== me) fail_('This mailer runs in a different Google account (' + mask_(me) + '). Deploy it from the account you want to send from.', 'account');
    cfg.email = me;
    try {
      cfg.aliases = GmailApp.getAliases().map(function (a) { return String(a).toLowerCase(); }).slice(0, 20);
    } catch (e) {
      cfg.aliases = [];
    }
    if (req.tz && engine_().validTz(String(req.tz))) cfg.tz = String(req.tz);
  }
  cfg.keys.push({ h: hash_(key), id: hash_('id:' + key).slice(0, 12), name: name, at: Date.now(), seen: Date.now() });
  if (cfg.keys.length > 10) cfg.keys = cfg.keys.slice(cfg.keys.length - 10);
  if (!cfg.created) cfg.created = Date.now();
  saveCfg_(cfg);
  installTriggers_();
  event_('paired', '', { device: name });
  return status_(cfg);
}

/** A short code, good for 15 minutes and five tries, that lets one more device connect. */
function invite_(cfg) {
  var abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var hex = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var code = '';
  for (var i = 0; i < 8; i++) code += abc.charAt(parseInt(hex.substr(i * 4, 4), 16) % abc.length);
  var until = Date.now() + 15 * 60000;
  cfg.invite = { h: hash_('code:' + code), until: until, tries: 0 };
  saveCfg_(cfg);
  return { ok: true, code: code.slice(0, 4) + '-' + code.slice(4), until: until };
}

function devices_(cfg, me) {
  me.seen = Date.now();
  saveCfg_(cfg);
  return { ok: true, devices: cfg.keys.map(function (k) { return { id: k.id, name: k.name, at: k.at, seen: k.seen || k.at, you: k.h === me.h }; }) };
}

/** Disconnects one device, this one included. With none left, the next device connects like the first. */
function forget_(cfg, me, id) {
  var keep = [];
  for (var i = 0; i < cfg.keys.length; i++) if (cfg.keys[i].id !== id) keep.push(cfg.keys[i]);
  cfg.keys = keep;
  saveCfg_(cfg);
  return { ok: true, devices: keep.map(function (k) { return { id: k.id, name: k.name, at: k.at, seen: k.seen || k.at, you: k.h === me.h }; }) };
}

function installTriggers_() {
  var all = ScriptApp.getProjectTriggers();
  for (var i = 0; i < all.length; i++) if (all[i].getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(all[i]);
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(10).create();
}

function tickTriggerOn_() {
  var all = ScriptApp.getProjectTriggers();
  for (var i = 0; i < all.length; i++) if (all[i].getHandlerFunction() === 'tick') return true;
  return false;
}

/** Run this from the editor once if you want to authorize before deploying. It changes nothing else. */
function setup() {
  reset_();
  installTriggers_();
  return 'Ready. Deploy as a web app, then connect it from Shortlist.';
}

/** Run this from the editor to disconnect every device, for example to start again. */
function resetPairing() {
  reset_();
  var cfg = cfg_();
  cfg.keys = [];
  cfg.invite = null;
  saveCfg_(cfg);
  var all = ScriptApp.getProjectTriggers();
  for (var i = 0; i < all.length; i++) if (all[i].getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(all[i]);
  return 'Disconnected. Connect it again from Shortlist.';
}

/* ---------- status and settings ---------- */

function quota_() {
  try {
    return MailApp.getRemainingDailyQuota();
  } catch (e) {
    return -1;
  }
}

function status_(cfg) {
  var list = items_();
  var now = Date.now();
  var counts = { scheduled: 0, active: 0, replied: 0, bounced: 0 };
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    if (it.st === 'scheduled') counts.scheduled++;
    else if (it.st === 'sent' && it.nx) counts.active++;
    else if (it.st === 'replied') counts.replied++;
    else if (it.st === 'bounced') counts.bounced++;
  }
  var today = dayKey_(now, cfg.tz);
  return {
    ok: true,
    status: {
      version: MAILER_VERSION, account: cfg.email, tz: cfg.tz, cap: cfg.cap, gapMin: cfg.gapMin, window: cfg.window,
      paused: cfg.paused, pauseUntil: cfg.pauseUntil > now ? cfg.pauseUntil : 0, brief: cfg.brief,
      sentToday: cfg.day.k === today ? cfg.day.n : 0, bouncesToday: cfg.day.k === today ? cfg.day.b : 0,
      quota: quota_(), lastTick: cfg.lastTick, counts: counts, triggers: tickTriggerOn_(), devices: cfg.keys.length,
      hasGmailService: typeof Gmail !== 'undefined'
    }
  };
}

function settings_(cfg, s) {
  if (s.cap !== undefined) cfg.cap = int_(s.cap, 1, HARD_CAP, 15);
  if (s.gapMin !== undefined) cfg.gapMin = int_(s.gapMin, 3, 60, 7);
  if (s.window) {
    var start = int_(s.window.start, 0, 22, 9);
    var end = int_(s.window.end, start + 1, 24, 17);
    var days = [];
    var d = s.window.days || [];
    for (var i = 0; i < d.length; i++) {
      var x = int_(d[i], 0, 6, -1);
      if (x >= 0 && days.indexOf(x) < 0) days.push(x);
    }
    cfg.window = { start: start, end: end, days: days.length ? days.sort() : [1, 2, 3, 4, 5] };
  }
  if (s.paused !== undefined) {
    cfg.paused = !!s.paused;
    if (!cfg.paused) cfg.pauseUntil = 0;
  }
  if (s.tz && engine_().validTz(String(s.tz))) cfg.tz = String(s.tz);
  if (s.fromName !== undefined) cfg.fromName = clip_(s.fromName, 80);
  if (s.brief) cfg.brief = { on: !!s.brief.on, hour: int_(s.brief.hour, 4, 12, 8) };
  saveCfg_(cfg);
  if (!tickTriggerOn_()) installTriggers_();
  return status_(cfg);
}

/* ---------- the queue ---------- */

var SAFE_ID = /^[A-Za-z0-9_.:-]{1,80}$/;

function dncList_() {
  return getJson_('dnc', []);
}

function queue_(cfg, items, fromName) {
  var E = engine_();
  var list = items_();
  var byId = {};
  for (var i = 0; i < list.length; i++) byId[list[i].id] = list[i];
  var dnc = dncList_();
  var now = Date.now();
  var accepted = [];
  var rejected = [];
  if (fromName) cfg.fromName = clip_(fromName, 80);
  var size = JSON.stringify(list).length;
  for (var j = 0; j < items.length && j < 25; j++) {
    var q = items[j] || {};
    var id = String(q.id || '');
    if (!SAFE_ID.test(id)) {
      rejected.push({ id: id, why: 'bad-id', message: 'The email could not be read.' });
      continue;
    }
    if (byId[id]) {
      accepted.push({ id: id, plannedAt: byId[id].pl || 0, again: true });
      continue;
    }
    var to = E.normEmail(String(q.to || ''));
    if (!to) {
      rejected.push({ id: id, why: 'address', message: 'That address does not look right.' });
      continue;
    }
    if (to === cfg.email) {
      rejected.push({ id: id, why: 'self', message: 'That is your own address.' });
      continue;
    }
    if (E.listed(to, dnc)) {
      rejected.push({ id: id, why: 'dnc', message: 'This address is on your do-not-contact list.' });
      continue;
    }
    var recent = null;
    for (var r = 0; r < list.length; r++) {
      var o = list[r];
      if (o.to === to && (o.st === 'scheduled' || (o.sa && now - o.sa < 7 * 86400000 && o.st !== 'bounced'))) recent = o;
    }
    if (recent && !q.again) {
      rejected.push({ id: id, why: 'recent', message: 'You already have an email to this address this week.' });
      continue;
    }
    if (size > MAX_ITEMS_CHARS) {
      rejected.push({ id: id, why: 'full', message: 'Too many emails are waiting in the mailer. Try again when some have gone out.' });
      continue;
    }
    var subject = clip_(q.subject, 200).replace(/[\r\n]+/g, ' ');
    var body = clip_(q.body, 8000);
    if (!subject || !body) {
      rejected.push({ id: id, why: 'empty', message: 'The email has no subject or no text.' });
      continue;
    }
    var tz = q.tz && E.validTz(String(q.tz)) ? String(q.tz) : cfg.tz;
    var opts = {};
    if (cfg.fromName) opts.name = cfg.fromName;
    if (q.attach && q.attach.b64) {
      if (String(q.attach.b64).length > 4000000) {
        rejected.push({ id: id, why: 'big', message: 'The attachment is too big.' });
        continue;
      }
      opts.attachments = [Utilities.newBlob(Utilities.base64Decode(String(q.attach.b64)), String(q.attach.type || 'application/pdf'), clip_(q.attach.name, 120) || 'CV.pdf')];
    }
    var draft;
    try {
      draft = GmailApp.createDraft(to, subject, body, opts);
    } catch (err) {
      rejected.push({ id: id, why: 'gmail', message: 'Gmail did not accept the email: ' + String(err && err.message || err).slice(0, 160) });
      continue;
    }
    var follow = [];
    var f = q.follow || [];
    for (var k = 0; k < f.length && k < 2; k++) {
      if (!f[k] || !f[k].body) continue;
      follow.push({ d: int_(f[k].days, 1, 30, 4), b: clip_(f[k].body, 2000) });
    }
    var after = Math.max(now, Number(q.after) || now);
    var item = {
      id: id, to: to, sb: subject, dr: draft.getId(), af: after, tz: tz, fl: follow, st: 'scheduled',
      pl: E.nextSlot(after, tz, cfg.window), cr: now, sp: 0, rx: [], tf: []
    };
    list.push(item);
    byId[id] = item;
    size += JSON.stringify(item).length;
    accepted.push({ id: id, plannedAt: item.pl });
    event_('queued', id, { plannedAt: item.pl });
  }
  saveItems_(prune_(list, now));
  saveCfg_(cfg);
  return { ok: true, accepted: accepted, rejected: rejected };
}

function deleteDraft_(id) {
  try {
    var d = GmailApp.getDraft(id);
    if (d) d.deleteDraft();
  } catch (e) {
    /* already sent or removed by hand */
  }
}

function stopFollowUps_(it, why) {
  it.fl = it.fl.slice(0, it.sp);
  it.nx = 0;
  event_('stopped', it.id, { why: why });
}

function cancel_(cfg, ids) {
  var list = items_();
  var done = [];
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    if (ids.indexOf(it.id) < 0) continue;
    if (it.st === 'scheduled') {
      deleteDraft_(it.dr);
      it.st = 'cancelled';
      event_('cancelled', it.id, { why: 'you' });
      done.push(it.id);
    } else if (it.st === 'sent' && it.sp < it.fl.length) {
      stopFollowUps_(it, 'you');
      done.push(it.id);
    }
  }
  saveItems_(list);
  return { ok: true, cancelled: done };
}

function dnc_(add, remove) {
  var E = engine_();
  var list = dncList_();
  for (var i = 0; i < add.length && i < 500; i++) {
    var e = E.normEntry(String(add[i] || ''));
    if (e && list.indexOf(e) < 0) list.push(e);
  }
  for (var j = 0; j < remove.length; j++) {
    var r = E.normEntry(String(remove[j] || ''));
    var at = list.indexOf(r);
    if (at >= 0) list.splice(at, 1);
  }
  if (list.length > 2000) list = list.slice(list.length - 2000);
  setJson_('dnc', list);
  // Anything waiting for an address that is now blocked stops.
  var items = items_();
  var changed = false;
  for (var k = 0; k < items.length; k++) {
    var it = items[k];
    if (!E.listed(it.to, list)) continue;
    if (it.st === 'scheduled') {
      deleteDraft_(it.dr);
      it.st = 'cancelled';
      event_('cancelled', it.id, { why: 'dnc' });
      changed = true;
    } else if (it.st === 'sent' && it.sp < it.fl.length) {
      stopFollowUps_(it, 'dnc');
      changed = true;
    }
  }
  if (changed) saveItems_(items);
  return { ok: true, count: list.length };
}

function profile_(p) {
  if (!p) {
    setJson_('profile', null);
    return { ok: true };
  }
  if (JSON.stringify(p).length > 100000) fail_('The morning email settings are too big.', 'size');
  setJson_('profile', p);
  return { ok: true };
}

/* ---------- the work: every ten minutes ---------- */

/** The time trigger calls this. It sends what is due, follows up, and reads replies and bounces. */
function tick() {
  reset_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var cfg = cfg_();
    if (!cfg.keys.length) return;
    work_(cfg, Date.now());
  } finally {
    flushEvents_();
    lock.releaseLock();
  }
}

function work_(cfg, now) {
  var E = engine_();
  var list = items_();
  var summary = { sent: 0, followups: 0, replies: 0, bounces: 0, brief: false };
  var today = dayKey_(now, cfg.tz);
  if (cfg.day.k !== today) cfg.day = { k: today, n: 0, b: 0 };
  var dnc = dncList_();

  // 1. Replies and bounces first: a reply stops the follow-up that might be due right now.
  summary.replies = readReplies_(cfg, list, now);
  summary.bounces = readBounces_(cfg, list, now);

  // 2. One email per run, so emails go out minutes apart the way a person sends them.
  var paused = cfg.paused || cfg.pauseUntil > now;
  var canSend = !paused && cfg.day.n < cfg.cap && now >= cfg.lastSent + cfg.gapMin * 60000;
  if (canSend) {
    var q = quota_();
    if (q >= 0 && q < 3) canSend = false;
  }
  if (canSend) {
    var due = null;
    var dueAt = 0;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var at = 0;
      if (it.st === 'scheduled' && now >= it.af) {
        var slot = E.nextSlot(Math.max(now, it.af), it.tz, cfg.window);
        if (slot <= now + 60000) at = it.pl || slot;
      } else if (it.st === 'sent' && it.sp < it.fl.length && it.nx && now >= it.nx && E.nextSlot(now, it.tz, cfg.window) <= now + 60000) {
        at = it.nx;
      }
      if (at && (!due || at < dueAt)) {
        due = it;
        dueAt = at;
      }
    }
    if (due) {
      if (E.listed(due.to, dnc)) {
        if (due.st === 'scheduled') {
          deleteDraft_(due.dr);
          due.st = 'cancelled';
          event_('cancelled', due.id, { why: 'dnc' });
        } else stopFollowUps_(due, 'dnc');
      } else if (due.st === 'scheduled') {
        sendFirst_(cfg, due, now);
        if (due.st === 'sent') summary.sent++;
      } else if (sendFollowUp_(cfg, due, now)) summary.followups++;
    }
  }

  // 3. The morning email, once a day after the hour you chose.
  if (cfg.brief && cfg.brief.on && cfg.briefDay !== today && E.localTime(now, cfg.tz).hh >= cfg.brief.hour) {
    try {
      summary.brief = sendBrief_(cfg, list, now);
    } catch (err) {
      event_('failed', '', { what: 'brief', error: String(err && err.message || err).slice(0, 200) });
    }
    cfg.briefDay = today;
  }
  cfg.lastTick = now;
  saveItems_(prune_(list, now));
  saveCfg_(cfg);
  return summary;
}

function sendFirst_(cfg, it, now) {
  var E = engine_();
  try {
    var d = GmailApp.getDraft(it.dr);
    if (!d) throw new Error('The email is no longer in your Gmail drafts.');
    var m = d.send();
    it.st = 'sent';
    it.sa = now;
    it.mi = m.getId();
    it.th = m.getThread().getId();
    it.rfc = header_(m, 'Message-ID');
    it.ck = now;
    it.nx = it.fl.length ? E.nextSlot(E.addWorkingDays(now, it.fl[0].d, it.tz, cfg.window.days), it.tz, cfg.window) : 0;
    cfg.lastSent = now;
    cfg.day.n++;
    event_('sent', it.id, { thread: it.th, nextAt: it.nx || 0 });
  } catch (err) {
    it.st = 'failed';
    event_('failed', it.id, { error: String(err && err.message || err).slice(0, 200) });
  }
}

function header_(m, name) {
  try {
    return String(m.getHeader(name) || '');
  } catch (e) {
    return '';
  }
}

function encodeHeader_(s) {
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  return '=?UTF-8?B?' + Utilities.base64Encode(s, Utilities.Charset.UTF_8) + '?=';
}

function wrap76_(s) {
  var out = [];
  for (var i = 0; i < s.length; i += 76) out.push(s.slice(i, i + 76));
  return out.join('\r\n');
}

/** A reply in the same Gmail thread, to the recipient only. Uses the Gmail service when it is turned on. */
function replyInThread_(cfg, it, body) {
  var subject = /^re:/i.test(it.sb) ? it.sb : 'Re: ' + it.sb;
  if (typeof Gmail !== 'undefined' && Gmail.Users && Gmail.Users.Messages) {
    var head = [];
    var me = cfg.email || owner_();
    if (me) head.push('From: ' + (cfg.fromName ? '"' + encodeHeader_(cfg.fromName.replace(/["\\]/g, '')) + '" ' : '') + '<' + me + '>');
    head.push('To: ' + it.to, 'Subject: ' + encodeHeader_(subject));
    if (it.rfc) head.push('In-Reply-To: ' + it.rfc, 'References: ' + it.rfc);
    head.push('MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64');
    var mime = head.join('\r\n') + '\r\n\r\n' + wrap76_(Utilities.base64Encode(body, Utilities.Charset.UTF_8));
    var sent = Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(mime, Utilities.Charset.UTF_8), threadId: it.th }, 'me');
    return { thread: sent.threadId || it.th };
  }
  var thread = GmailApp.getThreadById(it.th);
  var msgs = thread.getMessages();
  var mine = msgs[0];
  for (var i = 0; i < msgs.length; i++) if (isMe_(msgs[i].getFrom(), cfg)) mine = msgs[i];
  var draft = mine.createDraftReplyAll(body);
  var to = String(draft.getMessage().getTo() || '').toLowerCase();
  if (to.indexOf(it.to) < 0 || to.indexOf(cfg.email) >= 0) draft = draft.update(it.to, subject, body);
  var m = draft.send();
  return { thread: m.getThread().getId() };
}

/** Sends the next follow-up, unless a reply came in first. True when one went out. */
function sendFollowUp_(cfg, it, now) {
  var E = engine_();
  if (readOne_(cfg, it, now)) return false;
  var step = it.fl[it.sp];
  try {
    var r = replyInThread_(cfg, it, step.b);
    if (r.thread && r.thread !== it.th && it.tf.indexOf(r.thread) < 0) it.tf.push(r.thread);
    it.fl[it.sp] = { d: step.d, b: '' };
    it.sp++;
    it.nx = it.sp < it.fl.length ? E.nextSlot(E.addWorkingDays(now, it.fl[it.sp].d, it.tz, cfg.window.days), it.tz, cfg.window) : 0;
    it.lf = now;
    cfg.lastSent = now;
    cfg.day.n++;
    event_('followup', it.id, { step: it.sp, nextAt: it.nx || 0 });
    return true;
  } catch (err) {
    it.nx = now + 3600000;
    event_('failed', it.id, { step: it.sp + 1, error: String(err && err.message || err).slice(0, 200) });
    return false;
  }
}

/* ---------- reading replies ---------- */

function threadMessages_(id) {
  try {
    var t = GmailApp.getThreadById(id);
    return t ? t.getMessages() : [];
  } catch (e) {
    return [];
  }
}

/** Reads one sent email's threads. True when a real reply came in, which ends its follow-ups. */
function readOne_(cfg, it, now) {
  var E = engine_();
  var ids = [it.th].concat(it.tf || []);
  var stopped = false;
  it.ck = now;
  for (var t = 0; t < ids.length; t++) {
    var msgs = threadMessages_(ids[t]);
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      var mid = m.getId();
      if (it.rx.indexOf(mid) >= 0) continue;
      var at = m.getDate().getTime();
      if (at <= it.sa || isMe_(m.getFrom(), cfg)) continue;
      it.rx.push(mid);
      if (it.rx.length > 12) it.rx = it.rx.slice(-12);
      var body = String(m.getPlainBody() || '').slice(0, 6000);
      var read = E.readReply({ body: body, subject: m.getSubject(), from: m.getFrom() });
      var snippet = E.newText(body).replace(/\s+/g, ' ').slice(0, 240);
      if (read.kind === 'bounce') {
        if (it.st === 'sent') bounce_(cfg, it, snippet);
        return true;
      }
      it.lr = at;
      event_('reply', it.id, { kind: read.kind, why: read.why, snippet: snippet, from: addressOf_(m.getFrom()), at: at });
      if (read.kind === 'optout') {
        var list = dncList_();
        if (!E.listed(it.to, list)) {
          list.push(it.to);
          setJson_('dnc', list);
        }
      }
      if (E.stopsSequence(read.kind)) {
        it.st = 'replied';
        it.nx = 0;
        stopped = true;
      }
    }
  }
  return stopped;
}

function watched_(it, now) {
  return (it.st === 'sent' || it.st === 'replied') && it.th && now - Math.max(it.sa || 0, it.lr || 0) < WATCH_DAYS * 86400000;
}

function readReplies_(cfg, list, now) {
  var byThread = {};
  var watch = [];
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    if (!watched_(it, now)) continue;
    watch.push(it);
    byThread[it.th] = it;
    for (var k = 0; k < (it.tf || []).length; k++) byThread[it.tf[k]] = it;
  }
  if (!watch.length) return 0;
  var pick = {};
  // Threads with new mail in the last two days, matched to what you sent.
  try {
    var threads = GmailApp.search('newer_than:2d -in:sent -in:drafts -in:chats', 0, 100);
    for (var j = 0; j < threads.length; j++) {
      var hit = byThread[threads[j].getId()];
      if (hit) pick[hit.id] = hit;
    }
  } catch (e) {
    /* the slow sweep below still runs */
  }
  // A slow sweep as well, the longest unchecked first, so nothing is missed in a busy inbox.
  watch.sort(function (a, b) { return (a.ck || 0) - (b.ck || 0); });
  for (var w = 0, n = 0; w < watch.length && n < 4; w++) {
    if (!pick[watch[w].id]) {
      pick[watch[w].id] = watch[w];
      n++;
    }
  }
  var replied = 0;
  for (var id in pick) if (readOne_(cfg, pick[id], now)) replied++;
  return replied;
}

function bounce_(cfg, it, why) {
  it.st = 'bounced';
  it.nx = 0;
  cfg.day.b++;
  event_('bounce', it.id, { why: String(why || '').slice(0, 200) });
  // Three bounces in a day pause sending until tomorrow, which protects your Gmail's good name.
  if (cfg.day.b >= 3 && cfg.pauseUntil < Date.now()) {
    cfg.pauseUntil = Date.now() + 18 * 3600000;
    event_('paused', '', { why: 'bounces', until: cfg.pauseUntil });
  }
}

function readBounces_(cfg, list, now) {
  var E = engine_();
  var any = false;
  for (var a = 0; a < list.length; a++) if (list[a].st === 'sent' && now - (list[a].sa || 0) < 4 * 86400000) any = true;
  if (!any) return 0;
  var threads;
  try {
    threads = GmailApp.search('from:(mailer-daemon OR postmaster) newer_than:3d', 0, 15);
  } catch (e) {
    return 0;
  }
  var n = 0;
  var seen = cfg.seen || [];
  for (var i = 0; i < threads.length; i++) {
    var msgs = threads[i].getMessages();
    for (var j = 0; j < msgs.length; j++) {
      var m = msgs[j];
      var mid = m.getId();
      if (seen.indexOf(mid) >= 0) continue;
      seen.push(mid);
      var body = String(m.getPlainBody() || '');
      var addr = E.bouncedAddress(body);
      if (!addr) continue;
      var at = m.getDate().getTime();
      for (var k = 0; k < list.length; k++) {
        var it = list[k];
        if (it.to === addr && it.st === 'sent' && it.sa && at >= it.sa - 60000) {
          bounce_(cfg, it, E.newText(body).replace(/\s+/g, ' ').slice(0, 200));
          n++;
        }
      }
    }
  }
  cfg.seen = seen.slice(-150);
  return n;
}

/** Finished emails drop off after 35 days. Shortlist keeps its own record of every one. */
function prune_(list, now) {
  var keep = [];
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    var last = Math.max(it.sa || 0, it.cr || 0, it.lr || 0, it.lf || 0);
    var open = it.st === 'scheduled' || (it.st === 'sent' && it.sp < it.fl.length);
    if (!open && now - last > KEEP_DAYS * 86400000) continue;
    keep.push(it);
  }
  if (keep.length > MAX_ITEMS) keep = keep.slice(keep.length - MAX_ITEMS);
  return keep;
}

/* ---------- a test you can run from Shortlist ---------- */

function test_(cfg, fromName) {
  var me = cfg.email || owner_();
  if (fromName) cfg.fromName = clip_(fromName, 80);
  var subject = 'Shortlist mailer test';
  var opts = {};
  if (cfg.fromName) opts.name = cfg.fromName;
  var draft = GmailApp.createDraft(me, subject, 'This is a test from your Shortlist mailer. A follow-up arrives in this same conversation in a moment.\n', opts);
  var m = draft.send();
  var it = { id: 'test', to: me, sb: subject, th: m.getThread().getId(), rfc: header_(m, 'Message-ID'), fl: [], sp: 0, tf: [] };
  var r = replyInThread_(cfg, it, 'And this is the follow-up. When both messages sit in one conversation, your follow-ups stay in the thread for recruiters too.\n');
  saveCfg_(cfg);
  event_('test', '', { same: r.thread === it.th });
  return { ok: true, sameThread: r.thread === it.th, quota: quota_(), gmailService: typeof Gmail !== 'undefined' };
}

/* ---------- the morning email ---------- */

function esc_(s) {
  return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fetchJson_(url) {
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  if (r.getResponseCode() !== 200) throw new Error('Could not load ' + url + ' (' + r.getResponseCode() + ')');
  return JSON.parse(r.getContentText());
}

function money_(sal) {
  if (!sal || !(sal.amin || sal.amax)) return '';
  var cur = sal.cur;
  var f = function (x) {
    if (!x) return '';
    if (cur === 'INR') return x >= 10000000 ? 'Rs ' + Math.round(x / 1000000) / 10 + ' Cr' : 'Rs ' + Math.round(x / 10000) / 10 + 'L';
    var sym = { USD: '$', GBP: 'GBP ', EUR: 'EUR ', CAD: 'C$', AUD: 'A$', SGD: 'S$' }[cur] || cur + ' ';
    return x >= 1000 ? sym + Math.round(x / 1000) + 'k' : sym + Math.round(x);
  };
  var a = f(sal.amin);
  var b = sal.amax && sal.amax !== sal.amin ? f(sal.amax) : '';
  return a && b ? a + ' to ' + b : a || b;
}

function safeUrl_(u) {
  u = String(u || '');
  return /^https?:\/\/[^\s"'<>]+$/.test(u) ? u : '';
}

function sendBrief_(cfg, list, now) {
  var E = engine_();
  var p = getJson_('profile', null);
  var app = p ? safeUrl_(String(p.app || '').replace(/#.*$/, '')) : '';
  var data = p ? safeUrl_(p.data) : '';
  if (!p || !app) return false;
  var picks = [];
  if (p.cv && data) {
    try {
      var meta = fetchJson_(data + 'meta.json');
      var rows = fetchJson_(data + 'latest.json');
      var since = now / 1000 - 26 * 3600;
      var hidden = {};
      var tracked = {};
      (p.hidden || []).forEach(function (c) { hidden[c] = 1; });
      (p.tracked || []).forEach(function (id) { tracked[id] = 1; });
      for (var i = 0; i < rows.length; i++) {
        var j = E.decodeRow(rows[i], meta.dict);
        if (j.posted < since || hidden[j.company] || tracked[j.id]) continue;
        if ((p.countries || []).length && E.fitOf(j, p.countries).fit !== 'yes') continue;
        var m = E.matchInfo(j, p.cv);
        if (m.score < (p.min || 75)) continue;
        picks.push({ j: j, m: m });
      }
    } catch (err) {
      event_('failed', '', { what: 'brief-data', error: String(err && err.message || err).slice(0, 200) });
    }
  }
  picks.sort(function (a, b) { return b.m.score - a.m.score || b.j.posted - a.j.posted; });
  var top = picks.slice(0, 8);
  // What happened to your emails since the last morning email.
  var st = evState_();
  var lastBrief = Number(getRaw_('briefSeq') || 0);
  var replies = [];
  var byId = {};
  for (var k = 0; k < list.length; k++) byId[list[k].id] = list[k];
  for (var e = 0; e < st.list.length; e++) if (st.list[e].s > lastBrief && st.list[e].t === 'reply' && st.list[e].kind !== 'auto') replies.push(st.list[e]);
  var dueToday = 0;
  var scheduled = 0;
  var endOfDay = now + 16 * 3600000;
  for (var x = 0; x < list.length; x++) {
    var it = list[x];
    if (it.st === 'scheduled') scheduled++;
    if (it.st === 'sent' && it.nx && it.nx < endOfDay) dueToday++;
  }
  var interviews = (p.interviews || []).filter(function (iv) { return iv.at > now && iv.at < now + 7 * 86400000; });
  if (!top.length && !replies.length && !interviews.length && !dueToday) {
    setRaw_('briefSeq', String(st.seq));
    return false;
  }
  var parts = [];
  if (top.length) parts.push(top.length + (top.length === 1 ? ' new match' : ' new matches'));
  if (replies.length) parts.push(replies.length + (replies.length === 1 ? ' reply' : ' replies'));
  if (interviews.length) parts.push(interviews.length + (interviews.length === 1 ? ' interview this week' : ' interviews this week'));
  if (!parts.length) parts.push(dueToday + (dueToday === 1 ? ' follow-up today' : ' follow-ups today'));
  var subject = 'Shortlist: ' + parts.join(', ');
  var html = ['<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#0e1621">'];
  var text = [];
  html.push('<p style="font-size:15px">Good morning' + (p.name ? ' ' + esc_(p.name) : '') + '. Here is what changed since yesterday.</p>');
  if (interviews.length) {
    html.push('<h3 style="font-size:16px;margin:18px 0 6px">Interviews this week</h3>');
    text.push('Interviews this week');
    interviews.forEach(function (iv) {
      var when = Utilities.formatDate(new Date(iv.at), cfg.tz, 'EEE d MMM, HH:mm');
      html.push('<p style="margin:4px 0">' + esc_(iv.title) + ' at ' + esc_(iv.company) + ': <b>' + esc_(when) + '</b></p>');
      text.push('- ' + iv.title + ' at ' + iv.company + ': ' + when);
    });
  }
  if (replies.length) {
    html.push('<h3 style="font-size:16px;margin:18px 0 6px">Replies</h3>');
    text.push('', 'Replies');
    replies.slice(0, 10).forEach(function (r) {
      var lab = E.REPLY_LABEL[r.kind] || 'Replied';
      var job = (p.jobs && p.jobs[r.id]) || (byId[r.id] && byId[r.id].sb) || '';
      html.push('<p style="margin:6px 0"><b>' + esc_(lab) + '</b>: ' + esc_(job) + '<br><span style="color:#4d5968">' + esc_(String(r.snippet || '').slice(0, 160)) + '</span></p>');
      text.push('- ' + lab + ': ' + job + '. ' + String(r.snippet || '').slice(0, 120));
    });
  }
  if (top.length) {
    html.push('<h3 style="font-size:16px;margin:18px 0 6px">New jobs for you</h3>');
    text.push('', 'New jobs for you');
    top.forEach(function (t) {
      var link = app + '#/jobs?job=' + encodeURIComponent(t.j.id);
      var pay = money_(t.j.sal);
      html.push('<div style="border:1px solid #e3e7ec;border-radius:12px;padding:12px 14px;margin:8px 0">' +
        '<a href="' + esc_(link) + '" style="font-size:15px;font-weight:bold;color:#0b8f63;text-decoration:none">' + esc_(t.j.title) + '</a>' +
        '<div style="font-size:13px;color:#4d5968;margin-top:2px">' + esc_(t.j.company) + (t.j.loc ? ', ' + esc_(t.j.loc) : '') + (pay ? ', ' + esc_(pay) : '') + '</div>' +
        '<div style="font-size:13px;margin-top:6px"><b>' + t.m.score + '% match.</b> ' + esc_(E.reasonText(t.m)) + '</div></div>');
      text.push('- ' + t.j.title + ', ' + t.j.company + ' (' + t.m.score + '% match): ' + link);
    });
  }
  if (dueToday || scheduled) {
    html.push('<p style="font-size:13px;color:#4d5968;margin-top:16px">' + (dueToday ? dueToday + (dueToday === 1 ? ' follow-up goes' : ' follow-ups go') + ' out today. ' : '') + (scheduled ? scheduled + (scheduled === 1 ? ' email is' : ' emails are') + ' scheduled.' : '') + '</p>');
  }
  html.push('<p style="font-size:12px;color:#8590a0;margin-top:22px">Sent by your Shortlist mailer, from your own Gmail. Turn it off in Shortlist under Outreach, Settings. <a href="' + esc_(app) + '" style="color:#0b8f63">Open Shortlist</a></p></div>');
  GmailApp.sendEmail(cfg.email, subject, text.join('\n') + '\n\nOpen Shortlist: ' + app + '\n', { htmlBody: html.join(''), name: 'Shortlist' });
  setRaw_('briefSeq', String(st.seq));
  event_('brief', '', { matches: top.length, replies: replies.length });
  return true;
}
