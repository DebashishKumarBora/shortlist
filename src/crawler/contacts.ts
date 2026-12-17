// Careers inboxes from companies' own websites (careers@, jobs@, hr@ and the like), for Outreach. A few pages per
// company, robots.txt respected, each company rechecked once a month. Only role addresses on the company's own
// domain are kept: never people, never another site's addresses.
import type { Http } from '../sources/http.ts';
import { emailsIn, isRoleAddress, usable } from '../outreach/contacts.ts';
import { companyDomain } from '../core/company.ts';

export interface SiteContact {
  /** Addresses found, possibly none. */
  e: string[];
  /** When the site was last read (seconds). */
  at: number;
}

const PAGES = ['/careers', '/contact', '/jobs'];
const RECHECK = 30 * 86400;

/** Plain text from a page, with mailto: links kept as addresses. */
export function pageText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<a\b[^>]*href=["']mailto:([^"'?]+)[^"']*["'][^>]*>/gi, ' $1 ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#64;|&commat;|&#x40;/gi, '@')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** The careers inboxes a page lists for its own domain. */
export function careersIn(html: string, domain: string): string[] {
  const out = new Set<string>();
  for (const c of emailsIn(pageText(html))) {
    const d = c.email.split('@')[1] || '';
    if ((d === domain || d.endsWith('.' + domain)) && isRoleAddress(c.email) && usable(c.email)) out.add(c.email);
  }
  return Array.from(out).slice(0, 3);
}

async function readSite(domain: string, http: Http): Promise<string[]> {
  for (const p of PAGES) {
    const url = 'https://' + domain + p;
    try {
      if (!(await http.allowed(url))) continue;
      const found = careersIn(await http.text(url), domain);
      if (found.length) return found;
    } catch {
      /* no such page */
    }
  }
  return [];
}

export interface ContactsPass {
  jobs: Iterable<{ company: string; url: string; applyUrl?: string }>;
  known: Record<string, SiteContact>;
  http: Http;
  /** Seconds. */
  now: number;
  /** Milliseconds: stop starting new sites after this. */
  deadline: number;
  max: number;
  log?: (s: string) => void;
}

/** Reads the sites due for a check and returns everything known, dropping companies no longer hiring. */
export async function contactsPass(o: ContactsPass): Promise<{ contacts: Record<string, SiteContact>; checked: number; found: number }> {
  const urls = new Map<string, string[]>();
  for (const j of o.jobs) {
    let l = urls.get(j.company);
    if (!l) urls.set(j.company, (l = []));
    if (l.length < 40) l.push(j.url, j.applyUrl || '');
  }
  const domains = new Set<string>();
  for (const [company, list] of urls) {
    const d = companyDomain(list, company);
    if (d) domains.add(d);
  }
  const contacts: Record<string, SiteContact> = {};
  for (const d of domains) if (o.known[d]) contacts[d] = o.known[d];
  const due = Array.from(domains).filter((d) => !contacts[d] || o.now - contacts[d].at > RECHECK).slice(0, o.max);
  let checked = 0;
  let found = 0;
  let next = 0;
  const worker = async () => {
    while (next < due.length && Date.now() < o.deadline) {
      const d = due[next++];
      const e = await readSite(d, o.http);
      contacts[d] = { e, at: o.now };
      checked++;
      if (e.length) found++;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  o.log?.('Company sites: checked ' + checked + ', careers inboxes on ' + found + '.');
  return { contacts, checked, found };
}

/** What the app reads: only companies with an address. */
export function contactsFile(contacts: Record<string, SiteContact>, now: number): { v: 1; at: number; domains: Record<string, string[]> } {
  const domains: Record<string, string[]> = {};
  for (const [d, c] of Object.entries(contacts)) if (c.e.length) domains[d] = c.e;
  return { v: 1, at: now, domains };
}
