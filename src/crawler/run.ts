// Job Radar: the hourly crawl. Visits every due career board, keeps what changed, and rebuilds the index.
import fs from 'node:fs';
import path from 'node:path';
import { ADAPTERS, SOURCE_LABELS, detectBoard } from '../sources/index.ts';
import type { Board } from '../sources/types.ts';
import { createHttp, HttpError, type Http } from '../sources/http.ts';
import { normalizeJob, refreshReach, NORM_VERSION } from '../core/normalize.ts';
import { hash53, shortId } from '../core/hash.ts';
import type { RawJob, SourceId } from '../core/types.ts';
import { FLAG } from '../core/types.ts';
import { boardKey, loadState, saveState, type State, type Stored } from './state.ts';
import { buildIndex } from './indexer.ts';
import { contactsPass, contactsFile } from './contacts.ts';

export interface RadarConfig {
  userAgent: string;
  timeBudgetMinutes: number;
  windowDays: number;
  oldAfterDays: number;
  maxJobs: number;
  concurrency: number;
  perHost: number;
  timeoutMs: number;
  retries: number;
  everyHours: Partial<Record<SourceId, number>>;
  maxPages: Partial<Record<SourceId, number>>;
  maxDetailsPerRun: Partial<Record<SourceId, number>>;
  staleHours: Partial<Record<SourceId, number>>;
  jobBoards: SourceId[];
  detailBuckets: number;
  latest: number;
  /** countries to read in full first where a source can filter by country */
  focus?: string[];
  focusPages?: Partial<Record<SourceId, number>>;
  /** Company sites to read for careers inboxes each run (default 40; 0 turns it off). */
  contactsPerRun?: number;
}

/** A seed name that is only the board code ("alphagrepsecurities", "Uobgroup") needs a real one. */
export function looksLikeCode(name: string, token: string): boolean {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const t = token.split('|')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  return !!n && (n === t || (/^[a-z0-9]+$/.test(name) && n.length > 2));
}

/** Pulls a company name out of a careers page title: "Jobs at Acme", "Acme Careers", "Acme - Jobs". */
export function nameFromTitle(html: string): string | undefined {
  const og = html.match(/<meta[^>]+property=["']og:(?:site_name|title)["'][^>]+content=["']([^"']{2,80})["']/i)?.[1];
  const t = og || html.match(/<title[^>]*>([^<]{2,120})<\/title>/i)?.[1];
  if (!t) return undefined;
  let s = t.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:jobs|careers|open positions|current openings|work)\s+(?:at|with)\s+/i, '');
  s = s.replace(/\s*[|\-–:]\s*(?:jobs|careers|career site|job board|open roles|open positions|lever|ashby|powered by.*)$/i, '');
  s = s.replace(/^(?:jobs|careers)\s*[|\-–:]\s*/i, '');
  s = s.replace(/\s+(?:jobs|careers|career page)$/i, '').trim();
  if (!s || s.length > 60 || /^(?:jobs|careers|home|lever|ashby)$/i.test(s) || /\b(?:404|not found|error|access denied|just a moment|forbidden|sign in|log in)\b/i.test(s)) return undefined;
  return s;
}

export interface RunOptions {
  root: string;
  outDir: string;
  stateFile: string;
  config?: Partial<RadarConfig>;
  now?: number;
  fetchImpl?: typeof fetch;
  rewrite?: (url: string) => string;
  /** limit the number of boards (for quick local runs) */
  limitBoards?: number;
  /** use these boards instead of the seed list (sample data, tests) */
  boards?: Board[];
  sample?: boolean;
  only?: SourceId[];
  log?: (msg: string) => void;
}

export interface RunReport {
  boardsDue: number;
  boardsOk: number;
  boardsFailed: number;
  added: number;
  updated: number;
  closed: number;
  details: number;
  jobs: number;
  seconds: number;
}

export function loadBoards(root: string, cfg: RadarConfig, st: State): { boards: Board[]; userKeys: Set<string> } {
  const seeds = JSON.parse(fs.readFileSync(path.join(root, 'data', 'seeds.json'), 'utf8')).boards as [string, string, string, number, string?][];
  const out = new Map<string, Board>();
  const userKeys = new Set<string>();
  const srcFile = path.join(root, 'config', 'sources.txt');
  if (fs.existsSync(srcFile)) {
    for (const raw of fs.readFileSync(srcFile, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const [url, ...nameParts] = line.split(/\s+\|\s+|\t/);
      const b = detectBoard(url, nameParts.join(' ').trim());
      if (b) {
        out.set(boardKey(b), b);
        userKeys.add(boardKey(b));
      }
    }
  }
  for (const [ats, token, name, , region] of seeds) {
    const b: Board = { src: ats as SourceId, token, name, region: region || undefined };
    if (ADAPTERS[b.src] && !out.has(boardKey(b))) out.set(boardKey(b), b);
  }
  for (const b of st.discovered) if (!out.has(boardKey(b))) out.set(boardKey(b), b);
  for (const id of cfg.jobBoards) {
    const b: Board = { src: id, token: id, name: SOURCE_LABELS[id] };
    out.set(boardKey(b), b);
  }
  return { boards: Array.from(out.values()), userKeys };
}

function rawHash(r: RawJob): string {
  return hash53([NORM_VERSION, r.title, r.location || '', (r.locations || []).join('|'), r.company, (r.descHtml || r.descText || '').length, r.updated || '', r.salary ? JSON.stringify(r.salary) : ''].join('\u0001')).toString(36);
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>, deadline: number): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && Date.now() < deadline) {
      const x = items[i++];
      await fn(x);
    }
  });
  await Promise.all(workers);
}

export async function runRadar(o: RunOptions): Promise<RunReport> {
  const started = Date.now();
  const log = o.log || ((m: string) => console.log(m));
  const cfg: RadarConfig = { ...JSON.parse(fs.readFileSync(path.join(o.root, 'config', 'radar.json'), 'utf8')), ...(o.config || {}) };
  const now = o.now ?? Math.floor(Date.now() / 1000);
  const deadline = started + cfg.timeBudgetMinutes * 60000;
  const st = loadState(o.stateFile);
  const http: Http = createHttp({
    userAgent: cfg.userAgent,
    timeoutMs: cfg.timeoutMs,
    perHost: cfg.perHost,
    retries: cfg.retries,
    fetchImpl: o.fetchImpl,
    rewrite: o.rewrite,
  });
  const { boards, userKeys } = o.boards ? { boards: o.boards, userKeys: new Set<string>() } : loadBoards(o.root, cfg, st);
  const report: RunReport = { boardsDue: 0, boardsOk: 0, boardsFailed: 0, added: 0, updated: 0, closed: 0, details: 0, jobs: 0, seconds: 0 };

  let due = boards.filter((b) => {
    if (o.only && !o.only.includes(b.src)) return false;
    const s = st.boards[boardKey(b)];
    return !s?.gone && (s?.next ?? 0) <= now;
  });
  due.sort((a, b) => {
    const ua = userKeys.has(boardKey(a)) ? 0 : 1;
    const ub = userKeys.has(boardKey(b)) ? 0 : 1;
    if (ua !== ub) return ua - ub;
    const na = st.boards[boardKey(a)]?.last ? 1 : 0;
    const nb = st.boards[boardKey(b)]?.last ? 1 : 0;
    if (na !== nb) return na - nb;
    return (st.boards[boardKey(a)]?.next ?? 0) - (st.boards[boardKey(b)]?.next ?? 0);
  });
  if (o.limitBoards) due = due.slice(0, o.limitBoards);
  report.boardsDue = due.length;
  log('Boards due: ' + due.length + ' of ' + boards.length);

  const detailQueue: { board: Board; raw: RawJob; key: string }[] = [];
  const detailBudget: Partial<Record<SourceId, number>> = { ...cfg.maxDetailsPerRun };

  const keep = (raw: RawJob, key: string, prev: Stored | undefined) => {
    const job = normalizeJob(raw, now);
    const stored: Stored = { ...job, lastSeen: now, key, h: rawHash(raw) };
    if (prev) {
      stored.firstSeen = prev.firstSeen;
      stored.flags |= prev.flags & FLAG.REPOST;
      report.updated++;
    } else {
      const closedAt = st.tomb[job.fp];
      if (closedAt && now - closedAt < 60 * 86400) stored.flags |= FLAG.REPOST;
      report.added++;
    }
    st.jobs.set(job.id, stored);
  };

  await pool(due, cfg.concurrency, async (b0) => {
    const key = boardKey(b0);
    const bs = (st.boards[key] = st.boards[key] || { added: now });
    const b: Board = bs.name ? { ...b0, name: bs.name } : b0;
    const adapter = ADAPTERS[b.src];
    try {
      const res = await adapter.list(b, {
        http,
        now,
        maxPages: cfg.maxPages[b.src] ?? 3,
        cursor: bs.cursor,
        known: (sid) => !!st.jobs.get(shortId(b.src + '|' + b.token + '|' + sid))?.desc,
        focus: cfg.focus,
        focusState: bs.fx,
        focusPages: cfg.focusPages?.[b.src],
      });
      if (res.focusState) bs.fx = res.focusState;
      // Boards known only by a short code get their real name once, from the careers page title.
      if (!bs.name && !bs.nameAt && (b.src === 'lever' || b.src === 'ashby') && looksLikeCode(b0.name, b0.token)) {
        bs.nameAt = now;
        try {
          const found = nameFromTitle(await http.text(adapter.pageUrl(b)));
          if (found) bs.name = found;
        } catch {
          /* keep the code name */
        }
      }
      const seen = new Set<string>();
      for (const raw of res.jobs) {
        if (!raw.title || !raw.url || !raw.sid) continue;
        const id = shortId(raw.src + '|' + raw.board + '|' + raw.sid);
        seen.add(id);
        const prev = st.jobs.get(id);
        const h = rawHash(raw);
        if (prev && ((prev.h === h && (!adapter.detail || prev.desc)) || (adapter.detail && !raw.descHtml && prev.desc))) {
          prev.lastSeen = now;
          continue;
        }
        if (adapter.detail && !raw.descHtml && !raw.descText && (detailBudget[b.src] ?? 0) > 0) {
          detailBudget[b.src] = (detailBudget[b.src] ?? 0) - 1;
          detailQueue.push({ board: b, raw, key });
          continue;
        }
        keep(raw, key, prev);
      }
      if (res.complete) {
        for (const j of Array.from(st.jobs.values())) {
          if (j.key === key && !seen.has(j.id)) {
            st.jobs.delete(j.id);
            st.tomb[j.fp] = now;
            report.closed++;
          }
        }
      }
      for (const d of res.discovered || []) {
        const dk = boardKey(d);
        if (!boards.some((x) => boardKey(x) === dk) && !st.discovered.some((x) => boardKey(x) === dk)) st.discovered.push(d);
      }
      const every = (cfg.everyHours[b.src] ?? 2) * 3600;
      bs.last = now;
      // A little before the interval, spread out, so an hourly board is always due at the next hourly run.
      bs.next = now + every - 900 + (hash53(key) % 300);
      bs.errs = 0;
      bs.err = undefined;
      bs.cursor = res.cursor;
      bs.jobs = res.jobs.length;
      report.boardsOk++;
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 0;
      bs.errs = (bs.errs || 0) + 1;
      bs.err = status ? 'HTTP ' + status : (e as Error).message?.slice(0, 120) || 'error';
      const every = (cfg.everyHours[b.src] ?? 2) * 3600;
      bs.next = now + Math.min(7 * 86400, every * 2 ** Math.min(bs.errs, 6));
      if ((status === 404 || status === 410) && bs.errs >= 3) bs.gone = true;
      report.boardsFailed++;
    }
  }, deadline);

  log('Lists done. Details to fetch: ' + detailQueue.length);
  await pool(detailQueue, cfg.concurrency, async ({ board, raw, key }) => {
    try {
      const extra = await ADAPTERS[board.src].detail!(board, raw, http);
      const bs = st.boards[key];
      if (bs && !bs.name && extra.company && extra.company !== board.name && looksLikeCode(board.name, board.token)) bs.name = String(extra.company).slice(0, 80);
      keep({ ...raw, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined)) } as RawJob, key, st.jobs.get(shortId(raw.src + '|' + raw.board + '|' + raw.sid)));
      report.details++;
    } catch {
      keep(raw, key, st.jobs.get(shortId(raw.src + '|' + raw.board + '|' + raw.sid)));
    }
  }, deadline);
  // Anything the deadline cut off still appears, without a description, and is retried next run.
  for (const { raw, key } of detailQueue) {
    const id = shortId(raw.src + '|' + raw.board + '|' + raw.sid);
    if (!st.jobs.has(id)) keep(raw, key, undefined);
  }

  // Sources read a few pages at a time close jobs we have not seen for a while; everything leaves after the window.
  const windowCut = now - cfg.windowDays * 86400;
  for (const j of Array.from(st.jobs.values())) {
    const stale = cfg.staleHours[j.src];
    if ((stale && now - j.lastSeen > stale * 3600) || j.posted < windowCut - 7 * 86400) {
      st.jobs.delete(j.id);
      st.tomb[j.fp] = now;
      report.closed++;
    }
  }
  for (const [fp, t] of Object.entries(st.tomb)) if (now - t > 60 * 86400) delete st.tomb[fp];
  // Jobs saved by an older version learn where they hire from what was kept. Fresh copies replace them as boards are re-read.
  let upgraded = 0;
  for (const j of st.jobs.values()) {
    if (j.nv !== NORM_VERSION) {
      refreshReach(j);
      upgraded++;
    }
  }
  if (upgraded) log('Upgraded ' + upgraded + ' saved jobs to version ' + NORM_VERSION);

  const sources = boards.map((b) => {
    const s = st.boards[boardKey(b)] || {};
    return {
      k: boardKey(b),
      s: b.src,
      n: s.name || b.name,
      u: ADAPTERS[b.src].pageUrl(b),
      st: s.gone ? 'gone' : s.errs ? 'error' : s.last ? 'ok' : 'new',
      j: s.jobs || 0,
      l: s.last || 0,
      e: s.err || undefined,
      user: userKeys.has(boardKey(b)) || undefined,
    };
  });
  // Careers inboxes from company sites, for Outreach, with whatever time is left.
  const perRun = cfg.contactsPerRun ?? 40;
  if (perRun > 0 && Date.now() < deadline - 20000) {
    const c = await contactsPass({ jobs: st.jobs.values(), known: st.contacts || {}, http, now, deadline: deadline - 10000, max: perRun, log });
    st.contacts = c.contacts;
  }
  report.seconds = Math.round((Date.now() - started) / 1000);
  st.history.push({ t: now, total: st.jobs.size, added: report.added, closed: report.closed, sec: report.seconds });
  st.history = st.history.slice(-96);
  report.jobs = st.jobs.size;
  const summary = buildIndex(Array.from(st.jobs.values()), {
    outDir: o.outDir,
    now,
    windowDays: cfg.windowDays,
    oldAfterDays: cfg.oldAfterDays,
    maxJobs: cfg.maxJobs,
    buckets: cfg.detailBuckets,
    latest: cfg.latest,
    sample: o.sample,
    sources,
    stats: {
      run: report,
      http: http.stats,
      boards: { total: boards.length, healthy: sources.filter((s) => s.st === 'ok').length, failing: sources.filter((s) => s.st === 'error').length },
      history: st.history,
    },
  });
  report.jobs = summary.jobs;
  fs.writeFileSync(path.join(o.outDir, 'contacts.json'), JSON.stringify(contactsFile(st.contacts || {}, now)));
  saveState(o.stateFile, st);
  log('Index: ' + summary.jobs + ' jobs from ' + summary.companies + ' companies, ' + summary.shards + ' shards, ' + Math.round(summary.bytes / 1024) + ' KB');
  return report;
}

// Command line: npm run radar  (writes dist/site/data and .radar/state.json.gz)
const isMain = (() => {
  try {
    return process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join('crawler', 'run.ts'));
  } catch {
    return false;
  }
})();

if (isMain) {
  const root = process.cwd();
  const args = process.argv.slice(2);
  const arg = (k: string) => {
    const i = args.indexOf('--' + k);
    return i >= 0 ? args[i + 1] : undefined;
  };
  runRadar({
    root,
    outDir: path.resolve(arg('out') || 'dist/site/data'),
    stateFile: path.resolve(arg('state') || '.radar/state.json.gz'),
    limitBoards: arg('limit') ? Number(arg('limit')) : undefined,
    only: arg('only') ? (arg('only')!.split(',') as SourceId[]) : undefined,
  })
    .then((r) => {
      console.log(JSON.stringify(r));
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
