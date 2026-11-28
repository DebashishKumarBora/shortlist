// Writes the static index the dashboard reads: small shards per region and field, a "latest" file, and job details.
import fs from 'node:fs';
import path from 'node:path';
import type { Job, SourceId } from '../core/types.ts';
import { FLAG } from '../core/types.ts';
import { encodeRow, type Row } from '../core/row.ts';
import { label as placeLabel } from '../core/location.ts';
import { mergeDuplicates } from '../core/normalize.ts';
import { deniedIn, reachLabel, regionMembers } from '../core/reach.ts';
import { UTC_OFFSETS, tzVerdict, type FitSummary } from '../core/fit.ts';
import { kb } from '../core/kb.ts';
import { bucketOf } from '../core/hash.ts';
import { skillName } from '../core/kb.ts';
import { companyDomain } from '../core/company.ts';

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
  /** The words in the posting that show where a remote job hires. */
  ev?: string;
}

function andList(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
}

/** The location line on a job card. Remote jobs say where they hire. */
export function jobLabel(j: Job): string {
  if (j.mode === 'remote' && j.reach) {
    const r = j.reach;
    if (r.allow.includes('*')) return r.deny?.length ? 'Remote, anywhere except ' + andList(r.deny.map((d) => reachLabel([d]))) : 'Remote, anywhere';
    const placeCcs = new Set(j.places.map((p) => p.country).filter(Boolean));
    if (r.allow.length && !r.weak && !r.allow.every((a) => placeCcs.has(a))) return 'Remote, ' + reachLabel(r.allow);
    const base = j.places.length ? placeLabel(j.places, 'onsite', undefined, '') : '';
    return base ? 'Remote, ' + base : 'Remote';
  }
  return placeLabel(j.places, j.mode, j.scope, j.locText);
}

export function fitSummary(jobs: Job[], now: number): FitSummary {
  const out: FitSummary = { anywhere: { n: 0, d: 0, fam: {} }, unclear: { n: 0, d: 0, fam: {} }, unknown: 0, c: {} };
  const companies = new Map<string, Set<string>>();
  const anyCo = new Set<string>();
  const bump = (o: Record<string, number>, k: string) => {
    o[k] = (o[k] || 0) + 1;
  };
  const country = (cc: string) => (out.c[cc] = out.c[cc] || { n: 0, d: 0, co: 0, h: 0, fam: {}, where: {} });
  const not = (cc: string) => ((out.not = out.not || {})[cc] = out.not[cc] || { a: 0, ad: 0, af: {}, u: 0 });
  // Every country a deny list covers, regions spelled out.
  const allCountries = Array.from(kb().countries.keys());
  const deniedList = (deny: string[] | undefined) => (deny && deny.length ? allCountries.filter((cc) => deniedIn(deny, cc)) : []);
  const add = (cc: string, j: Job, whereKey: string, fresh: boolean) => {
    const c = country(cc);
    c.n++;
    if (fresh) c.d++;
    bump(c.fam, j.family);
    bump(c.where, whereKey);
    if (!whereKey.startsWith('remote:')) c.h++;
    let set = companies.get(cc);
    if (!set) companies.set(cc, (set = new Set()));
    set.add(j.company);
  };
  for (const j of jobs) {
    const fresh = now - j.posted < 86400;
    const ccs = Array.from(new Set(j.places.map((p) => p.country).filter((c): c is string => !!c)));
    if (j.mode === 'remote') {
      const allow = j.reach?.allow || [];
      const denied = deniedList(j.reach?.deny);
      if (allow.includes('*') && !j.reach?.weak) {
        out.anywhere.n++;
        if (fresh) out.anywhere.d++;
        bump(out.anywhere.fam, j.family);
        anyCo.add(j.company);
        for (const cc of denied) {
          const x = not(cc);
          x.a++;
          if (fresh) x.ad++;
          bump(x.af, j.family);
        }
        continue;
      }
      if (!allow.length || (allow.includes('*') && j.reach?.weak)) {
        const open = ccs.filter((cc) => !denied.includes(cc));
        if (!open.length) {
          out.unclear.n++;
          if (fresh) out.unclear.d++;
          bump(out.unclear.fam, j.family);
          for (const cc of denied) not(cc).u++;
          // Only working hours asked for: a yes for the countries inside them, and a no for those outside a window you must live in.
          for (const cc of Object.keys(UTC_OFFSETS)) {
            if (denied.includes(cc) || !j.reach) continue;
            const v = tzVerdict(j.reach, [cc]);
            if (v === 'yes') add(cc, j, 'remote:tz', fresh);
            if (v) not(cc).u++;
          }
          continue;
        }
        for (const cc of open) add(cc, j, 'remote:' + cc, fresh);
        continue;
      }
      const seen = new Set<string>(denied);
      for (const a of allow) {
        const members = a[0] === '@' ? Array.from(regionMembers(a)) : [a];
        for (const cc of members) {
          if (seen.has(cc)) continue;
          seen.add(cc);
          add(cc, j, 'remote:' + (allow.includes(cc) ? cc : a), fresh);
        }
      }
      continue;
    }
    if (!ccs.length) {
      out.unknown++;
      continue;
    }
    for (const cc of ccs) {
      const city = j.places.find((p) => p.country === cc && p.city)?.city;
      add(cc, j, city ? 'city:' + city : 'country:' + cc, fresh);
    }
  }
  // Keep the file small: the top places per country, and company counts that include anywhere jobs.
  for (const [cc, c] of Object.entries(out.c)) {
    c.where = Object.fromEntries(Object.entries(c.where).sort((a, b) => b[1] - a[1]).slice(0, 14));
    const set = companies.get(cc) || new Set<string>();
    let extra = 0;
    for (const co of anyCo) if (!set.has(co)) extra++;
    c.co = set.size + extra;
  }
  return out;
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

  // Company sites and feed logos, for the company marks in the app: read from every job's links before merging.
  const urlsBy = new Map<string, string[]>();
  const logoBy = new Map<string, string>();
  for (const j of fresh) {
    let l = urlsBy.get(j.company);
    if (!l) urlsBy.set(j.company, (l = []));
    if (l.length < 60) l.push(j.url, j.applyUrl || '');
    if (j.logo && !logoBy.has(j.company)) logoBy.set(j.company, j.logo);
  }
  const coInfo: { n: number; keys: Set<string> }[] = [];

  const shards = new Map<string, Row[]>();
  const counts: Record<string, Record<string, number>> = {};
  const details: Record<string, Detail>[] = Array.from({ length: buckets }, () => ({}));
  const rowsById = new Map<string, Row>();
  const bySource: Record<string, number> = {};
  let newToday = 0;
  for (const j of jobs) {
    const row = encodeRow(j, jobLabel(j), dict);
    rowsById.set(j.id, row);
    bySource[j.src] = (bySource[j.src] || 0) + 1;
    if (o.now - j.posted < 86400) newToday++;
    const ci = (coInfo[row[2]] ||= { n: 0, keys: new Set<string>() });
    ci.n++;
    for (const a of new Set(j.areas)) {
      const key = a + '-' + j.family;
      ci.keys.add(key);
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
    // The location already shows what it says; quote only what was read from the description.
    if (j.reach?.ev && j.reach.how === 1) d.ev = j.reach.ev;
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
    dict: { companies, currencies, logos: companies.map((n) => logoBy.get(n) || companyDomain(urlsBy.get(n) || [], n)) },
  };
  write('meta.json', meta);
  // Per company: open jobs and the shard files that hold them, so a company page loads only those.
  write('companies.json', { v: 1, list: companies.map((_, i) => [coInfo[i]?.n || 0, Array.from(coInfo[i]?.keys || []).join(',')]) });
  write('fit.json', fitSummary(jobs, o.now));
  if (o.sources) write('sources.json', o.sources);
  write('stats.json', { builtAt: o.now, sample: !!o.sample, ...(o.stats || {}) });
  return { jobs: jobs.length, companies: companies.length, shards: shards.size, bytes };
}
