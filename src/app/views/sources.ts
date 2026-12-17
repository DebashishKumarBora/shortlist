// Sources: where Job Radar looks, how each site is doing, and adding any company with one link.
import { h, icon, toast, timeAgo, fmtInt } from '../ui.ts';
import { S, rerender } from '../main.ts';
import { loadSources, getMeta, type SourceRow } from '../data.ts';
import { detectBoard } from '../../sources/detect.ts';
import { SOURCE_LABEL, COMPANY_SITES, JOB_BOARDS, LATER_BOARDS } from '../labels.ts';
import type { SourceId } from '../../core/types.ts';

let rows: SourceRow[] | null = null;
let loading = false;
let q = '';
let status = 'all';
let shown = 60;

export function repo(): { owner: string; name: string } {
  const host = location.hostname;
  if (host.endsWith('.github.io')) return { owner: host.split('.')[0], name: location.pathname.split('/').filter(Boolean)[0] || 'shortlist' };
  return { owner: 'debashishkumarbora', name: 'shortlist' };
}

export function renderSources(view: HTMLElement): void {
  if (!rows && !loading) {
    loading = true;
    loadSources().then((r) => {
      rows = r;
      loading = false;
      // Refresh only what depends on the list, so a link you are typing is never replaced mid-word.
      if (S.route !== 'sources') return;
      const live = document.querySelector('.view-sources');
      if (!live) return rerender();
      for (const [cls, make] of [['.src-tiles', tiles], ['.src-sites', sitesCard], ['.src-list', () => companyList(rows || [])]] as [string, () => HTMLElement][]) {
        live.querySelector(cls)?.replaceWith(make());
      }
    });
  }
  view.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Sources'), h('p', { class: 'muted' }, 'Where Job Radar looks. Each career site is checked every one to six hours, and only changes are downloaded.'))),
    tiles(),
    addCard(),
    sitesCard(),
    companyList(rows || []),
  );
}

function tiles(): HTMLElement {
  const meta = getMeta();
  const all = rows || [];
  const ok = all.filter((r) => r.st === 'ok').length;
  const bad = all.filter((r) => r.st === 'error' || r.st === 'gone').length;
  return h('div', { class: 'tiles src-tiles' },
    tile('Career sites tracked', rows ? fmtInt(all.length) : '...', 'globe'),
    tile('Working', rows ? fmtInt(ok) : '...', 'check'),
    tile('Need attention', rows ? fmtInt(bad) : '...', 'alert'),
    tile('Jobs in the index', meta ? fmtInt(meta.totals.jobs) : '...', 'jobs'),
  );
}

function sitesCard(): HTMLElement {
  return h('section', { class: 'card src-sites' },
    h('h2', null, 'Sites and boards'),
    h('div', { class: 'site-grid' },
      ...COMPANY_SITES.map((s) => siteTile(s, 'Company career site')),
      ...JOB_BOARDS.map((s) => siteTile(s, 'Job board, credited with a link back')),
      ...LATER_BOARDS.map((n) => h('div', { class: 'site-tile later' }, h('b', null, n), h('span', { class: 'muted small' }, 'Not read by Shortlist: the site bans it. Paste its jobs into the CV studio.'))),
    ),
    h('p', { class: 'muted small' }, 'Switch sites on or off for your searches in Jobs, Filters, Sites.'),
  );
}

function tile(label: string, value: string, ico: string): HTMLElement {
  return h('div', { class: 'tile' }, icon(ico, 'ico ico-sm'), h('b', null, value), h('span', null, label));
}

function siteTile(src: SourceId, about: string): HTMLElement {
  const n = getMeta()?.bySource[src] || 0;
  const boards = (rows || []).filter((r) => r.s === src).length;
  return h('div', { class: 'site-tile' }, h('b', null, SOURCE_LABEL[src]), h('span', null, fmtInt(n) + ' jobs' + (boards > 1 ? ' from ' + fmtInt(boards) + ' companies' : '')), h('span', { class: 'muted small' }, about));
}

// What you typed survives the redraw when the source list finishes loading.
let draft = '';
let draftFocused = false;

function addCard(): HTMLElement {
  const out = h('div', { class: 'detect' });
  const inp = h('input', { class: 'input', type: 'url', placeholder: 'Paste a careers page link', 'aria-label': 'Careers page link', inputmode: 'url' }) as HTMLInputElement;
  inp.value = draft;
  inp.addEventListener('focus', () => { draftFocused = true; });
  inp.addEventListener('blur', () => { draftFocused = false; });
  const draw = () => {
    out.innerHTML = '';
    const v = inp.value.trim();
    if (!v) return;
    const b = detectBoard(v);
    if (!b) {
      out.append(h('p', { class: 'missing' }, 'That does not look like a link.'));
      return;
    }
    const known = (rows || []).find((r) => r.k === b.src + ':' + b.token.toLowerCase());
    const r = repo();
    const issue = 'https://github.com/' + r.owner + '/' + r.name + '/issues/new?labels=add-company&title=' + encodeURIComponent('Add company: ' + b.name) + '&body=' + encodeURIComponent(v);
    out.append(
      h('div', { class: 'detect-row' },
        h('span', { class: 'tag good' }, icon('check', 'ico ico-xs'), b.src === 'site' ? 'Company website' : SOURCE_LABEL[b.src] + ' board'),
        h('b', null, b.name),
        b.src === 'site' ? h('span', { class: 'muted small' }, 'Works if the site tags its jobs for Google. Most modern career pages do.') : h('span', { class: 'muted small' }, 'Reads the official open job feed.'),
      ),
      known
        ? h('p', null, 'Already tracked. ' + fmtInt(known.j) + ' jobs, checked ' + (known.l ? timeAgo(known.l) : 'soon') + '.')
        : h('div', { class: 'row-wrap' },
            h('a', { class: 'btn primary', href: issue, target: '_blank', rel: 'noopener' }, icon('plus'), 'Track it every hour'),
            h('span', { class: 'muted small' }, 'Opens a short GitHub request. When you, the owner, send it, the robot adds the company and the next hourly crawl picks it up.'),
          ),
    );
  };
  inp.addEventListener('input', () => {
    draft = inp.value;
    draw();
  });
  if (draft) draw();
  if (draftFocused) requestAnimationFrame(() => inp.focus({ preventScroll: true }));
  return h('section', { class: 'card' },
    h('h2', null, 'Add any company'),
    h('p', { class: 'muted' }, 'Paste a careers link from any company, big or small. Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable and Recruitee links are read straight from their job feeds.'),
    inp,
    out,
  );
}

function companyList(all: SourceRow[]): HTMLElement {
  const list = h('div', { class: 'co-list' });
  const draw = () => {
    list.innerHTML = '';
    const needle = q.toLowerCase();
    const filtered = all.filter((r) => (status === 'all' || (status === 'bad' ? r.st === 'error' || r.st === 'gone' : r.st === status)) && (!needle || r.n.toLowerCase().includes(needle))).sort((a, b) => b.j - a.j || a.n.localeCompare(b.n));
    for (const r of filtered.slice(0, shown)) {
      list.append(h('div', { class: 'co-row' },
        h('span', { class: 'dot st-' + r.st, title: r.st === 'ok' ? 'Working' : r.st === 'new' ? 'Waiting for first check' : r.e || 'Error' }),
        h('div', { class: 'grow' }, h('b', null, r.n), h('span', { class: 'muted small' }, SOURCE_LABEL[r.s as SourceId] + (r.l ? ', checked ' + timeAgo(r.l) : ', not checked yet') + (r.e ? ', ' + r.e : ''))),
        h('span', { class: 'co-jobs' }, fmtInt(r.j)),
        h('a', { class: 'icon-btn', href: r.u, target: '_blank', rel: 'noopener', 'aria-label': 'Open ' + r.n + ' careers page' }, icon('link')),
      ));
    }
    if (filtered.length > shown) list.append(h('button', { class: 'btn more', onclick: () => { shown += 120; draw(); } }, 'Show more (' + fmtInt(filtered.length - shown) + ' left)'));
    if (!filtered.length) list.append(h('p', { class: 'muted' }, rows ? 'No companies match.' : 'Loading companies'));
  };
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Find a company', value: q, 'aria-label': 'Find a company', oninput: (e: Event) => { q = (e.target as HTMLInputElement).value; shown = 60; draw(); } });
  const sel = h('select', { class: 'select', 'aria-label': 'Status', onchange: (e: Event) => { status = (e.target as HTMLSelectElement).value; shown = 60; draw(); } },
    ...[['all', 'All'], ['ok', 'Working'], ['bad', 'Need attention'], ['new', 'Not checked yet']].map(([v, l]) => h('option', { value: v, selected: v === status }, l)));
  draw();
  return h('section', { class: 'card src-list' }, h('div', { class: 'card-head' }, h('h2', null, 'Companies'), h('span', { class: 'muted small' }, 'Sorted by open jobs')), h('div', { class: 'row-wrap' }, search, sel), list);
}

void toast;
