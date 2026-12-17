// Everything a person saves stays in their own browser. Every read and write is guarded, because storage can be blocked.
import { emptyFilters, type Filters } from '../core/filters.ts';
import type { CvReport, CvSummary } from '../ats/index.ts';

const P = 'shortlist.';
const WIPE_KEYS = ['filters', 'sets', 'activeSet', 'saved', 'hidden', 'hiddenCo', 'cv', 'theme', 'lastVisit', 'work', 'logos'];

/** Other modules register their own keys so "Delete everything" really deletes everything. */
export function registerKeys(...keys: string[]): void {
  for (const k of keys) if (!WIPE_KEYS.includes(k)) WIPE_KEYS.push(k);
}

export const raw = { get, set, del, text };
const memory = new Map<string, string>();

/** Hears every change to a stored value, as JSON text before and after (null when absent). Sync uses it. */
type Listener = (key: string, before: string | null, after: string | null) => void;
const listeners: Listener[] = [];
let quiet = 0;

export function onStoreChange(fn: Listener): void {
  listeners.push(fn);
}

/** Runs fn without telling the listeners: for changes that came from the server. */
export function quietly<T>(fn: () => T): T {
  quiet++;
  try {
    return fn();
  } finally {
    quiet--;
  }
}

/** A stored value as its JSON text, or null. */
function text(key: string): string | null {
  try {
    const v = localStorage.getItem(P + key);
    if (v !== null) return v;
  } catch {
    /* blocked storage: fall back to memory */
  }
  return memory.has(key) ? memory.get(key)! : null;
}

function tell(key: string, before: string | null, after: string | null): void {
  if (quiet || !listeners.length || before === after) return;
  for (const l of listeners) {
    try {
      l(key, before, after);
    } catch {
      /* a listener must never break saving */
    }
  }
}

function get<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(P + key);
    if (v === null) return memory.has(key) ? (JSON.parse(memory.get(key)!) as T) : fallback;
    return JSON.parse(v) as T;
  } catch {
    try {
      return memory.has(key) ? (JSON.parse(memory.get(key)!) as T) : fallback;
    } catch {
      return fallback;
    }
  }
}

function set(key: string, value: unknown): void {
  const s = JSON.stringify(value);
  const before = listeners.length && !quiet ? text(key) : null;
  memory.set(key, s);
  try {
    localStorage.setItem(P + key, s);
  } catch {
    /* storage full or blocked: memory copy keeps the session working */
  }
  tell(key, before, s);
}

function del(key: string): void {
  const before = listeners.length && !quiet ? text(key) : null;
  memory.delete(key);
  try {
    localStorage.removeItem(P + key);
  } catch {
    /* ignore */
  }
  if (before !== null) tell(key, before, null);
}

export interface FilterSet {
  id: string;
  name: string;
  filters: Filters;
  seenAt: number;
}

/** Where a person can work. An empty list means they chose to see every job. */
export interface WorkPrefs {
  countries: string[];
  at: number;
}

/** Where a job stands in your search. Saved jobs from earlier versions have no stage and count as saved. */
export type Stage = 'saved' | 'applied' | 'interview' | 'offer' | 'closed';

export interface SavedJob {
  id: string;
  title: string;
  company: string;
  at: number;
  stage?: Stage;
  /** When it last moved to its stage. */
  moved?: number;
  loc?: string;
  note?: string;
  /** Your match when you saved it. */
  match?: number;
  /** A link to the posting, for jobs added by hand. */
  url?: string;
  /** When you applied (seconds), and the furthest stage it reached, kept when it closes. For Insights. */
  appliedAt?: number;
  reached?: Stage;
  /** Your interview: when (ms), who with, and their email for the thank-you note. */
  interviewAt?: number;
  interviewWith?: string;
  interviewEmail?: string;
  /** Notes from your interview, for the thank-you email: what you talked about. */
  interviewTopic?: string;
}

export const store = {
  filters(): Filters {
    return { ...emptyFilters(), ...get<Partial<Filters>>('filters', {}) };
  },
  setFilters(f: Filters) {
    set('filters', f);
  },
  sets(): FilterSet[] {
    return get<FilterSet[]>('sets', []).map((s) => ({ ...s, filters: { ...emptyFilters(), ...s.filters } }));
  },
  setSets(s: FilterSet[]) {
    set('sets', s);
  },
  activeSet(): string {
    return get<string>('activeSet', '');
  },
  setActiveSet(id: string) {
    set('activeSet', id);
  },
  saved(): SavedJob[] {
    return get<SavedJob[]>('saved', []);
  },
  setSaved(s: SavedJob[]) {
    set('saved', s.slice(0, 500));
  },
  logos(): boolean {
    return get<boolean>('logos', true);
  },
  setLogos(on: boolean) {
    set('logos', on);
  },
  hidden(): string[] {
    return get<string[]>('hidden', []);
  },
  setHidden(s: string[]) {
    set('hidden', s.slice(-2000));
  },
  hiddenCompanies(): string[] {
    return get<string[]>('hiddenCo', []);
  },
  setHiddenCompanies(s: string[]) {
    set('hiddenCo', s);
  },
  cv(): { report: CvReport; summary: CvSummary; at: number } | null {
    return get('cv', null);
  },
  setCv(v: { report: CvReport; summary: CvSummary; at: number } | null) {
    if (v) set('cv', v);
    else del('cv');
  },
  work(): WorkPrefs | null {
    return get<WorkPrefs | null>('work', null);
  },
  setWork(w: WorkPrefs | null) {
    if (w) set('work', w);
    else del('work');
  },
  theme(): string {
    return get<string>('theme', 'system');
  },
  setTheme(t: string) {
    set('theme', t);
  },
  lastVisit(): number {
    return get<number>('lastVisit', 0);
  },
  setLastVisit(t: number) {
    set('lastVisit', t);
  },
  wipe() {
    for (const k of WIPE_KEYS) del(k);
  },
  exportAll(): Record<string, unknown> {
    return {
      app: 'shortlist',
      version: 2,
      exportedAt: new Date().toISOString(),
      work: this.work(),
      filters: this.filters(),
      sets: this.sets(),
      saved: this.saved(),
      hidden: this.hidden(),
      hiddenCompanies: this.hiddenCompanies(),
      facts: get('facts', null),
      variants: get('variants', []),
      studioPrefs: get('studioPrefs', null),
      mails: get('mails', []),
      outreach: get('outreach', null),
      dnc: get('dnc', []),
      contacts: get('contacts', {}),
      stories: get('stories', []),
      practice: get('practice', {}),
      cv: this.cv() ? { file: this.cv()!.report.file, summary: this.cv()!.summary } : null,
    };
  },
  /** Restores a backup from "Download my data". Your CV file itself is not in it: add it again in the ATS check. */
  importAll(data: Record<string, unknown>): string[] {
    if (!data || data.app !== 'shortlist') throw new Error('This is not a Shortlist backup.');
    const done: string[] = [];
    const put = (key: string, value: unknown, label: string, ok: (v: unknown) => boolean) => {
      if (value !== undefined && value !== null && ok(value)) {
        set(key, value);
        done.push(label);
      }
    };
    put('work', data.work, 'where you can work', (v) => typeof v === 'object' && Array.isArray((v as { countries?: unknown }).countries));
    put('filters', data.filters, 'filters', (v) => typeof v === 'object');
    put('sets', data.sets, 'saved searches', Array.isArray);
    put('saved', data.saved, 'saved jobs', Array.isArray);
    put('hidden', data.hidden, 'hidden jobs', Array.isArray);
    put('hiddenCo', data.hiddenCompanies, 'hidden companies', Array.isArray);
    put('facts', data.facts, 'your facts', (v) => typeof v === 'object' && Array.isArray((v as { roles?: unknown }).roles));
    put('variants', data.variants, 'tailored CVs', Array.isArray);
    put('studioPrefs', data.studioPrefs, 'studio settings', (v) => typeof v === 'object');
    put('mails', data.mails, 'emails', Array.isArray);
    put('outreach', data.outreach, 'outreach settings', (v) => typeof v === 'object');
    put('dnc', data.dnc, 'do-not-contact list', Array.isArray);
    put('contacts', data.contacts, 'contacts', (v) => typeof v === 'object');
    put('stories', data.stories, 'interview stories', Array.isArray);
    put('practice', data.practice, 'practice scores', (v) => typeof v === 'object');
    return done;
  },
};
