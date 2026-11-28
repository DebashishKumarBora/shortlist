// For you: today's best jobs for you, scored against your CV, with your CV, applications and searches beside them.
// Without a CV it invites one, and shows the newest jobs you can apply to.
import { h, icon, ring, timeAgo, fmtInt } from '../ui.ts';
import { S, nav, useSet, rerender, refreshJobs, home, setFilters, firstName } from '../main.ts';
import { allLoadedRows, getMeta } from '../data.ts';
import { compile, emptyFilters } from '../../core/filters.ts';
import { fitCounts } from '../../core/fit.ts';
import { workAsk, openWorkSheet, countryName } from './work.ts';
import { studioCount } from './studio.ts';
import { FAMILY_LABEL } from '../labels.ts';
import type { Family } from '../../core/types.ts';
import type { Stage } from '../store.ts';
import { openJob } from './detail.ts';
import { jobCard, companyMark } from './cards.ts';
import { buildFeed, digest, feedReady, loadFeed, type Feed } from '../feed.ts';
import { cvJob } from '../cv.ts';
import { uploadZone, progressCard } from './upload.ts';
import { installTip } from '../install.ts';

let waiting = false;

export function renderHome(view: HTMLElement): void {
  const meta = getMeta();
  if (!meta) {
    view.append(h('div', { class: 'card skeleton', 'aria-busy': 'true' }, h('p', { class: 'muted' }, 'Loading the job radar')));
    return;
  }
  if (cvJob.active) {
    view.append(progressCard());
    return;
  }
  if (meta.sample) {
    view.append(h('div', { class: 'notice info slim' }, icon('info'), h('div', null, h('b', null, 'Sample data. '), 'Made-up companies so you can try everything. The hourly crawl on GitHub replaces them with real jobs.')));
  }
  const tip = installTip();
  if (tip) view.append(tip);
  if (!S.work) view.append(workAsk());
  const ready = feedReady();
  if (!ready && !waiting) {
    waiting = true;
    loadFeed().then(() => {
      waiting = false;
      if (S.route === 'home') rerender();
    });
  }
  const feed = ready ? buildFeed() : null;
  if (S.cv) forYou(view, feed);
  else welcome(view, feed);
}

/** Back to the default list of jobs you can apply to, best match first. Site and company exclusions stay. */
function seeAll(): void {
  useSet('');
  setFilters({ ...emptyFilters(), fit: home().length ? 'yes' : 'any', sort: S.cv ? 'match' : 'new', offSources: S.filters.offSources, companyExc: S.filters.companyExc }, { keepSet: true });
  nav('jobs');
  refreshJobs(rerender);
}

function greeting(): string {
  const hr = new Date().getHours();
  const name = firstName();
  return (hr >= 5 && hr < 12 ? 'Good morning' : hr >= 12 && hr < 17 ? 'Good afternoon' : 'Good evening') + (name ? ', ' + name : '');
}

function cards(list: Feed['items']): HTMLElement {
  return h('div', { class: 'job-list' }, ...list.map((it) => jobCard(it.r, { onOpen: openJob, more: it.more, onHide: (_r, el) => el.remove() })));
}

function skeletonList(n: number): HTMLElement {
  return h('div', { class: 'job-list', 'aria-busy': 'true' }, ...Array.from({ length: n }, () => h('div', { class: 'jcard skel' }, h('span', { class: 'av skel-box' }), h('div', { class: 'jc-body' }, h('i', { class: 'skel-line w70' }), h('i', { class: 'skel-line w45' }), h('i', { class: 'skel-line w55' })))));
}

// ---------- with a CV ----------

function forYou(view: HTMLElement, feed: Feed | null): void {
  const meta = getMeta()!;
  const reveal = cvJob.justDone;
  cvJob.justDone = false;
  const applied = S.saved.filter((x) => x.stage === 'applied' || x.stage === 'interview' || x.stage === 'offer').length;
  const where = home().length ? ' you can apply to in ' + home().map(countryName).join(' or ') + ' and remote' : '';
  view.append(
    h('section', { class: 'card fy-hero' + (reveal ? ' reveal' : '') },
      h('div', { class: 'fy-main' },
        h('p', { class: 'eyebrow-quiet' }, icon('radar', 'ico ico-sm'), 'Job Radar, updated ' + timeAgo(meta.builtAt)),
        h('h1', null, greeting()),
        h('p', { class: 'lead muted' }, feed
          ? (feed.scope === 'full' ? 'Your best jobs from ' + fmtInt(feed.unique) + ' openings' + where + ', scored against your CV.' : 'Your best jobs among the ' + fmtInt(feed.unique) + ' newest openings, scored against your CV.')
          : 'Scoring jobs against your CV.'),
        h('div', { class: 'row-wrap' },
          h('button', { class: 'btn primary', onclick: seeAll }, icon('jobs'), 'See all matches'),
          h('button', { class: 'btn', onclick: () => nav('tracker') }, icon('board'), 'My tracker'),
        ),
      ),
      h('div', { class: 'fy-stats' },
        stat(feed ? feed.strong : null, 'Strong matches', 'strong'),
        stat(feed ? feed.good : null, 'Good matches', 'good'),
        stat(feed ? feed.today : null, 'New today', ''),
        stat(applied, 'Applied', ''),
      ),
    ),
  );
  const main = h('div', { class: 'home-main' });
  const rail = h('aside', { class: 'home-rail' });
  view.append(h('div', { class: 'home-grid' }, main, rail));
  if (!feed) main.append(h('section', { class: 'feed-sec' }, h('div', { class: 'sec-head' }, h('h2', null, 'Your top picks')), skeletonList(4)));
  else if (!feed.items.length) {
    main.append(h('section', { class: 'card empty-feed' },
      h('h2', null, 'No jobs to rank yet'),
      h('p', { class: 'muted' }, home().length ? 'Nothing open to ' + home().map(countryName).join(' or ') + ' passed your filters. Try showing every job, or check the sites you switched off.' : 'The job index is still loading. The radar checks every hour.'),
      h('div', { class: 'row-wrap' }, h('button', { class: 'btn', onclick: openWorkSheet }, icon('pin'), 'Where I can work'), h('button', { class: 'btn ghost', onclick: () => nav('jobs') }, 'Browse jobs')),
    ));
  } else {
    const d = digest(feed);
    main.append(h('section', { class: 'feed-sec' + (reveal ? ' reveal' : '') },
      h('div', { class: 'sec-head' },
        h('h2', null, d.list.length < 10 ? 'Your top picks' : d.mode === 'today' ? "Today's top 10 for you" : 'Your top 10 right now'),
        h('span', { class: 'muted small' }, d.mode === 'today' ? 'From ' + fmtInt(d.fresh) + ' jobs posted in the last day' : d.fresh ? fmtInt(d.fresh) + ' posted today, marked New' : 'Ranked by your match'),
      ),
      cards(d.list),
      h('button', { class: 'btn more', onclick: seeAll }, feed.strong + feed.good > d.list.length ? 'See all ' + fmtInt(feed.strong + feed.good) + ' strong and good matches' : 'See every job, best match first', icon('chevron', 'ico ico-xs')),
    ));
    if (feed.companies.length) main.append(companiesSec(feed));
  }
  rail.append(...([cvCard(), trackCard(), setsCard(), whereCard()].filter(Boolean) as HTMLElement[]));
}

function stat(n: number | null, label: string, tone: string): HTMLElement {
  return h('div', { class: 'fy-stat' + (tone ? ' m-' + tone : '') }, h('b', null, n === null ? '…' : fmtInt(n)), h('span', null, label));
}

function companiesSec(feed: Feed): HTMLElement {
  return h('section', { class: 'feed-sec' },
    h('div', { class: 'sec-head' }, h('h2', null, S.cv ? 'Companies hiring for you' : 'Companies hiring now')),
    h('div', { class: 'co-grid' }, ...feed.companies.map((c) => h('button', { class: 'co-tile', onclick: () => nav('company?name=' + encodeURIComponent(c.name)) },
      companyMark(c.name, 40),
      h('div', null, h('b', null, c.name), h('span', { class: 'muted small' }, S.cv ? c.n + (c.n === 1 ? ' good match' : ' good matches') : c.total + ' open jobs')),
    ))),
  );
}

function cvCard(): HTMLElement {
  const r = S.cv!.report;
  const fixes = r.findings.filter((f) => f.severity === 'critical' || f.severity === 'major');
  const c = studioCount();
  return h('section', { class: 'card rail-card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Your CV'), h('button', { class: 'link', onclick: () => nav('ats') }, 'ATS check')),
    h('p', { class: 'muted small file-line' }, icon('doc', 'ico ico-xs'), h('span', null, r.file.name)),
    h('div', { class: 'score-pair' },
      h('div', null, ring(r.readability.score, 54, 'ATS readability'), h('span', null, 'ATS readability')),
      h('div', null, ring(r.appeal.score, 54, 'Recruiter appeal'), h('span', null, 'Recruiter appeal')),
    ),
    h('p', { class: 'small' }, fixes.length ? (fixes.length === 1 ? 'One important fix: ' : fixes.length + ' important fixes. First: ') + fixes[0].title + '.' : 'No important fixes. Your CV reads cleanly.'),
    h('div', { class: 'row-wrap' },
      h('button', { class: 'btn small primary', onclick: () => nav('studio') }, icon('studio', 'ico ico-xs'), c.total ? 'CV studio' : 'Tailor my CV'),
      c.total ? h('span', { class: 'muted small' }, c.total + ' tailored, ' + c.applied + ' applied') : null,
    ),
  );
}

function trackCard(): HTMLElement {
  const count = (s: Stage) => S.saved.filter((x) => (x.stage || 'saved') === s).length;
  const stages: [Stage, string][] = [['saved', 'Saved'], ['applied', 'Applied'], ['interview', 'Interview'], ['offer', 'Offer']];
  return h('section', { class: 'card rail-card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Your applications'), h('button', { class: 'link', onclick: () => nav('tracker') }, 'Tracker')),
    h('div', { class: 'stage-mini' }, ...stages.map(([s, l]) => h('button', { class: 'sm-tile st-' + s, onclick: () => nav('tracker?stage=' + s) }, h('b', null, String(count(s))), h('span', null, l)))),
    S.saved.length ? null : h('p', { class: 'muted small' }, 'Save a job with the bookmark or mark it applied, and it lands here.'),
  );
}

function setsCard(): HTMLElement {
  const now = Math.floor(Date.now() / 1000);
  const rows = allLoadedRows();
  const cc = home();
  return h('section', { class: 'card rail-card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Saved searches'), h('button', { class: 'link', onclick: () => nav('jobs') }, 'New search')),
    S.sets.length
      ? h('div', { class: 'set-list' }, ...S.sets.map((s) => {
          const t = compile(s.filters, now, cc).test;
          const match = rows.filter((x) => t(x));
          const fresh = match.filter((x) => x.seen > (s.seenAt || 0)).length;
          return h('button', { class: 'set-item', onclick: () => { useSet(s.id); nav('jobs'); refreshJobs(rerender); } },
            h('div', null, h('b', null, s.name), h('span', { class: 'muted' }, fmtInt(match.length) + ' jobs in view')),
            fresh ? h('span', { class: 'pill new' }, fresh + ' new') : h('span', { class: 'pill' }, 'Up to date'),
            icon('chevron'),
          );
        }))
      : h('p', { class: 'muted small' }, 'Set filters on Jobs, then tap "Save this search". New jobs for each one show here every hour.'),
  );
}

function whereCard(): HTMLElement | null {
  if (!S.work) return null;
  return h('button', { class: 'card rail-card where-card', onclick: openWorkSheet },
    icon('pin', 'ico ico-sm'),
    h('span', null, home().length ? 'Working from ' + home().map(countryName).join(', ') : 'Showing every job worldwide'),
    h('span', { class: 'link' }, 'Change'),
  );
}

// ---------- without a CV ----------

function welcome(view: HTMLElement, feed: Feed | null): void {
  const meta = getMeta()!;
  const cc = home();
  const fc = S.fit && cc.length ? fitCounts(S.fit, cc, meta.totals.jobs) : null;
  const n = fc ? fc.yes : meta.totals.jobs;
  view.append(
    h('section', { class: 'card welcome' },
      h('div', { class: 'welcome-copy' },
        h('p', { class: 'eyebrow-quiet' }, icon('radar', 'ico ico-sm'), 'Job Radar, updated ' + timeAgo(meta.builtAt)),
        h('h1', null, 'Every job, ranked for you'),
        h('p', { class: 'lead muted' }, 'Add your CV once. Shortlist scores ' + fmtInt(n) + (cc.length ? ' jobs you can apply to' : ' open jobs') + ' against it and tells you why each one fits.'),
        h('ul', { class: 'plain welcome-points' },
          h('li', null, icon('target', 'ico ico-sm'), h('span', null, 'Your match on every job, with the skills you have and the ones you miss')),
          h('li', null, icon('spark', 'ico ico-sm'), h('span', null, "Today's top 10 for you, refreshed every hour")),
          h('li', null, icon('bolt', 'ico ico-sm'), h('span', null, 'A tailored CV, cover letter and recruiter email in one tap')),
        ),
      ),
      h('div', { class: 'welcome-drop' }, uploadZone(), h('p', { class: 'privacy' }, icon('lock', 'ico ico-xs'), 'No account, no upload, no server. Remove it any time.')),
    ),
  );
  const main = h('div', { class: 'home-main' });
  const rail = h('aside', { class: 'home-rail' });
  view.append(h('div', { class: 'home-grid' }, main, rail));
  main.append(h('section', { class: 'feed-sec' },
    h('div', { class: 'sec-head' }, h('h2', null, cc.length ? 'Newest jobs you can apply to' : 'Newest jobs'), feed ? h('span', { class: 'muted small' }, fmtInt(feed.today) + ' posted in the last day') : null),
    feed ? cards(feed.items.slice(0, 8)) : skeletonList(4),
    h('button', { class: 'btn more', onclick: seeAll }, 'Browse all jobs', icon('chevron', 'ico ico-xs')),
  ));
  if (feed?.companies.length) main.append(companiesSec(feed));
  rail.append(...([radarCard(fc ? fc.today : meta.totals.newToday, fc ? fc.companies : meta.totals.companies, n), setsCard(), fieldsCard(fc), whereCard()].filter(Boolean) as HTMLElement[]));
}

function radarCard(today: number, companies: number, n: number): HTMLElement {
  const t = (value: string, label: string) => h('div', { class: 'sm-tile' }, h('b', null, value), h('span', null, label));
  return h('section', { class: 'card rail-card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Job Radar'), h('button', { class: 'link', onclick: () => nav('sources') }, 'Sources')),
    h('div', { class: 'stage-mini two' },
      t(fmtInt(n), home().length ? 'You can apply to' : 'Open jobs'),
      t(fmtInt(today), 'Posted today'),
      t(fmtInt(companies), 'Companies'),
      t(S.stats?.boards ? fmtInt(S.stats.boards.healthy) : 'Soon', 'Career sites read'),
    ),
  );
}

function fieldsCard(fc: ReturnType<typeof fitCounts> | null): HTMLElement {
  const meta = getMeta()!;
  const totals = new Map<string, number>();
  if (fc) for (const [f, n] of fc.fam) totals.set(f, n);
  else for (const byFam of Object.values(meta.counts)) for (const [f, n] of Object.entries(byFam)) totals.set(f, (totals.get(f) || 0) + n);
  const fams = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return h('section', { class: 'card rail-card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Jobs by field')),
    h('div', { class: 'field-grid' }, ...fams.map(([f, n]) => h('button', { class: 'field-tile', onclick: () => { setFilters({ ...S.filters, families: [f as Family] }); nav('jobs'); refreshJobs(rerender); } }, h('b', null, fmtInt(n)), h('span', null, FAMILY_LABEL[f as Family] || f)))),
  );
}
