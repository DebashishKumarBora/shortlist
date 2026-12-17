// Keeps your data the same on every device you sign in on. A change goes to the accounts server a moment after you
// make it; changes from your other devices arrive when you open the app, come back to it, and every 45 seconds
// while it is on screen. Lists (tailored CVs, the tracker, proofs) sync item by item, so two devices can change
// different items at the same time. A change still waiting to go up always wins over one coming down.
import { raw, onStoreChange, quietly } from '../store.ts';
import { call, session, cloudUrl, CloudError } from './api.ts';

type Kind = 'k' | 'kit' | 'job' | 'proof' | 'mail';

interface Change {
  kind: Kind;
  id: string;
  json: string | null;
  deleted: boolean;
}

interface Remote {
  kind: string;
  id: string;
  json: string | null;
  deleted: boolean;
}

type Item = { id?: unknown; updatedAt?: number; moved?: number; at?: number };

/** Whole values, one record each. */
export const KEYS = ['cv', 'facts', 'studioPrefs', 'sets', 'hidden', 'hiddenCo', 'work', 'answers', 'applyProfile', 'mailer', 'outreach', 'contacts', 'dnc', 'stories', 'practice'];

/** Lists kept as one record per item. */
const LISTS: { key: string; kind: Kind; order: (a: Item, b: Item) => number }[] = [
  { key: 'variants', kind: 'kit', order: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) },
  { key: 'saved', kind: 'job', order: (a, b) => (b.moved || b.at || 0) - (a.moved || a.at || 0) },
  { key: 'proofs', kind: 'proof', order: (a, b) => (b.at || 0) - (a.at || 0) },
  { key: 'mails', kind: 'mail', order: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) },
];

/** Everything personal, wiped from this browser when you sign out. Theme and logo choices stay. */
export const PERSONAL = [...KEYS, ...LISTS.map((l) => l.key), 'filters', 'activeSet', 'lastVisit', 'cloud.owner', 'cloud.seq', 'cloud.dirty', 'mailer.seq', 'mailer.device', 'outreach.local'];

const MAX_ITEM = 1_450_000;
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,80}$/;

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error';

const ST = {
  dirty: new Map<string, Change>(),
  seq: 0,
  started: false,
  pushing: false,
  pulling: false,
  timer: 0,
  poll: 0,
  status: 'off' as SyncStatus,
  message: '',
  lastSync: 0,
  seen: null as Set<string> | null,
  onRemote: null as null | (() => void),
  onStatus: null as null | (() => void),
  onEnded: null as null | ((why: string) => void),
};

/** The record id for a list item: its own id when that is safe, otherwise a stable hash of it. */
export function recId(id: unknown): string {
  const s = String(id ?? '');
  if (SAFE_ID.test(s)) return s;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822507) >>> 0;
  }
  return 'h' + h1.toString(36) + h2.toString(36);
}

function loadState(): void {
  ST.seq = raw.get<number>('cloud.seq', 0) || 0;
  ST.dirty = new Map((raw.get<Change[]>('cloud.dirty', []) || []).filter((c) => c && c.kind && c.id).map((c) => [c.kind + ':' + c.id, c]));
}

function saveDirty(): void {
  quietly(() => raw.set('cloud.dirty', Array.from(ST.dirty.values())));
}

function saveSeq(): void {
  quietly(() => raw.set('cloud.seq', ST.seq));
}

function setStatus(st: SyncStatus, message = ''): void {
  ST.status = st;
  ST.message = message;
  ST.onStatus?.();
}

export function syncState(): { status: SyncStatus; message: string; lastSync: number; waiting: number } {
  return { status: ST.status, message: ST.message, lastSync: ST.lastSync, waiting: ST.dirty.size };
}

export function onSync(handlers: { remote?: () => void; status?: () => void; ended?: (why: string) => void }): void {
  if (handlers.remote) ST.onRemote = handlers.remote;
  if (handlers.status) ST.onStatus = handlers.status;
  if (handlers.ended) ST.onEnded = handlers.ended;
}

// ---------- noticing local changes ----------

function mark(c: Change): void {
  if (!SAFE_ID.test(c.id)) return;
  if (c.json && c.json.length > MAX_ITEM) {
    setStatus('error', 'One item is too big to sync (over 1.4 MB). It stays on this device.');
    return;
  }
  ST.dirty.set(c.kind + ':' + c.id, c);
  saveDirty();
  schedulePush();
}

function parseList(s: string | null): Item[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function diffList(kind: Kind, before: string | null, after: string | null): void {
  const was = new Map<string, string>();
  for (const x of parseList(before)) if (x && x.id !== undefined) was.set(recId(x.id), JSON.stringify(x));
  const now = new Set<string>();
  for (const x of parseList(after)) {
    if (!x || x.id === undefined) continue;
    const id = recId(x.id);
    now.add(id);
    const s = JSON.stringify(x);
    if (was.get(id) !== s) mark({ kind, id, json: s, deleted: false });
  }
  for (const id of was.keys()) if (!now.has(id)) mark({ kind, id, json: null, deleted: true });
}

onStoreChange((key, before, after) => {
  if (!ST.started || !session()) return;
  if (KEYS.includes(key)) mark({ kind: 'k', id: key, json: after, deleted: after === null });
  else {
    const l = LISTS.find((x) => x.key === key);
    if (l) diffList(l.kind, before, after);
  }
});

// ---------- talking to the server ----------

function schedulePush(delay = 900): void {
  if (ST.timer) clearTimeout(ST.timer);
  ST.timer = window.setTimeout(() => {
    ST.timer = 0;
    push();
  }, delay);
}

function failed(e: unknown): void {
  if (e instanceof CloudError) {
    if (e.status === 0) setStatus('offline', 'Offline. Your changes will sync when you are back online.');
    else if (e.status === 401 || e.code === 'blocked' || e.code === 'pending') {
      setStatus('off');
      stop();
      ST.onEnded?.(e.code || 'signin');
    } else setStatus('error', e.message);
  } else setStatus('error', 'Sync stopped for a moment. It will try again.');
}

/** Sends what changed here. */
export async function push(): Promise<void> {
  if (ST.pushing || !cloudUrl() || !session() || !ST.started || !ST.dirty.size) return;
  ST.pushing = true;
  setStatus('syncing');
  let ok = true;
  try {
    while (ST.dirty.size) {
      const batch: Change[] = [];
      let size = 0;
      for (const c of ST.dirty.values()) {
        const len = c.json ? c.json.length : 0;
        if (batch.length && (batch.length >= 200 || size + len > 3_500_000)) break;
        batch.push(c);
        size += len;
      }
      await call('POST', '/sync', { changes: batch.map((c) => (c.deleted ? { kind: c.kind, id: c.id, deleted: true } : { kind: c.kind, id: c.id, json: c.json })) });
      for (const c of batch) {
        const k = c.kind + ':' + c.id;
        if (ST.dirty.get(k) === c) ST.dirty.delete(k);
      }
      saveDirty();
    }
    ST.lastSync = Date.now();
    setStatus('synced');
  } catch (e) {
    ok = false;
    failed(e);
  } finally {
    ST.pushing = false;
  }
  if (!ok && ST.dirty.size && ST.started) schedulePush(15000);
  else if (ST.dirty.size) schedulePush();
}

function apply(c: Remote): boolean {
  const k = c.kind + ':' + c.id;
  ST.seen?.add(k);
  if (ST.dirty.has(k)) return false;
  if (c.kind === 'k') {
    if (!KEYS.includes(c.id)) return false;
    const cur = raw.text(c.id);
    if (c.deleted || c.json === null) {
      if (cur === null) return false;
      raw.del(c.id);
      return true;
    }
    if (cur === c.json) return false;
    try {
      raw.set(c.id, JSON.parse(c.json));
    } catch {
      return false;
    }
    return true;
  }
  const l = LISTS.find((x) => x.kind === c.kind);
  if (!l) return false;
  const list = raw.get<Item[]>(l.key, []);
  const i = list.findIndex((x) => x && recId(x.id) === c.id);
  if (c.deleted || c.json === null) {
    if (i < 0) return false;
    list.splice(i, 1);
  } else {
    let item: Item;
    try {
      item = JSON.parse(c.json);
    } catch {
      return false;
    }
    if (!item || item.id === undefined) return false;
    if (i >= 0) {
      if (JSON.stringify(list[i]) === c.json) return false;
      list[i] = item;
    } else list.push(item);
    list.sort(l.order);
  }
  raw.set(l.key, list);
  return true;
}

/** Fetches what changed on your other devices. Returns true when anything here changed. */
export async function pull(): Promise<boolean> {
  if (ST.pulling || !cloudUrl() || !session()) return false;
  ST.pulling = true;
  let changed = false;
  try {
    let more = true;
    while (more) {
      const res = await call<{ seq: number; changes: Remote[]; more: boolean }>('GET', '/sync?since=' + ST.seq);
      quietly(() => {
        for (const c of res.changes) changed = apply(c) || changed;
      });
      ST.seq = res.seq;
      saveSeq();
      more = res.more;
    }
    ST.lastSync = Date.now();
    setStatus(ST.dirty.size ? 'syncing' : 'synced');
  } catch (e) {
    failed(e);
  } finally {
    ST.pulling = false;
  }
  if (changed) ST.onRemote?.();
  return changed;
}

// ---------- starting and stopping ----------

const onVisible = () => {
  if (document.visibilityState === 'visible') pull();
  else if (ST.dirty.size) push();
};
const onOnline = () => {
  pull();
  push();
};

function startPolling(): void {
  stopPolling();
  ST.poll = window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 45000);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  window.addEventListener('focus', onVisible);
}

function stopPolling(): void {
  if (ST.poll) clearInterval(ST.poll);
  ST.poll = 0;
  document.removeEventListener('visibilitychange', onVisible);
  window.removeEventListener('online', onOnline);
  window.removeEventListener('focus', onVisible);
}

export function stop(): void {
  stopPolling();
  if (ST.timer) clearTimeout(ST.timer);
  ST.timer = 0;
  ST.started = false;
}

/** Whether this browser already holds this account's data. */
export function knownHere(): boolean {
  const s = session();
  return !!s && raw.get<string>('cloud.owner', '') === s.user.id;
}

/**
 * Starts syncing for the signed-in account. The first time an account is used in a browser, everything comes down
 * first, then anything only this browser had (from before you signed in) goes up, so nothing is lost.
 */
export async function startSync(): Promise<void> {
  const s = session();
  if (!s) return;
  const owner = raw.get<string>('cloud.owner', '');
  loadState();
  if (owner && owner !== s.user.id) {
    // Someone else's data is in this browser: it never mixes with yours.
    wipePersonal();
    loadState();
  }
  if (owner !== s.user.id) {
    ST.seq = 0;
    ST.dirty.clear();
    saveDirty();
    saveSeq();
    ST.seen = new Set();
    ST.started = true;
    await pull();
    const seen = ST.seen;
    ST.seen = null;
    for (const key of KEYS) {
      const v = raw.text(key);
      if (v !== null && !seen.has('k:' + key)) mark({ kind: 'k', id: key, json: v, deleted: false });
    }
    for (const l of LISTS) {
      for (const x of raw.get<Item[]>(l.key, [])) {
        if (!x || x.id === undefined) continue;
        const id = recId(x.id);
        if (!seen.has(l.kind + ':' + id)) mark({ kind: l.kind, id, json: JSON.stringify(x), deleted: false });
      }
    }
    quietly(() => raw.set('cloud.owner', s.user.id));
    await push();
  } else {
    ST.started = true;
    pull();
    push();
  }
  startPolling();
}

/** Sends anything still waiting, for up to a few seconds. True when nothing is left behind. */
export async function flush(ms = 4000): Promise<boolean> {
  if (!ST.dirty.size) return true;
  await Promise.race([push(), new Promise((r) => setTimeout(r, ms))]);
  return ST.dirty.size === 0;
}

export function wipePersonal(): void {
  quietly(() => {
    for (const k of PERSONAL) raw.del(k);
  });
  ST.dirty.clear();
  ST.seq = 0;
}

// Changes made before the app finished starting (for example by the boot itself) still count.
if (knownHere()) {
  loadState();
  ST.started = true;
}
