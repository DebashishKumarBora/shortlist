// The connection to the accounts server: where it is, the session, and JSON calls with errors a person can read.
// Without a server address in cloud.json, Shortlist runs as before: everything stays in this browser.
import { raw } from '../store.ts';

export interface CloudUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  status: 'active' | 'pending' | 'blocked';
  created: number;
  lastSeen: number;
}

export interface CloudSession {
  token: string;
  user: CloudUser;
}

export class CloudError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = '',
  ) {
    super(message);
  }
}

let base = '';

/** The server's address, or '' when accounts are not set up for this copy of Shortlist. */
export function cloudUrl(): string {
  return base;
}

export function setCloudUrl(url: string): void {
  base = /^https?:\/\/[^\s"'<>]+$/.test(url) ? url.replace(/\/+$/, '') : '';
}

/** Reads cloud.json next to the app. Any problem means no accounts, never a broken app. */
export async function loadCloudConfig(): Promise<string> {
  try {
    const r = await fetch('cloud.json', { cache: 'no-store' });
    if (r.ok) {
      const j = (await r.json()) as { url?: unknown };
      setCloudUrl(typeof j.url === 'string' ? j.url : '');
    }
  } catch {
    base = '';
  }
  return base;
}

const SESSION = 'cloud.session';

export function session(): CloudSession | null {
  const s = raw.get<CloudSession | null>(SESSION, null);
  return s && typeof s.token === 'string' && s.user ? s : null;
}

export function setSession(s: CloudSession | null): void {
  if (s) raw.set(SESSION, s);
  else raw.del(SESSION);
}

export function me(): CloudUser | null {
  return session()?.user || null;
}

export function isAdmin(): boolean {
  return me()?.role === 'admin';
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const s = session();
  if (s) headers.Authorization = 'Bearer ' + s.token;
  let res: Response;
  try {
    res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  } catch {
    throw new CloudError(0, 'No connection to the Shortlist server. Check your internet and try again.', 'offline');
  }
  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  if (!res.ok) throw new CloudError(res.status, typeof data?.error === 'string' ? data.error : 'The server did not answer properly. Try again.', typeof data?.code === 'string' ? data.code : '');
  return data as T;
}
