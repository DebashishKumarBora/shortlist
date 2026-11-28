// Shortlist helper, background: keeps the kit for each tab it opened, fills the form whenever a page in that tab
// loads, saves proof when the site confirms an application, and hands confirmed applications back to Shortlist.
// It never submits anything. Kits live in session storage, which the browser clears when it closes.
'use strict';

const VERSION = chrome.runtime.getManifest().version;
const SHORTLIST = (chrome.runtime.getManifest().content_scripts || [])[0]?.matches || [];
const HOME = 'https://debashishkumarbora.github.io/shortlist/';
const MAX_AGE = 8 * 3600 * 1000;

// ---------- small helpers ----------

const tabKey = (id) => 'tab:' + id;

async function getTab(id) {
  if (typeof id !== 'number') return null;
  const k = tabKey(id);
  const rec = (await chrome.storage.session.get(k))[k] || null;
  if (rec && Date.now() - rec.at > MAX_AGE) {
    await chrome.storage.session.remove(k);
    return null;
  }
  return rec;
}

async function setTab(id, rec) {
  try {
    await chrome.storage.session.set({ [tabKey(id)]: rec });
  } catch {
    // Session storage is full: drop the oldest kits and try once more.
    const all = await chrome.storage.session.get(null);
    const keys = Object.keys(all).filter((k) => k.startsWith('tab:')).sort((a, b) => (all[a].at || 0) - (all[b].at || 0));
    await chrome.storage.session.remove(keys.slice(0, Math.ceil(keys.length / 2)));
    await chrome.storage.session.set({ [tabKey(id)]: rec });
  }
}

const delTab = (id) => chrome.storage.session.remove(tabKey(id));

function patternRx(p) {
  const m = /^(\*|https?):\/\/([^/]+)(\/.*)$/.exec(p);
  if (!m) return null;
  const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  const scheme = m[1] === '*' ? 'https?' : m[1];
  return new RegExp('^' + scheme + ':\\/\\/' + esc(m[2]) + '(:\\d+)?' + esc(m[3]) + '$', 'i');
}
const SHORTLIST_RX = SHORTLIST.map(patternRx).filter(Boolean);
const isShortlist = (url) => typeof url === 'string' && SHORTLIST_RX.some((rx) => rx.test(url));

const httpUrl = (u) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
  } catch {
    return '';
  }
};

const str = (v, n) => String(v == null ? '' : v).slice(0, n);

/** Keeps only the parts of a kit the helper uses, with sane sizes. */
function cleanPacket(p) {
  if (!p || p.v !== 1 || typeof p.id !== 'string' || !p.job || typeof p.job !== 'object') return null;
  const url = httpUrl(p.job.applyUrl) || httpUrl(p.job.url);
  if (!url) return null;
  const file = (f) => (f && typeof f.b64 === 'string' && f.b64.length < 12e6 ? { name: str(f.name, 120) || 'file.pdf', type: str(f.type, 80) || 'application/pdf', b64: f.b64 } : null);
  const profile = {};
  for (const [k, v] of Object.entries(p.profile || {})) if (typeof v === 'string') profile[k] = v.slice(0, 300);
  const a = p.answers || {};
  const answers = {
    workAuth: str(a.workAuth, 8), sponsorship: str(a.sponsorship, 8), relocate: str(a.relocate, 8),
    noticePeriod: str(a.noticePeriod, 120), currentSalary: str(a.currentSalary, 120), expectedSalary: str(a.expectedSalary, 120),
    heardFrom: str(a.heardFrom, 120), startDate: str(a.startDate, 120),
    custom: Array.isArray(a.custom) ? a.custom.slice(0, 300).map((c) => ({ q: str(c.q, 200), label: str(c.label, 200), a: str(c.a, 500) })) : [],
  };
  return {
    v: 1,
    id: str(p.id, 64),
    manual: !!p.manual,
    job: { id: str(p.job.id, 80), kitId: str(p.job.kitId, 80), title: str(p.job.title, 200), company: str(p.job.company, 120), url: httpUrl(p.job.url) || url, applyUrl: url, location: str(p.job.location, 160) },
    where: Array.isArray(p.where) ? p.where.slice(0, 20).map((x) => str(x, 60)) : [],
    profile,
    answers,
    letter: str(p.letter, 20000),
    files: { cv: file(p.files && p.files.cv), letter: file(p.files && p.files.letter) },
  };
}

/** A job title and company from a page title such as "Apply: Data Analyst | Northwind Careers". */
function jobFromTitle(raw) {
  const t = String(raw || '').replace(/\s+/g, ' ').trim().replace(/^(apply( now)?( for| to)?|job application for|application for)\s*[:|-]?\s*/i, '');
  const parts = t.split(/\s+[|\u2013\u2014-]\s+/);
  let title = parts[0] || t;
  let company = '';
  const at = /^(.*?)\s+at\s+(.+)$/i.exec(title);
  if (at) {
    title = at[1];
    company = at[2];
  }
  if (!company && parts.length > 1) company = parts[parts.length - 1].replace(/\b(careers?|jobs?|hiring|recruiting|job board)\b/gi, '').replace(/\s+/g, ' ').trim();
  return { title: title.slice(0, 160), company: company.slice(0, 120) };
}

/** The kit without its files, for the form filler in every frame. Files are asked for only when a form wants one. */
function lite(p) {
  return Object.assign({}, p, { files: { cv: !!p.files.cv, letter: !!p.files.letter } });
}

async function inject(tabId) {
  const rec = await getTab(tabId);
  if (!rec) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['fill.js'] });
  } catch {
    /* a page the browser does not let extensions into, such as the Chrome Web Store */
  }
}

async function broadcast(msg) {
  try {
    const tabs = await chrome.tabs.query({ url: SHORTLIST });
    for (const t of tabs) chrome.tabs.sendMessage(t.id, msg).catch(() => {});
  } catch {
    /* no Shortlist tab open */
  }
}

async function local(keys) {
  return chrome.storage.local.get(keys);
}

// ---------- what Shortlist asks ----------

async function apply(msg, sender) {
  const packet = cleanPacket(msg.packet);
  if (!packet) return { ok: false, error: 'This kit could not be read. Refresh Shortlist and try again.' };
  const opener = sender.tab;
  const tab = await chrome.tabs.create({ url: packet.job.applyUrl, active: true, openerTabId: opener ? opener.id : undefined, index: opener ? opener.index + 1 : undefined });
  await setTab(tab.id, { packet, at: Date.now(), submittedAt: 0, learned: [], done: null, filledOnce: false });
  // The page may already be loaded by now.
  const now = await chrome.tabs.get(tab.id).catch(() => null);
  if (now && now.status === 'complete') inject(tab.id);
  return { ok: true };
}

async function shareProfile(msg, sender) {
  const me = { profile: {}, answers: {}, where: [], at: Date.now(), home: HOME };
  for (const [k, v] of Object.entries(msg.profile || {})) if (typeof v === 'string') me.profile[k] = v.slice(0, 300);
  const a = cleanPacket({ v: 1, id: 'x', job: { url: HOME }, answers: msg.answers || {} });
  me.answers = a ? a.answers : {};
  me.where = Array.isArray(msg.where) ? msg.where.slice(0, 20).map((x) => str(x, 60)) : [];
  try {
    const u = new URL(sender.url);
    me.home = u.origin + u.pathname.replace(/[^/]*$/, '');
  } catch {
    /* keep the default */
  }
  await chrome.storage.local.set({ me });
  return { ok: true };
}

async function results() {
  const { pending = [] } = await local('pending');
  return { results: pending };
}

async function ack(msg) {
  const ids = new Set(Array.isArray(msg.ids) ? msg.ids : []);
  const { pending = [] } = await local('pending');
  await chrome.storage.local.set({ pending: pending.filter((r) => !ids.has(r.id)) });
  return { ok: true };
}

// ---------- what the form filler asks ----------

async function hello(sender) {
  const rec = await getTab(sender.tab && sender.tab.id);
  if (!rec) return null;
  return { packet: lite(rec.packet), submittedAt: rec.submittedAt, done: rec.done, inherited: !!rec.inherited, filledOnce: !!rec.filledOnce, frameId: sender.frameId || 0 };
}

async function fileFor(msg, sender) {
  const rec = await getTab(sender.tab && sender.tab.id);
  if (!rec) return null;
  return rec.packet.files[msg.which === 'letter' ? 'letter' : 'cv'] || null;
}

async function submitting(msg, sender) {
  const id = sender.tab && sender.tab.id;
  const rec = await getTab(id);
  if (!rec || rec.done) return { ok: false };
  rec.submittedAt = Date.now();
  const seen = new Set(rec.learned.map((l) => l.q));
  for (const l of Array.isArray(msg.learned) ? msg.learned.slice(0, 40) : []) {
    const item = { q: str(l.q, 200), label: str(l.label, 200), a: str(l.a, 500), key: str(l.key, 20) };
    if (!item.q || !item.a) continue;
    if (seen.has(item.q)) rec.learned = rec.learned.filter((x) => x.q !== item.q);
    rec.learned.push(item);
    seen.add(item.q);
  }
  rec.learned = rec.learned.slice(-60);
  await setTab(id, rec);
  return { ok: true };
}

async function done(msg, sender) {
  const tabId = sender.tab && sender.tab.id;
  const rec = await getTab(tabId);
  if (!rec) return { ok: false };
  if (rec.done) return { ok: true, already: true };
  const p = rec.packet;
  let shot = '';
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab.active) {
      // The helper's own panel steps aside so the proof shows only the site.
      await chrome.tabs.sendMessage(tabId, { type: 'hide-for-shot' }, { frameId: 0 }).catch(() => null);
      shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 70 });
    }
  } catch {
    /* a screenshot is a bonus: the site's words and the time are the proof */
  }
  const result = {
    id: p.id,
    jobId: p.job.id,
    kitId: p.job.kitId,
    title: p.job.title || str(msg.title, 200) || 'Job',
    company: p.job.company || str(msg.company, 120),
    url: httpUrl(str(msg.url || (sender.tab && sender.tab.url), 500)),
    text: str(msg.text, 300),
    at: Date.now(),
    shot: !!shot,
    learned: rec.learned.slice(0, 40),
  };
  rec.done = { text: result.text, url: result.url, at: result.at };
  await setTab(tabId, rec);
  const { proofs = [], pending = [] } = await local(['proofs', 'pending']);
  proofs.unshift({ id: result.id, title: result.title, company: result.company, url: result.url, text: result.text, at: result.at, shot, manual: p.manual });
  pending.push(result);
  await chrome.storage.local.set({ proofs: proofs.slice(0, 200), pending: pending.slice(-200) });
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#0b8f63' }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text: '✓' }).catch(() => {});
  broadcast({ type: 'applied', result });
  chrome.tabs.sendMessage(tabId, { type: 'success', text: result.text }, { frameId: 0 }).catch(() => {});
  return { ok: true };
}

async function relay(msg, sender) {
  const tabId = sender.tab && sender.tab.id;
  if (typeof tabId !== 'number') return { ok: false };
  if (msg.type === 'report') {
    if (sender.frameId) chrome.tabs.sendMessage(tabId, { type: 'frame-report', frameId: sender.frameId, items: msg.items, waiting: msg.waiting }, { frameId: 0 }).catch(() => {});
  } else if (msg.type === 'refill') {
    chrome.tabs.sendMessage(tabId, { type: 'refill' }).catch(() => {});
  } else if (msg.type === 'goto') {
    chrome.tabs.sendMessage(tabId, { type: 'goto', fid: msg.fid }, { frameId: Number(msg.frameId) || 0 }).catch(() => {});
  } else if (msg.type === 'inject-frames') {
    inject(tabId);
  } else if (msg.type === 'filled-once') {
    const rec = await getTab(tabId);
    if (rec && !rec.filledOnce) {
      rec.filledOnce = true;
      await setTab(tabId, rec);
    }
  } else if (msg.type === 'forget') {
    await delTab(tabId);
    chrome.tabs.sendMessage(tabId, { type: 'stop' }).catch(() => {});
  }
  return { ok: true };
}

// ---------- what the popup and the proof page ask ----------

async function popupState(msg) {
  const { me = null, proofs = [] } = await local(['me', 'proofs']);
  const rec = typeof msg.tabId === 'number' ? await getTab(msg.tabId) : null;
  return {
    version: VERSION,
    me: me ? { name: me.profile.fullName || me.profile.firstName || '', at: me.at, home: me.home } : null,
    home: (me && me.home) || HOME,
    tab: rec ? { title: rec.packet.job.title, company: rec.packet.job.company, manual: rec.packet.manual, done: rec.done } : null,
    proofs: proofs.slice(0, 5).map((p) => ({ id: p.id, title: p.title, company: p.company, at: p.at, text: p.text, shot: !!p.shot })),
    total: proofs.length,
  };
}

async function fillHere(msg) {
  const tabId = msg.tabId;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || !httpUrl(tab.url)) return { ok: false, error: 'The helper can only fill web pages.' };
  if (isShortlist(tab.url)) return { ok: false, error: 'This is Shortlist itself. Open a job application to fill.' };
  const { me = null } = await local('me');
  if (!me) return { ok: false, error: 'Open Shortlist and sign in first, so the helper has your details.' };
  const named = jobFromTitle(tab.title);
  const packet = cleanPacket({ v: 1, id: 'm' + Date.now().toString(36), manual: true, job: { title: named.title, company: named.company, url: tab.url, applyUrl: tab.url }, where: me.where, profile: me.profile, answers: me.answers, letter: '', files: {} });
  await setTab(tabId, { packet, at: Date.now(), submittedAt: 0, learned: [], done: null, filledOnce: true });
  await inject(tabId);
  chrome.tabs.sendMessage(tabId, { type: 'wake' }).catch(() => {});
  return { ok: true };
}

async function proofList() {
  const { proofs = [] } = await local('proofs');
  return { proofs };
}

async function deleteProof(msg) {
  const { proofs = [] } = await local('proofs');
  await chrome.storage.local.set({ proofs: msg.all ? [] : proofs.filter((p) => p.id !== msg.id) });
  return { ok: true };
}

// ---------- wiring ----------

async function handle(msg, sender) {
  const type = msg && msg.type;
  // The popup and the proof page are the helper's own pages; everything else comes from a web page.
  const fromPopup = sender.id === chrome.runtime.id && typeof sender.url === 'string' && sender.url.startsWith(chrome.runtime.getURL(''));
  if (type === 'apply' || type === 'profile' || type === 'results' || type === 'ack') {
    if (!sender.tab || !isShortlist(sender.url)) return { ok: false, error: 'Not from Shortlist' };
    if (type === 'apply') return apply(msg, sender);
    if (type === 'profile') return shareProfile(msg, sender);
    if (type === 'results') return results();
    return ack(msg);
  }
  if (sender.tab && !fromPopup) {
    if (type === 'hello') return hello(sender);
    if (type === 'file') return fileFor(msg, sender);
    if (type === 'submitting') return submitting(msg, sender);
    if (type === 'done') return done(msg, sender);
    if (['report', 'refill', 'goto', 'inject-frames', 'filled-once', 'forget'].includes(type)) return relay(msg, sender);
    return null;
  }
  if (fromPopup) {
    if (type === 'popup-state') return popupState(msg);
    if (type === 'fill-here') return fillHere(msg);
    if (type === 'show-panel') {
      chrome.tabs.sendMessage(msg.tabId, { type: 'show' }, { frameId: 0 }).catch(() => {});
      return { ok: true };
    }
    if (type === 'stop') {
      await delTab(msg.tabId);
      chrome.tabs.sendMessage(msg.tabId, { type: 'stop' }).catch(() => {});
      return { ok: true };
    }
    if (type === 'proofs') return proofList();
    if (type === 'delete-proof') return deleteProof(msg);
  }
  return null;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  handle(msg, sender).then(reply, (e) => reply({ ok: false, error: String((e && e.message) || e) }));
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'complete') inject(tabId);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  delTab(tabId);
});

// A link that opens the application in a new tab takes the kit with it.
chrome.tabs.onCreated.addListener(async (tab) => {
  if (typeof tab.openerTabId !== 'number') return;
  const rec = await getTab(tab.openerTabId);
  if (!rec || rec.done || rec.packet.manual) return;
  await setTab(tab.id, Object.assign({}, rec, { submittedAt: 0, learned: [], inherited: true }));
});
