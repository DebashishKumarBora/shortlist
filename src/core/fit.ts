// "Can I apply?" for one job, given the countries a person can work in.
import { kb } from './kb.ts';
import { deniedIn, reachIncludes, reachLabel, type Reach } from './reach.ts';

export type Fit = 'yes' | 'maybe' | 'no';

export interface FitResult {
  fit: Fit;
  /** Short reason for a tag or a detail line, such as "Remote, open to India" or "US only". */
  why: string;
  /** What decided it. */
  basis: 'place' | 'remote-stated' | 'remote-read' | 'remote-guess' | 'remote-hours' | 'remote-unclear' | 'unknown' | 'none';
}

export interface FitInput {
  mode: string;
  countries: string[];
  reach?: Reach;
}

// Usual UTC offsets, so a job that only asks for working hours can be matched to where you live.
export const UTC_OFFSETS: Record<string, [number, number]> = {
  IN: [5.5, 5.5], LK: [5.5, 5.5], NP: [5.75, 5.75], PK: [5, 5], BD: [6, 6], AE: [4, 4], OM: [4, 4], SA: [3, 3], QA: [3, 3], KW: [3, 3], BH: [3, 3],
  SG: [8, 8], MY: [8, 8], PH: [8, 8], CN: [8, 8], HK: [8, 8], TW: [8, 8], ID: [7, 9], TH: [7, 7], VN: [7, 7], JP: [9, 9], KR: [9, 9],
  AU: [8, 11], NZ: [12, 13], GB: [0, 1], IE: [0, 1], PT: [0, 1], ES: [1, 2], FR: [1, 2], DE: [1, 2], NL: [1, 2], BE: [1, 2], CH: [1, 2],
  AT: [1, 2], IT: [1, 2], SE: [1, 2], NO: [1, 2], DK: [1, 2], PL: [1, 2], CZ: [1, 2], FI: [2, 3], EE: [2, 3], LV: [2, 3], LT: [2, 3],
  RO: [2, 3], BG: [2, 3], GR: [2, 3], UA: [2, 3], TR: [3, 3], IL: [2, 3], EG: [2, 3], ZA: [2, 2], NG: [1, 1], KE: [3, 3],
  US: [-8, -4], CA: [-8, -3.5], MX: [-7, -5], BR: [-5, -3], AR: [-3, -3], CO: [-5, -5], CL: [-4, -3], PE: [-5, -5],
};

const US_HOURS: [number, number] = [-10, -3];
const EU_HOURS: [number, number] = [-1.5, 3];

function names(ccs: string[]): string {
  const K = kb();
  const n = ccs.map((c) => (c === 'US' ? 'the US' : c === 'GB' ? 'the UK' : K.countries.get(c)?.name || c));
  if (n.length <= 2) return n.join(' and ');
  return n.slice(0, 2).join(', ') + ' and ' + (n.length - 2) + ' more';
}

function hoursNote(tz: [number, number] | undefined): string {
  if (!tz) return '';
  if (tz[0] >= US_HOURS[0] && tz[1] <= US_HOURS[1]) return 'asks for US working hours';
  if (tz[0] >= EU_HOURS[0] && tz[1] <= EU_HOURS[1]) return 'asks for European working hours';
  return '';
}

/** A narrow working-hours window (six hours or less) that one of these countries sits inside. */
export function tzFits(tz: [number, number] | undefined, countries: string[], anyWidth = false): boolean {
  if (!tz || (!anyWidth && tz[1] - tz[0] > 6)) return false;
  return countries.some((c) => {
    const o = UTC_OFFSETS[c];
    return !!o && o[0] <= tz[1] + 0.01 && o[1] >= tz[0] - 0.01;
  });
}

/** What the hours alone say for these countries. A window you must live in decides either way ("UTC+5 to UTC+9");
 *  hours you must work decide only when they are yours; hours that are only mentioned decide nothing. */
export function tzVerdict(r: { tz?: [number, number]; tzk?: 's' | 'r' }, countries: string[]): 'yes' | 'no' | undefined {
  if (!r.tz || !r.tzk) return undefined;
  const known = countries.filter((c) => UTC_OFFSETS[c]);
  if (!known.length) return undefined;
  if (r.tzk === 's') return tzFits(r.tz, known, true) ? 'yes' : 'no';
  return tzFits(r.tz, known) ? 'yes' : undefined;
}

function windowLabel(tz: [number, number]): string {
  const f = (x: number) => 'UTC' + (x >= 0 ? '+' : '') + (Number.isInteger(x) ? x : x.toFixed(1));
  return tz[0] === tz[1] ? f(tz[0]) : f(tz[0]) + ' to ' + f(tz[1]);
}

/** Decides whether someone who can work in `home` countries can apply. Empty `home` means no preference: always yes. */
export function fitOf(r: FitInput, home: string[]): FitResult {
  if (!home.length) return { fit: 'yes', why: '', basis: 'none' };
  const here = r.countries.filter((c) => home.includes(c));
  const homeName = names(home.slice(0, 1));
  if (r.mode !== 'remote') {
    if (here.length) return { fit: 'yes', why: 'In ' + names(here), basis: 'place' };
    if (r.countries.length) return { fit: 'no', why: 'In ' + names(r.countries), basis: 'place' };
    return { fit: 'maybe', why: 'Location not listed', basis: 'unknown' };
  }
  const reach = r.reach || { allow: [], how: 0 as const };
  // Places the posting rules out come first: "anywhere except India", "we cannot hire in India".
  const open = home.filter((c) => !deniedIn(reach.deny, c));
  if (!open.length) return { fit: 'no', why: 'Remote, not open to ' + homeName, basis: reach.how === 2 ? 'remote-stated' : 'remote-read' };
  // "Work from anywhere, as long as you're located in a US time zone": a window you must live in limits even "anywhere".
  if (reach.tzk === 's' && tzVerdict(reach, open) === 'no') return { fit: 'no', why: 'Remote, ' + windowLabel(reach.tz!) + ' only', basis: 'remote-hours' };
  if (here.some((c) => open.includes(c)) && !reach.allow.length) return { fit: 'yes', why: 'Remote, open to ' + names(here.filter((c) => open.includes(c))), basis: 'remote-stated' };
  if (reachIncludes(reach.allow, open)) {
    const basis = reach.weak ? 'remote-guess' : reach.how === 2 ? 'remote-stated' : 'remote-read';
    if (reach.allow.includes('*')) return reach.weak ? { fit: 'maybe', why: 'Remote, may hire worldwide', basis } : { fit: 'yes', why: 'Remote, open worldwide', basis };
    const direct = reach.allow.filter((a) => open.includes(a));
    return { fit: 'yes', why: (reach.weak ? 'Remote, likely open to ' : 'Remote, open to ') + (direct.length ? names(direct) : reachLabel(reach.allow.filter((a) => a[0] === '@').slice(0, 1))), basis };
  }
  if (reach.allow.length) {
    const label = reachLabel(reach.allow);
    if (reach.weak) return { fit: 'no', why: 'Likely ' + label + ' only', basis: 'remote-guess' };
    return { fit: 'no', why: label + ' only', basis: reach.how === 2 ? 'remote-stated' : 'remote-read' };
  }
  // Only working hours are asked for, and they are yours: "Remote (APAC time zone)" for someone in India.
  const tv = tzVerdict(reach, open);
  if (tv === 'yes') return { fit: 'yes', why: 'Remote, works in your time zone', basis: 'remote-hours' };
  if (tv === 'no') return { fit: 'no', why: 'Remote, ' + windowLabel(reach.tz!) + ' only', basis: 'remote-hours' };
  const hours = hoursNote(reach.tz);
  return { fit: 'maybe', why: hours ? 'Remote, ' + hours : 'Remote, location not stated', basis: 'remote-unclear' };
}

/** Counts behind "jobs you can apply to", per country, written by the crawler so Home can show them instantly. */
export interface FitSummary {
  anywhere: { n: number; d: number; fam: Record<string, number> };
  unclear: { n: number; d: number; fam: Record<string, number> };
  unknown: number;
  /** Per country: jobs, jobs from the last day, companies (including anywhere jobs), fields, and top places. */
  c: Record<string, { n: number; d: number; co: number; h: number; fam: Record<string, number>; where: Record<string, number> }>;
  /** Per country, corrections to the shared buckets: anywhere jobs that rule the country out (a, ad, af),
   *  and unclear jobs that are not unclear for it, because they rule it out or ask for its working hours (u). */
  not?: Record<string, { a: number; ad: number; af: Record<string, number>; u: number }>;
}

export interface FitCounts {
  yes: number;
  today: number;
  companies: number;
  unclear: number;
  here: number;
  remote: number;
  fam: [string, number][];
  where: [string, number][];
}

/** Adds up the summary for the countries someone can work in. Several countries can overlap, so totals are capped. */
export function fitCounts(s: FitSummary, home: string[], total: number): FitCounts {
  const fam = new Map<string, number>();
  const where = new Map<string, number>();
  let n = 0;
  let today = 0;
  let companies = 0;
  let here = 0;
  for (const cc of home) {
    const c = s.c[cc];
    if (!c) continue;
    n += c.n;
    today += c.d;
    companies = Math.max(companies, c.co);
    for (const [f, x] of Object.entries(c.fam)) fam.set(f, (fam.get(f) || 0) + x);
    here += c.h || 0;
    for (const [w, x] of Object.entries(c.where)) where.set(w, (where.get(w) || 0) + x);
  }
  // Anywhere jobs that rule out every one of your countries. With several countries this is at most the smallest count.
  const nots = home.map((cc) => s.not?.[cc] || { a: 0, ad: 0, af: {}, u: 0 });
  const least = (k: 'a' | 'ad' | 'u') => (nots.length ? Math.min(...nots.map((x) => x[k])) : 0);
  const anyN = Math.max(0, s.anywhere.n - least('a'));
  const anyD = Math.max(0, s.anywhere.d - least('ad'));
  for (const [f, x] of Object.entries(s.anywhere.fam)) {
    const minus = nots.length ? Math.min(...nots.map((y) => y.af[f] || 0)) : 0;
    if (x - minus > 0) fam.set(f, (fam.get(f) || 0) + x - minus);
  }
  if (anyN) where.set('remote:*', anyN);
  const yes = Math.min(total, n + anyN);
  return {
    yes,
    today: today + anyD,
    companies,
    unclear: Math.max(0, s.unclear.n - least('u')),
    here: Math.min(here, yes),
    remote: Math.max(0, yes - here),
    fam: Array.from(fam.entries()).sort((a, b) => b[1] - a[1]),
    where: Array.from(where.entries()).sort((a, b) => b[1] - a[1]),
  };
}
