// Small helpers on the Web Crypto API, which Cloudflare Workers, Node and browsers all share.

const enc = new TextEncoder();

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

export function fromHex(s: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(s.length >> 1));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function base64url(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** A session or reset token: 32 random bytes, URL-safe. */
export function newToken(): string {
  return base64url(randomBytes(32));
}

/** Invite codes: letters and digits that cannot be misread (no 0, O, 1, I). */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newCode(n = 12): string {
  const b = randomBytes(n);
  let s = '';
  for (const x of b) s += CODE_ALPHABET[x & 31];
  return s;
}

export function newId(): string {
  return toHex(randomBytes(12));
}

export async function sha256(s: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}

/** The stored password check: HMAC of the key the browser derived (slowly, with PBKDF2) under a random salt. */
export async function passwordHash(saltHex: string, key: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', fromHex(saltHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', k, enc.encode(key)));
}

/** Compares two strings in time that does not depend on where they differ. */
export function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
