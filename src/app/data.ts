// Loads the static job index in small pieces: only the regions and job fields a search needs.
import { decodeRow, AREAS, FAMILIES, type JobRow, type Row, type Dicts } from '../core/row.ts';
import { bucketOf } from '../core/hash.ts';
import type { Filters } from '../core/filters.ts';
import type { Area, Family } from '../core/types.ts';
import { kb } from '../core/kb.ts';
import type { FitSummary } from '../core/fit.ts';

export interface Meta {
  v: number;
  builtAt: number;
  sample: boolean;
  totals: { jobs: number; companies: number; newToday: number };
  counts: Record<string, Record<string, number>>;
  bySource: Record<string, number>;
  buckets: number;
  dict: Dicts;
}

export interface Stats {
  builtAt: number;
  sample?: boolean;
  run?: { boardsDue: number; boardsOk: number; boardsFailed: number; added: number; updated: number; closed: number; details: number; jobs: number; seconds: number };
  http?: { requests: number; errors: number; bytes: number };
  boards?: { total: number; healthy: number; failing: number };
  history?: { t: number; total: number; added: number; closed: number; sec: number }[];
}

export interface SourceRow {
  k: string;
  s: string;
  n: string;
  u: string;
  st: 'ok' | 'error' | 'gone' | 'new';
  j: number;
  l: number;
  e?: string;
  user?: boolean;
}

export interface Detail {
  u: string;
  a?: string;
  d?: string;
  r?: string;
  p?: string[];
  st?: string;
  dp?: string;
  lt: string;
  src: string;
  b: string;
  al?: string[];
  ev?: string;
}

const BASE = 'data/';
let meta: Meta | null = null;
const rows = new Map<string, JobRow>();
const loadedShards = new Set<string>();
const pending = new Map<string, Promise<void>>();
const details = new Map<number, Promise<Record<string, Detail>>>();
let latestIds: string[] = [];

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(BASE + path, { cache: 'no-cache' });
  if (!res.ok) throw new Error('Could not load ' + path + ' (' + res.status + ')');
  return (await res.json()) as T;
}

export async function loadMeta(): Promise<Meta> {
  meta = await getJson<Meta>('meta.json');
  return meta;
}

export function getMeta(): Meta | null {
  return meta;
}

export async function loadStats(): Promise<Stats | null> {
  try {
    return await getJson<Stats>('stats.json');
  } catch {
    return null;
  }
}

let fitSummary: FitSummary | null = null;
export async function loadFit(): Promise<FitSummary | null> {
  if (fitSummary) return fitSummary;
  try {
    fitSummary = await getJson<FitSummary>('fit.json');
  } catch {
    fitSummary = null;
  }
  return fitSummary;
}

export async function loadSources(): Promise<SourceRow[]> {
  try {
    return await getJson<SourceRow[]>('sources.json');
  } catch {
    return [];
  }
}

function addRows(list: Row[]): string[] {
  const ids: string[] = [];
  for (const r of list) {
    if (!rows.has(r[0])) rows.set(r[0], decodeRow(r, meta!.dict));
    ids.push(r[0]);
  }
  return ids;
}

export async function loadLatest(): Promise<JobRow[]> {
  if (!latestIds.length) latestIds = addRows(await getJson<Row[]>('latest.json'));
  return latestIds.map((id) => rows.get(id)!).filter(Boolean);
}

/** Which shard files a set of filters needs. */
export function shardsFor(f: Filters, home: string[] = []): { keys: string[]; size: number; narrowed: boolean } {
  if (!meta) return { keys: [], size: 0, narrowed: false };
  const K = kb();
  let areas = new Set<Area>(f.areas);
  for (const c of f.countries) {
    const a = K.countries.get(c.toUpperCase())?.area;
    if (a) areas.add(a);
  }
  if (areas.size && (f.modes.includes('remote') || f.countries.length)) areas.add('remote');
  if (home.length && f.fit !== 'any') {
    // Jobs you can apply to live in your countries' shards plus the remote shard: regions always include their members' areas.
    const fitAreas = new Set<Area>(['remote']);
    for (const c of home) {
      const a = K.countries.get(c)?.area;
      if (a) fitAreas.add(a);
    }
    const both = new Set(Array.from(areas).filter((a) => fitAreas.has(a)));
    areas = areas.size && both.size ? both : fitAreas;
  }
  const fams = new Set<Family>(f.families);
  const narrowed = areas.size > 0 || fams.size > 0;
  const keys: string[] = [];
  let size = 0;
  for (const a of AREAS) {
    if (areas.size && !areas.has(a)) continue;
    const byFam = meta.counts[a];
    if (!byFam) continue;
    for (const fam of FAMILIES) {
      if (fams.size && !fams.has(fam)) continue;
      const n = byFam[fam];
      if (!n) continue;
      keys.push(a + '-' + fam);
      size += n;
    }
  }
  return { keys, size, narrowed };
}

export async function loadShards(keys: string[], onProgress?: (done: number, total: number) => void): Promise<void> {
  let done = 0;
  await Promise.all(
    keys.map(async (k) => {
      if (loadedShards.has(k)) {
        done++;
        return;
      }
      let p = pending.get(k);
      if (!p) {
        p = getJson<Row[]>('shards/' + k + '.json').then((list) => {
          addRows(list);
          loadedShards.add(k);
        });
        pending.set(k, p);
      }
      await p;
      done++;
      onProgress?.(done, keys.length);
    }),
  );
}

/** Rows available for a search: the shards it needs if loaded, otherwise the latest jobs. */
export function rowsFor(keys: string[]): JobRow[] {
  if (keys.length && keys.every((k) => loadedShards.has(k))) {
    const set = new Set<string>();
    const out: JobRow[] = [];
    for (const r of rows.values()) {
      const fam = r.family;
      if (r.areas.some((a) => keys.includes(a + '-' + fam)) && !set.has(r.id)) {
        set.add(r.id);
        out.push(r);
      }
    }
    return out;
  }
  return latestIds.map((id) => rows.get(id)!).filter(Boolean);
}

export function rowById(id: string): JobRow | undefined {
  return rows.get(id);
}

export async function detailOf(id: string): Promise<Detail | null> {
  if (!meta) return null;
  const b = bucketOf(id, meta.buckets);
  let p = details.get(b);
  if (!p) {
    p = getJson<Record<string, Detail>>('detail/' + b + '.json').catch(() => ({}));
    details.set(b, p);
  }
  const all = await p;
  return all[id] || null;
}

export function allLoadedRows(): JobRow[] {
  return Array.from(rows.values());
}

/** How many jobs are loaded, without copying them. */
export function loadedCount(): number {
  return rows.size;
}

let logoMap: Map<string, string> | null = null;
/** A company's site or feed logo from the index, or '' when there is none. */
export function logoOf(company: string): string {
  if (!meta) return '';
  if (!logoMap) {
    logoMap = new Map();
    const logos = meta.dict.logos || [];
    meta.dict.companies.forEach((n, i) => {
      if (logos[i]) logoMap!.set(n, logos[i]);
    });
  }
  return logoMap.get(company) || '';
}

export interface CompanyInfo {
  name: string;
  jobs: number;
  keys: string[];
}
let companiesP: Promise<Map<string, CompanyInfo>> | null = null;
/** Open jobs per company and the shard files that hold them. */
export function loadCompanies(): Promise<Map<string, CompanyInfo>> {
  if (!companiesP) {
    companiesP = getJson<{ v: number; list: [number, string][] }>('companies.json')
      .then((d) => {
        const out = new Map<string, CompanyInfo>();
        d.list.forEach(([n, keys], i) => {
          const name = meta?.dict.companies[i];
          if (name) out.set(name, { name, jobs: n, keys: keys ? keys.split(',') : [] });
        });
        return out;
      })
      .catch(() => new Map());
  }
  return companiesP;
}
