// Who to write to about a job: addresses the posting or the company's own website publish, people you add
// yourself, and the usual shapes of a company address when you know a person's name. Nothing is looked up
// behind your back, and an address shape that was only guessed is never written to without your say-so.

export type ContactSource = 'post' | 'site' | 'you' | 'guess' | 'hunter';
export type ContactRole = 'recruiter' | 'hiring' | 'peer' | 'careers' | 'other';

export interface Contact {
  email: string;
  name?: string;
  role: ContactRole;
  src: ContactSource;
  /** Where it was found: the page, or a few words of the posting around it. */
  from?: string;
  /** The posting asks for applications by email at this address. */
  apply?: boolean;
  /** An address shape guessed from a name. */
  guess?: boolean;
  /** Checked: the domain takes email (MX), or a lookup service verified the address. */
  checked?: 'mx' | 'verified' | 'no-mx';
}

const EMAIL = /[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}/g;

// Addresses no recruiter reads, and addresses of the hiring software rather than the company.
const NOT_LOCAL = /^(no-?reply|do-?not-?reply|donotreply|noreply\d*|bounces?|mailer-daemon|postmaster|hostmaster|webmaster|abuse|privacy|gdpr|dpo|data-?protection|legal|compliance|security|unsubscribe|optout|accessibility|billing|invoices?|payments?|accounts-?payable|press|media|pr|investors?|ir|support|help|helpdesk|customer-?(care|service|support)|care|feedback|sales|partners?|partnerships?|marketing|newsletter|news|notifications?|alerts?|example|test|user|name|email|your-?(name|email)|firstname|first\.last|jane|john|johndoe|janedoe)$/i;
const NOT_DOMAIN = /(^|\.)(example\.(com|org|net)|test\.com|domain\.com|email\.com|yourcompany\.com|company\.com|sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|greenhouse\.io|lever\.co|hire\.lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|workablemail\.com|myworkday\.com|workday\.com|icims\.com|taleo\.net|successfactors\.(com|eu)|recruitee\.com|jobvite\.com|bamboohr\.com|zohorecruit\.(com|in)|freshteam\.com|linkedin\.com|indeed\.com|naukri\.com|glassdoor\.com|github\.com|users\.noreply\.github\.com)$/i;
const FILE_TLD = /\.(png|jpe?g|gif|svg|webp|avif|ico|bmp|css|js|json|pdf|docx?|zip|mp4|webm)$/i;
const CAREERS = /^(careers?|jobs?|hr|hrd|hrteam|hr-?team|hr\.?india|talent|talents|talent-?acquisition|ta|recruit(ing|ment|er|ers)?|hiring|people|people-?ops|peopleops|apply|applications?|resumes?|cv|cvs|join|joinus|join-?us|work|workwithus|work-?with-?us|opportunit(y|ies)|staffing|placements?|campus|internships?|humanresources|human-?resources)([._-]?(in|india|us|uk|team|\d+))?$/i;
const APPLY_CONTEXT = /\b(send|e-?mail|mail|share|forward|submit|drop|apply)\b[^.\n]{0,40}\b(cv|cvs|resume|résumé|resumes|profile|profiles|application|portfolio|details)\b|\b(apply|applications?)\b[^.\n]{0,12}\b(at|to|on|via)\b\s*$/i;
const RECRUITER_CONTEXT = /\b(recruiter|recruiting|talent acquisition|talent partner|hr (manager|executive|business partner)|human resources|hiring (manager|team)|contact person|point of contact|reach out to|questions\??)\b/i;

/** Lower case, trimmed, and only when it looks like a real address. */
export function normEmail(s: string): string {
  const e = String(s || '').trim().replace(/^mailto:/i, '').replace(/[?#].*$/, '').toLowerCase();
  return validEmail(e) ? e : '';
}

const EMAIL_ONE = new RegExp('^' + EMAIL.source + '$');

export function validEmail(e: string): boolean {
  if (!e || e.length > 200) return false;
  const m = e.match(EMAIL_ONE);
  if (!m) return false;
  const [local, domain] = e.split('@');
  if (!local || !domain || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  return !FILE_TLD.test(domain);
}

export function domainOf(email: string): string {
  return (email.split('@')[1] || '').toLowerCase();
}

const NOT_NAME = /^(info|contact|contacts|admin|office|team|hello|hi|mail|enquir(y|ies)|inquir(y|ies)|general|reception|ops|operations|founders?|ceo|cto|director|manager|owner|desk|service|services|business|official|india|global)$/i;

/** A first name from a personal address ("ravi@", "asha.rao@"), for the greeting; '' for inboxes and initials. */
export function nameFromAddress(email: string): string {
  const local = (String(email || '').split('@')[0] || '').toLowerCase();
  if (!local || CAREERS.test(local) || NOT_LOCAL.test(local)) return '';
  const first = local.split(/[._-]/)[0];
  if (!/^[a-z]{3,20}$/.test(first) || NOT_NAME.test(first) || CAREERS.test(first)) return '';
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** A careers inbox rather than a person: careers@, jobs@, hr@, talent@ and the like. */
export function isRoleAddress(email: string): boolean {
  return CAREERS.test(email.split('@')[0] || '');
}

/** Whether an address is worth writing to at all. */
export function usable(email: string): boolean {
  const e = normEmail(email);
  if (!e) return false;
  const [local, domain] = e.split('@');
  return !NOT_LOCAL.test(local) && !NOT_DOMAIN.test(domain);
}

/** "hr [at] acme [dot] com" and "hr(at)acme(dot)com" read as addresses; plain " at " does not, it is too common. */
export function unmask(text: string): string {
  return String(text || '')
    .replace(/\s*[[({]\s*(?:at|@)\s*[\])}]\s*/gi, '@')
    .replace(/\s*[[({]\s*(?:dot|\.)\s*[\])}]\s*/gi, '.');
}

/** Every usable address in a posting, with the words around it and whether it is where applications go. */
export function emailsIn(text: string): Contact[] {
  const src = unmask(text);
  const out: Contact[] = [];
  const seen = new Set<string>();
  // Its own copy of the pattern: a shared global one loses its place when another check uses it.
  const re = new RegExp(EMAIL.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const email = normEmail(m[0].replace(/[.]+$/, ''));
    if (!email || seen.has(email) || !usable(email)) continue;
    seen.add(email);
    const before = src.slice(Math.max(0, m.index - 90), m.index);
    const after = src.slice(m.index + m[0].length, m.index + m[0].length + 40);
    const around = (before + m[0] + after).replace(/\s+/g, ' ').trim();
    // Only the sentence the address sits in: "To apply, send your CV to X. Questions? Ask Y" makes X, not Y, the inbox.
    const lastLine = before.split(/\n|[.!?]\s/).pop() || '';
    const apply = APPLY_CONTEXT.test(lastLine) || /\b(cv|resume|application)s?\b/i.test(lastLine);
    const role: ContactRole = isRoleAddress(email) ? 'careers' : RECRUITER_CONTEXT.test(lastLine + ' ' + after) || apply ? 'recruiter' : 'other';
    out.push({ email, role, src: 'post', from: around.slice(0, 160), apply });
  }
  // Where applications go first, then people named as recruiters, then careers inboxes.
  const rank = (c: Contact) => (c.apply ? 0 : 3) + (c.role === 'recruiter' ? 0 : c.role === 'careers' ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

/** The company's own email domain, from its website ("acme.com"), never from a job board or hiring software. */
export function siteDomain(site: string): string {
  let s = String(site || '').trim().toLowerCase();
  if (!s) return '';
  if (/^https?:\/\//.test(s)) {
    try {
      s = new URL(s).hostname;
    } catch {
      return '';
    }
  }
  s = s.replace(/^www\d?\./, '').replace(/\/.*$/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,24}$/.test(s) || NOT_DOMAIN.test(s) || /(^|\.)(google|gstatic|googleusercontent|cloudfront|amazonaws|akamaihd|cdn|imgix)\./.test(s)) return '';
  return s;
}

/** The parts of a person's name for an address: accents dropped, letters only. */
function nameParts(name: string): { first: string; last: string } {
  const clean = String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(dr|mr|mrs|ms|miss|prof)\.?\s+/g, '')
    .replace(/[^a-z\s'-]/g, ' ')
    .replace(/['-]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  return { first: clean[0] || '', last: clean.length > 1 ? clean[clean.length - 1] : '' };
}

/** The usual shapes of a work address, most common first. Each one is a guess until checked. */
export function guesses(name: string, domain: string): Contact[] {
  const d = siteDomain(domain);
  const { first, last } = nameParts(name);
  if (!d || !first) return [];
  const shapes = last
    ? [first + '.' + last, first, first + last, first[0] + last, first[0] + '.' + last, first + '_' + last, last + '.' + first, first + last[0], last]
    : [first];
  const seen = new Set<string>();
  const out: Contact[] = [];
  for (const s of shapes) {
    const email = normEmail(s + '@' + d);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    out.push({ email, name: name.trim(), role: 'recruiter', src: 'guess', guess: true });
  }
  return out;
}

/** The people worth reaching for a job, with searches you open yourself. Shortlist never scrapes LinkedIn. */
export interface Persona {
  role: ContactRole;
  title: string;
  why: string;
  /** What to search for on LinkedIn. */
  query: string;
  linkedin: string;
  web: string;
}

const MANAGER: Record<string, string> = {
  eng: 'Engineering Manager', data: 'Analytics Manager', design: 'Design Manager', product: 'Head of Product', pm: 'Program Manager',
  marketing: 'Marketing Manager', sales: 'Sales Manager', cs: 'Customer Success Manager', finance: 'Finance Manager', hr: 'HR Manager',
  ops: 'Operations Manager', legal: 'Legal Counsel', health: 'Nurse Manager', edu: 'Academic Head', hw: 'Hardware Engineering Manager',
  research: 'Research Lead', consult: 'Engagement Manager', exec: 'Chief of Staff', other: 'Hiring Manager',
};

export function cleanCompany(name: string): string {
  return String(name || '').replace(/([\s,]+(pvt\.?|private|ltd\.?|limited|inc\.?|llc|llp|plc|gmbh|corp\.?|corporation))+$/i, '').trim();
}

export function personas(job: { title: string; company: string; family?: string }): Persona[] {
  const co = cleanCompany(job.company);
  const title = String(job.title || '').replace(/\s*[([].*?[)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const core = title.replace(/^(senior|sr\.?|junior|jr\.?|lead|principal|staff|associate|head of|chief)\s+/i, '');
  const li = (q: string) => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(q);
  const web = (q: string) => 'https://www.google.com/search?q=' + encodeURIComponent('site:linkedin.com/in ' + q);
  const mk = (role: ContactRole, t: string, why: string, q: string): Persona => ({ role, title: t, why, query: q, linkedin: li(q), web: web('"' + co + '" ' + q.replace(co, '').trim()) });
  return [
    mk('recruiter', 'Recruiter or talent partner', 'They screen applications first and can move yours to the top of the pile.', 'recruiter OR "talent acquisition" ' + co),
    mk('hiring', 'The hiring manager: ' + (MANAGER[job.family || 'other'] || 'Hiring Manager'), 'The person you would work for. A short, specific note from you stands out from the pile.', (MANAGER[job.family || 'other'] || 'manager') + ' ' + co),
    mk('peer', 'Someone already doing this job', 'Ask about the team, or whether they would refer you. Referrals are hired far more often than cold applicants.', core + ' ' + co),
  ];
}

/** One list per job: posting first, then the company site, then people you added; no address twice. */
export function mergeContacts(...lists: Contact[][]): Contact[] {
  const out: Contact[] = [];
  const seen = new Map<string, Contact>();
  for (const l of lists) {
    for (const c of l) {
      const e = normEmail(c.email);
      if (!e) continue;
      const had = seen.get(e);
      if (had) {
        // Keep what each source knew: a name from you, "apply here" from the posting.
        if (!had.name && c.name) had.name = c.name;
        if (c.apply) had.apply = true;
        if (had.guess && !c.guess) {
          had.guess = false;
          had.src = c.src;
        }
        continue;
      }
      const copy = { ...c, email: e };
      seen.set(e, copy);
      out.push(copy);
    }
  }
  return out;
}

/** The address an email should go to by default: never a guess, and an "apply here" address before anything else. */
export function bestContact(list: Contact[]): Contact | null {
  const ok = list.filter((c) => !c.guess && c.checked !== 'no-mx');
  return ok.find((c) => c.apply) || ok.find((c) => c.role === 'recruiter' && c.src === 'you') || ok.find((c) => c.role === 'recruiter') || ok.find((c) => c.role === 'careers') || ok[0] || null;
}
