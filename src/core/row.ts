// The compact row format the index files use, and the decoded shape the app works with.
import type { Area, Family, Job, JobType, Period, Seniority, SourceId, WorkMode } from './types.ts';
import { decodeReach, encodeReach, type Reach } from './reach.ts';

export const MODES: WorkMode[] = ['', 'remote', 'hybrid', 'onsite'];
export const SENIORITY: Seniority[] = ['intern', 'entry', 'mid', 'senior', 'lead', 'manager', 'director', 'exec'];
export const TYPES: JobType[] = ['', 'full-time', 'part-time', 'contract', 'internship', 'temporary'];
// New sources go at the end: rows store the position.
export const SOURCES: SourceId[] = ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'workday', 'site', 'remotive', 'arbeitnow', 'himalayas', 'remotejobs', 'workingnomads', 'jobicy', 'remoteok', 'fourdayweek'];
export const FAMILIES: Family[] = ['eng', 'data', 'design', 'product', 'pm', 'marketing', 'sales', 'cs', 'finance', 'hr', 'ops', 'legal', 'health', 'edu', 'hw', 'research', 'consult', 'exec', 'other'];
export const AREAS: Area[] = ['in', 'us', 'ca', 'uk', 'eu', 'apac', 'mea', 'latam', 'remote', 'xx'];
export const PERIODS: Period[] = ['year', 'month', 'week', 'day', 'hour'];

export type Row = [
  string, string, number, string, string, string, number, number, number,
  [number, number, number, number] | 0, number, number, number, number,
  number[], number[], number, number, number, number, number, string, string?,
];

export interface JobRow {
  id: string;
  title: string;
  company: string;
  loc: string;
  countries: string[];
  cities: string[];
  mode: WorkMode;
  posted: number;
  seen: number;
  sal?: { amin: number; amax: number; cur: string; per: Period };
  seniority: Seniority;
  type: JobType;
  src: SourceId;
  family: Family;
  skills: number[];
  req: number[];
  years: number;
  degree: number;
  visa: '' | 'yes' | 'no';
  flags: number;
  also: number;
  areas: Area[];
  /** Remote jobs: where it hires. */
  reach?: Reach;
  hay?: string;
}

export interface Dicts {
  companies: string[];
  currencies: string[];
  /** Per company: its site ("acme.com"), a logo link from a job feed, or ''. Older indexes have none. */
  logos?: string[];
}

export function encodeRow(j: Job, label: string, dict: { company(n: string): number; currency(c: string): number }): Row {
  const sal = j.salary && (j.salary.amin || j.salary.amax)
    ? ([j.salary.amin || 0, j.salary.amax || 0, dict.currency(j.salary.cur), PERIODS.indexOf(j.salary.per)] as [number, number, number, number])
    : 0;
  return [
    j.id,
    j.title,
    dict.company(j.company),
    label,
    Array.from(new Set(j.places.map((p) => p.country).filter(Boolean))).join(','),
    Array.from(new Set(j.places.map((p) => p.city).filter(Boolean))).join('|'),
    MODES.indexOf(j.mode),
    Math.floor(j.posted / 60),
    Math.floor(j.firstSeen / 60),
    sal,
    SENIORITY.indexOf(j.seniority),
    TYPES.indexOf(j.type),
    SOURCES.indexOf(j.src),
    FAMILIES.indexOf(j.family),
    j.skills.slice(0, 40),
    j.req.slice(0, 30),
    j.years ?? -1,
    j.degree ?? -1,
    j.visa === 'yes' ? 1 : j.visa === 'no' ? 2 : 0,
    j.flags,
    j.also ? j.also.length : 0,
    j.areas.join(','),
    encodeReach(j.reach),
  ];
}

export function decodeRow(r: Row, d: Dicts): JobRow {
  const s = r[9];
  return {
    id: r[0],
    title: r[1],
    company: d.companies[r[2]] || '',
    loc: r[3],
    countries: r[4] ? r[4].split(',') : [],
    cities: r[5] ? r[5].split('|') : [],
    mode: MODES[r[6]] || '',
    posted: r[7] * 60,
    seen: r[8] * 60,
    sal: s ? { amin: s[0], amax: s[1], cur: d.currencies[s[2]] || '', per: PERIODS[s[3]] || 'year' } : undefined,
    seniority: SENIORITY[r[10]] || 'mid',
    type: TYPES[r[11]] || '',
    src: SOURCES[r[12]] || 'site',
    family: FAMILIES[r[13]] || 'other',
    skills: r[14] || [],
    req: r[15] || [],
    years: r[16],
    degree: r[17],
    visa: r[18] === 1 ? 'yes' : r[18] === 2 ? 'no' : '',
    flags: r[19],
    also: r[20],
    areas: (r[21] ? r[21].split(',') : ['xx']) as Area[],
    reach: decodeReach(r[22]),
  };
}
