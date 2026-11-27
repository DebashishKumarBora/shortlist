// Writes the static index the dashboard reads: small shards per region and field, a "latest" file, and job details.
import fs from 'node:fs';
import path from 'node:path';
import type { Job, SourceId } from '../core/types.ts';
import { FLAG } from '../core/types.ts';
import { encodeRow, type Row } from '../core/row.ts';
import { label as placeLabel } from '../core/location.ts';
import { mergeDuplicates } from '../core/normalize.ts';
import { bucketOf } from '../core/hash.ts';
import { skillName } from '../core/kb.ts';

export interface IndexOptions {
  outDir: string;
  now: number;
  windowDays: number;
  oldAfterDays: number;
  maxJobs: number;
  buckets: number;
  latest: number;
  sample?: boolean;
  sources?: unknown[];
  stats?: Record<string, unknown>;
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
  src: SourceId;
  b: string;
  al?: string[];
}

export interface IndexSummary {
  jobs: number;
  companies: number;
  shards: number;
  bytes: number;
}

export function buildIndex(all: Job[], o: IndexOptions): IndexSummary {
  const dataDir = o.outDir;
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dataDir, 'shards'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'detail'), { recursive: true });
  const cutoff = o.now - o.windowDays * 86400;
  const fresh = all.filter((j) => j.posted >= cutoff).map((j) => ({ ...j, places: j.places.slice(), areas: j.areas.slice() }));
  for (const j of fresh) {
    if (o.now - j.posted > o.oldAfterDays * 86400) j.flags |= FLAG.OLD;
    else j.flags &= ~FLAG.OLD;
  }
  let jobs = mergeDuplicates(fresh);
  jobs.sort((a, b) => b.posted - a.posted || b.firstSeen - a.firstSeen);
  if (jobs.length > o.maxJobs) jobs = jobs.slice(0, o.maxJobs);

  // About 40 jobs per detail file keeps each job click light, whatever the size of the index.
  let buckets = o.buckets;
  if (!buckets) {
    buckets = 16;
    while (buckets < 4096 && jobs.length / buckets > 40) buckets *= 2;
  }
  const companies: string[] = [];
  const companyIdx = new Map<string, number>();
  const currencies: string[] = [];
  const dict = {
    company(n: string) {
      let i = companyIdx.get(n);
      if (i === undefined) {
        i = companies.length;
        companies.push(n);
        companyIdx.set(n, i);
      }
      return i;
    },
    currency(c: string) {
      let i = currencies.indexOf(c);
      if (i < 0) {
        i = currencies.length;
        currencies.push(c);
      }
      return i;
    },
  };

  const shards = new Map<string, Row[]>();
  const counts: Record<string, Record<string, number>> = {};
  const details: Record<string, Detail>[] = Array.from({ length: buckets }, () => ({}));
  const rowsById = new Map<string, Row>();
  const bySource: Record<string, number> = {};
  let newToday = 0;
  for (const j of jobs) {
    const row = encodeRow(j, placeLabel(j.places, j.mode, j.scope, j.locText), dict);
    rowsById.set(j.id, row);
    bySource[j.src] = (bySource[j.src] || 0) + 1;
    if (o.now - j.posted < 86400) newToday++;
    for (const a of new Set(j.areas)) {
      const key = a + '-' + j.family;
      let s = shards.get(key);
      if (!s) shards.set(key, (s = []));
      s.push(row);
      counts[a] = counts[a] || {};
      counts[a][j.family] = (counts[a][j.family] || 0) + 1;
    }
    const d: Detail = { u: j.url, lt: j.locText, src: j.src, b: j.board };
    if (j.applyUrl) d.a = j.applyUrl;
    if (j.desc) d.d = j.desc;
    if (j.reqText) d.r = j.reqText;
    if (j.pref.length) d.p = j.pref.map(skillName);
    if (j.salary?.text) d.st = j.salary.text;
    if (j.dept) d.dp = j.dept;
    if (j.also?.length) d.al = j.also;
    details[bucketOf(j.id, buckets)][j.id] = d;
  }

  let bytes = 0;
  const write = (rel: string, data: unknown) => {
    const s = JSON.stringify(data);
    bytes += s.length;
    fs.writeFileSync(path.join(dataDir, rel), s);
  };
  for (const [key, rows] of shards) write('shards/' + key + '.json', rows);
  details.forEach((d, i) => write('detail/' + i + '.json', d));
  const latest = jobs.slice(0, o.latest).map((j) => rowsById.get(j.id)!);
  write('latest.json', latest);
  const meta = {
    v: 1,
    builtAt: o.now,
    sample: !!o.sample,
    totals: { jobs: jobs.length, companies: companies.length, newToday },
    counts,
    bySource,
    buckets,
    dict: { companies, currencies },
  };
  write('meta.json', meta);
  if (o.sources) write('sources.json', o.sources);
  write('stats.json', { builtAt: o.now, sample: !!o.sample, ...(o.stats || {}) });
  return { jobs: jobs.length, companies: companies.length, shards: shards.size, bytes };
}
