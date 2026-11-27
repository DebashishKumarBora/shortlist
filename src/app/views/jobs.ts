// Jobs: search, filter sets, the filter sheet and the job detail sheet.
import { h, icon, ring, sheet, chip, empty, timeAgo, payRange, fmtInt, toast } from '../ui.ts';
import { S, rerender, refreshJobs, setFilters, useSet, saveSets, matchOf, toggleSaved, hideJob, hideCompany, nav, home, fitRow } from '../main.ts';
import { fitTag, openWorkSheet, countryName } from './work.ts';
import { activeCount, emptyFilters, type Filters } from '../../core/filters.ts';
import type { JobRow } from '../../core/row.ts';
import { AREAS, FAMILIES, SENIORITY } from '../../core/row.ts';
import { kb, skillName } from '../../core/kb.ts';
import { detailOf, getMeta } from '../data.ts';
import { AREA_LABEL, FAMILY_LABEL, SENIORITY_LABEL, TYPE_LABEL, MODE_LABEL, SOURCE_LABEL, COMPANY_SITES, JOB_BOARDS, LATER_BOARDS, POSTED_CHOICES, CURRENCIES, BOARD_HOME } from '../labels.ts';
import type { Area, Family, JobType, Seniority, SourceId, WorkMode } from '../../core/types.ts';
import { DEGREE_NAMES } from '../../core/types.ts';

let searchTimer = 0;

function apply(f: Filters): void {
  setFilters(f);
  rerender();
  refreshJobs(rerender);
}

export function renderJobs(view: HTMLElement): void {
  const f = S.filters;
  const input = h('input', { type: 'search', class: 'search-input', placeholder: 'Search titles, skills or companies', value: f.q, 'aria-label': 'Search jobs', enterkeyhint: 'search' }) as HTMLInputElement;
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      setFilters({ ...S.filters, q: input.value });
      refreshJobs(() => {
        const list = document.querySelector('.job-list-wrap');
        if (list) list.replaceWith(listBlock());
      });
    }, 220);
  });
  const n = activeCount(f) - (f.q.trim() ? 1 : 0);
  const sort = h('select', { class: 'select', 'aria-label': 'Sort jobs', onchange: (e: Event) => apply({ ...S.filters, sort: (e.target as HTMLSelectElement).value as Filters['sort'] }) },
    h('option', { value: 'new', selected: f.sort === 'new' }, 'Newest first'),
    h('option', { value: 'match', selected: f.sort === 'match', disabled: !S.cv }, S.cv ? 'Best match' : 'Best match (add a CV)'),
    h('option', { value: 'salary', selected: f.sort === 'salary' }, 'Highest pay'),
  );
  view.append(
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Jobs'), h('p', { class: 'muted' }, !S.meta ? 'Loading the job index' : home().length && f.fit !== 'any' ? 'Jobs you can apply to from ' + home().map(countryName).join(' or ') + ', refreshed every hour' : fmtInt(S.meta.totals.jobs) + ' open jobs from ' + fmtInt(S.meta.totals.companies) + ' companies, refreshed every hour')),
    ),
    h('div', { class: 'jobs-bar' },
      h('label', { class: 'searchbar' }, icon('search'), input),
      h('button', { class: 'btn filter-btn', onclick: () => openFilters() }, icon('filter'), 'Filters', n ? h('span', { class: 'count' }, String(n)) : null),
      sort,
    ),
    setsRow(),
    quickRow(),
    listBlock(),
  );
  const open = S.params.get('job');
  if (open) {
    const r = S.jobs.list.find((x) => x.id === open);
    if (r) openJob(r);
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
    h('p', { class: 'muted' }, 'Saved searches sit at the top of Jobs and on Home, with a count of new jobs since you last looked.'),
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
  let note = '';
  if (J.scope === 'latest' && meta && meta.totals.jobs > J.available) note = 'Showing matches among the newest jobs. Pick a region or job field in Filters to search all ' + fmtInt(meta.totals.jobs) + '.';
  wrap.append(
    h('div', { class: 'result-line', 'aria-live': 'polite' },
      J.loading ? h('span', { class: 'loading' }, 'Loading jobs' + (J.progress ? ' (' + J.progress + ')' : '')) : h('b', null, fmtInt(J.list.length) + (J.list.length === 1 ? ' job' : ' jobs')),
      note ? h('span', { class: 'muted' }, note) : null,
    ),
  );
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
  for (const r of J.list.slice(0, J.shown)) list.append(card(r));
  wrap.append(list);
  if (J.list.length > J.shown) {
    wrap.append(h('button', { class: 'btn more', onclick: () => {
      J.shown += 40;
      wrap.replaceWith(listBlock());
    } }, 'Show more (' + fmtInt(J.list.length - J.shown) + ' left)'));
  }
  return wrap;
}

export function tags(r: JobRow): HTMLElement[] {
  const out: HTMLElement[] = [];
  const now = Date.now() / 1000;
  if (now - r.posted < 86400 && !(r.flags & 2)) out.push(h('span', { class: 'tag new' }, 'New'));
  const ft = fitTag(r);
  if (ft) out.push(ft);
  if (r.mode && !(r.mode === 'remote' && ft)) out.push(h('span', { class: 'tag' }, MODE_LABEL[r.mode as Exclude<WorkMode, ''>]));
  if (r.visa === 'yes') out.push(h('span', { class: 'tag good' }, 'Visa sponsor'));
  if (r.type && r.type !== 'full-time') out.push(h('span', { class: 'tag' }, TYPE_LABEL[r.type as Exclude<JobType, ''>]));
  if (r.flags & 1) out.push(h('span', { class: 'tag warn', title: 'This company closed and reopened the same job recently' }, 'Reposted'));
  if (r.flags & 2) out.push(h('span', { class: 'tag warn', title: 'Posted more than 30 days ago' }, 'Older than 30 days'));
  if (r.also) out.push(h('span', { class: 'tag' }, 'Also on ' + r.also + (r.also === 1 ? ' other site' : ' other sites')));
  return out;
}

function uniqTags(list: HTMLElement[]): HTMLElement[] {
  const seen = new Set<string>();
  return list.filter((t) => (seen.has(t.textContent || '') ? false : (seen.add(t.textContent || ''), true)));
}

function card(r: JobRow): HTMLElement {
  const m = matchOf(r);
  const saved = S.saved.some((s) => s.id === r.id);
  const el = h('article', { class: 'job-card', tabindex: '0', role: 'button', 'aria-label': r.title + ' at ' + r.company, onclick: () => openJob(r), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') openJob(r); } },
    h('div', { class: 'jc-main' },
      h('div', { class: 'jc-top' }, h('span', { class: 'jc-company' }, r.company), h('span', { class: 'jc-src' }, SOURCE_LABEL[r.src])),
      h('h3', { class: 'jc-title' }, r.title),
      h('div', { class: 'jc-meta' },
        h('span', null, icon('pin', 'ico ico-xs'), r.loc),
        r.sal ? h('span', null, icon('money', 'ico ico-xs'), payRange(r.sal)) : null,
        h('span', null, icon('clock', 'ico ico-xs'), timeAgo(r.posted)),
      ),
      h('div', { class: 'jc-tags' }, ...tags(r)),
    ),
    h('div', { class: 'jc-side' },
      m !== null ? ring(m, 46, 'Match') : null,
      h('div', { class: 'jc-actions' },
        h('button', { class: 'icon-btn' + (saved ? ' on' : ''), 'aria-label': saved ? 'Remove from saved' : 'Save job', 'aria-pressed': saved ? 'true' : 'false', onclick: (e: Event) => {
          e.stopPropagation();
          const now = toggleSaved(r);
          toast(now ? 'Saved' : 'Removed from saved');
          (e.currentTarget as HTMLElement).classList.toggle('on', now);
        } }, icon('bookmark')),
        h('button', { class: 'icon-btn', 'aria-label': 'Hide this job', onclick: (e: Event) => {
          e.stopPropagation();
          hideJob(r.id);
          el.remove();
          toast('Hidden. Undo it in Settings.');
        } }, icon('hide')),
      ),
    ),
  );
  return el;
}

export async function openJob(r: JobRow): Promise<void> {
  const m = matchOf(r);
  const s = sheet(r.title, { wide: true });
  const det = h('div', { class: 'detail-text' }, h('p', { class: 'muted loading' }, 'Loading the job details'));
  const mine = new Set(S.cv?.summary.skills || []);
  const req = r.req.length ? r.req : [];
  const others = r.skills.filter((id) => !req.includes(id) && kb().skills[id]?.cat !== 'soft').slice(0, 14);
  const skillChips = (ids: number[]) => h('div', { class: 'skill-chips' }, ...ids.map((id) => h('span', { class: 'skill' + (S.cv ? (mine.has(id) ? ' have' : ' miss') : '') }, S.cv ? icon(mine.has(id) ? 'check' : 'close', 'ico ico-xs') : null, skillName(id))));
  const saved = S.saved.some((x) => x.id === r.id);
  const applyBtn = h('a', { class: 'btn primary', href: '#', target: '_blank', rel: 'noopener' }, icon('link'), 'Open the job posting');
  s.body.append(
    h('div', { class: 'detail-head' },
      h('div', null,
        h('p', { class: 'detail-company' }, r.company),
        h('div', { class: 'jc-meta' },
          h('span', null, icon('pin', 'ico ico-xs'), r.loc),
          r.sal ? h('span', null, icon('money', 'ico ico-xs'), payRange(r.sal)) : null,
          h('span', null, icon('clock', 'ico ico-xs'), 'Posted ' + timeAgo(r.posted)),
        ),
        h('div', { class: 'jc-tags' }, ...uniqTags([h('span', { class: 'tag' }, SENIORITY_LABEL[r.seniority]), h('span', { class: 'tag' }, FAMILY_LABEL[r.family]), ...tags(r)])),
      ),
      m !== null ? h('div', { class: 'detail-match' }, ring(m, 64, 'Match'), h('span', null, 'Quick match')) : null,
    ),
    h('div', { class: 'row-wrap' },
      applyBtn,
      h('button', { class: 'btn', onclick: () => { s.close(); nav('studio?job=' + r.id); } }, icon('studio'), 'Tailor my CV'),
      h('button', { class: 'btn' + (saved ? ' on' : ''), onclick: (e: Event) => {
        const now = toggleSaved(r);
        (e.currentTarget as HTMLElement).lastChild!.textContent = now ? 'Saved' : 'Save';
        toast(now ? 'Saved' : 'Removed from saved');
      } }, icon('bookmark'), saved ? 'Saved' : 'Save'),
      S.cv ? h('button', { class: 'btn ghost', onclick: () => { s.close(); nav('ats?job=' + r.id); } }, icon('ats'), 'Full ATS match') : h('button', { class: 'btn ghost', onclick: () => { s.close(); nav('ats'); } }, icon('upload'), 'Add your CV to see your match'),
    ),
    h('section', { class: 'detail-sec' },
      h('h3', null, 'What they ask for'),
      h('ul', { class: 'facts' },
        home().length ? h('li', { class: 'fact-fit' }, h('span', null, 'Who can apply'), whoCanApply(r)) : null,
        h('li', null, h('span', null, 'Experience'), h('b', null, r.years >= 0 ? (r.years === 0 ? 'No minimum' : r.years + '+ years') : 'Not stated')),
        h('li', null, h('span', null, 'Education'), h('b', null, r.degree >= 0 ? DEGREE_NAMES[r.degree] : 'Not stated')),
        h('li', null, h('span', null, 'Visa sponsorship'), h('b', null, r.visa === 'yes' ? 'Offered' : r.visa === 'no' ? 'Not offered' : 'Not stated')),
        h('li', null, h('span', null, 'Found on'), h('b', null, SOURCE_LABEL[r.src])),
      ),
      req.length ? [h('h4', null, 'Required skills'), skillChips(req)] : null,
      others.length ? [h('h4', null, req.length ? 'Also mentioned' : 'Skills mentioned'), skillChips(others)] : null,
    ),
    h('section', { class: 'detail-sec' }, h('h3', null, 'About the job'), det),
    h('div', { class: 'row-wrap subtle' },
      h('button', { class: 'btn ghost', onclick: () => { hideJob(r.id); s.close(); refreshJobs(rerender); toast('Job hidden'); } }, icon('hide'), 'Hide this job'),
      h('button', { class: 'btn ghost', onclick: () => { hideCompany(r.company); s.close(); refreshJobs(rerender); toast('Hiding all jobs from ' + r.company); } }, icon('building'), 'Hide ' + r.company),
    ),
  );
  const d = await detailOf(r.id);
  det.innerHTML = '';
  const evBox = s.body.querySelector('.fit-ev');
  if (d?.ev && evBox) evBox.textContent = 'The posting says: "' + d.ev + '"';
  if (d) {
    applyBtn.setAttribute('href', d.a || d.u);
    if (d.d) for (const block of d.d.split(/\n{2,}/)) det.append(h('p', null, ...block.split('\n').flatMap((l, i) => (i ? [h('br'), l] : [l]))));
    else det.append(h('p', { class: 'muted' }, 'The full description is on the company site.'));
    if (d.p?.length) det.append(h('h4', null, 'Nice to have'), h('div', { class: 'skill-chips' }, ...d.p.map((x) => h('span', { class: 'skill' }, x))));
    if (JOB_BOARDS.includes(d.src as SourceId)) det.append(h('p', { class: 'muted small credit-line' }, 'Listing from ', h('a', { href: BOARD_HOME[d.src as SourceId] || d.u, target: '_blank', rel: 'noopener' }, SOURCE_LABEL[d.src as SourceId]), '. ', h('a', { href: d.u, target: '_blank', rel: 'noopener' }, 'View it on ' + SOURCE_LABEL[d.src as SourceId])));
  } else {
    applyBtn.setAttribute('href', '#');
    det.append(h('p', { class: 'muted' }, 'Details for this job are not in the index yet.'));
  }
}

function whoCanApply(r: JobRow): HTMLElement {
  const f = fitRow(r);
  const tone = f.fit === 'yes' ? 'ok' : f.fit === 'maybe' ? 'warn' : 'bad';
  const head = f.fit === 'yes' ? 'You can apply' : f.fit === 'maybe' ? 'Check before you apply' : 'Not open to you';
  const how = f.basis === 'remote-stated' ? 'From the job location.' : f.basis === 'remote-read' ? 'From the job description.' : f.basis === 'remote-guess' ? 'A guess from clues in the description.' : f.basis === 'remote-hours' ? 'The posting asks only for working hours, and yours fit.' : '';
  return h('div', { class: 'fit-box tone-' + tone },
    h('b', null, head),
    h('span', null, f.why + '. ' + how),
    h('small', { class: 'fit-ev muted' }),
  );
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
