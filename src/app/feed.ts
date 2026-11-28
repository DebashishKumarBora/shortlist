// The For-you feed: every job you can apply to, scored against your CV, best first, one card per job
// (the same job posted for several cities folds into one card).
import { S, home, fitRow, infoOf } from './main.ts';
import { shardsFor, loadShards, loadLatest, rowsFor, loadedCount } from './data.ts';
import { emptyFilters } from '../core/filters.ts';
import type { JobRow } from '../core/row.ts';
import type { QuickMatch } from '../ats/index.ts';

export interface FeedItem {
  r: JobRow;
  m: QuickMatch | null;
  /** Other places the same job is posted. */
  more: number;
  /** Posted in the last 24 hours. */
  fresh: boolean;
}

export interface Feed {
  items: FeedItem[];
  /** Jobs that passed, before folding repeats. */
  pool: number;
  unique: number;
  strong: number;
  good: number;
  today: number;
  scope: 'full' | 'latest';
  /** Companies with the most good matches for you. */
  companies: { name: string; n: number; best: number; total: number }[];
}

const FULL_MAX = 80000;
let scope: 'full' | 'latest' | null = null;
let keys: string[] = [];
let loadingFor = '';
let doneFor: string | null = null;
let loading: Promise<void> | null = null;

/** Whether the feed has loaded for the countries you work in now. */
export function feedReady(): boolean {
  return doneFor === home().join(',');
}

/** Loads what the feed ranks: your countries plus remote jobs when you set where you work, otherwise the newest jobs. Never throws. */
export function loadFeed(): Promise<void> {
  const want = home().join(',');
  if (doneFor === want) return Promise.resolve();
  if (loading && loadingFor === want) return loading;
  loadingFor = want;
  const run = (async () => {
    if (S.meta && home().length) {
      const plan = shardsFor({ ...emptyFilters(), fit: 'yes' }, home());
      if (plan.keys.length && plan.size <= FULL_MAX) {
        try {
          await loadShards(plan.keys);
          if (loadingFor === want) {
            keys = plan.keys;
            scope = 'full';
            doneFor = want;
          }
          return;
        } catch {
          /* fall back to the newest jobs */
        }
      }
    }
    try {
      await loadLatest();
    } catch {
      /* the feed shows what is loaded */
    }
    if (loadingFor === want) {
      keys = [];
      scope = 'latest';
      doneFor = want;
    }
  })();
  loading = run;
  return run;
}

let memo: { sig: string; feed: Feed } | null = null;

const titleKey = (t: string) => t.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9+#]+/g, ' ').trim();

export function buildFeed(): Feed {
  const s = scope || 'latest';
  const sig = [s, keys.length, loadedCount(), S.cv?.at || 0, home().join(','), S.hidden.size, S.hiddenCo.size, S.filters.offSources.join(','), S.filters.companyExc.join(',')].join('|');
  if (memo && memo.sig === sig) return memo.feed;
  const now = Date.now() / 1000;
  const pool = s === 'full' ? rowsFor(keys) : rowsFor([]);
  const cc = home();
  const off = new Set(S.filters.offSources);
  const never = new Set(S.filters.companyExc.map((c) => c.toLowerCase()));
  const groups = new Map<string, FeedItem>();
  let n = 0;
  for (const r of pool) {
    if (S.hidden.has(r.id) || S.hiddenCo.has(r.company) || off.has(r.src) || never.has(r.company.toLowerCase())) continue;
    // Older than 30 days: most of these are filled or stale.
    if (r.flags & 2) continue;
    if (cc.length && fitRow(r).fit !== 'yes') continue;
    n++;
    const m = infoOf(r);
    const key = r.company.toLowerCase() + '|' + titleKey(r.title);
    const it: FeedItem = { r, m, more: 0, fresh: now - r.posted < 86400 };
    const cur = groups.get(key);
    if (!cur) groups.set(key, it);
    else {
      const better = (m && cur.m ? m.score - cur.m.score : 0) || r.posted - cur.r.posted;
      if (better > 0) {
        it.more = cur.more + 1;
        it.fresh = it.fresh || cur.fresh;
        groups.set(key, it);
      } else {
        cur.more++;
        cur.fresh = cur.fresh || it.fresh;
      }
    }
  }
  const items = Array.from(groups.values());
  if (S.cv) items.sort((a, b) => (b.m?.score ?? 0) - (a.m?.score ?? 0) || b.r.posted - a.r.posted);
  else items.sort((a, b) => b.r.posted - a.r.posted || b.r.seen - a.r.seen);
  let strong = 0;
  let good = 0;
  let today = 0;
  const byCo = new Map<string, { name: string; n: number; best: number; total: number }>();
  for (const it of items) {
    const sc = it.m?.score ?? 0;
    if (sc >= 80) strong++;
    else if (sc >= 65) good++;
    if (it.fresh) today++;
    const c = byCo.get(it.r.company) || { name: it.r.company, n: 0, best: 0, total: 0 };
    c.total++;
    if (sc >= 65) c.n++;
    c.best = Math.max(c.best, sc);
    byCo.set(it.r.company, c);
  }
  const companies = Array.from(byCo.values())
    .filter((c) => (S.cv ? c.n > 0 : c.total > 1))
    .sort((a, b) => (S.cv ? b.n - a.n || b.best - a.best : b.total - a.total) || a.name.localeCompare(b.name))
    .slice(0, 8);
  const feed: Feed = { items, pool: n, unique: items.length, strong, good, today, scope: s, companies };
  memo = { sig, feed };
  return feed;
}

/**
 * Today's top ten: the best jobs posted in the last day, when ten of them are at least a fair fit;
 * otherwise your best ten overall, with the new ones marked. Either way the list is in match order.
 */
export function digest(feed: Feed, size = 10): { list: FeedItem[]; mode: 'today' | 'best'; fresh: number } {
  const fresh = feed.items.filter((x) => x.fresh);
  const fit = fresh.filter((x) => !x.m || x.m.score >= 50);
  if (fit.length >= size) return { list: fit.slice(0, size), mode: 'today', fresh: fresh.length };
  return { list: feed.items.slice(0, size), mode: 'best', fresh: fresh.length };
}
