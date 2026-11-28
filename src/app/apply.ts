// Applying with the helper: your details for application forms, your saved answers to common questions, the
// packet the helper fills a form with, and what happens when a site confirms an application.
import { raw } from './store.ts';
import { S, track, stageOf, trackedOf, home } from './main.ts';
import { studioStore, type Variant } from './studio-store.ts';
import { buildKit, kitFiles } from '../studio/kit.ts';
import { yearsOf, type Facts } from '../studio/facts.ts';
import { kb } from '../core/kb.ts';

/** What application forms ask about you. Filled from your facts; anything you change here wins. */
export interface ApplyProfile {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  country: string;
  linkedin: string;
  github: string;
  portfolio: string;
  currentTitle: string;
  currentCompany: string;
  years: string;
  school: string;
  degree: string;
}

/** Your answers to the questions most forms ask, plus answers the helper learned from forms you filled. */
export interface Answers {
  workAuth: 'yes' | 'no' | '';
  sponsorship: 'yes' | 'no' | '';
  relocate: 'yes' | 'no' | '';
  noticePeriod: string;
  currentSalary: string;
  expectedSalary: string;
  heardFrom: string;
  startDate: string;
  custom: { q: string; label: string; a: string; at: number }[];
}

export interface Proof {
  id: string;
  jobId: string;
  kitId: string;
  title: string;
  company: string;
  url: string;
  text: string;
  at: number;
  shot: boolean;
}

/** What the helper sends back when a site confirms an application. */
export interface HelperResult {
  id: string;
  jobId?: string;
  kitId?: string;
  title?: string;
  company?: string;
  url?: string;
  text?: string;
  at?: number;
  shot?: boolean;
  learned?: { q: string; label: string; a: string; key?: string }[];
}

export interface ApplyPacket {
  v: 1;
  id: string;
  job: { id: string; kitId: string; title: string; company: string; url: string; applyUrl: string; location: string };
  /** The countries your work rights answer is about, by name. The helper answers only for these. */
  where: string[];
  profile: ApplyProfile;
  answers: Answers;
  letter: string;
  files: { cv: { name: string; type: string; b64: string }; letter: { name: string; type: string; b64: string } };
}

const EMPTY_ANSWERS: Answers = { workAuth: '', sponsorship: '', relocate: '', noticePeriod: '', currentSalary: '', expectedSalary: '', heardFrom: 'Company website', startDate: '', custom: [] };

export function answers(): Answers {
  const a = raw.get<Partial<Answers>>('answers', {});
  return { ...EMPTY_ANSWERS, ...a, custom: Array.isArray(a.custom) ? a.custom : [] };
}

export function saveAnswers(a: Answers): void {
  raw.set('answers', { ...a, custom: a.custom.slice(0, 300) });
}

export function profileOverrides(): Partial<ApplyProfile> {
  return raw.get<Partial<ApplyProfile>>('applyProfile', {});
}

export function saveProfileOverrides(o: Partial<ApplyProfile>, base: ApplyProfile): void {
  // Only what differs from your facts is kept, so a later change to your facts still flows through.
  const keep: Partial<ApplyProfile> = {};
  for (const k of Object.keys(o) as (keyof ApplyProfile)[]) {
    const v = (o[k] || '').trim();
    if (v !== (base[k] || '')) keep[k] = v;
  }
  raw.set('applyProfile', keep);
}

/** Your details from your facts (or your CV), before any change you made. */
export function profileFromFacts(f: Facts | null = studioStore.facts()): ApplyProfile {
  const p = S.cv?.report.profile;
  const name = (f?.name || p?.name || '').trim();
  const parts = name.split(/\s+/).filter(Boolean);
  const links = [...(f?.links || []), ...(p?.links || [])];
  const linkedin = links.find((l) => /linkedin\.com/i.test(l)) || p?.linkedin || '';
  const github = links.find((l) => /github\.com/i.test(l)) || p?.github || '';
  const portfolio = links.find((l) => !/linkedin\.com|github\.com|mailto:/i.test(l)) || '';
  const loc = (f?.location || p?.location || '').trim();
  const locParts = loc.split(',').map((x) => x.trim()).filter(Boolean);
  const countryCode = f?.country || p?.country || (home().length === 1 ? home()[0] : '');
  const country = (countryCode && kb().countries.get(countryCode)?.name) || (locParts.length > 1 ? locParts[locParts.length - 1] : '');
  const role = f?.roles[0];
  const current = role && (role.end === 'present' || !role.end);
  const edu = f?.education[0];
  const years = f ? Math.floor(yearsOf(f)) : Math.floor(p?.totalYears || 0);
  const url = (u: string) => (u && !/^https?:\/\//i.test(u) ? 'https://' + u : u);
  return {
    firstName: parts[0] || '',
    lastName: parts.length > 1 ? parts.slice(1).join(' ') : '',
    fullName: name,
    email: f?.email || p?.email || '',
    phone: f?.phone || p?.phone || '',
    city: locParts[0] || '',
    country,
    linkedin: url(linkedin),
    github: url(github),
    portfolio: url(portfolio),
    currentTitle: current ? role!.title : '',
    currentCompany: current ? role!.company : '',
    years: years ? String(years) : '',
    school: edu?.school || '',
    degree: edu?.degree || '',
  };
}

export function applyProfile(): ApplyProfile {
  const base = profileFromFacts();
  const o = profileOverrides();
  const out = { ...base };
  for (const k of Object.keys(o) as (keyof ApplyProfile)[]) if (typeof o[k] === 'string') out[k] = o[k]!;
  if ((o.firstName !== undefined || o.lastName !== undefined) && o.fullName === undefined) out.fullName = (out.firstName + ' ' + out.lastName).trim();
  return out;
}

/** The countries you can work in, by name, for work rights questions. */
export function workCountries(): string[] {
  return home().map((c) => kb().countries.get(c)?.name || c);
}

/** What is still missing for most forms. */
export function missingDetails(p = applyProfile(), a = answers()): string[] {
  const out: string[] = [];
  if (!p.firstName || !p.lastName) out.push('your full name');
  if (!p.email) out.push('your email');
  if (!p.phone) out.push('your phone number');
  if (!p.city) out.push('your city');
  if (!a.noticePeriod) out.push('your notice period');
  if (!a.workAuth) out.push('whether you can work in your country');
  return out;
}

// ---------- the packet ----------

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The application form's own page, when the job link points at the job description instead. */
export function applyUrlOf(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    if (u.hostname === 'jobs.lever.co' && parts.length === 2) return u.origin + '/' + parts.join('/') + '/apply';
    if (u.hostname === 'jobs.ashbyhq.com' && parts.length === 2) return u.origin + '/' + parts.join('/') + '/application';
    if (u.hostname === 'apply.workable.com' && parts.length === 3 && parts[1] === 'j') return u.origin + '/' + parts.join('/') + '/apply/';
    return url;
  } catch {
    return url;
  }
}

export type PacketResult = { ok: true; packet: ApplyPacket } | { ok: false; why: string };

export function buildPacket(v: Variant): PacketResult {
  const f = studioStore.facts();
  if (!f) return { ok: false, why: 'Your facts are not set up yet. Open the CV studio first.' };
  if (!v.job.url) return { ok: false, why: 'This kit has no link to the job. Open the posting yourself and use the helper there.' };
  const kit = buildKit(f, v);
  if (!kit.truth.ok) return { ok: false, why: 'The truth check blocked a line in this CV. Open the kit and fix it first.' };
  if (!kit.letterTruth.ok) return { ok: false, why: 'The truth check blocked a line in the cover letter. Open the kit and fix it first.' };
  const files = kitFiles(kit, f, v.job.company || '', studioStore.prefs());
  return {
    ok: true,
    packet: {
      v: 1,
      id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      job: { id: v.jobId || v.id, kitId: v.id, title: v.job.title, company: v.job.company || '', url: v.job.url, applyUrl: applyUrlOf(v.job.url), location: v.job.location || '' },
      where: workCountries(),
      profile: applyProfile(),
      answers: answers(),
      letter: kit.letter,
      files: { cv: { name: files.cvName, type: 'application/pdf', b64: b64(files.cv) }, letter: { name: files.letterName, type: 'application/pdf', b64: b64(files.letter) } },
    },
  };
}

// ---------- after a site confirms ----------

export function proofs(): Proof[] {
  return raw.get<Proof[]>('proofs', []);
}

const normQ = (s: string) => s.toLowerCase().replace(/[*:?()]/g, ' ').replace(/\s+/g, ' ').trim();

const NEVER_KEEP = /\b(gender|sex|race|ethnic|ethnicity|hispanic|latin[oax]|veteran|disab\w*|pronouns?|sexual orientation|transgender|religio\w*|caste|date of birth|birth ?date|dob|marital|citizenship|nationality|criminal|convict\w*|ssn|social security|passport|aadhaar|aadhar|pan (card|number|no)|national (id|identity|insurance)|tax (id|number|file)|driver'?s licen[cs]e|licen[cs]e number|bank account|account number|iban|routing|credit card|debit card|card number|password)\b/;

// Answers to questions Shortlist knows by name, taken from a form only when you had not saved one yet.
const KNOWN: Record<string, 'noticePeriod' | 'currentSalary' | 'expectedSalary' | 'startDate' | 'heardFrom'> = { notice: 'noticePeriod', curSalary: 'currentSalary', expSalary: 'expectedSalary', start: 'startDate', heard: 'heardFrom' };

/** Answers you typed into forms the helper did not know, kept for the next form that asks the same. */
export function learn(items: { q: string; label: string; a: string; key?: string }[]): number {
  const a = answers();
  let n = 0;
  for (const it of items) {
    const known = it.key ? KNOWN[it.key] : undefined;
    if (known) {
      const value = String(it.a || '').trim().slice(0, 120);
      if (value && !a[known]) {
        a[known] = value;
        n++;
      }
      continue;
    }
    if (it.key) continue; // a yes or no about one place or one job is not a default for every form
    const q = normQ(it.q || it.label || '');
    const value = String(it.a || '').trim().slice(0, 500);
    if (!q || !value || q.length > 200) continue;
    // Questions about who you are, and anything that looks like an ID, account or card number, are never kept.
    if (NEVER_KEEP.test(q) || (value.match(/\d/g) || []).length >= 9) continue;
    const i = a.custom.findIndex((c) => c.q === q);
    const item = { q, label: String(it.label || it.q).slice(0, 200), a: value, at: Date.now() };
    if (i >= 0) {
      if (a.custom[i].a === value) continue;
      a.custom[i] = item;
    } else a.custom.unshift(item);
    n++;
  }
  if (n) saveAnswers(a);
  return n;
}

/** Records an application the helper saw confirmed: proof, kit status, tracker and learned answers. False when already recorded. */
export function recordResult(r: HelperResult): boolean {
  if (!r || typeof r.id !== 'string') return false;
  const list = proofs();
  if (list.some((p) => p.id === r.id)) return false;
  const v = r.kitId ? studioStore.variants().find((x) => x.id === r.kitId) : undefined;
  const jobId = r.jobId || v?.jobId || '';
  const title = r.title || v?.job.title || 'Job';
  const company = r.company || v?.job.company || '';
  const url = String(r.url || '').slice(0, 500);
  list.unshift({ id: r.id, jobId, kitId: r.kitId || '', title: String(title).slice(0, 200), company: String(company).slice(0, 120), url: /^https?:\/\//i.test(url) ? url : '', text: String(r.text || '').slice(0, 300), at: Number(r.at) || Date.now(), shot: !!r.shot });
  raw.set('proofs', list.slice(0, 300));
  if (v && v.status !== 'applied') {
    v.status = 'applied';
    studioStore.saveVariant(v);
  }
  const id = jobId || v?.id || r.id;
  const st = stageOf(id);
  if (st !== 'interview' && st !== 'offer' && st !== 'applied') track({ id, title, company, loc: v?.job.location || trackedOf(id)?.loc }, 'applied');
  if (r.learned?.length) learn(r.learned);
  return true;
}
