// Shortlist dashboard: the app shell, shared state and navigation.
import { h, icon, clear, toast } from './ui.ts';
import { store, type FilterSet, type SavedJob, type WorkPrefs } from './store.ts';
import { loadMeta, loadStats, loadLatest, loadFit, shardsFor, loadShards, rowsFor, type Meta, type Stats } from './data.ts';
import { fitOf, type FitResult, type FitSummary } from '../core/fit.ts';
import { compile, emptyFilters, type Filters } from '../core/filters.ts';
import type { JobRow } from '../core/row.ts';
import { quickMatch, type CvReport, type CvSummary } from '../ats/index.ts';
import { renderHome } from './views/home.ts';
import { renderJobs } from './views/jobs.ts';
import { renderAts } from './views/ats.ts';
import { renderSources } from './views/sources.ts';
import { renderSettings, applyTheme } from './views/settings.ts';
import { renderStudio } from './views/studio.ts';

export type RouteName = 'home' | 'jobs' | 'studio' | 'ats' | 'sources' | 'settings';

export interface AppState {
  route: RouteName;
  params: URLSearchParams;
  meta: Meta | null;
  stats: Stats | null;
  error: string | null;
  filters: Filters;
  sets: FilterSet[];
  activeSet: string;
  cv: { report: CvReport; summary: CvSummary; at: number } | null;
  saved: SavedJob[];
  hidden: Set<string>;
  hiddenCo: Set<string>;
  jobs: { list: JobRow[]; loading: boolean; shown: number; scope: 'latest' | 'full'; available: number; progress: string; unclear: number };
  matchCache: Map<string, number>;
  lastVisit: number;
  work: WorkPrefs | null;
  fit: FitSummary | null;
}

export const S: AppState = {
  route: 'home',
  params: new URLSearchParams(),
  meta: null,
  stats: null,
  error: null,
  filters: store.filters(),
  sets: store.sets(),
  activeSet: store.activeSet(),
  cv: store.cv(),
  saved: store.saved(),
  hidden: new Set(store.hidden()),
  hiddenCo: new Set(store.hiddenCompanies()),
  jobs: { list: [], loading: false, shown: 40, scope: 'latest', available: 0, progress: '', unclear: 0 },
  matchCache: new Map(),
  lastVisit: store.lastVisit(),
  work: store.work(),
  fit: null,
};

/** The countries someone can work in, or none when they chose to see everything. */
export function home(): string[] {
  return S.work?.countries || [];
}

export function fitRow(r: JobRow): FitResult {
  return fitOf(r, home());
}

export function setWork(w: WorkPrefs | null): void {
  S.work = w;
  store.setWork(w);
}

const TABS: { id: RouteName; label: string; icon: string; phone: boolean }[] = [
  { id: 'home', label: 'Home', icon: 'home', phone: true },
  { id: 'jobs', label: 'Jobs', icon: 'jobs', phone: true },
  { id: 'studio', label: 'CV studio', icon: 'studio', phone: true },
  { id: 'ats', label: 'ATS', icon: 'ats', phone: true },
  { id: 'sources', label: 'Sources', icon: 'sources', phone: false },
  { id: 'settings', label: 'Settings', icon: 'settings', phone: true },
];

let mainEl: HTMLElement;
let sideEl: HTMLElement;
let navEl: HTMLElement;
let topSub: HTMLElement;

export function nav(to: string): void {
  if (location.hash !== '#/' + to) location.hash = '#/' + to;
  else route();
}

function parseHash(): { name: RouteName; params: URLSearchParams } {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query] = raw.split('?');
  const name = (TABS.find((t) => t.id === path)?.id || 'home') as RouteName;
  return { name, params: new URLSearchParams(query || '') };
}

export function matchOf(r: JobRow): number | null {
  if (!S.cv) return null;
  let m = S.matchCache.get(r.id);
  if (m === undefined) {
    m = quickMatch(r, S.cv.summary);
    S.matchCache.set(r.id, m);
  }
  return m;
}

export function setFilters(f: Filters, opts: { keepSet?: boolean } = {}): void {
  S.filters = f;
  store.setFilters(f);
  if (!opts.keepSet && S.activeSet) {
    const set = S.sets.find((s) => s.id === S.activeSet);
    if (set && JSON.stringify(set.filters) !== JSON.stringify(f)) {
      S.activeSet = '';
      store.setActiveSet('');
    }
  }
}

export function useSet(id: string): void {
  S.activeSet = id;
  store.setActiveSet(id);
  const set = S.sets.find((s) => s.id === id);
  setFilters(set ? { ...set.filters } : emptyFilters(), { keepSet: true });
  if (set) {
    set.seenAt = Math.floor(Date.now() / 1000);
    store.setSets(S.sets);
  }
}

export function saveSets(): void {
  store.setSets(S.sets);
}

export function toggleSaved(r: JobRow): boolean {
  const i = S.saved.findIndex((s) => s.id === r.id);
  if (i >= 0) S.saved.splice(i, 1);
  else S.saved.unshift({ id: r.id, title: r.title, company: r.company, at: Math.floor(Date.now() / 1000) });
  store.setSaved(S.saved);
  return i < 0;
}

export function hideJob(id: string): void {
  S.hidden.add(id);
  store.setHidden(Array.from(S.hidden));
}

export function hideCompany(name: string): void {
  S.hiddenCo.add(name);
  store.setHiddenCompanies(Array.from(S.hiddenCo));
}

export function setCv(v: AppState['cv']): void {
  S.cv = v;
  S.matchCache.clear();
  store.setCv(v);
}

const BIG = 30000;

/** Re-runs the current search: loads the shards it needs, filters, sorts. */
export async function refreshJobs(onDone?: () => void): Promise<void> {
  if (!S.meta) return;
  const f = S.filters;
  const plan = shardsFor(f, home());
  const total = S.meta.totals.jobs;
  const wantFull = plan.keys.length > 0 && (plan.narrowed ? plan.size <= 80000 : total <= BIG);
  S.jobs.loading = wantFull;
  S.jobs.progress = '';
  onDone?.();
  if (wantFull) {
    try {
      await loadShards(plan.keys, (d, t) => {
        S.jobs.progress = d + ' of ' + t;
      });
      S.jobs.scope = 'full';
    } catch {
      S.jobs.scope = 'latest';
      toast('Some job files could not load. Showing the newest jobs.');
    }
  } else {
    await loadLatest();
    S.jobs.scope = 'latest';
  }
  const pool = S.jobs.scope === 'full' ? rowsFor(plan.keys) : rowsFor([]);
  S.jobs.available = S.jobs.scope === 'full' ? pool.length : total;
  const now = Math.floor(Date.now() / 1000);
  const test = compile(f, now, home()).test;
  let list = pool.filter((r) => test(r) && !S.hidden.has(r.id) && !S.hiddenCo.has(r.company));
  // How many more there would be with unclear remote jobs included, for the "show them" line.
  S.jobs.unclear = 0;
  if (f.fit === 'yes' && home().length) {
    const wider = compile({ ...f, fit: 'maybe' }, now, home()).test;
    for (const r of pool) if (!S.hidden.has(r.id) && !S.hiddenCo.has(r.company) && fitRow(r).fit === 'maybe' && wider(r)) S.jobs.unclear++;
  }
  if (f.sort === 'match' && S.cv) list.sort((a, b) => (matchOf(b) || 0) - (matchOf(a) || 0) || b.seen - a.seen);
  else if (f.sort === 'salary') list.sort((a, b) => (b.sal?.amax || b.sal?.amin || 0) - (a.sal?.amax || a.sal?.amin || 0) || b.seen - a.seen);
  else list.sort((a, b) => b.posted - a.posted || b.seen - a.seen);
  if (list.length > 5000) list = list.slice(0, 5000);
  S.jobs.list = list;
  S.jobs.loading = false;
  S.jobs.shown = 40;
  onDone?.();
}

function frame(): void {
  const app = document.getElementById('app')!;
  clear(app);
  const brand = (sub: string) =>
    h('button', { class: 'brand', onclick: () => nav('home'), 'aria-label': 'Shortlist home' },
      h('img', { class: 'brand-mark', src: 'icons/mark.svg', alt: '' }),
      h('div', null, h('b', null, 'Shortlist'), (topSub = h('span', null, sub))),
    );
  sideEl = h('nav', { class: 'side', 'aria-label': 'Main' },
    brand('Job Radar and ATS'),
    ...TABS.map((t) => h('button', { class: 'side-tab', 'data-tab': t.id, onclick: () => nav(t.id) }, icon(t.icon), t.label)),
    h('div', { class: 'side-foot' },
      h('p', null, 'Phase 2. Your CV, facts and searches stay in this browser.'),
      h('a', { class: 'credit', href: 'https://debashishkumarbora.github.io/', target: '_blank', rel: 'noopener' }, 'Made by Debashish Kumar Bora'),
    ),
  );
  const top = h('header', { class: 'top' }, brand('Job Radar and ATS'));
  mainEl = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  navEl = h('nav', { class: 'nav', 'aria-label': 'Main' }, ...TABS.filter((t) => t.phone).map((t) => h('button', { class: 'tab', 'data-tab': t.id, onclick: () => nav(t.id) }, icon(t.icon), h('span', null, t.id === 'studio' ? 'Studio' : t.label))));
  app.appendChild(h('div', { class: 'frame' }, sideEl, h('div', { class: 'col' }, top, mainEl), navEl));
}

export function rerender(): void {
  for (const el of [...Array.from(sideEl.querySelectorAll('[data-tab]')), ...Array.from(navEl.querySelectorAll('[data-tab]'))]) {
    const tab = (el as HTMLElement).dataset.tab;
    // Sources lives under Settings on phones.
    if (tab === S.route || (S.route === 'sources' && tab === 'settings' && el.classList.contains('tab'))) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
  if (topSub && S.meta) topSub.textContent = S.meta.sample ? 'Sample data' : 'Live job radar';
  clear(mainEl);
  if (S.error && !S.meta) {
    mainEl.appendChild(h('div', { class: 'view' }, h('div', { class: 'card notice bad' }, h('h2', null, 'The job index could not load'), h('p', null, S.error), h('p', { class: 'muted' }, 'If you just set this up, the first hourly crawl may still be running. Open this page again in a few minutes.'))));
    return;
  }
  const view = h('div', { class: 'view view-' + S.route });
  mainEl.appendChild(view);
  if (S.route === 'home') renderHome(view);
  else if (S.route === 'jobs') renderJobs(view);
  else if (S.route === 'studio') renderStudio(view);
  else if (S.route === 'ats') renderAts(view);
  else if (S.route === 'sources') renderSources(view);
  else renderSettings(view);
}

function route(): void {
  const r = parseHash();
  const changed = r.name !== S.route;
  S.route = r.name;
  S.params = r.params;
  rerender();
  if (changed) {
    window.scrollTo(0, 0);
    mainEl.focus({ preventScroll: true });
  }
}

async function boot(): Promise<void> {
  applyTheme(store.theme());
  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(store.theme()));
  } catch {
    /* older browsers */
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  frame();
  window.addEventListener('hashchange', route);
  route();
  try {
    S.meta = await loadMeta();
    const [stats, fit] = await Promise.all([loadStats(), loadFit(), loadLatest()]);
    S.stats = stats;
    S.fit = fit;
  } catch (e) {
    S.error = (e as Error).message;
  }
  rerender();
  if (S.meta) await refreshJobs(() => S.route === 'jobs' && rerender());
  if (S.route !== 'jobs') rerender();
  const now = Math.floor(Date.now() / 1000);
  window.addEventListener('pagehide', () => store.setLastVisit(now));
}

boot();
