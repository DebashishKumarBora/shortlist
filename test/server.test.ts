// The accounts server, run in Node with an in-memory SQLite database: accounts, invites, approvals, the admin,
// reset links, sync between devices, isolation between people, limits and the front door.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, migrate, type Env } from '../server/src/core.ts';
import { sqliteDb } from '../server/dev.ts';

const SITE = 'https://debashishkumarbora.github.io';

function server(env: Env = {}) {
  const db = sqliteDb();
  migrate(db);
  let now = Date.UTC(2026, 10, 28, 12);
  const call = async (method: string, path: string, body?: unknown, token?: string, extra: Record<string, string> = {}) => {
    const headers: Record<string, string> = { Origin: SITE, 'CF-Connecting-IP': extra.ip || '1.2.3.4', ...extra };
    delete headers.ip;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await handle(new Request('https://accounts.example' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), db, env, now);
    const data = (await res.json()) as Record<string, any>;
    return { status: res.status, data, headers: res.headers };
  };
  return { db, call, tick: (ms: number) => (now += ms), now: () => now };
}

// What the browser sends instead of a password: any 64 hex characters stand in for the PBKDF2 key here.
const key = (c: string) => c.repeat(64).slice(0, 64);

test('server: the first account is the admin; others need an invite or approval', async () => {
  const s = server();
  assert.deepEqual((await s.call('GET', '/health')).data, { ok: true, version: '1', firstAccount: true });
  const deb = await s.call('POST', '/auth/signup', { email: ' Deb@Example.com ', name: 'Deb', key: key('a') });
  assert.equal(deb.status, 200);
  assert.equal(deb.data.user.role, 'admin');
  assert.equal(deb.data.user.status, 'active');
  assert.equal(deb.data.user.email, 'deb@example.com');
  assert.match(deb.data.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await s.call('GET', '/health')).data.firstAccount, false);
  // The same email again.
  assert.equal((await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'X', key: key('b') })).status, 409);

  // No invite: the account waits for approval and cannot sync yet.
  const asha = await s.call('POST', '/auth/signup', { email: 'asha@example.com', name: 'Asha', key: key('c') });
  assert.equal(asha.data.user.status, 'pending');
  const t = asha.data.token;
  assert.equal((await s.call('GET', '/me', undefined, t)).data.user.status, 'pending');
  const blocked = await s.call('GET', '/sync?since=0', undefined, t);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'pending');
  // Only the admin sees people and approves them.
  assert.equal((await s.call('GET', '/admin/users', undefined, t)).status, 403);
  const list = await s.call('GET', '/admin/users', undefined, deb.data.token);
  assert.deepEqual(list.data.users.map((u: any) => [u.email, u.status, u.role, u.you]), [['deb@example.com', 'active', 'admin', true], ['asha@example.com', 'pending', 'user', false]]);
  const ashaId = list.data.users[1].id;
  assert.equal((await s.call('PATCH', '/admin/users/' + ashaId, { status: 'active' }, deb.data.token)).data.user.status, 'active');
  assert.equal((await s.call('GET', '/sync?since=0', undefined, t)).status, 200);
  // The admin cannot pause or delete themselves.
  assert.equal((await s.call('PATCH', '/admin/users/' + deb.data.user.id, { status: 'blocked' }, deb.data.token)).status, 400);
  assert.equal((await s.call('DELETE', '/admin/users/' + deb.data.user.id, {}, deb.data.token)).status, 400);
});

test('server: invites are single use, can be tied to an email, and expire', async () => {
  const s = server();
  const admin = (await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') })).data.token;
  const inv = (await s.call('POST', '/admin/invites', { email: 'Ravi@Example.com', note: 'Ravi from college', days: 3 }, admin)).data.invite;
  assert.match(inv.code, /^[A-HJ-NP-Z2-9]{12}$/);
  assert.equal(inv.email, 'ravi@example.com');
  assert.deepEqual((await s.call('GET', '/invite?code=' + inv.code)).data, { valid: true, email: 'ravi@example.com' });
  assert.deepEqual((await s.call('GET', '/invite?code=AAAAAAAAAAAA')).data, { valid: false });
  // The wrong email cannot use it; the right one can, once.
  assert.equal((await s.call('POST', '/auth/signup', { email: 'someone@example.com', name: 'S', key: key('b'), invite: inv.code })).data.code, 'invite-email');
  const ravi = await s.call('POST', '/auth/signup', { email: 'ravi@example.com', name: 'Ravi', key: key('c'), invite: inv.code.toLowerCase() });
  assert.equal(ravi.data.user.status, 'active');
  assert.equal((await s.call('POST', '/auth/signup', { email: 'ravi2@example.com', name: 'R2', key: key('d'), invite: inv.code })).data.code, 'invite');
  const shown = (await s.call('GET', '/admin/invites', undefined, admin)).data.invites;
  assert.equal(shown[0].usedBy, 'ravi@example.com');
  // An open invite works for any email until it expires.
  const open = (await s.call('POST', '/admin/invites', { days: 1 }, admin)).data.invite;
  s.tick(2 * 86400000);
  assert.equal((await s.call('POST', '/auth/signup', { email: 'late@example.com', name: 'Late', key: key('e'), invite: open.code })).data.code, 'invite');
  assert.equal((await s.call('GET', '/invite?code=' + open.code)).data.valid, false);
  // Revoking removes it.
  const third = (await s.call('POST', '/admin/invites', {}, admin)).data.invite;
  assert.equal((await s.call('DELETE', '/admin/invites/' + third.code, {}, admin)).status, 200);
  assert.equal((await s.call('GET', '/invite?code=' + third.code)).data.valid, false);
});

test('server: ADMIN_EMAIL decides who can be the admin', async () => {
  const s = server({ ADMIN_EMAIL: 'Deb@Example.com' });
  const first = await s.call('POST', '/auth/signup', { email: 'early@example.com', name: 'Early', key: key('a') });
  assert.equal(first.data.user.role, 'user');
  assert.equal(first.data.user.status, 'pending');
  // Someone else signing up first does not end the set up screen: there is still no admin.
  assert.equal((await s.call('GET', '/health')).data.firstAccount, true);
  const deb = await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('b') });
  assert.equal(deb.data.user.role, 'admin');
  assert.equal(deb.data.user.status, 'active');
  assert.equal((await s.call('GET', '/health')).data.firstAccount, false);
});

test('server: an account with the admin email becomes the admin once the setting is right', async () => {
  const env: Env = { ADMIN_EMAIL: 'typo@example.com' };
  const s = server(env);
  const deb = await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('b') });
  assert.equal(deb.data.user.status, 'pending');
  assert.equal((await s.call('GET', '/me', undefined, deb.data.token)).data.user.role, 'user');
  // The admin email is corrected and the server deployed again: Deb's next request makes him the admin.
  env.ADMIN_EMAIL = 'deb@example.com';
  const me = await s.call('GET', '/me', undefined, deb.data.token);
  assert.equal(me.data.user.role, 'admin');
  assert.equal(me.data.user.status, 'active');
  // Only while there is no admin: nobody else can take it later.
  env.ADMIN_EMAIL = 'early@example.com';
  const early = await s.call('POST', '/auth/signup', { email: 'early@example.com', name: 'Early', key: key('c') });
  assert.equal(early.data.user.role, 'user');
  assert.equal((await s.call('POST', '/auth/login', { email: 'early@example.com', key: key('c') })).data.user.role, 'user');
});

test('server: sign in, wrong passwords, lockout, sign out and password change', async () => {
  const s = server();
  await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') });
  const ok = await s.call('POST', '/auth/login', { email: 'DEB@example.com', key: key('a') });
  assert.equal(ok.status, 200);
  assert.equal((await s.call('POST', '/auth/login', { email: 'nobody@example.com', key: key('a') })).data.code, 'wrong');
  for (let i = 0; i < 8; i++) assert.equal((await s.call('POST', '/auth/login', { email: 'deb@example.com', key: key('b') })).data.code, 'wrong');
  // Locked for 15 minutes, even with the right password.
  assert.equal((await s.call('POST', '/auth/login', { email: 'deb@example.com', key: key('a') })).status, 429);
  s.tick(16 * 60000);
  const again = await s.call('POST', '/auth/login', { email: 'deb@example.com', key: key('a') });
  assert.equal(again.status, 200);
  // Bad input never reaches the database.
  assert.equal((await s.call('POST', '/auth/login', { email: 'not-an-email', key: key('a') })).data.code, 'email');
  assert.equal((await s.call('POST', '/auth/login', { email: 'deb@example.com', key: 'short' })).data.code, 'key');
  // A password change keeps this device and signs out the others.
  const other = again.data.token;
  assert.equal((await s.call('POST', '/me/password', { key: key('9'), newKey: key('7') }, ok.data.token)).data.code, 'wrong');
  assert.equal((await s.call('POST', '/me/password', { key: key('a'), newKey: key('7') }, ok.data.token)).status, 200);
  assert.equal((await s.call('GET', '/me', undefined, ok.data.token)).status, 200);
  assert.equal((await s.call('GET', '/me', undefined, other)).data.code, 'signin');
  assert.equal((await s.call('POST', '/auth/login', { email: 'deb@example.com', key: key('7') })).status, 200);
  assert.equal((await s.call('POST', '/auth/logout', {}, ok.data.token)).status, 200);
  assert.equal((await s.call('GET', '/me', undefined, ok.data.token)).status, 401);
  assert.equal((await s.call('GET', '/me')).data.code, 'signin');
  assert.equal((await s.call('GET', '/me', undefined, 'x'.repeat(43))).data.code, 'signin');
});

test("server: each device sees the other device's changes, never its own echo, and nobody sees anyone else's", async () => {
  const s = server();
  const phone = (await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') })).data.token;
  const laptop = (await s.call('POST', '/auth/login', { email: 'deb@example.com', key: key('a') })).data.token;
  const pushed = await s.call('POST', '/sync', { changes: [
    { kind: 'k', id: 'work', json: '{"countries":["IN"]}' },
    { kind: 'job', id: 'gh-123', json: '{"id":"gh-123","stage":"saved"}' },
    { kind: 'kit', id: 'v_abc', json: '{"id":"v_abc","status":"ready"}' },
  ] }, phone);
  assert.equal(pushed.status, 200);
  const seq1 = pushed.data.seq;
  // The phone does not get its own changes back, but its cursor moves past them.
  const own = await s.call('GET', '/sync?since=0', undefined, phone);
  assert.deepEqual(own.data.changes, []);
  assert.equal(own.data.seq, seq1);
  // The laptop gets all three.
  const lap = await s.call('GET', '/sync?since=0', undefined, laptop);
  assert.deepEqual(lap.data.changes.map((c: any) => [c.kind, c.id, c.deleted]), [['k', 'work', false], ['job', 'gh-123', false], ['kit', 'v_abc', false]]);
  assert.equal(lap.data.changes[1].json, '{"id":"gh-123","stage":"saved"}');
  // The laptop moves the job and deletes the kit; the phone hears about both.
  await s.call('POST', '/sync', { changes: [{ kind: 'job', id: 'gh-123', json: '{"id":"gh-123","stage":"applied"}' }, { kind: 'kit', id: 'v_abc', deleted: true }] }, laptop);
  const ph = await s.call('GET', '/sync?since=' + seq1, undefined, phone);
  assert.deepEqual(ph.data.changes.map((c: any) => [c.id, c.deleted, c.json]), [['gh-123', false, '{"id":"gh-123","stage":"applied"}'], ['v_abc', true, null]]);
  // Another person sees nothing of Deb's.
  const inv = (await s.call('POST', '/admin/invites', {}, phone)).data.invite;
  const asha = (await s.call('POST', '/auth/signup', { email: 'asha@example.com', name: 'Asha', key: key('c'), invite: inv.code })).data.token;
  assert.deepEqual((await s.call('GET', '/sync?since=0', undefined, asha)).data.changes, []);
  await s.call('POST', '/sync', { changes: [{ kind: 'k', id: 'work', json: '{"countries":["GB"]}' }] }, asha);
  assert.deepEqual((await s.call('GET', '/sync?since=' + ph.data.seq, undefined, phone)).data.changes, []);
  // The admin sees counts, never content.
  const users = (await s.call('GET', '/admin/users', undefined, phone)).data.users;
  assert.deepEqual(users.map((u: any) => [u.email, u.kits, u.jobs]), [['deb@example.com', 0, 1], ['asha@example.com', 0, 0]]);
  assert.ok(!JSON.stringify(users).includes('countries'));
});

test('server: sync rejects bad changes and oversized items, and pages big pulls', async () => {
  const s = server();
  const t = (await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') })).data.token;
  assert.equal((await s.call('POST', '/sync', { changes: [{ kind: 'evil', id: 'x', json: '{}' }] }, t)).status, 400);
  assert.equal((await s.call('POST', '/sync', { changes: [{ kind: 'k', id: '../etc', json: '{}' }] }, t)).status, 400);
  assert.equal((await s.call('POST', '/sync', { changes: [{ kind: 'k', id: 'cv' }] }, t)).status, 400);
  assert.equal((await s.call('POST', '/sync', { changes: 'nope' }, t)).status, 400);
  assert.equal((await s.call('POST', '/sync', { changes: [{ kind: 'k', id: 'cv', json: 'x'.repeat(1_500_001) }] }, t)).data.code, 'size');
  // 450 small items arrive over two pulls.
  const many = Array.from({ length: 450 }, (_, i) => ({ kind: 'job', id: 'j' + i, json: '{"i":' + i + '}' }));
  await s.call('POST', '/sync', { changes: many.slice(0, 300) }, t);
  await s.call('POST', '/sync', { changes: many.slice(300) }, t);
  const other = (await s.call('POST', '/auth/login', { email: 'deb@example.com', key: key('a') })).data.token;
  const p1 = await s.call('GET', '/sync?since=0', undefined, other);
  assert.equal(p1.data.changes.length, 400);
  assert.equal(p1.data.more, true);
  const p2 = await s.call('GET', '/sync?since=' + p1.data.seq, undefined, other);
  assert.equal(p2.data.changes.length, 50);
  assert.equal(p2.data.more, false);
});

test('server: the admin pauses, resets and removes accounts', async () => {
  const s = server();
  const admin = (await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') })).data.token;
  const inv = (await s.call('POST', '/admin/invites', {}, admin)).data.invite;
  const ravi = await s.call('POST', '/auth/signup', { email: 'ravi@example.com', name: 'Ravi', key: key('b'), invite: inv.code });
  const id = ravi.data.user.id;
  await s.call('POST', '/sync', { changes: [{ kind: 'kit', id: 'v1', json: '{}' }] }, ravi.data.token);
  // Paused: signed out everywhere and cannot sign in.
  await s.call('PATCH', '/admin/users/' + id, { status: 'blocked' }, admin);
  assert.equal((await s.call('GET', '/me', undefined, ravi.data.token)).status, 401);
  assert.equal((await s.call('POST', '/auth/login', { email: 'ravi@example.com', key: key('b') })).data.code, 'blocked');
  await s.call('PATCH', '/admin/users/' + id, { status: 'active' }, admin);
  // Forgot the password: the admin makes a reset link that works once, for that email only, for two days.
  const r = (await s.call('POST', '/admin/users/' + id + '/reset', {}, admin)).data;
  assert.equal(r.email, 'ravi@example.com');
  assert.equal((await s.call('POST', '/auth/reset', { email: 'other@example.com', token: r.token, key: key('c') })).data.code, 'reset');
  const done = await s.call('POST', '/auth/reset', { email: 'ravi@example.com', token: r.token, key: key('c') });
  assert.equal(done.status, 200);
  assert.equal(done.data.user.email, 'ravi@example.com');
  assert.equal((await s.call('POST', '/auth/reset', { email: 'ravi@example.com', token: r.token, key: key('d') })).data.code, 'reset');
  assert.equal((await s.call('POST', '/auth/login', { email: 'ravi@example.com', key: key('b') })).status, 401);
  assert.equal((await s.call('POST', '/auth/login', { email: 'ravi@example.com', key: key('c') })).status, 200);
  const r2 = (await s.call('POST', '/admin/users/' + id + '/reset', {}, admin)).data;
  s.tick(3 * 86400000);
  assert.equal((await s.call('POST', '/auth/reset', { email: 'ravi@example.com', token: r2.token, key: key('e') })).data.code, 'reset');
  // Removing an account removes its data.
  assert.equal((await s.call('DELETE', '/admin/users/' + id, {}, admin)).status, 200);
  assert.equal(s.db.one('SELECT COUNT(*) AS n FROM records')!.n, 0);
  assert.equal((await s.call('POST', '/auth/login', { email: 'ravi@example.com', key: key('c') })).status, 401);
});

test('server: people can rename and delete their own account; the admin cannot delete theirs', async () => {
  const s = server();
  const admin = (await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') })).data.token;
  assert.equal((await s.call('PATCH', '/me', { name: '  Debashish   Bora ' }, admin)).data.user.name, 'Debashish Bora');
  assert.equal((await s.call('DELETE', '/me', { key: key('a') }, admin)).data.code, 'admin');
  const inv = (await s.call('POST', '/admin/invites', {}, admin)).data.invite;
  const t = (await s.call('POST', '/auth/signup', { email: 'asha@example.com', name: 'Asha', key: key('b'), invite: inv.code })).data.token;
  await s.call('POST', '/sync', { changes: [{ kind: 'k', id: 'cv', json: '{}' }] }, t);
  assert.equal((await s.call('DELETE', '/me', { key: key('9') }, t)).data.code, 'wrong');
  assert.equal((await s.call('DELETE', '/me', { key: key('b') }, t)).status, 200);
  assert.equal(s.db.one("SELECT COUNT(*) AS n FROM users WHERE email = 'asha@example.com'")!.n, 0);
  assert.equal(s.db.one('SELECT COUNT(*) AS n FROM records')!.n, 0);
});

test('server: only Shortlist may use it from a browser, and only with JSON', async () => {
  const s = server();
  const pre = await handle(new Request('https://a.example/auth/login', { method: 'OPTIONS', headers: { Origin: SITE } }), s.db, {});
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.match(pre.headers.get('Access-Control-Allow-Headers') || '', /Authorization/);
  const evil = await handle(new Request('https://a.example/auth/login', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), s.db, {});
  assert.equal(evil.headers.get('Access-Control-Allow-Origin'), null);
  const local = await handle(new Request('https://a.example/health', { headers: { Origin: 'http://localhost:4173' } }), s.db, {});
  assert.equal(local.headers.get('Access-Control-Allow-Origin'), 'http://localhost:4173');
  const post = await s.call('POST', '/auth/signup', { email: 'x@example.com', name: 'X', key: key('a') }, undefined, { Origin: 'https://evil.example' });
  assert.equal(post.data.code, 'origin');
  const form = await handle(new Request('https://a.example/auth/signup', { method: 'POST', headers: { Origin: SITE, 'Content-Type': 'text/plain' }, body: JSON.stringify({ email: 'x@example.com', name: 'X', key: key('a') }) }), s.db, {});
  assert.equal(form.status, 415);
  // A site listed in ALLOWED_ORIGINS works; one left out does not.
  const fork = await handle(new Request('https://a.example/health', { headers: { Origin: 'https://friend.github.io' } }), s.db, { ALLOWED_ORIGINS: 'https://friend.github.io, https://other.example' });
  assert.equal(fork.headers.get('Access-Control-Allow-Origin'), 'https://friend.github.io');
  assert.equal((await s.call('GET', '/nope', undefined, undefined)).status, 401);
  assert.equal((await s.call('POST', '/auth/signup', undefined)).data.code, 'email');
});

test('server: too many waiting requests and too many new accounts from one place are refused', async () => {
  const s = server();
  await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') }, undefined, { ip: '9.9.9.9' });
  for (let i = 0; i < 9; i++) assert.equal((await s.call('POST', '/auth/signup', { email: 'p' + i + '@example.com', name: 'P', key: key('b') }, undefined, { ip: '5.5.5.5' })).status, 200);
  assert.equal((await s.call('POST', '/auth/signup', { email: 'p9@example.com', name: 'P', key: key('b') }, undefined, { ip: '5.5.5.5' })).status, 200);
  assert.equal((await s.call('POST', '/auth/signup', { email: 'p10@example.com', name: 'P', key: key('b') }, undefined, { ip: '5.5.5.5' })).data.code, 'limited');
  s.tick(61 * 60000);
  assert.equal((await s.call('POST', '/auth/signup', { email: 'p10@example.com', name: 'P', key: key('b') }, undefined, { ip: '5.5.5.5' })).status, 200);
});

test('server: the shared do-not-contact list keeps fingerprints, and caps how many people write to one address', async () => {
  const s = server();
  const admin = (await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') })).data.token;
  const people: string[] = [admin];
  for (let i = 0; i < 6; i++) {
    const inv = (await s.call('POST', '/admin/invites', { email: 'p' + i + '@example.com' }, admin)).data.invite.code;
    people.push((await s.call('POST', '/auth/signup', { email: 'p' + i + '@example.com', name: 'P' + i, key: key('b'), invite: inv })).data.token);
  }
  const fp = (c: string) => c.repeat(64).slice(0, 64);
  const asha = fp('a1');
  const domain = fp('d2');
  // Only fingerprints are accepted, and only signed in.
  assert.equal((await s.call('POST', '/outreach/check', { h: [asha] })).status, 401);
  assert.equal((await s.call('POST', '/outreach/check', { h: ['asha@acme.example'] }, people[1])).status, 400);
  assert.deepEqual((await s.call('POST', '/outreach/check', { h: [asha, domain] }, people[1])).data, { blocked: {}, others: {}, cap: 5 });

  // Five people may write to one address in a week; the sixth is told it is busy.
  for (let i = 0; i < 5; i++) assert.equal((await s.call('POST', '/outreach/claim', { h: [asha, domain] }, people[i])).data.ok, true);
  assert.equal((await s.call('POST', '/outreach/claim', { h: [asha, domain] }, people[0])).data.ok, true, 'writing again yourself does not count twice');
  const busy = await s.call('POST', '/outreach/claim', { h: [asha, domain] }, people[5]);
  assert.deepEqual(busy.data, { ok: false, why: 'busy', others: 5 });
  assert.equal((await s.call('POST', '/outreach/check', { h: [asha] }, people[5])).data.others[asha], 5);
  s.tick(8 * 86400000);
  assert.equal((await s.call('POST', '/outreach/claim', { h: [asha, domain] }, people[5])).data.ok, true, 'a week later it is open again');

  // One "please remove me" blocks the address for everyone; a bounce does too, for a while.
  const bounced = fp('b3');
  const r = await s.call('POST', '/outreach/report', { items: [{ h: asha, kind: 'optout' }, { h: bounced, kind: 'bounce' }, { h: 'nope', kind: 'optout' }, { h: domain, kind: 'spam' }] }, people[2]);
  assert.deepEqual(r.data, { ok: true, saved: 2 });
  const check = await s.call('POST', '/outreach/check', { h: [asha, bounced, domain] }, people[3]);
  assert.deepEqual(check.data.blocked, { [asha]: 'optout', [bounced]: 'bounce' });
  assert.deepEqual((await s.call('POST', '/outreach/claim', { h: [bounced] }, people[4])).data, { ok: false, why: 'bounce' });
  // The domain fingerprint blocks the whole company when someone there asked.
  await s.call('POST', '/outreach/report', { items: [{ h: domain, kind: 'optout' }] }, people[1]);
  assert.deepEqual((await s.call('POST', '/outreach/claim', { h: [fp('c4'), domain] }, people[4])).data, { ok: false, why: 'optout' });
  // A later bounce report never weakens an opt-out.
  await s.call('POST', '/outreach/report', { items: [{ h: asha, kind: 'bounce' }] }, people[6]);
  assert.equal((await s.call('POST', '/outreach/check', { h: [asha] }, people[3])).data.blocked[asha], 'optout');
  // Bounces fade after four months; opt-outs stay.
  s.tick(130 * 86400000);
  const again = (await s.call('POST', '/auth/login', { email: 'p2@example.com', key: key('b') })).data.token;
  assert.deepEqual((await s.call('POST', '/outreach/check', { h: [asha, bounced] }, again)).data.blocked, { [asha]: 'optout' });
  // The table keeps no addresses at all.
  const rows = s.db.all('SELECT h FROM dnc');
  assert.ok(rows.every((x) => /^[0-9a-f]{64}$/.test(String(x.h))));
  // Deleting a person removes their claims and reports, but the list itself stays.
  const boss = (await s.call('POST', '/auth/login', { email: 'deb@example.com', key: key('a') })).data.token;
  const users = (await s.call('GET', '/admin/users', undefined, boss)).data.users;
  await s.call('DELETE', '/admin/users/' + users[3].id, {}, boss);
  assert.equal(Number(s.db.one('SELECT COUNT(*) AS n FROM dnc_reports WHERE user_id = ?', users[3].id)?.n), 0);
  assert.ok(Number(s.db.one('SELECT COUNT(*) AS n FROM dnc')?.n) >= 3);
});

test('server: emails sync between devices as their own kind, and the admin sees only a count', async () => {
  const s = server();
  const t = (await s.call('POST', '/auth/signup', { email: 'deb@example.com', name: 'Deb', key: key('a') })).data.token;
  const pushed = await s.call('POST', '/sync', { changes: [{ kind: 'mail', id: 'm1abc', json: JSON.stringify({ id: 'm1abc', to: 'asha@acme.example', status: 'sent' }) }] }, t);
  assert.equal(pushed.status, 200);
  const users = (await s.call('GET', '/admin/users', undefined, t)).data.users;
  assert.equal(users[0].mails, 1);
  assert.equal(JSON.stringify(users).includes('asha@acme.example'), false);
});
