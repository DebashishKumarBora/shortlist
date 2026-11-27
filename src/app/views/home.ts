// Home: the radar at a glance, your saved searches, your CV health and your best new matches.
import { h, icon, ring, timeAgo, fmtInt, payRange } from '../ui.ts';
import { S, nav, useSet, rerender, refreshJobs, matchOf, home, fitRow, setFilters } from '../main.ts';
import { allLoadedRows, getMeta } from '../data.ts';
import { compile } from '../../core/filters.ts';
import { fitCounts } from '../../core/fit.ts';
import { REGIONS } from '../../core/reach.ts';
import { workAsk, openWorkSheet, countryName } from './work.ts';
import { studioCount } from './studio.ts';
import { AREA_LABEL, FAMILY_LABEL } from '../labels.ts';
import type { JobRow } from '../../core/row.ts';
import type { Area, Family } from '../../core/types.ts';
import { openJob } from './jobs.ts';

export function renderHome(view: HTMLElement): void {
  const meta = getMeta();
  if (!meta) {
    view.append(h('div', { class: 'card skeleton', 'aria-busy': 'true' }, h('p', { class: 'muted' }, 'Loading the job radar')));
    return;
  }
  const now = Math.floor(Date.now() / 1000);
  const rows = allLoadedRows();
  if (meta.sample) {
    view.append(h('div', { class: 'notice info' }, icon('info'), h('div', null, h('b', null, 'You are looking at sample data. '), 'These are made-up companies so you can try everything. Once the hourly crawl runs on GitHub, real jobs from thousands of company career sites replace them.')));
  }
  const cc = home();
  const fc = S.fit && cc.length ? fitCounts(S.fit, cc, meta.totals.jobs) : null;
  if (!S.work) view.append(workAsk());
  const hist = (S.stats?.history || []).slice(-24);
  const browse = (fit: 'yes' | 'any' | 'maybe') => {
    setFilters({ ...S.filters, fit });
    nav('jobs');
    refreshJobs(rerender);
  };
  if (fc) {
    // Jobs you can apply to: your countries, plus remote jobs that hire there.
    const top = fc.where.slice(0, 6);
    const maxW = Math.max(1, ...top.map((x) => x[1]));
    const where = cc.map(countryName).join(' or ');
    view.append(
      h('section', { class: 'hero card' },
        h('div', { class: 'hero-main' },
          h('p', { class: 'eyebrow-quiet' }, icon('radar', 'ico ico-sm'), 'Job Radar, updated ' + timeAgo(meta.builtAt)),
          h('h1', { class: 'hero-num' }, fmtInt(fc.yes), h('span', null, ' jobs you can apply to')),
          h('p', { class: 'muted' }, 'In ' + where + ': ' + fmtInt(fc.here) + '. Remote and open to ' + where + ': ' + fmtInt(fc.remote) + '.' + (fc.unclear ? ' Another ' + fmtInt(fc.unclear) + ' remote jobs do not say where they hire.' : '')),
          h('div', { class: 'row-wrap' },
            h('button', { class: 'btn primary', onclick: () => browse('yes') }, icon('jobs'), 'Browse my jobs'),
            h('button', { class: 'btn', onclick: () => nav('ats') }, icon('ats'), S.cv ? 'Open my ATS check' : 'Check my CV'),
          ),
          h('p', { class: 'hero-foot muted small' },
            h('button', { class: 'link', onclick: openWorkSheet }, icon('pin', 'ico ico-xs'), 'Working from ' + where),
            h('button', { class: 'link', onclick: () => browse('any') }, icon('globe', 'ico ico-xs'), 'All ' + fmtInt(meta.totals.jobs) + ' jobs worldwide'),
          ),
        ),
        h('div', { class: 'hero-bars', role: 'img', 'aria-label': 'Where your jobs are' },
          ...top.map(([k, n]) => h('div', { class: 'bar-row' }, h('span', null, whereLabel(k)), h('div', { class: 'bar' }, h('i', { style: { width: Math.max(4, (n / maxW) * 100) + '%' } })), h('b', null, fmtInt(n)))),
        ),
      ),
    );
  } else {
    const areaTotals = Object.entries(meta.counts).map(([a, byFam]) => [a, Object.values(byFam).reduce((n, x) => n + x, 0)] as [string, number]).sort((x, y) => y[1] - x[1]).slice(0, 6);
    const maxA = Math.max(1, ...areaTotals.map((x) => x[1]));
    view.append(
      h('section', { class: 'hero card' },
        h('div', { class: 'hero-main' },
          h('p', { class: 'eyebrow-quiet' }, icon('radar', 'ico ico-sm'), 'Job Radar, updated ' + timeAgo(meta.builtAt)),
          h('h1', { class: 'hero-num' }, fmtInt(meta.totals.jobs), h('span', null, ' open jobs')),
          h('p', { class: 'muted' }, 'From ' + fmtInt(meta.totals.companies) + ' companies. ' + fmtInt(meta.totals.newToday) + ' posted in the last 24 hours.'),
          h('div', { class: 'row-wrap' },
            h('button', { class: 'btn primary', onclick: () => nav('jobs') }, icon('jobs'), 'Browse jobs'),
            h('button', { class: 'btn', onclick: () => nav('ats') }, icon('ats'), S.cv ? 'Open my ATS check' : 'Check my CV'),
          ),
          S.work ? h('p', { class: 'hero-foot muted small' }, h('button', { class: 'link', onclick: openWorkSheet }, icon('pin', 'ico ico-xs'), 'Only show jobs I can apply to')) : null,
        ),
        h('div', { class: 'hero-bars', role: 'img', 'aria-label': 'Jobs by region' },
          ...areaTotals.map(([a, n]) => h('div', { class: 'bar-row' }, h('span', null, AREA_LABEL[a as Area] || a), h('div', { class: 'bar' }, h('i', { style: { width: Math.max(4, (n / maxA) * 100) + '%' } })), h('b', null, fmtInt(n)))),
        ),
      ),
    );
  }
  const tiles = h('div', { class: 'tiles' },
    tile('Posted in 24 hours', fmtInt(fc ? fc.today : meta.totals.newToday), 'spark'),
    tile('Companies', fmtInt(fc ? fc.companies : meta.totals.companies), 'building'),
    tile('Career sites checked', S.stats?.boards ? fmtInt(S.stats.boards.healthy) : 'Not yet', 'globe'),
    tile('Saved jobs', fmtInt(S.saved.length), 'bookmark'),
  );
  view.append(tiles);
  const mine = (x: JobRow) => !cc.length || fitRow(x).fit === 'yes';

  // CV card or call to action
  if (S.cv) {
    const r = S.cv.report;
    const top = rows.filter((x) => now - x.seen < 14 * 86400 && mine(x)).map((x) => [x, matchOf(x) || 0] as [JobRow, number]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    view.append(
      h('div', { class: 'grid-2' },
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, 'Your CV'), h('button', { class: 'link', onclick: () => nav('ats') }, 'Open ATS check')),
          h('div', { class: 'score-pair' },
            h('div', null, ring(r.readability.score, 62, 'ATS readability'), h('span', null, 'ATS readability')),
            h('div', null, ring(r.appeal.score, 62, 'Recruiter appeal'), h('span', null, 'Recruiter appeal')),
          ),
          h('p', { class: 'muted' }, r.findings.filter((f) => f.severity === 'critical' || f.severity === 'major').length ? r.findings.filter((f) => f.severity === 'critical' || f.severity === 'major').length + ' important fixes waiting. Start with: ' + r.findings[0].title + '.' : 'No important fixes. Your CV reads cleanly.'),
          (() => {
            const c = studioCount();
            return h('div', { class: 'row-wrap' },
              h('button', { class: 'btn small primary', onclick: () => nav('studio') }, icon('studio', 'ico ico-xs'), c.total ? 'CV studio' : 'Tailor my CV for a job'),
              c.total ? h('span', { class: 'muted small' }, c.total + ' tailored, ' + c.applied + ' applied') : null,
            );
          })(),
        ),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, 'Best new matches'), h('button', { class: 'link', onclick: () => { S.filters = { ...S.filters, sort: 'match' }; nav('jobs'); refreshJobs(rerender); } }, 'See all')),
          top.length ? h('div', { class: 'mini-list' }, ...top.map(([x, m]) => miniJob(x, m))) : h('p', { class: 'muted' }, 'No matches yet. Check back after the next crawl.'),
        ),
      ),
    );
  } else {
    view.append(
      h('section', { class: 'card cta' },
        h('div', { class: 'cta-icon' }, icon('ats')),
        h('div', null,
          h('h2', null, 'See your match on every job'),
          h('p', { class: 'muted' }, 'Add your CV once. Shortlist reads it the way ATS software does, shows what it misses, and scores each job against it. Your CV never leaves this device.'),
        ),
        h('button', { class: 'btn primary', onclick: () => nav('ats') }, icon('upload'), 'Add my CV'),
      ),
    );
  }

  // Saved searches
  view.append(
    h('section', { class: 'card' },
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
        : h('p', { class: 'muted' }, 'Set up filters on the Jobs screen, then tap "Save this search". Each saved search shows its new jobs here every hour.'),
    ),
  );

  // Fresh jobs and fields
  const fresh = rows.filter(mine).sort((a, b) => b.posted - a.posted).slice(0, 6);
  const famTotals = new Map<string, number>();
  if (fc) for (const [f, n] of fc.fam) famTotals.set(f, n);
  else for (const byFam of Object.values(meta.counts)) for (const [f, n] of Object.entries(byFam)) famTotals.set(f, (famTotals.get(f) || 0) + n);
  const fams = Array.from(famTotals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  view.append(
    h('div', { class: 'grid-2' },
      h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, 'Just found')), fresh.length ? h('div', { class: 'mini-list' }, ...fresh.map((x) => miniJob(x, matchOf(x)))) : h('p', { class: 'muted' }, 'Loading your jobs')),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, fc ? 'Your jobs by field' : 'Jobs by field')),
        h('div', { class: 'field-grid' }, ...fams.map(([f, n]) => h('button', { class: 'field-tile', onclick: () => { setFilters({ ...S.filters, families: [f as Family] }); nav('jobs'); refreshJobs(rerender); } }, h('b', null, fmtInt(n)), h('span', null, FAMILY_LABEL[f as Family] || f)))),
      ),
    ),
  );
  if (hist.length > 1) {
    const maxT = Math.max(1, ...hist.map((x) => x.added));
    view.append(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'New jobs found per crawl'), h('span', { class: 'muted small' }, 'Last ' + hist.length + ' runs')),
      h('div', { class: 'spark-bars', role: 'img', 'aria-label': 'New jobs per hourly crawl' }, ...hist.map((x) => h('i', { title: fmtInt(x.added) + ' new, ' + timeAgo(x.t), style: { height: Math.max(3, (x.added / maxT) * 100) + '%' } }))),
    ));
  }
}

/** "city:Bengaluru" -> "Bengaluru", "remote:*" -> "Remote, anywhere", "remote:@APAC" -> "Remote, Asia Pacific". */
function whereLabel(k: string): string {
  const [kind, v] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
  if (kind === 'city') return v;
  if (kind === 'country') return countryName(v) + ', city not listed';
  if (v === '*') return 'Remote, anywhere';
  if (v === 'tz') return 'Remote, your time zone';
  if (v[0] === '@') return 'Remote, ' + (REGIONS[v]?.label || v);
  return 'Remote, ' + countryName(v);
}

function tile(label: string, value: string, ico: string): HTMLElement {
  return h('div', { class: 'tile' }, icon(ico, 'ico ico-sm'), h('b', null, value), h('span', null, label));
}

function miniJob(r: JobRow, m: number | null): HTMLElement {
  return h('button', { class: 'mini-job', onclick: () => openJob(r) },
    h('div', null, h('b', null, r.title), h('span', { class: 'muted' }, r.company + ', ' + r.loc + (r.sal ? ', ' + payRange(r.sal) : ''))),
    m !== null ? ring(m, 38, 'Match') : h('span', { class: 'muted small nowrap' }, timeAgo(r.posted)),
  );
}
