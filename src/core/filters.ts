// The filter model behind the Jobs screen: include or exclude anything, saved as named sets.
import type { Area, Family, JobType, Seniority, SourceId, WorkMode } from './types.ts';
import type { JobRow } from './row.ts';
import { kb } from './kb.ts';
import { normKey } from './text.ts';
import { fitOf } from './fit.ts';

export interface Filters {
  q: string;
  titleInc: string[];
  titleExc: string[];
  skills: string[];
  skillsAll: boolean;
  areas: Area[];
  countries: string[];
  cities: string[];
  modes: WorkMode[];
  seniority: Seniority[];
  types: JobType[];
  families: Family[];
  maxYears: number | null;
  salaryMin: number | null;
  salaryCur: string;
  salaryOnly: boolean;
  postedHours: number | null;
  offSources: SourceId[];
  companyInc: string[];
  companyExc: string[];
  visa: boolean;
  hideReposts: boolean;
  hideOld: boolean;
  /** Only jobs you can apply to ('yes'), also the unclear ones ('maybe'), or everything ('any'). Needs work countries. */
  fit: 'any' | 'yes' | 'maybe';
  sort: 'new' | 'match' | 'salary';
}

export function emptyFilters(): Filters {
  return {
    q: '', titleInc: [], titleExc: [], skills: [], skillsAll: false, areas: [], countries: [], cities: [],
    modes: [], seniority: [], types: [], families: [], maxYears: null, salaryMin: null, salaryCur: 'INR',
    salaryOnly: false, postedHours: null, offSources: [], companyInc: [], companyExc: [], visa: false,
    hideReposts: false, hideOld: false, fit: 'yes', sort: 'new',
  };
}

interface Query {
  all: string[][];
  none: string[];
}

/** "data analyst" -intern python|sql  ->  phrase, exclusion, either-or. */
export function parseQuery(q: string): Query {
  const all: string[][] = [];
  const none: string[] = [];
  const re = /(-?)"([^"]+)"|(-?)(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q))) {
    const neg = (m[1] || m[3]) === '-';
    const term = (m[2] || m[4] || '').trim();
    if (!term || term.toUpperCase() === 'OR' || term.toUpperCase() === 'AND') continue;
    if (neg) none.push(normKey(term));
    else all.push(term.split('|').map((t) => normKey(t)).filter(Boolean));
  }
  return { all: all.filter((a) => a.length), none: none.filter(Boolean) };
}

function hay(r: JobRow): string {
  if (r.hay) return r.hay;
  const names = r.skills.map((id) => kb().skills[id]?.name || '').join(' ');
  r.hay = ' ' + normKey(r.title + ' ' + r.company + ' ' + names + ' ' + r.loc) + ' ';
  return r.hay;
}

function hasWord(h: string, term: string): boolean {
  return h.includes(' ' + term + ' ') || h.includes(' ' + term);
}

export interface Compiled {
  test(r: JobRow): boolean;
}

export function compile(f: Filters, now: number, home: string[] = []): Compiled {
  const useFit = home.length > 0 && f.fit !== 'any';
  const q = parseQuery(f.q);
  const tInc = f.titleInc.map(normKey).filter(Boolean);
  const tExc = f.titleExc.map(normKey).filter(Boolean);
  const cInc = f.companyInc.map(normKey).filter(Boolean);
  const cExc = f.companyExc.map(normKey).filter(Boolean);
  const skillIds = f.skills.map((s) => kb().skillByName.get(s.toLowerCase())).filter((x): x is number => x !== undefined);
  const areas = new Set(f.areas);
  const countries = new Set(f.countries.map((c) => c.toUpperCase()));
  const cities = new Set(f.cities.map((c) => c.toLowerCase()));
  const modes = new Set(f.modes);
  const sen = new Set(f.seniority);
  const types = new Set(f.types);
  const fams = new Set(f.families);
  const off = new Set(f.offSources);
  const since = f.postedHours ? now - f.postedHours * 3600 : 0;
  return {
    test(r: JobRow): boolean {
      if (off.has(r.src)) return false;
      if (useFit) {
        const fr = fitOf(r, home).fit;
        if (fr === 'no' || (fr === 'maybe' && f.fit === 'yes')) return false;
      }
      if (since && Math.max(r.posted, r.seen) < since) return false;
      if (areas.size && !r.areas.some((a) => areas.has(a))) return false;
      if (countries.size && !r.countries.some((c) => countries.has(c)) && !(r.mode === 'remote' && r.areas.includes('remote'))) return false;
      if (cities.size && !r.cities.some((c) => cities.has(c.toLowerCase()))) return false;
      if (modes.size && !modes.has(r.mode)) return false;
      if (sen.size && !sen.has(r.seniority)) return false;
      if (types.size && !types.has(r.type)) return false;
      if (fams.size && !fams.has(r.family)) return false;
      if (f.visa && r.visa !== 'yes') return false;
      if (f.hideReposts && r.flags & 1) return false;
      if (f.hideOld && r.flags & 2) return false;
      if (f.maxYears !== null && r.years > f.maxYears) return false;
      if (f.salaryMin) {
        if (!r.sal) {
          if (f.salaryOnly) return false;
        } else if (r.sal.cur === f.salaryCur) {
          if ((r.sal.amax || r.sal.amin) < f.salaryMin) return false;
        } else if (f.salaryOnly) return false;
      } else if (f.salaryOnly && !r.sal) return false;
      const title = ' ' + normKey(r.title) + ' ';
      if (tInc.length && !tInc.some((t) => title.includes(' ' + t + ' ') || title.includes(' ' + t))) return false;
      if (tExc.length && tExc.some((t) => title.includes(' ' + t + ' ') || title.includes(' ' + t))) return false;
      if (cInc.length || cExc.length) {
        const c = ' ' + normKey(r.company) + ' ';
        if (cInc.length && !cInc.some((t) => c.includes(' ' + t))) return false;
        if (cExc.length && cExc.some((t) => c.includes(' ' + t))) return false;
      }
      if (skillIds.length) {
        const set = new Set(r.skills);
        if (f.skillsAll ? !skillIds.every((s) => set.has(s)) : !skillIds.some((s) => set.has(s))) return false;
      }
      if (q.all.length || q.none.length) {
        const h = hay(r);
        for (const alts of q.all) if (!alts.some((t) => hasWord(h, t))) return false;
        for (const t of q.none) if (hasWord(h, t)) return false;
      }
      return true;
    },
  };
}

/** Counts how many filter groups are switched on, for the badge on the filter button. */
export function activeCount(f: Filters): number {
  let n = 0;
  if (f.q.trim()) n++;
  for (const k of ['titleInc', 'titleExc', 'skills', 'areas', 'countries', 'cities', 'modes', 'seniority', 'types', 'families', 'offSources', 'companyInc', 'companyExc'] as const) if (f[k].length) n++;
  if (f.maxYears !== null) n++;
  if (f.salaryMin) n++;
  if (f.postedHours) n++;
  if (f.visa) n++;
  if (f.hideReposts) n++;
  if (f.hideOld) n++;
  return n;
}
