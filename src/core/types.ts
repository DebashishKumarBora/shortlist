// Shared shapes for the crawler, the index and the app.
import type { Reach } from './reach.ts';

export type Area = 'in' | 'us' | 'ca' | 'uk' | 'eu' | 'apac' | 'mea' | 'latam' | 'remote' | 'xx';
export type Family =
  | 'eng' | 'data' | 'design' | 'product' | 'pm' | 'marketing' | 'sales' | 'cs' | 'finance'
  | 'hr' | 'ops' | 'legal' | 'health' | 'edu' | 'hw' | 'research' | 'consult' | 'exec' | 'other';
export type Seniority = 'intern' | 'entry' | 'mid' | 'senior' | 'lead' | 'manager' | 'director' | 'exec';
export type WorkMode = 'remote' | 'hybrid' | 'onsite' | '';
export type JobType = 'full-time' | 'part-time' | 'contract' | 'internship' | 'temporary' | '';
export type SourceId =
  | 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters' | 'workable' | 'recruitee' | 'workday'
  | 'site' | 'remotive' | 'arbeitnow'
  | 'himalayas' | 'remotejobs' | 'workingnomads' | 'jobicy' | 'remoteok' | 'fourdayweek';
export type Period = 'year' | 'month' | 'week' | 'day' | 'hour';

export interface RawSalary {
  min?: number;
  max?: number;
  currency?: string;
  period?: string;
  text?: string;
}

/** What a source adapter hands back for one posting, before cleaning. */
export interface RawJob {
  src: SourceId;
  board: string;
  sid: string;
  company: string;
  title: string;
  url: string;
  applyUrl?: string;
  location?: string;
  locations?: string[];
  country?: string;
  remote?: boolean | null;
  workplace?: string;
  posted?: number;
  updated?: number;
  descHtml?: string;
  descText?: string;
  dept?: string;
  employmentType?: string;
  levelHint?: string;
  salary?: RawSalary;
  /** For two-step sources: the posting needs a second request for its description. */
  detailRef?: string;
  /** The company's logo, when a job feed gives one. */
  logo?: string;
}

export interface Place {
  city?: string;
  state?: string;
  country?: string;
  area?: Area;
}

export interface Salary {
  min?: number;
  max?: number;
  cur: string;
  per: Period;
  /** Yearly equivalents, used for filters and sorting. */
  amin?: number;
  amax?: number;
  text?: string;
}

/** A cleaned posting, as the index stores it. */
export interface Job {
  id: string;
  src: SourceId;
  board: string;
  sid: string;
  company: string;
  title: string;
  url: string;
  applyUrl?: string;
  locText: string;
  places: Place[];
  mode: WorkMode;
  scope?: string;
  /** For remote jobs: the countries and regions it hires in, and how we know. */
  reach?: Reach;
  areas: Area[];
  posted: number;
  firstSeen: number;
  updated?: number;
  salary?: Salary;
  type: JobType;
  seniority: Seniority;
  family: Family;
  dept?: string;
  skills: number[];
  req: number[];
  pref: number[];
  years?: number;
  degree?: number;
  visa?: 'yes' | 'no';
  reqText?: string;
  desc?: string;
  fp: string;
  flags: number;
  also?: string[];
  /** Normalizer version that produced this job. Older jobs are re-read after an upgrade. */
  nv?: number;
  /** The company's logo, when a job feed gives one. */
  logo?: string;
}

export const FLAG = {
  REPOST: 1,
  OLD: 2,
  DETAIL: 4,
  SAMPLE: 8,
  NO_DESC: 16,
} as const;

export const DEGREE = { none: 0, school: 1, diploma: 2, bachelor: 3, master: 4, doctorate: 5 } as const;
export const DEGREE_NAMES = ['No degree', 'High school', 'Diploma', "Bachelor's", "Master's", 'Doctorate'];
