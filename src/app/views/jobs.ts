// Jobs: search, saved searches, quick filters and the filter sheet. Wide screens show the list and the
// selected job side by side; phones open a job as a sheet.
import { h, icon, sheet, chip, empty, fmtInt, toast, clear } from '../ui.ts';
import { S, rerender, refreshJobs, setFilters, useSet, saveSets, home } from '../main.ts';
import { openWorkSheet, countryName } from './work.ts';
import { activeCount, emptyFilters, type Filters } from '../../core/filters.ts';
import type { JobRow } from '../../core/row.ts';
import { AREAS, FAMILIES, SENIORITY } from '../../core/row.ts';
import { kb } from '../../core/kb.ts';
import { getMeta, rowById } from '../data.ts';
import { AREA_LABEL, FAMILY_LABEL, SENIORITY_LABEL, TYPE_LABEL, MODE_LABEL, SOURCE_LABEL, COMPANY_SITES, JOB_BOARDS, LATER_BOARDS, POSTED_CHOICES, CURRENCIES } from '../labels.ts';
import type { Area, Family, JobType, Seniority, SourceId, WorkMode } from '../../core/types.ts';
import { jobCard } from './cards.ts';
import { openJob, jobDetail, setPane, WIDE } from './detail.ts';

let searchTimer = 0;
let selected = '';
let watching = false;

function apply(f: Filters): void {
  setFilters(f);
  rerender();
  refreshJobs(rerender);
}

const isWide = () => window.matchMedia(WIDE).matches;

export function renderJobs(view: HTMLElement): void {
  if (!watching) {
    watching = true;
    // Crossing the wide breakpoint switches between the side-by-side view and sheets.
    try {
      window.matchMedia(WIDE).addEventListener('change', () => S.route === 'jobs' && rerender());
    } catch {
      /* older browsers keep the layout they opened with */
    }
  }
  const f = S.filters;
  const input = h('input', { type: 'search', class: 'search-input', placeholder: 'Search titles, skills or companies', value: f.q, 'aria-label': 'Search jobs', enterkeyhint: 'search' }) as HTMLInputElement;
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      setFilters({ ...S.filters, q: input.value });
      refreshJobs(() => {
        const list = document.querySelector('.job-list-wrap');
        if (list) list.replaceWith(listBlock());
        syncPane();
      });
    }, 220);
  });
  const n = activeCount(f) - (f.q.trim() ? 1 : 0);
  view.append(
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Jobs'), h('p', { class: 'muted' }, !S.meta ? 'Loading the job index' : home().length && f.fit !== 'any' ? 'Jobs you can apply to from ' + home().map(countryName).join(' or ') + ', refreshed every hour' : fmtInt(S.meta.totals.jobs) + ' open jobs from ' + fmtInt(S.meta.totals.companies) + ' companies, refreshed every hour')),
    ),
    h('div', { class: 'jobs-bar' },
      h('label', { class: 'searchbar' }, icon('search'), input),
      h('button', { class: 'btn filter-btn', onclick: () => openFilters() }, icon('filter'), 'Filters', n ? h('span', { class: 'count' }, String(n)) : null),
    ),
  );
  // Saved searches, and the way back to all jobs, only when there is something to show.
  if (S.sets.length || activeCount(f) > 0) view.append(setsRow());
  view.append(quickRow());
  if (isWide()) {
    const pane = h('aside', { class: 'jobs-pane', 'aria-label': 'Selected job' });
    view.append(h('div', { class: 'jobs-split' }, listBlock(), pane));
    setPane(pane, showInPane);
    syncPane();
  } else {
    setPane(null, null);
    view.append(listBlock());
  }
  const open = S.params.get('job');
  if (open) {
    const r = S.jobs.list.find((x) => x.id === open) || rowById(open);
    if (r) openJob(r);
  }
}

/** Shows a job in the panel beside the list. */
function showInPane(r: JobRow): void {
  const pane = document.querySelector('.jobs-pane') as HTMLElement | null;
  if (!pane) return;
  selected = r.id;
  clear(pane);
  pane.append(jobDetail(r));
  pane.scrollTop = 0;
  for (const el of Array.from(document.querySelectorAll('.job-list .jcard'))) {
    const on = (el as HTMLElement).dataset.id === r.id;
    el.classList.toggle('on', on);
    el.setAttribute('aria-current', on ? 'true' : 'false');
  }
}

/** Keeps the panel on the selected job, or the first one when the list changes under it. */
function syncPane(): void {
  const pane = document.querySelector('.jobs-pane') as HTMLElement | null;
  if (!pane) return;
  const r = S.jobs.list.find((x) => x.id === selected) || S.jobs.list[0];
  if (r) showInPane(r);
  else {
    clear(pane);
    pane.append(h('div', { class: 'pane-empty' }, icon('jobs'), h('p', { class: 'muted' }, S.jobs.loading ? 'Loading jobs' : 'Pick a job to see it here.')));
  }
}

function setsRow(): HTMLElement {
  const row = h('div', { class: 'chip-row sets', role: 'toolbar', 'aria-label': 'Saved searches' });
  row.append(chip('All jobs', !S.activeSet && activeCount(S.filters) === 0, () => {
    useSet('');
    setFilters(emptyFilters(), { keepSet: true });
    rerender();
    refreshJobs(rerender);
  }));
  for (const s of S.sets) {
    row.append(chip(s.name, S.activeSet === s.id, () => {
      useSet(s.id);
      rerender();
      refreshJobs(rerender);
    }));
  }
  if (activeCount(S.filters) > 0 && !S.activeSet) {
    row.append(h('button', { class: 'chip add', onclick: saveCurrent }, icon('plus', 'ico ico-xs'), 'Save this search'));
  }
  return row;
}

function saveCurrent(): void {
  const name = suggestName(S.filters);
  const s = sheet('Save this search');
  const inp = h('input', { class: 'input', value: name, 'aria-label': 'Search name', maxlength: '40' }) as HTMLInputElement;
  s.body.append(
    h('p', { class: 'muted' }, 'Saved searches sit at the top of Jobs and on For you, with a count of new jobs since you last looked.'),
    h('label', { class: 'field' }, h('span', null, 'Name'), inp),
    h('div', { class: 'row-end' }, h('button', { class: 'btn primary', onclick: () => {
      const id = Math.random().toString(36).slice(2, 9);
      S.sets.push({ id, name: inp.value.trim() || name, filters: { ...S.filters }, seenAt: Math.floor(Date.now() / 1000) });
      saveSets();
      useSet(id);
      s.close();
      rerender();
      toast('Search saved');
    } }, 'Save search')),
  );
  inp.focus();
}

function suggestName(f: Filters): string {
  const parts: string[] = [];
  if (f.q) parts.push(f.q.replace(/["-]/g, '').trim());
  if (f.titleInc.length) parts.push(f.titleInc[0]);
  if (f.families.length) parts.push(FAMILY_LABEL[f.families[0]]);
  if (f.countries.length) parts.push(kb().countries.get(f.countries[0])?.name || f.countries[0]);
  else if (f.areas.length) parts.push(AREA_LABEL[f.areas[0]]);
  if (f.modes.length === 1) parts.push(MODE_LABEL[f.modes[0] as Exclude<WorkMode, ''>]);
  if (f.companyInc.length === 1 && !parts.length) parts.push(f.companyInc[0]);
  return (parts.join(', ') || 'My search').slice(0, 40);
}

function quickRow(): HTMLElement {
  const f = S.filters;
  const q = (label: string, on: boolean, change: (f: Filters) => Filters) => chip(label, on, () => apply(change({ ...S.filters })));
  return h('div', { class: 'chip-row quick', role: 'toolbar', 'aria-label': 'Quick filters' },
    home().length ? q('Can apply', f.fit !== 'any', (x) => ({ ...x, fit: x.fit === 'any' ? 'yes' : 'any' })) : chip('Where can I work?', false, openWorkSheet, 'add'),
    q('Remote', f.modes.length === 1 && f.modes[0] === 'remote', (x) => ({ ...x, modes: x.modes.length === 1 && x.modes[0] === 'remote' ? [] : ['remote'] })),
    q('India', f.countries.includes('IN'), (x) => ({ ...x, countries: x.countries.includes('IN') ? x.countries.filter((c) => c !== 'IN') : [...x.countries, 'IN'] })),
    q('Last 24 hours', f.postedHours === 24, (x) => ({ ...x, postedHours: x.postedHours === 24 ? null : 24 })),
    q('Entry level', f.seniority.includes('entry'), (x) => ({ ...x, seniority: x.seniority.includes('entry') ? x.seniority.filter((s) => s !== 'entry') : [...x.seniority, 'entry'] })),
    q('Shows pay', f.salaryOnly, (x) => ({ ...x, salaryOnly: !x.salaryOnly })),
    q('Visa sponsor', f.visa, (x) => ({ ...x, visa: !x.visa })),
  );
}

function listBlock(): HTMLElement {
  const wrap = h('div', { class: 'job-list-wrap' });
  const J = S.jobs;
  const meta = getMeta();
  const wide = isWide();
  let note = '';
  if (J.scope === 'latest' && meta && meta.totals.jobs > J.available) note = 'Showing matches among the newest jobs. Pick a region or job field in Filters to search all ' + fmtInt(meta.totals.jobs) + '.';
  const f = S.filters;
  const sort = h('select', { class: 'select sort-select', 'aria-label': 'Sort jobs', onchange: (e: Event) => apply({ ...S.filters, sort: (e.target as HTMLSelectElement).value as Filters['sort'] }) },
    h('option', { value: 'match', selected: f.sort === 'match' && !!S.cv, disabled: !S.cv }, S.cv ? 'Best match' : 'Best match (add a CV)'),
    h('option', { value: 'new', selected: f.sort === 'new' || (f.sort === 'match' && !S.cv) }, 'Newest first'),
    h('option', { value: 'salary', selected: f.sort === 'salary' }, 'Highest pay'),
  );
  wrap.append(
    h('div', { class: 'result-line' },
      h('span', { 'aria-live': 'polite' }, J.loading ? h('span', { class: 'loading' }, 'Loading jobs' + (J.progress ? ' (' + J.progress + ')' : '')) : h('b', null, fmtInt(J.list.length) + (J.list.length === 1 ? ' job' : ' jobs'))),
      sort,
    ),
  );
  if (note) wrap.append(h('p', { class: 'muted small' }, note));
  if (!J.loading && home().length && S.filters.fit === 'yes' && J.unclear) {
    wrap.append(h('div', { class: 'notice info slim' }, icon('info'), h('div', null, fmtInt(J.unclear) + (J.unclear === 1 ? ' more remote job does' : ' more remote jobs do') + ' not say where they hire. ', h('button', { class: 'link', onclick: () => apply({ ...S.filters, fit: 'maybe' }) }, 'Show them too'))));
  } else if (!J.loading && home().length && S.filters.fit === 'maybe') {
    wrap.append(h('div', { class: 'notice info slim' }, icon('info'), h('div', null, 'Including remote jobs that do not say where they hire. Check each one before you apply. ', h('button', { class: 'link', onclick: () => apply({ ...S.filters, fit: 'yes' }) }, 'Hide them'))));
  }
  if (!J.loading && !J.list.length) {
    wrap.append(empty('No jobs match yet', 'Try fewer filters, or widen the region and dates.', h('button', { class: 'btn', onclick: () => apply({ ...emptyFilters(), sort: S.filters.sort }) }, 'Clear all filters')));
    return wrap;
  }
  const list = h('div', { class: 'job-list' });
  const onHide = (r: JobRow, el: HTMLElement) => {
    const next = (el.nextElementSibling || el.previousElementSibling) as HTMLElement | null;
    el.remove();
    S.jobs.list = S.jobs.list.filter((x) => x.id !== r.id);
    if (wide && selected === r.id) {
      const nr = next?.dataset.id ? S.jobs.list.find((x) => x.id === next.dataset.id) : S.jobs.list[0];
      if (nr) showInPane(nr);
      else syncPane();
    }
  };
  for (const r of J.list.slice(0, J.shown)) list.append(jobCard(r, { onOpen: openJob, onHide, selected: wide && r.id === selected, compact: wide }));
  wrap.append(list);
  if (J.list.length > J.shown) {
    wrap.append(h('button', { class: 'btn more', onclick: () => {
      J.shown += 40;
      wrap.replaceWith(listBlock());
    } }, 'Show more (' + fmtInt(J.list.length - J.shown) + ' left)'));
  }
  return wrap;
}

// ---------- filter sheet ----------

function chipsInput(label: string, values: string[], placeholder: string, suggestions: string[], onChange: (v: string[]) => void): HTMLElement {
  const list = h('div', { class: 'tokens' });
  const id = 'dl' + Math.random().toString(36).slice(2, 8);
  const inp = h('input', { class: 'input', placeholder, list: id, 'aria-label': label }) as HTMLInputElement;
  const draw = () => {
    list.innerHTML = '';
    for (const v of values) list.append(h('span', { class: 'token' }, v, h('button', { 'aria-label': 'Remove ' + v, onclick: () => { values = values.filter((x) => x !== v); onChange(values); draw(); } }, icon('close', 'ico ico-xs'))));
  };
  const add = () => {
    const v = inp.value.trim();
    if (v && !values.includes(v)) {
      values = [...values, v];
      onChange(values);
      draw();
    }
    inp.value = '';
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    }
  });
  inp.addEventListener('change', () => {
    if (suggestions.includes(inp.value)) add();
  });
  draw();
  return h('div', { class: 'field' }, h('span', null, label), h('div', { class: 'token-box' }, list, inp, h('datalist', { id }, ...suggestions.slice(0, 800).map((s) => h('option', { value: s })))));
}

function group(title: string, ...kids: (HTMLElement | null)[]): HTMLElement {
  return h('section', { class: 'fgroup' }, h('h3', null, title), ...kids);
}

export function openFilters(): void {
  let f: Filters = JSON.parse(JSON.stringify(S.filters));
  const K = kb();
  const countryNames = Array.from(K.countries.values()).map((c) => c.name).sort();
  const nameToCc = new Map(Array.from(K.countries.values()).map((c) => [c.name, c.cc]));
  const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const footer = h('div', { class: 'row-between' });
  const s = sheet('Filters', { footer });
  const draw = () => {
    s.body.innerHTML = '';
    const multi = <T extends string>(all: T[], labels: Record<string, string>, key: keyof Filters) =>
      h('div', { class: 'chip-row wrap' }, ...all.map((v) => chip(labels[v], (f[key] as unknown as T[]).includes(v), () => { (f as unknown as Record<string, T[]>)[key as string] = toggle(f[key] as unknown as T[], v); draw(); })));
    const meta = getMeta();
    const areasPresent = AREAS.filter((a) => meta?.counts[a]);
    const famsPresent = FAMILIES.filter((fam) => areasPresent.some((a) => meta?.counts[a]?.[fam]));
    const fitSeg = (v: Filters['fit'], label: string) => h('button', { class: 'seg' + (f.fit === v ? ' on' : ''), 'aria-pressed': f.fit === v ? 'true' : 'false', onclick: () => { f.fit = v; draw(); } }, label);
    s.body.append(
      group('Where',
        home().length
          ? h('div', { class: 'field' }, h('span', null, 'Show'), h('div', { class: 'segs' }, fitSeg('yes', 'Jobs I can apply to'), fitSeg('maybe', 'Also unclear remote'), fitSeg('any', 'All jobs')), h('button', { class: 'link small', onclick: () => { s.close(); openWorkSheet(); } }, 'Working from ' + home().map(countryName).join(', ') + '. Change'))
          : h('button', { class: 'btn small', onclick: () => { s.close(); openWorkSheet(); } }, icon('pin', 'ico ico-xs'), 'Set where you can work'),
        multi(areasPresent as Area[], AREA_LABEL, 'areas'),
        chipsInput('Countries', f.countries.map((c) => K.countries.get(c)?.name || c), 'Type a country', countryNames, (v) => { f.countries = v.map((n) => nameToCc.get(n) || n.toUpperCase().slice(0, 2)); }),
        chipsInput('Cities', f.cities, 'Type a city, then Enter', Array.from(new Set(Array.from(K.cities.values()).map((c) => c.name))).sort(), (v) => { f.cities = v; }),
        h('div', { class: 'field' }, h('span', null, 'Work mode'), multi(['remote', 'hybrid', 'onsite'] as Exclude<WorkMode, ''>[], MODE_LABEL, 'modes')),
      ),
      group('What',
        h('div', { class: 'field' }, h('span', null, 'Job fields'), multi(famsPresent as Family[], FAMILY_LABEL, 'families')),
        chipsInput('Title must include any of', f.titleInc, 'For example: analyst', [], (v) => { f.titleInc = v; }),
        chipsInput('Title must not include', f.titleExc, 'For example: senior, intern', [], (v) => { f.titleExc = v; }),
        chipsInput('Skills', f.skills, 'For example: SQL', K.skills.map((x) => x.name), (v) => { f.skills = v; }),
        f.skills.length > 1 ? h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: f.skillsAll, onchange: (e: Event) => { f.skillsAll = (e.target as HTMLInputElement).checked; } }), h('span', null, 'Job must mention all of these skills')) : null,
      ),
      group('Level',
        multi(SENIORITY as Seniority[], SENIORITY_LABEL, 'seniority'),
        h('div', { class: 'field' }, h('span', null, 'Job type'), multi(Object.keys(TYPE_LABEL) as Exclude<JobType, ''>[], TYPE_LABEL, 'types')),
        h('label', { class: 'field inline' }, h('span', null, 'Hide jobs that ask for more than'),
          h('input', { class: 'input num', type: 'number', min: '0', max: '30', value: f.maxYears ?? '', placeholder: 'Any', 'aria-label': 'Maximum years asked', oninput: (e: Event) => { const v = (e.target as HTMLInputElement).value; f.maxYears = v === '' ? null : Number(v); } }),
          h('span', null, 'years'),
          S.cv ? h('button', { class: 'btn small', onclick: () => { f.maxYears = Math.ceil(S.cv!.summary.years + 1); draw(); } }, 'Use my CV') : null,
        ),
      ),
      group('Pay',
        h('div', { class: 'field inline' }, h('span', null, 'At least'),
          h('input', { class: 'input num wide', type: 'number', min: '0', step: '10000', value: f.salaryMin ?? '', placeholder: 'Any', 'aria-label': 'Minimum yearly pay', oninput: (e: Event) => { const v = (e.target as HTMLInputElement).value; f.salaryMin = v === '' ? null : Number(v); } }),
          h('select', { class: 'select', 'aria-label': 'Currency', onchange: (e: Event) => { f.salaryCur = (e.target as HTMLSelectElement).value; } }, ...CURRENCIES.map((c) => h('option', { value: c, selected: c === f.salaryCur }, c))),
          h('span', null, 'a year'),
        ),
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: f.salaryOnly, onchange: (e: Event) => { f.salaryOnly = (e.target as HTMLInputElement).checked; } }), h('span', null, 'Only show jobs that state the pay')),
        h('p', { class: 'muted small' }, 'The minimum is compared with jobs paying in the same currency. Pay is shown as a yearly amount.'),
      ),
      group('When',
        h('div', { class: 'chip-row wrap' }, ...POSTED_CHOICES.map(([v, l]) => chip(l, f.postedHours === v, () => { f.postedHours = v; draw(); }))),
      ),
      group('Sites',
        h('p', { class: 'muted small' }, 'Switch off any site you do not want jobs from. The same switches will control where applications go in Phase 3.'),
        h('h4', null, 'Company career sites'),
        h('div', { class: 'toggles' }, ...COMPANY_SITES.map((src) => siteToggle(src, f, draw))),
        h('h4', null, 'Job boards'),
        h('div', { class: 'toggles' }, ...JOB_BOARDS.map((src) => siteToggle(src, f, draw)), ...LATER_BOARDS.map((n) => h('label', { class: 'toggle off' }, h('span', null, n, h('small', null, 'Phase 3, through your own browser')), h('input', { type: 'checkbox', disabled: true, 'aria-label': n + ' arrives in Phase 3' })))),
      ),
      group('Companies',
        chipsInput('Only these companies', f.companyInc, 'Company name', getMeta()?.dict.companies.slice().sort() || [], (v) => { f.companyInc = v; }),
        chipsInput('Never these companies', f.companyExc, 'For example: your current employer', getMeta()?.dict.companies.slice().sort() || [], (v) => { f.companyExc = v; }),
      ),
      group('Quality',
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: f.visa, onchange: (e: Event) => { f.visa = (e.target as HTMLInputElement).checked; } }), h('span', null, 'Only jobs that offer visa sponsorship')),
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: f.hideReposts, onchange: (e: Event) => { f.hideReposts = (e.target as HTMLInputElement).checked; } }), h('span', null, 'Hide reposted jobs')),
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: f.hideOld, onchange: (e: Event) => { f.hideOld = (e.target as HTMLInputElement).checked; } }), h('span', null, 'Hide jobs older than 30 days')),
      ),
    );
  };
  footer.append(
    h('button', { class: 'btn ghost', onclick: () => { f = { ...emptyFilters(), sort: f.sort }; draw(); } }, 'Reset'),
    h('button', { class: 'btn primary', onclick: () => { s.close(); apply(f); } }, 'Show jobs'),
  );
  draw();
}

function siteToggle(src: SourceId, f: Filters, draw: () => void): HTMLElement {
  const on = !f.offSources.includes(src);
  const count = getMeta()?.bySource[src] || 0;
  return h('label', { class: 'toggle' },
    h('span', null, SOURCE_LABEL[src], h('small', null, fmtInt(count) + ' jobs')),
    h('input', { type: 'checkbox', checked: on, role: 'switch', onchange: () => { f.offSources = on ? [...f.offSources, src] : f.offSources.filter((x) => x !== src); draw(); } }),
  );
}
