// Do not contact: addresses and whole company domains you never want emailed, plus a list shared by everyone who
// uses this copy of Shortlist. When someone asks one Shortlist user to stop, nobody using it writes to them again.
// The shared list holds only fingerprints (SHA-256), never the addresses themselves.
import { normEmail } from './contacts.ts';

/** "@acme.com" blocks a whole company; anything else must be one full address. */
export function normEntry(s: string): string {
  const t = String(s || '').trim().toLowerCase();
  const dom = t.match(/^@?([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/);
  if (dom && !t.includes('@', 1) && (t.startsWith('@') || !t.includes('@'))) return '@' + dom[1];
  return normEmail(t);
}

/** Whether an address is on a list of entries (addresses and "@domain" entries). */
export function listed(email: string, entries: Iterable<string>): boolean {
  const e = normEmail(email);
  if (!e) return false;
  const dom = '@' + e.split('@')[1];
  for (const x of entries) {
    if (x === e || x === dom) return true;
    // A subdomain counts as the company: "@acme.com" covers "hr@in.acme.com".
    if (x.startsWith('@') && dom.endsWith('.' + x.slice(1))) return true;
  }
  return false;
}

const SALT = 'shortlist-dnc-v1:';

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The fingerprint the shared list keeps for an address or a domain. */
export async function fingerprint(entry: string): Promise<string> {
  const e = normEntry(entry);
  return e ? sha256Hex(SALT + e) : '';
}

/** The fingerprints to check for an address: the address itself and its domain. */
export async function fingerprintsFor(email: string): Promise<{ email: string; domain: string }> {
  const e = normEmail(email);
  if (!e) return { email: '', domain: '' };
  return { email: await fingerprint(e), domain: await fingerprint('@' + e.split('@')[1]) };
}
