// Signing in. Your password never leaves this device: it becomes a key here (PBKDF2, 600,000 rounds, salted with
// your email), and only that key goes to the server, which stores a salted hash of it.
import { call, session, setSession, type CloudSession, type CloudUser, CloudError } from './api.ts';

export const MIN_PASSWORD = 8;
const ROUNDS = 600000;

export async function passwordKey(email: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('shortlist/v1/' + email.trim().toLowerCase()), iterations: ROUNDS }, base, 256);
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function checkPassword(p: string): string {
  if (p.length < MIN_PASSWORD) return 'Use at least ' + MIN_PASSWORD + ' characters.';
  if (p.length > 200) return 'That password is too long.';
  return '';
}

export async function signUp(name: string, email: string, password: string, invite: string): Promise<CloudSession> {
  const key = await passwordKey(email, password);
  const s = await call<CloudSession>('POST', '/auth/signup', { name, email, key, invite: invite || undefined });
  setSession(s);
  return s;
}

export async function signIn(email: string, password: string): Promise<CloudSession> {
  const key = await passwordKey(email, password);
  const s = await call<CloudSession>('POST', '/auth/login', { email, key });
  setSession(s);
  return s;
}

export async function resetPassword(email: string, token: string, password: string): Promise<CloudSession> {
  const key = await passwordKey(email, password);
  const s = await call<CloudSession>('POST', '/auth/reset', { email, token, key });
  setSession(s);
  return s;
}

export async function inviteInfo(code: string): Promise<{ valid: boolean; email?: string }> {
  return call('GET', '/invite?code=' + encodeURIComponent(code));
}

export async function serverHealth(): Promise<{ ok: boolean; firstAccount: boolean } | null> {
  try {
    return await call('GET', '/health');
  } catch {
    return null;
  }
}

/** Your account as the server sees it now. Null when the session has ended; throws only when offline. */
export async function refreshMe(): Promise<CloudUser | null> {
  const s = session();
  if (!s) return null;
  try {
    const r = await call<{ user: CloudUser }>('GET', '/me');
    setSession({ ...s, user: r.user });
    return r.user;
  } catch (e) {
    if (e instanceof CloudError && (e.status === 401 || e.code === 'blocked')) {
      if (e.code === 'blocked') setSession({ ...s, user: { ...s.user, status: 'blocked' } });
      return e.code === 'blocked' ? { ...s.user, status: 'blocked' } : null;
    }
    throw e;
  }
}

export async function renameMe(name: string): Promise<void> {
  const s = session();
  const r = await call<{ user: CloudUser }>('PATCH', '/me', { name });
  if (s) setSession({ ...s, user: r.user });
}

export async function changePassword(current: string, next: string): Promise<void> {
  const s = session();
  if (!s) return;
  const [key, newKey] = await Promise.all([passwordKey(s.user.email, current), passwordKey(s.user.email, next)]);
  await call('POST', '/me/password', { key, newKey });
}

export async function deleteAccount(password: string): Promise<void> {
  const s = session();
  if (!s) return;
  await call('DELETE', '/me', { key: await passwordKey(s.user.email, password) });
}

/** Tells the server this device is signing out. Never fails: the local sign-out happens anyway. */
export async function endSession(): Promise<void> {
  try {
    await call('POST', '/auth/logout', {});
  } catch {
    /* offline or already ended */
  }
  setSession(null);
}
