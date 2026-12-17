// The accounts server: sign up and sign in, invites and approvals, one admin, and each person's own synced data.
// It knows nothing about Cloudflare. The Worker and the tests both hand it a request and a small SQL interface.
//
// Passwords never reach it. The browser turns each password into a key with PBKDF2 (600,000 rounds, salted with
// the email), and the server keeps only an HMAC of that key under a random salt. Sessions and reset links are
// random tokens, stored as SHA-256 hashes.
import { newCode, newId, newToken, passwordHash, randomBytes, same, sha256, toHex } from './crypto.ts';

export type Row = Record<string, unknown>;

export interface Db {
  all(sql: string, ...params: unknown[]): Row[];
  one(sql: string, ...params: unknown[]): Row | null;
  run(sql: string, ...params: unknown[]): void;
  /** Runs fn as one transaction: everything or nothing. fn must not await. */
  tx<T>(fn: () => T): T;
}

export interface Env {
  /** Comma-separated sites that may call the server. Localhost on any port is always allowed, for development. */
  ALLOWED_ORIGINS?: string;
  /** Optional: the only email that can become the admin. Without it, the first account is the admin. */
  ADMIN_EMAIL?: string;
}

interface User {
  id: string;
  email: string;
  name: string;
  salt: string;
  hash: string;
  role: 'admin' | 'user';
  status: 'active' | 'pending' | 'blocked';
  created: number;
  last_seen: number;
  invite: string | null;
}

interface Session {
  /** The SHA-256 of the token: what the database keeps. */
  token: string;
  user: User;
}

interface Ctx {
  req: Request;
  db: Db;
  env: Env;
  now: number;
  ip: string;
  url: URL;
  body: Record<string, unknown>;
}

export const VERSION = '1';
const MIN = 60000;
const DAY = 86400000;
const SESSION_IDLE = 60 * DAY;
const RESET_LIFE = 2 * DAY;
const MAX_RECORD = 1_500_000;
const MAX_REQUEST = 5_000_000;
const MAX_PULL = 3_000_000;
const MAX_USER_BYTES = 40_000_000;
const MAX_PENDING = 50;
const MAX_SESSIONS = 20;
const KINDS = new Set(['k', 'kit', 'job', 'proof', 'mail']);
const DEFAULT_ORIGINS = 'https://debashishkumarbora.github.io';
/** How many other people may write to the same address in a week, so a recruiter never gets a pile of emails. */
const OTHERS_CAP = 5;
const OPTOUT_LIFE = 730 * DAY;
const BOUNCE_LIFE = 120 * DAY;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, last_seen INTEGER NOT NULL, invite TEXT)',
  'CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER NOT NULL, used INTEGER NOT NULL, device TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)',
  'CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, email TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, used_by TEXT, used_at INTEGER)',
  'CREATE TABLE IF NOT EXISTS resets (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS records (user_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT, deleted INTEGER NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL, src TEXT NOT NULL, PRIMARY KEY (user_id, kind, id))',
  'CREATE INDEX IF NOT EXISTS records_seq ON records (user_id, seq)',
  'CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, n INTEGER NOT NULL, first INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)',
  // The shared do-not-contact list keeps fingerprints only (SHA-256 of an address or "@domain"), never addresses.
  'CREATE TABLE IF NOT EXISTS dnc (h TEXT PRIMARY KEY, kind TEXT NOT NULL, n INTEGER NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS dnc_reports (h TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (h, user_id))',
  'CREATE TABLE IF NOT EXISTS claims (h TEXT NOT NULL, user_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (h, user_id))',
  'CREATE INDEX IF NOT EXISTS claims_at ON claims (at)',
];

/** Creates the tables on first use. Safe to run every time. */
export function migrate(db: Db): void {
  for (const s of SCHEMA) db.run(s);
  db.run("INSERT OR IGNORE INTO meta (k, v) VALUES ('seq', 0)");
}

class Fail extends Error {
  constructor(
    public status: number,
    message: string,
    public code = '',
  ) {
    super(message);
  }
}

function fail(status: number, message: string, code = ''): never {
  throw new Fail(status, message, code);
}

const num = (v: unknown) => Number(v) || 0;

// ---------- the front door ----------

function corsHeaders(origin: string, env: Env): Record<string, string> {
  const h: Record<string, string> = { Vary: 'Origin' };
  if (originAllowed(origin, env)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}

export function originAllowed(origin: string, env: Env): boolean {
  if (!origin) return false;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)) return true;
  return (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS)
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .includes(origin);
}

function reply(status: number, data: unknown, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors } });
}

/** Answers one request. Every answer is JSON: the result, or { error, code } with a message a person can read. */
export async function handle(req: Request, db: Db, env: Env, now = Date.now()): Promise<Response> {
  const origin = req.headers.get('Origin') || '';
  const cors = corsHeaders(origin, env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  try {
    const url = new URL(req.url);
    const ip = req.headers.get('CF-Connecting-IP') || req.headers.get('X-Forwarded-For')?.split(',')[0].trim() || 'local';
    let body: Record<string, unknown> = {};
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      // A page on another site cannot change anything here, even without reading the answer.
      if (origin && !originAllowed(origin, env)) fail(403, 'This site may not use the Shortlist server.', 'origin');
      const text = await req.text();
      if (text) {
        if (!/application\/json/i.test(req.headers.get('Content-Type') || '')) fail(415, 'Send JSON.', 'type');
        if (text.length > MAX_REQUEST) fail(413, 'That is too much to save at once.', 'size');
        try {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed;
        } catch {
          fail(400, 'The request could not be read.', 'json');
        }
      }
    }
    const data = await route({ req, db, env, now, ip, url, body });
    return reply(200, data, cors);
  } catch (e) {
    if (e instanceof Fail) return reply(e.status, { error: e.message, code: e.code }, cors);
    return reply(500, { error: 'Something went wrong on the server. Try again.', code: 'server' }, cors);
  }
}

async function route(c: Ctx): Promise<unknown> {
  const p = c.url.pathname.replace(/\/+$/, '') || '/';
  const m = c.req.method;
  if (m === 'GET' && (p === '/' || p === '/health')) return health(c);
  if (m === 'POST' && p === '/auth/signup') return signup(c);
  if (m === 'POST' && p === '/auth/login') return login(c);
  if (m === 'POST' && p === '/auth/reset') return reset(c);
  if (m === 'GET' && p === '/invite') return inviteInfo(c);
  const s = await session(c);
  if (m === 'POST' && p === '/auth/logout') {
    c.db.run('DELETE FROM sessions WHERE token = ?', s.token);
    return { ok: true };
  }
  if (m === 'GET' && p === '/me') return { user: pub(s.user) };
  if (m === 'PATCH' && p === '/me') {
    const nm = name(c.body.name);
    c.db.run('UPDATE users SET name = ? WHERE id = ?', nm, s.user.id);
    return { user: pub({ ...s.user, name: nm }) };
  }
  if (m === 'POST' && p === '/me/password') return changePassword(c, s);
  if (m === 'DELETE' && p === '/me') return deleteMe(c, s);
  if (s.user.status !== 'active') fail(403, 'Your account is waiting for approval.', 'pending');
  if (m === 'GET' && p === '/sync') return pull(c, s);
  if (m === 'POST' && p === '/sync') return push(c, s);
  if (m === 'POST' && p === '/outreach/check') return outreachCheck(c, s);
  if (m === 'POST' && p === '/outreach/claim') return outreachClaim(c, s);
  if (m === 'POST' && p === '/outreach/report') return outreachReport(c, s);
  if (p.startsWith('/admin/')) {
    if (s.user.role !== 'admin') fail(403, 'Only the admin can do that.', 'admin');
    return admin(c, s, m, p);
  }
  fail(404, 'Not found.', 'missing');
}

function health(c: Ctx) {
  // Until the admin account exists, the app shows the set up screen.
  const admins = num(c.db.one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'")?.n);
  return { ok: true, version: VERSION, firstAccount: admins === 0 };
}

/** The account with the admin email becomes the admin when there is none yet, for example after a typo was fixed. */
function promote(c: Ctx, u: User): void {
  const adminEmail = (c.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!adminEmail || u.email !== adminEmail || u.role === 'admin') return;
  if (num(c.db.one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'")?.n)) return;
  c.db.run("UPDATE users SET role = 'admin', status = 'active' WHERE id = ?", u.id);
  u.role = 'admin';
  u.status = 'active';
}

// ---------- checks on what people send ----------

function email(v: unknown): string {
  const s = String(v ?? '').trim().toLowerCase();
  if (s.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) fail(400, 'Enter a valid email address.', 'email');
  return s;
}

function key(v: unknown): string {
  if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) fail(400, 'The password could not be read. Refresh the page and try again.', 'key');
  return v;
}

function name(v: unknown): string {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 60) fail(400, 'Enter your name, up to 60 letters.', 'name');
  return s;
}

function device(c: Ctx): string {
  const ua = c.req.headers.get('User-Agent') || '';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : '';
  return (os + (br ? ', ' + br : '')).slice(0, 60);
}

function pub(u: User) {
  return { id: u.id, email: u.email, name: u.name, role: u.role, status: u.status, created: num(u.created), lastSeen: num(u.last_seen) };
}

// ---------- too many tries ----------

function limited(c: Ctx, k: string, max: number, windowMs: number): boolean {
  const r = c.db.one('SELECT n, first FROM attempts WHERE key = ?', k);
  if (!r) return false;
  if (c.now - num(r.first) > windowMs) {
    c.db.run('DELETE FROM attempts WHERE key = ?', k);
    return false;
  }
  return num(r.n) >= max;
}

function bump(c: Ctx, k: string, windowMs: number): void {
  const r = c.db.one('SELECT n, first FROM attempts WHERE key = ?', k);
  if (!r || c.now - num(r.first) > windowMs) c.db.run('INSERT OR REPLACE INTO attempts (key, n, first) VALUES (?, 1, ?)', k, c.now);
  else c.db.run('UPDATE attempts SET n = n + 1 WHERE key = ?', k);
}

function tidy(c: Ctx): void {
  c.db.run('DELETE FROM attempts WHERE first < ?', c.now - DAY);
  c.db.run('DELETE FROM resets WHERE expires < ?', c.now);
  c.db.run('DELETE FROM sessions WHERE used < ?', c.now - SESSION_IDLE);
}

// ---------- accounts ----------

async function newSession(c: Ctx): Promise<{ token: string; hash: string }> {
  const token = newToken();
  return { token, hash: await sha256(token) };
}

function addSession(c: Ctx, hash: string, userId: string): void {
  c.db.run('INSERT INTO sessions (token, user_id, created, used, device) VALUES (?, ?, ?, ?, ?)', hash, userId, c.now, c.now, device(c));
  c.db.run('DELETE FROM sessions WHERE user_id = ? AND token NOT IN (SELECT token FROM sessions WHERE user_id = ? ORDER BY used DESC LIMIT ?)', userId, userId, MAX_SESSIONS);
}

async function signup(c: Ctx) {
  const em = email(c.body.email);
  const nm = name(c.body.name);
  const k = key(c.body.key);
  const code = typeof c.body.invite === 'string' ? c.body.invite.trim().toUpperCase() : '';
  if (limited(c, 'signup:' + c.ip, 10, 60 * MIN)) fail(429, 'Too many new accounts from here. Try again in an hour.', 'limited');
  bump(c, 'signup:' + c.ip, 60 * MIN);
  const salt = toHex(randomBytes(16));
  const hash = await passwordHash(salt, k);
  const s = await newSession(c);
  const id = newId();
  // Everything below happens at once, so two people cannot claim the same invite or email.
  const user = c.db.tx(() => {
    if (c.db.one('SELECT id FROM users WHERE email = ?', em)) fail(409, 'An account with this email already exists. Sign in instead.', 'exists');
    const count = num(c.db.one('SELECT COUNT(*) AS n FROM users')?.n);
    const admins = num(c.db.one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'")?.n);
    const adminEmail = (c.env.ADMIN_EMAIL || '').trim().toLowerCase();
    let role: User['role'] = 'user';
    let status: User['status'] = 'pending';
    let invite: string | null = null;
    if (!admins && (adminEmail ? em === adminEmail : count === 0)) {
      role = 'admin';
      status = 'active';
    } else if (code) {
      const inv = c.db.one('SELECT email, expires, used_by FROM invites WHERE code = ?', code);
      if (!inv || inv.used_by || num(inv.expires) < c.now) fail(400, 'This invite link has expired or was already used. Ask for a new one.', 'invite');
      if (inv.email && inv.email !== em) fail(400, 'This invite is for a different email address.', 'invite-email');
      status = 'active';
      invite = code;
    } else if (num(c.db.one("SELECT COUNT(*) AS n FROM users WHERE status = 'pending'")?.n) >= MAX_PENDING) {
      fail(429, 'Too many people are waiting for approval. Try again later.', 'full');
    }
    c.db.run('INSERT INTO users (id, email, name, salt, hash, role, status, created, last_seen, invite) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, em, nm, salt, hash, role, status, c.now, c.now, invite);
    if (invite) c.db.run('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ?', id, c.now, invite);
    addSession(c, s.hash, id);
    return c.db.one('SELECT * FROM users WHERE id = ?', id) as unknown as User;
  });
  return { token: s.token, user: pub(user) };
}

async function login(c: Ctx) {
  const em = email(c.body.email);
  const k = key(c.body.key);
  const ek = 'login:' + em;
  const ik = 'ip:' + c.ip;
  if (limited(c, ek, 8, 15 * MIN) || limited(c, ik, 40, 15 * MIN)) fail(429, 'Too many tries. Wait 15 minutes, or ask your admin for a reset link.', 'limited');
  const u = c.db.one('SELECT * FROM users WHERE email = ?', em) as unknown as User | null;
  // The same work whether or not the account exists, so timing says nothing about who has one.
  const hash = await passwordHash(u ? u.salt : '0'.repeat(32), k);
  if (!u || !same(hash, u.hash)) {
    bump(c, ek, 15 * MIN);
    bump(c, ik, 15 * MIN);
    fail(401, 'That email and password do not match.', 'wrong');
  }
  promote(c, u);
  if (u.status === 'blocked') fail(403, 'This account is paused. Ask your admin.', 'blocked');
  c.db.run('DELETE FROM attempts WHERE key = ?', ek);
  tidy(c);
  const s = await newSession(c);
  addSession(c, s.hash, u.id);
  c.db.run('UPDATE users SET last_seen = ? WHERE id = ?', c.now, u.id);
  return { token: s.token, user: pub(u) };
}

async function session(c: Ctx): Promise<Session> {
  const tok = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(c.req.headers.get('Authorization') || '')?.[1];
  if (!tok) fail(401, 'Sign in first.', 'signin');
  const th = await sha256(tok);
  const row = c.db.one('SELECT user_id, used FROM sessions WHERE token = ?', th);
  if (!row) fail(401, 'Your session ended. Sign in again.', 'signin');
  if (c.now - num(row.used) > SESSION_IDLE) {
    c.db.run('DELETE FROM sessions WHERE token = ?', th);
    fail(401, 'Your session ended. Sign in again.', 'signin');
  }
  const user = c.db.one('SELECT * FROM users WHERE id = ?', row.user_id) as unknown as User | null;
  if (!user) {
    c.db.run('DELETE FROM sessions WHERE token = ?', th);
    fail(401, 'Your session ended. Sign in again.', 'signin');
  }
  promote(c, user);
  if (user.status === 'blocked') fail(403, 'This account is paused. Ask your admin.', 'blocked');
  if (c.now - num(row.used) > 60 * MIN) {
    c.db.run('UPDATE sessions SET used = ? WHERE token = ?', c.now, th);
    c.db.run('UPDATE users SET last_seen = ? WHERE id = ?', c.now, user.id);
  }
  return { token: th, user };
}

async function reset(c: Ctx) {
  const em = email(c.body.email);
  const k = key(c.body.key);
  const t = typeof c.body.token === 'string' ? c.body.token : '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(t)) fail(400, 'This reset link is not complete. Ask your admin for a new one.', 'reset');
  if (limited(c, 'ip:' + c.ip, 40, 15 * MIN)) fail(429, 'Too many tries. Wait 15 minutes.', 'limited');
  const th = await sha256(t);
  const salt = toHex(randomBytes(16));
  const hash = await passwordHash(salt, k);
  const s = await newSession(c);
  const r = c.db.one('SELECT r.user_id, r.expires, u.email FROM resets r JOIN users u ON u.id = r.user_id WHERE r.token = ?', th);
  if (!r || num(r.expires) < c.now || r.email !== em) {
    bump(c, 'ip:' + c.ip, 15 * MIN);
    fail(400, 'This reset link has expired, was used already, or is for another email. Ask your admin for a new one.', 'reset');
  }
  const user = c.db.tx(() => {
    c.db.run('UPDATE users SET salt = ?, hash = ? WHERE id = ?', salt, hash, r.user_id);
    c.db.run('DELETE FROM resets WHERE user_id = ?', r.user_id);
    c.db.run('DELETE FROM sessions WHERE user_id = ?', r.user_id);
    c.db.run('DELETE FROM attempts WHERE key = ?', 'login:' + em);
    addSession(c, s.hash, String(r.user_id));
    return c.db.one('SELECT * FROM users WHERE id = ?', r.user_id) as unknown as User;
  });
  if (user.status === 'blocked') fail(403, 'This account is paused. Ask your admin.', 'blocked');
  return { token: s.token, user: pub(user) };
}

function inviteInfo(c: Ctx) {
  const code = (c.url.searchParams.get('code') || '').trim().toUpperCase();
  if (!/^[A-Z2-9]{8,20}$/.test(code)) return { valid: false };
  if (limited(c, 'ip:' + c.ip, 40, 15 * MIN)) fail(429, 'Too many tries. Wait 15 minutes.', 'limited');
  const inv = c.db.one('SELECT email, expires, used_by FROM invites WHERE code = ?', code);
  if (!inv || inv.used_by || num(inv.expires) < c.now) {
    bump(c, 'ip:' + c.ip, 15 * MIN);
    return { valid: false };
  }
  return { valid: true, email: String(inv.email || '') };
}

async function changePassword(c: Ctx, s: Session) {
  const k = key(c.body.key);
  const nk = key(c.body.newKey);
  if (limited(c, 'login:' + s.user.email, 8, 15 * MIN)) fail(429, 'Too many tries. Wait 15 minutes.', 'limited');
  if (!same(await passwordHash(s.user.salt, k), s.user.hash)) {
    bump(c, 'login:' + s.user.email, 15 * MIN);
    fail(401, 'Your current password is not right.', 'wrong');
  }
  const salt = toHex(randomBytes(16));
  const hash = await passwordHash(salt, nk);
  c.db.tx(() => {
    c.db.run('UPDATE users SET salt = ?, hash = ? WHERE id = ?', salt, hash, s.user.id);
    // Every other device signs in again with the new password.
    c.db.run('DELETE FROM sessions WHERE user_id = ? AND token != ?', s.user.id, s.token);
  });
  return { ok: true };
}

async function deleteMe(c: Ctx, s: Session) {
  const k = key(c.body.key);
  if (!same(await passwordHash(s.user.salt, k), s.user.hash)) fail(401, 'Your password is not right.', 'wrong');
  if (s.user.role === 'admin') fail(400, 'The admin account cannot be deleted from the app.', 'admin');
  removeUser(c, s.user.id);
  return { ok: true };
}

function removeUser(c: Ctx, id: string): void {
  c.db.tx(() => {
    c.db.run('DELETE FROM records WHERE user_id = ?', id);
    c.db.run('DELETE FROM claims WHERE user_id = ?', id);
    c.db.run('DELETE FROM dnc_reports WHERE user_id = ?', id);
    c.db.run('DELETE FROM sessions WHERE user_id = ?', id);
    c.db.run('DELETE FROM resets WHERE user_id = ?', id);
    c.db.run('DELETE FROM users WHERE id = ?', id);
  });
}

// ---------- each person's data ----------

/** Everything that changed since the last pull, oldest first. Changes this same session sent are skipped. */
function pull(c: Ctx, s: Session) {
  const since = Math.max(0, Math.floor(num(c.url.searchParams.get('since'))));
  const src = s.token.slice(0, 16);
  const rows = c.db.all('SELECT kind, id, json, deleted, seq, at, src FROM records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT 400', s.user.id, since);
  const changes: { kind: string; id: string; json: string | null; deleted: boolean; at: number }[] = [];
  let size = 0;
  let last = since;
  let cut = false;
  for (const r of rows) {
    const mine = r.src === src;
    const len = mine || !r.json ? 0 : String(r.json).length;
    if (changes.length && size + len > MAX_PULL) {
      cut = true;
      break;
    }
    if (!mine) changes.push({ kind: String(r.kind), id: String(r.id), json: num(r.deleted) ? null : String(r.json ?? ''), deleted: !!num(r.deleted), at: num(r.at) });
    size += len;
    last = num(r.seq);
  }
  return { seq: last, changes, more: cut || rows.length === 400 };
}

function push(c: Ctx, s: Session) {
  const raw = c.body.changes;
  if (!Array.isArray(raw) || raw.length > 500) fail(400, 'The changes could not be read.', 'changes');
  const list = raw.map((ch) => {
    const o = (ch && typeof ch === 'object' ? ch : {}) as Record<string, unknown>;
    const kind = String(o.kind || '');
    const id = String(o.id || '');
    if (!KINDS.has(kind) || !/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) fail(400, 'The changes could not be read.', 'changes');
    const deleted = o.deleted === true;
    if (!deleted && typeof o.json !== 'string') fail(400, 'The changes could not be read.', 'changes');
    const json = deleted ? null : (o.json as string);
    if (json && json.length > MAX_RECORD) fail(413, 'One item is too big to save (over 1.5 MB).', 'size');
    return { kind, id, json, deleted };
  });
  const used = num(c.db.one('SELECT COALESCE(SUM(LENGTH(json)), 0) AS n FROM records WHERE user_id = ?', s.user.id)?.n);
  const adding = list.reduce((n, x) => n + (x.json ? x.json.length : 0), 0);
  if (used + adding > MAX_USER_BYTES) fail(413, 'Your account is full (40 MB). Delete some old tailored CVs and try again.', 'full');
  const src = s.token.slice(0, 16);
  const seq = c.db.tx(() => {
    let n = num(c.db.one("SELECT v FROM meta WHERE k = 'seq'")?.v);
    for (const x of list) {
      n++;
      c.db.run(
        'INSERT INTO records (user_id, kind, id, json, deleted, seq, at, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, kind, id) DO UPDATE SET json = excluded.json, deleted = excluded.deleted, seq = excluded.seq, at = excluded.at, src = excluded.src',
        s.user.id, x.kind, x.id, x.json, x.deleted ? 1 : 0, n, c.now, src,
      );
    }
    c.db.run("UPDATE meta SET v = ? WHERE k = 'seq'", n);
    return n;
  });
  // Deleted items stay 90 days, so every device hears about them, then go.
  if (seq % 50 === 0) c.db.run('DELETE FROM records WHERE deleted = 1 AND at < ?', c.now - 90 * DAY);
  return { seq };
}

// ---------- outreach: the shared do-not-contact list ----------
// When someone you wrote to asks not to be contacted, or the address bounces, Shortlist reports a fingerprint of the
// address here, so nobody else using this server writes to it. A claim says you are about to write to an address, so
// one recruiter never gets more than a handful of Shortlist emails in a week.

function fingerprints(v: unknown, max: number): string[] {
  if (!Array.isArray(v) || v.length > max) fail(400, 'The request could not be read.', 'outreach');
  const out = v.map((x) => String(x || ''));
  if (out.some((h) => !/^[0-9a-f]{64}$/.test(h))) fail(400, 'The request could not be read.', 'outreach');
  return Array.from(new Set(out));
}

function blockedKinds(c: Ctx, hs: string[]): Map<string, string> {
  const out = new Map<string, string>();
  if (!hs.length) return out;
  const rows = c.db.all('SELECT h, kind, last FROM dnc WHERE h IN (' + hs.map(() => '?').join(',') + ')', ...hs);
  for (const r of rows) {
    const life = r.kind === 'optout' ? OPTOUT_LIFE : BOUNCE_LIFE;
    if (c.now - num(r.last) < life) out.set(String(r.h), String(r.kind));
  }
  return out;
}

function othersOn(c: Ctx, h: string, userId: string): number {
  return num(c.db.one('SELECT COUNT(*) AS n FROM claims WHERE h = ? AND user_id != ? AND at > ?', h, userId, c.now - 7 * DAY)?.n);
}

function outreachCheck(c: Ctx, s: Session) {
  const hs = fingerprints(c.body.h, 50);
  const blocked = blockedKinds(c, hs);
  const others: Record<string, number> = {};
  for (const h of hs) {
    const n = othersOn(c, h, s.user.id);
    if (n) others[h] = n;
  }
  return { blocked: Object.fromEntries(blocked), others, cap: OTHERS_CAP };
}

function outreachClaim(c: Ctx, s: Session) {
  const hs = fingerprints(c.body.h, 2);
  if (!hs.length) fail(400, 'The request could not be read.', 'outreach');
  if (limited(c, 'claim:' + s.user.id, 300, DAY)) fail(429, 'That is a lot of emails for one day. Try again tomorrow.', 'limited');
  const blocked = blockedKinds(c, hs);
  if (blocked.size) return { ok: false, why: blocked.values().next().value };
  // The first fingerprint is the address itself; the cap counts people writing to that address.
  const others = othersOn(c, hs[0], s.user.id);
  if (others >= OTHERS_CAP) return { ok: false, why: 'busy', others };
  bump(c, 'claim:' + s.user.id, DAY);
  c.db.run('INSERT INTO claims (h, user_id, at) VALUES (?, ?, ?) ON CONFLICT (h, user_id) DO UPDATE SET at = excluded.at', hs[0], s.user.id, c.now);
  if (Math.random() < 0.05) c.db.run('DELETE FROM claims WHERE at < ?', c.now - 8 * DAY);
  return { ok: true, others };
}

function outreachReport(c: Ctx, s: Session) {
  const raw = c.body.items;
  if (!Array.isArray(raw) || raw.length > 50) fail(400, 'The request could not be read.', 'outreach');
  if (limited(c, 'report:' + s.user.id, 200, DAY)) fail(429, 'Too many reports today. Try again tomorrow.', 'limited');
  let n = 0;
  c.db.tx(() => {
    for (const it of raw) {
      const o = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
      const h = String(o.h || '');
      const kind = o.kind === 'optout' ? 'optout' : o.kind === 'bounce' ? 'bounce' : '';
      if (!/^[0-9a-f]{64}$/.test(h) || !kind) continue;
      c.db.run('INSERT INTO dnc_reports (h, user_id, kind, at) VALUES (?, ?, ?, ?) ON CONFLICT (h, user_id) DO UPDATE SET kind = excluded.kind, at = excluded.at', h, s.user.id, kind, c.now);
      const people = num(c.db.one('SELECT COUNT(*) AS n FROM dnc_reports WHERE h = ?', h)?.n);
      const optout = num(c.db.one("SELECT COUNT(*) AS n FROM dnc_reports WHERE h = ? AND kind = 'optout'", h)?.n) > 0;
      c.db.run(
        'INSERT INTO dnc (h, kind, n, first, last) VALUES (?, ?, ?, ?, ?) ON CONFLICT (h) DO UPDATE SET kind = excluded.kind, n = excluded.n, last = excluded.last',
        h, optout ? 'optout' : 'bounce', people, c.now, c.now,
      );
      n++;
    }
  });
  bump(c, 'report:' + s.user.id, DAY);
  return { ok: true, saved: n };
}

// ---------- the admin ----------

async function admin(c: Ctx, s: Session, m: string, p: string): Promise<unknown> {
  if (m === 'GET' && p === '/admin/users') {
    const rows = c.db.all(
      "SELECT u.id, u.email, u.name, u.role, u.status, u.created, u.last_seen, u.invite, " +
        "(SELECT COUNT(*) FROM records r WHERE r.user_id = u.id AND r.kind = 'kit' AND r.deleted = 0) AS kits, " +
        "(SELECT COUNT(*) FROM records r WHERE r.user_id = u.id AND r.kind = 'job' AND r.deleted = 0) AS jobs, " +
        "(SELECT COUNT(*) FROM records r WHERE r.user_id = u.id AND r.kind = 'proof' AND r.deleted = 0) AS proofs, " +
        "(SELECT COUNT(*) FROM records r WHERE r.user_id = u.id AND r.kind = 'mail' AND r.deleted = 0) AS mails, " +
        '(SELECT COALESCE(SUM(LENGTH(r.json)), 0) FROM records r WHERE r.user_id = u.id) AS bytes, ' +
        '(SELECT COUNT(*) FROM sessions x WHERE x.user_id = u.id) AS devices ' +
        'FROM users u ORDER BY u.created',
    );
    return {
      users: rows.map((r) => ({
        id: String(r.id), email: String(r.email), name: String(r.name), role: String(r.role), status: String(r.status),
        created: num(r.created), lastSeen: num(r.last_seen), invited: !!r.invite, kits: num(r.kits), jobs: num(r.jobs), proofs: num(r.proofs), mails: num(r.mails), bytes: num(r.bytes), devices: num(r.devices),
        you: r.id === s.user.id,
      })),
    };
  }
  const um = /^\/admin\/users\/([0-9a-f]{24})(\/reset)?$/.exec(p);
  if (um) {
    const target = c.db.one('SELECT * FROM users WHERE id = ?', um[1]) as unknown as User | null;
    if (!target) fail(404, 'That person is no longer here.', 'missing');
    if (um[2]) {
      if (m !== 'POST') fail(404, 'Not found.', 'missing');
      const t = newToken();
      const th = await sha256(t);
      c.db.run('DELETE FROM resets WHERE user_id = ?', target.id);
      c.db.run('INSERT INTO resets (token, user_id, expires) VALUES (?, ?, ?)', th, target.id, c.now + RESET_LIFE);
      return { token: t, email: target.email, expires: c.now + RESET_LIFE };
    }
    if (target.id === s.user.id) fail(400, 'You cannot change your own account here.', 'self');
    if (m === 'PATCH') {
      const st = String(c.body.status || '');
      if (st !== 'active' && st !== 'blocked') fail(400, 'Pick active or paused.', 'status');
      c.db.run('UPDATE users SET status = ? WHERE id = ?', st, target.id);
      if (st === 'blocked') c.db.run('DELETE FROM sessions WHERE user_id = ?', target.id);
      return { user: pub({ ...target, status: st }) };
    }
    if (m === 'DELETE') {
      removeUser(c, target.id);
      return { ok: true };
    }
    fail(404, 'Not found.', 'missing');
  }
  if (m === 'GET' && p === '/admin/invites') {
    const rows = c.db.all('SELECT i.code, i.email, i.note, i.created, i.expires, i.used_at, u.email AS used_email FROM invites i LEFT JOIN users u ON u.id = i.used_by ORDER BY i.created DESC LIMIT 200');
    return {
      invites: rows.map((r) => ({
        code: String(r.code), email: String(r.email || ''), note: String(r.note || ''), created: num(r.created), expires: num(r.expires),
        usedAt: num(r.used_at), usedBy: r.used_email ? String(r.used_email) : '',
      })),
    };
  }
  if (m === 'POST' && p === '/admin/invites') {
    const em = c.body.email ? email(c.body.email) : '';
    const note = String(c.body.note || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const days = Math.min(30, Math.max(1, Math.round(num(c.body.days) || 7)));
    const code = newCode(12);
    c.db.run('INSERT INTO invites (code, email, note, created, expires) VALUES (?, ?, ?, ?, ?)', code, em, note, c.now, c.now + days * DAY);
    return { invite: { code, email: em, note, created: c.now, expires: c.now + days * DAY, usedAt: 0, usedBy: '' } };
  }
  const im = /^\/admin\/invites\/([A-Z2-9]{8,20})$/.exec(p);
  if (m === 'DELETE' && im) {
    c.db.run('DELETE FROM invites WHERE code = ?', im[1]);
    return { ok: true };
  }
  fail(404, 'Not found.', 'missing');
}
