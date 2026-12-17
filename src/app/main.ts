// Shortlist dashboard: the app shell, shared state and navigation.
import { h, icon, clear, toast, closeSheets } from './ui.ts';
import { store, type FilterSet, type SavedJob, type Stage, type WorkPrefs } from './store.ts';
import { loadMeta, loadStats, loadLatest, loadFit, shardsFor, loadShards, rowsFor, type Meta, type Stats } from './data.ts';
import { fitOf, type FitResult, type FitSummary } from '../core/fit.ts';
import { compile, emptyFilters, type Filters } from '../core/filters.ts';
import type { JobRow } from '../core/row.ts';
import { matchInfo, type CvReport, type CvSummary, type QuickMatch } from '../ats/index.ts';
import { renderHome } from './views/home.ts';
import { renderJobs } from './views/jobs.ts';
import { renderAts } from './views/ats.ts';
import { renderSources } from './views/sources.ts';
import { renderSettings, applyTheme } from './views/settings.ts';
import { renderStudio } from './views/studio.ts';
import { renderTracker } from './views/tracker.ts';
import { renderCompany } from './views/company.ts';
import { renderAdmin } from './views/admin.ts';
import { renderApply } from './views/apply.ts';
import { renderOutreach, outreachCounts } from './views/outreach.ts';
import { renderPrep } from './views/prep.ts';
import { renderInsights } from './views/insights.ts';
import { renderGuide } from './views/guide.ts';
import { mailerReady, startOutreachLoop } from './mailer.ts';
import { startHelper } from './helper.ts';
import { renderAuth, renderWaiting, renderLoading } from './views/auth.ts';
import { studioStore } from './studio-store.ts';
import { studioReload } from './views/studio.ts';
import { loadCloudConfig, session, setSession, isAdmin, me } from './cloud/api.ts';
import { refreshMe } from './cloud/auth.ts';
import { startSync, knownHere, onSync, syncState } from './cloud/sync.ts';

export type RouteName = 'home' | 'jobs' | 'tracker' | 'apply' | 'outreach' | 'prep' | 'insights' | 'studio' | 'ats' | 'company' | 'sources' | 'settings' | 'admin' | 'guide';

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
  matchCache: Map<string, QuickMatch>;
  /** Show company logos from the web (an icon service), or monograms only. */
  logos: boolean;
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
  logos: store.logos(),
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

const TABS: { id: RouteName; label: string; short: string; icon: string; phone: boolean }[] = [
  { id: 'home', label: 'For you', short: 'For you', icon: 'spark', phone: true },
  { id: 'jobs', label: 'Jobs', short: 'Jobs', icon: 'jobs', phone: true },
  { id: 'tracker', label: 'Tracker', short: 'Tracker', icon: 'board', phone: true },
  { id: 'apply', label: 'Apply', short: 'Apply', icon: 'send', phone: false },
  { id: 'outreach', label: 'Outreach', short: 'Outreach', icon: 'outreach', phone: false },
  { id: 'prep', label: 'Interview prep', short: 'Prep', icon: 'prep', phone: false },
  { id: 'studio', label: 'CV studio', short: 'Studio', icon: 'studio', phone: true },
  { id: 'ats', label: 'My CV', short: 'My CV', icon: 'ats', phone: false },
  { id: 'insights', label: 'Insights', short: 'Insights', icon: 'chart', phone: false },
  { id: 'sources', label: 'Sources', short: 'Sources', icon: 'sources', phone: false },
  { id: 'settings', label: 'Profile', short: 'Profile', icon: 'user', phone: true },
  { id: 'admin', label: 'Admin', short: 'Admin', icon: 'users', phone: false },
  { id: 'guide', label: 'How to use Shortlist', short: 'Handbook', icon: 'book', phone: false },
];
// Routes that are not tabs, and the tab that stays lit for them.
const PARENT: Partial<Record<RouteName, RouteName>> = { company: 'jobs' };

/** Whether this copy of Shortlist has accounts (a server address in cloud.json). */
let cloudOn = false;
export function cloudMode(): boolean {
  return cloudOn;
}

let mainEl: HTMLElement;
let sideEl: HTMLElement;
let navEl: HTMLElement;
let topSub: HTMLElement;
let accountEl: HTMLElement | null = null;

export function nav(to: string): void {
  if (location.hash !== '#/' + to) location.hash = '#/' + to;
  else route();
}

function parseHash(): { name: RouteName; params: URLSearchParams } {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query] = raw.split('?');
  let name = (TABS.find((t) => t.id === path)?.id || (path === 'company' ? 'company' : 'home')) as RouteName;
  if (name === 'admin' && !isAdmin()) name = 'home';
  return { name, params: new URLSearchParams(query || '') };
}

/** Your match for a job, with what it is made of; null without a CV. */
export function infoOf(r: JobRow): QuickMatch | null {
  if (!S.cv) return null;
  let m = S.matchCache.get(r.id);
  if (!m) {
    m = matchInfo(r, S.cv.summary);
    S.matchCache.set(r.id, m);
  }
  return m;
}

export function matchOf(r: JobRow): number | null {
  return infoOf(r)?.score ?? null;
}

/** Your first name from your CV, for greetings. */
export function firstName(): string {
  const n = (S.cv?.report.profile.name || '').trim();
  const first = n.split(/\s+/)[0] || '';
  return /^[A-Za-z\u00C0-\u024F][\w\u00C0-\u024F'-]*$/.test(first) && first.length > 1 ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : '';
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

// ---------- the tracker: saved jobs and where each application stands ----------

export function trackedOf(id: string): SavedJob | undefined {
  return S.saved.find((x) => x.id === id);
}

export function stageOf(id: string): Stage | null {
  const t = trackedOf(id);
  return t ? t.stage || 'saved' : null;
}

const RANK: Record<Stage, number> = { saved: 0, applied: 1, interview: 2, offer: 3, closed: -1 };

/** Puts a job on the tracker at a stage, or moves it there. Remembers when you applied and how far it got. */
export function track(r: { id: string; title: string; company: string; loc?: string }, stage: Stage): SavedJob {
  const now = Math.floor(Date.now() / 1000);
  let t = trackedOf(r.id);
  if (t) {
    if ((t.stage || 'saved') !== stage) {
      t.stage = stage;
      t.moved = now;
    }
  } else {
    const row = r as JobRow;
    const m = row.req ? matchOf(row) ?? undefined : undefined;
    t = { id: r.id, title: r.title, company: r.company, loc: r.loc, at: now, stage, moved: now, match: m };
    S.saved.unshift(t);
  }
  if (RANK[stage] >= 1 && !t.appliedAt) t.appliedAt = now;
  if (RANK[stage] > RANK[t.reached || 'saved']) t.reached = stage;
  store.setSaved(S.saved);
  paintCounts();
  return t;
}

export function untrack(id: string): void {
  const i = S.saved.findIndex((x) => x.id === id);
  if (i >= 0) S.saved.splice(i, 1);
  store.setSaved(S.saved);
  paintCounts();
}

export function noteOn(id: string, note: string): void {
  const t = trackedOf(id);
  if (!t) return;
  t.note = note.trim().slice(0, 600) || undefined;
  store.setSaved(S.saved);
}

/** Save or unsave. A job you have applied to stays on the tracker. */
export function toggleSaved(r: JobRow): boolean {
  const st = stageOf(r.id);
  if (st === 'saved') {
    untrack(r.id);
    return false;
  }
  if (st) return true;
  track(r, 'saved');
  return true;
}

/** CVs marked applied in the studio show on the tracker too. */
function syncApplied(): void {
  let changed = false;
  for (const v of studioStore.variants()) {
    if (v.status !== 'applied') continue;
    const id = v.jobId || v.id;
    const t = trackedOf(id);
    if (!t) {
      S.saved.push({ id, title: v.job.title, company: v.job.company || '', loc: v.job.location, at: v.updatedAt, stage: 'applied', moved: v.updatedAt });
      changed = true;
    } else if (!t.stage || t.stage === 'saved') {
      t.stage = 'applied';
      t.moved = v.updatedAt;
      changed = true;
    }
  }
  if (changed) store.setSaved(S.saved);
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
    brand('Your job agent'),
    ...TABS.filter((t) => t.id !== 'admin' || isAdmin()).map((t) => h('button', { class: 'side-tab', 'data-tab': t.id, onclick: () => nav(t.id) }, icon(t.icon), h('span', null, t.label), h('i', { class: 'side-count', 'data-count': t.id }))),
    h('div', { class: 'side-foot' },
      (accountEl = h('p', { class: 'side-account' })),
      h('a', { class: 'credit', href: 'https://debashishkumarbora.github.io/', target: '_blank', rel: 'noopener' }, 'Made by Debashish Kumar Bora'),
    ),
  );
  paintAccount();
  const top = h('header', { class: 'top' }, brand('Your job agent'));
  mainEl = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  // A change that arrived from another device while you were typing shows once you leave the field.
  mainEl.addEventListener('focusout', () => window.setTimeout(() => pendingPaint && softRender(), 60));
  navEl = h('nav', { class: 'nav', 'aria-label': 'Main' }, ...TABS.filter((t) => t.phone).map((t) => h('button', { class: 'tab', 'data-tab': t.id, onclick: () => nav(t.id) }, icon(t.icon), h('span', null, t.short))));
  app.appendChild(h('div', { class: 'frame' }, sideEl, h('div', { class: 'col' }, top, mainEl), navEl));
}

/** Who is signed in and whether everything has synced, at the foot of the side bar. */
export function paintAccount(): void {
  if (!accountEl) return;
  if (!cloudOn) {
    accountEl.textContent = 'Your CV, facts and searches stay in this browser.';
    return;
  }
  const u = me();
  const st = syncState();
  const sync = st.status === 'offline' ? 'Offline, will sync later' : st.status === 'error' ? 'Sync paused' : st.status === 'syncing' || st.waiting ? 'Syncing' : st.lastSync ? 'Synced' : 'Connecting';
  accountEl.replaceChildren(icon(st.status === 'offline' || st.status === 'error' ? 'alert' : 'cloud', 'ico ico-xs'), h('span', null, (u ? u.name + '. ' : '') + sync));
  accountEl.className = 'side-account' + (st.status === 'offline' || st.status === 'error' ? ' warn' : '');
}

let pendingPaint = false;

/** Repaints for changes from another device, unless you are typing or a sheet is open. */
export function softRender(): void {
  if (!mainEl) return;
  const a = document.activeElement as HTMLElement | null;
  if ((a && mainEl?.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || document.querySelector('.sheet-wrap')) {
    pendingPaint = true;
    return;
  }
  pendingPaint = false;
  rerender();
}

/** Reads everything again after changes came from another device. */
export function reloadFromStore(): void {
  const workBefore = JSON.stringify(S.work);
  S.filters = store.filters();
  S.sets = store.sets();
  S.activeSet = store.activeSet();
  S.saved = store.saved();
  S.hidden = new Set(store.hidden());
  S.hiddenCo = new Set(store.hiddenCompanies());
  S.work = store.work();
  const cv = store.cv();
  if ((cv?.at || 0) !== (S.cv?.at || 0)) {
    S.cv = cv;
    S.matchCache.clear();
  }
  studioReload();
  if (!mainEl) return;
  if (JSON.stringify(S.work) !== workBefore) refreshJobs(softRender);
  else softRender();
}

/** The counts in the side bar: applications still in progress, and approved kits waiting to be sent. */
function paintCounts(): void {
  const active = S.saved.filter((x) => x.stage === 'applied' || x.stage === 'interview' || x.stage === 'offer').length;
  const c = sideEl?.querySelector('[data-count="tracker"]');
  if (c) c.textContent = active ? String(active) : '';
  const ready = studioStore.variants().filter((v) => v.status === 'ready').length;
  const a = sideEl?.querySelector('[data-count="apply"]');
  if (a) a.textContent = ready ? String(ready) : '';
  const o = sideEl?.querySelector('[data-count="outreach"]');
  if (o) {
    const oc = outreachCounts();
    o.textContent = oc.replies ? String(oc.replies) : '';
  }
}

export function rerender(): void {
  const lit = PARENT[S.route] || S.route;
  for (const el of [...Array.from(sideEl.querySelectorAll('[data-tab]')), ...Array.from(navEl.querySelectorAll('[data-tab]'))]) {
    const tab = (el as HTMLElement).dataset.tab;
    // My CV, Sources, Admin and the handbook live under Profile on phones; Apply, Outreach, Prep and Insights under Tracker.
    const phoneParent = el.classList.contains('tab') && (((S.route === 'sources' || S.route === 'ats' || S.route === 'admin' || S.route === 'guide') && tab === 'settings') || ((S.route === 'apply' || S.route === 'outreach' || S.route === 'prep' || S.route === 'insights') && tab === 'tracker'));
    if (tab === lit || phoneParent) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
  paintCounts();
  if (topSub && S.meta) topSub.textContent = S.meta.sample ? 'Sample data' : 'Your job agent';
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
  else if (S.route === 'tracker') renderTracker(view);
  else if (S.route === 'company') renderCompany(view);
  else if (S.route === 'ats') renderAts(view);
  else if (S.route === 'sources') renderSources(view);
  else if (S.route === 'admin') renderAdmin(view);
  else if (S.route === 'guide') renderGuide(view);
  else if (S.route === 'apply') renderApply(view);
  else if (S.route === 'outreach') renderOutreach(view);
  else if (S.route === 'prep') renderPrep(view);
  else if (S.route === 'insights') renderInsights(view);
  else renderSettings(view);
}

function route(): void {
  // A sheet belongs to the page it was opened on: going elsewhere, or swiping back, closes it.
  closeSheets();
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

/** With accounts: sign in first, wait for approval, or load your data on a new device. False when the app must not open. */
async function gate(app: HTMLElement): Promise<boolean> {
  if (!(await loadCloudConfig())) return true;
  cloudOn = true;
  const s = session();
  if (!s || /^#\/reset\?/.test(location.hash)) {
    await renderAuth(app);
    return false;
  }
  const ended = (why: string) => {
    if (why === 'blocked' || why === 'pending') renderWaiting(app, why);
    else {
      // The session ended (for example after 60 days away). Your data stays here until you sign in again.
      setSession(null);
      location.reload();
    }
  };
  onSync({ remote: reloadFromStore, status: paintAccount, ended });
  if (!knownHere()) {
    renderLoading(app, 'Loading your data');
    let status = s.user.status;
    try {
      const u = await refreshMe();
      if (!u) {
        setSession(null);
        await renderAuth(app);
        return false;
      }
      status = u.status;
    } catch {
      /* offline: the first sync will try again */
    }
    if (status !== 'active') {
      renderWaiting(app, status === 'blocked' ? 'blocked' : 'pending');
      return false;
    }
    await startSync();
    return true;
  }
  if (s.user.status !== 'active') {
    try {
      const u = await refreshMe();
      if (!u || u.status !== 'active') {
        if (!u) {
          setSession(null);
          await renderAuth(app);
        } else renderWaiting(app, u.status === 'blocked' ? 'blocked' : 'pending');
        return false;
      }
    } catch {
      renderWaiting(app, s.user.status === 'blocked' ? 'blocked' : 'pending');
      return false;
    }
  }
  // Known device: open straight away, check the account and sync in the background.
  refreshMe()
    .then((u) => {
      if (!u) ended('signin');
      else if (u.status !== 'active') ended(u.status);
      else paintAccount();
    })
    .catch(() => {});
  startSync();
  return true;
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
  if (!(await gate(document.getElementById('app')!))) return;
  reloadFromStore();
  syncApplied();
  frame();
  window.addEventListener('hashchange', route);
  route();
  // The Shortlist helper (browser extension), when it is installed in this browser.
  startHelper({
    change: () => (S.route === 'apply' || S.route === 'studio') && softRender(),
    result: (r, isNew) => {
      if (!isNew) return;
      toast('Applied' + (r.company ? ' to ' + r.company : '') + '. The site confirmed it, and it is on your tracker.');
      softRender();
    },
  });
  // Emails you approved go out, and replies come in, while Shortlist is open on a device connected to your mailer.
  if (mailerReady()) startOutreachLoop();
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
