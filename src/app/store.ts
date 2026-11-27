// Everything a person saves stays in their own browser. Every read and write is guarded, because storage can be blocked.
import { emptyFilters, type Filters } from '../core/filters.ts';
import type { CvReport, CvSummary } from '../ats/index.ts';

const P = 'shortlist.';
const memory = new Map<string, string>();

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
  memory.set(key, s);
  try {
    localStorage.setItem(P + key, s);
  } catch {
    /* storage full or blocked: memory copy keeps the session working */
  }
}

function del(key: string): void {
  memory.delete(key);
  try {
    localStorage.removeItem(P + key);
  } catch {
    /* ignore */
  }
}

export interface FilterSet {
  id: string;
  name: string;
  filters: Filters;
  seenAt: number;
}

export interface SavedJob {
  id: string;
  title: string;
  company: string;
  at: number;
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
    set('saved', s);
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
    for (const k of ['filters', 'sets', 'activeSet', 'saved', 'hidden', 'hiddenCo', 'cv', 'theme', 'lastVisit']) del(k);
  },
  exportAll(): Record<string, unknown> {
    return { filters: this.filters(), sets: this.sets(), saved: this.saved(), hidden: this.hidden(), hiddenCompanies: this.hiddenCompanies(), cv: this.cv() ? { file: this.cv()!.report.file, summary: this.cv()!.summary } : null };
  },
};
