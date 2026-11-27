// Where you can work: the one setting that decides which jobs count as "jobs you can apply to".
import { h, icon, sheet, toast } from '../ui.ts';
import { S, setWork, setFilters, refreshJobs, rerender, fitRow, home } from '../main.ts';
import { kb } from '../../core/kb.ts';
import type { JobRow } from '../../core/row.ts';

export function countryName(cc: string): string {
  return kb().countries.get(cc)?.name || cc;
}

/** A good first guess: the CV's country, then the browser's region and time zone, then India. */
export function suggestCountry(): string {
  const fromCv = S.cv?.report.profile.country;
  if (fromCv && kb().countries.has(fromCv)) return fromCv;
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    if (region && kb().countries.has(region) && region !== 'US') return region;
  } catch {
    /* older browsers */
  }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (/Kolkata|Calcutta/.test(tz)) return 'IN';
  } catch {
    /* ignore */
  }
  return 'IN';
}

export function saveWork(countries: string[]): void {
  setWork({ countries, at: Math.floor(Date.now() / 1000) });
  if (countries.length && S.filters.fit === 'any') setFilters({ ...S.filters, fit: 'yes' });
  rerender();
  refreshJobs(rerender);
}

/** The picker: countries where you can work, with a short explanation of what it changes. */
export function openWorkSheet(): void {
  const K = kb();
  let picked = (S.work?.countries || []).slice();
  if (!picked.length) picked = [suggestCountry()];
  const names = Array.from(K.countries.values()).map((c) => c.name).sort();
  const byName = new Map(Array.from(K.countries.values()).map((c) => [c.name.toLowerCase(), c.cc]));
  const footer = h('div', { class: 'row-between' });
  const s = sheet('Where can you work?', { footer });
  const list = h('div', { class: 'tokens' });
  const inp = h('input', { class: 'input', placeholder: 'Add a country', list: 'work-countries', 'aria-label': 'Add a country' }) as HTMLInputElement;
  const draw = () => {
    list.innerHTML = '';
    for (const cc of picked) {
      list.append(h('span', { class: 'token' }, countryName(cc), h('button', { 'aria-label': 'Remove ' + countryName(cc), onclick: () => { picked = picked.filter((x) => x !== cc); draw(); } }, icon('close', 'ico ico-xs'))));
    }
  };
  const add = () => {
    const cc = byName.get(inp.value.trim().toLowerCase());
    if (cc && !picked.includes(cc)) picked.push(cc);
    else if (inp.value.trim() && !cc) toast('Pick a country from the list');
    inp.value = '';
    draw();
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
  inp.addEventListener('change', () => {
    if (byName.has(inp.value.trim().toLowerCase())) add();
  });
  s.body.append(
    h('p', null, 'Add each country where you can work today: your home country, and any country where you hold a work permit.'),
    h('ul', { class: 'plain explain' },
      h('li', null, icon('check', 'ico ico-xs'), 'Jobs located in these countries count.'),
      h('li', null, icon('check', 'ico ico-xs'), 'Remote jobs count when they hire in these countries, worldwide, or in a region that includes them.'),
      h('li', null, icon('close', 'ico ico-xs'), 'Remote jobs limited to other countries are left out, such as "US only".'),
    ),
    h('div', { class: 'field' }, h('span', null, 'Countries'), h('div', { class: 'token-box' }, list, inp, h('datalist', { id: 'work-countries' }, ...names.map((n) => h('option', { value: n }))))),
    h('p', { class: 'muted small' }, 'Shortlist reads where each remote job hires from its location and description, and shows you the words it found.'),
  );
  draw();
  footer.append(
    h('button', { class: 'btn ghost', onclick: () => { s.close(); saveWork([]); toast('Showing every job worldwide'); } }, 'Show every job'),
    h('button', { class: 'btn primary', onclick: () => {
      if (inp.value.trim()) add();
      if (!picked.length) {
        toast('Add at least one country, or choose Show every job');
        return;
      }
      s.close();
      saveWork(picked);
      toast('Showing jobs you can apply to');
    } }, 'Save'),
  );
}

/** One-tap first step on Home. */
export function workAsk(): HTMLElement {
  const cc = suggestCountry();
  return h('section', { class: 'card work-ask' },
    h('div', { class: 'cta-icon' }, icon('pin')),
    h('div', null,
      h('h2', null, 'Which jobs can you apply to?'),
      h('p', { class: 'muted' }, 'Pick where you can work. Shortlist then counts jobs there plus remote jobs that hire there, and leaves out jobs you cannot take, such as remote jobs for US residents only.'),
    ),
    h('div', { class: 'row-wrap' },
      h('button', { class: 'btn primary', onclick: () => { saveWork([cc]); toast('Showing jobs you can apply to from ' + countryName(cc)); } }, icon('check'), countryName(cc)),
      h('button', { class: 'btn', onclick: openWorkSheet }, 'Another country'),
      h('button', { class: 'btn ghost', onclick: () => saveWork([]) }, 'Show every job'),
    ),
  );
}

/** The tag on a job card that says whether you can apply, and why not. */
export function fitTag(r: JobRow): HTMLElement | null {
  if (!home().length) return null;
  const f = fitRow(r);
  if (r.mode === 'remote') {
    const text = f.why.replace(/^Remote, /, '');
    const label = text.charAt(0).toUpperCase() + text.slice(1);
    if (f.fit === 'yes') return h('span', { class: 'tag good', title: f.why }, icon('check', 'ico ico-xs'), label);
    if (f.fit === 'maybe') return h('span', { class: 'tag warn', title: f.why + '. Check before you apply.' }, f.basis === 'remote-unclear' && /not stated/.test(f.why) ? 'Location unclear' : label);
    return h('span', { class: 'tag bad', title: 'You cannot apply from ' + countryName(home()[0]) }, label);
  }
  if (f.fit === 'no') return h('span', { class: 'tag bad' }, 'Outside ' + countryName(home()[0]));
  if (f.fit === 'maybe') return h('span', { class: 'tag warn' }, 'Location unclear');
  return null;
}
