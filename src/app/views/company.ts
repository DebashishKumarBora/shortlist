// A company's page: its open jobs with your match on each, what it hires for and where, and a Follow button
// that keeps a saved search for it, so its new jobs show on For you.
import { h, icon, fmtInt, toast, chip, empty } from '../ui.ts';
import { S, nav, home, fitRow, infoOf, hideCompany, refreshJobs, rerender, saveSets, useSet } from '../main.ts';
import { allLoadedRows, getMeta, loadCompanies, loadShards, logoOf, type CompanyInfo } from '../data.ts';
import { emptyFilters } from '../../core/filters.ts';
import { store } from '../store.ts';
import { jobCard, companyMark } from './cards.ts';
import { openJob } from './detail.ts';
import { countryName } from './work.ts';
import { FAMILY_LABEL } from '../labels.ts';
import type { Family } from '../../core/types.ts';
import type { JobRow } from '../../core/row.ts';

let info: Map<string, CompanyInfo> | null = null;
let infoAsked = false;
const loaded = new Set<string>();
const loading = new Set<string>();
let fam: Family | '' = '';
let famFor = '';
let shown = 20;

const SHARD_MAX = 60000;

export function renderCompany(view: HTMLElement): void {
  const name = (S.params.get('name') || '').trim();
  const meta = getMeta();
  if (!meta) {
    view.append(h('div', { class: 'card skeleton', 'aria-busy': 'true' }, h('p', { class: 'muted' }, 'Loading the job radar')));
    return;
  }
  if (!name) {
    view.append(empty('No company picked', 'Open a company from any job.', h('button', { class: 'btn', onclick: () => nav('jobs') }, 'Browse jobs')));
    return;
  }
  if (famFor !== name) {
    famFor = name;
    fam = '';
    shown = 20;
  }
  if (!info && !infoAsked) {
    infoAsked = true;
    loadCompanies().then((m) => {
      info = m;
      if (S.route === 'company') rerender();
    });
  }
  const ci = info?.get(name);
  // Load the files that hold this company's jobs, once, when they are not too big.
  if (ci && !loaded.has(name) && !loading.has(name)) {
    const size = ci.keys.reduce((n, k) => {
      const [a, f] = k.split('-');
      return n + (meta.counts[a]?.[f] || 0);
    }, 0);
    if (ci.keys.length && size <= SHARD_MAX) {
      loading.add(name);
      loadShards(ci.keys)
        .catch(() => {})
        .then(() => {
          loading.delete(name);
          loaded.add(name);
          if (S.route === 'company' && S.params.get('name') === name) rerender();
        });
    } else loaded.add(name);
  }
  const cc = home();
  const rows = allLoadedRows().filter((r) => r.company === name && !S.hidden.has(r.id));
  const mine = cc.length ? rows.filter((r) => fitRow(r).fit === 'yes') : rows;
  const scored = S.cv ? mine.map((r) => [r, infoOf(r)?.score ?? 0] as [JobRow, number]).sort((a, b) => b[1] - a[1] || b[0].posted - a[0].posted) : [];
  const good = scored.filter((x) => x[1] >= 65).length;
  const remote = rows.filter((r) => r.mode === 'remote').length;
  const total = Math.max(ci?.jobs || 0, rows.length);
  const site = logoOf(name);
  const domain = site && !/^https:\/\//.test(site) ? site : '';
  const following = S.sets.find((s) => s.filters.companyInc.length === 1 && s.filters.companyInc[0] === name);
  const hidden = S.hiddenCo.has(name);

  view.append(
    h('button', { class: 'link back-link', onclick: () => (history.length > 1 ? history.back() : nav('jobs')) }, icon('back', 'ico ico-sm'), 'Back'),
    h('section', { class: 'card co-head' },
      companyMark(name, 72),
      h('div', { class: 'co-id' },
        h('h1', null, name),
        h('p', { class: 'muted' }, loading.has(name) ? 'Loading open jobs' : fmtInt(total) + (total === 1 ? ' open job' : ' open jobs') + (cc.length && total ? ', ' + fmtInt(mine.length) + ' you can apply to' : '')),
        domain ? h('a', { class: 'co-site', href: 'https://' + domain, target: '_blank', rel: 'noopener' }, icon('globe', 'ico ico-xs'), domain) : null,
      ),
      h('div', { class: 'co-actions' },
        h('button', { class: 'btn' + (following ? ' on' : ' primary'), 'aria-pressed': following ? 'true' : 'false', onclick: () => {
          if (following) {
            S.sets = S.sets.filter((s) => s.id !== following.id);
            if (S.activeSet === following.id) useSet('');
            saveSets();
            toast('Stopped following ' + name);
          } else {
            S.sets.push({ id: Math.random().toString(36).slice(2, 9), name, filters: { ...emptyFilters(), companyInc: [name], fit: cc.length ? 'yes' : 'any' }, seenAt: Math.floor(Date.now() / 1000) });
            saveSets();
            toast('Following ' + name + '. Its new jobs show on For you.');
          }
          rerender();
        } }, icon(following ? 'check' : 'plus'), following ? 'Following' : 'Follow'),
        hidden
          ? h('button', { class: 'btn ghost', onclick: () => { S.hiddenCo.delete(name); store.setHiddenCompanies(Array.from(S.hiddenCo)); refreshJobs(); rerender(); toast(name + ' is back in your lists'); } }, icon('undo'), 'Show again')
          : h('button', { class: 'btn ghost', onclick: () => { hideCompany(name); refreshJobs(); rerender(); toast('Hiding ' + name + ' from your lists'); } }, icon('hide'), 'Hide'),
      ),
    ),
  );
  if (hidden) view.append(h('div', { class: 'notice info slim' }, icon('info'), h('div', null, 'You hid this company, so its jobs stay out of For you and Jobs.')));

  const tiles = h('div', { class: 'co-stats' },
    tile(fmtInt(total), 'Open jobs'),
    cc.length ? tile(fmtInt(mine.length), 'You can apply to') : null,
    S.cv ? tile(fmtInt(good), 'Good matches for you', 'good') : null,
    tile(fmtInt(remote), 'Remote'),
  );
  view.append(tiles);

  if (!rows.length) {
    view.append(h('section', { class: 'card' }, h('p', { class: 'muted' }, loading.has(name) || (!info && infoAsked) ? 'Loading its jobs.' : 'No open jobs from ' + name + ' in the index right now.')));
    return;
  }

  // What it hires for, as filters, and where.
  const fams = new Map<Family, number>();
  for (const r of mine) fams.set(r.family, (fams.get(r.family) || 0) + 1);
  const places = new Map<string, number>();
  for (const r of rows) {
    const p = r.mode === 'remote' ? 'Remote' : r.cities[0] || r.loc.split(',')[0] || 'Not listed';
    places.set(p, (places.get(p) || 0) + 1);
  }
  const base = S.cv ? scored.map((x) => x[0]) : mine.slice().sort((a, b) => b.posted - a.posted);
  const list = fam ? base.filter((r) => r.family === fam) : base;
  const main = h('section', { class: 'feed-sec' },
    h('div', { class: 'sec-head' }, h('h2', null, S.cv ? 'Open jobs, best match first' : 'Open jobs, newest first'), h('span', { class: 'muted small' }, cc.length ? 'Jobs you can apply to' : 'All locations')),
    fams.size > 1 ? h('div', { class: 'chip-row', role: 'toolbar', 'aria-label': 'Job fields' },
      chip('All ' + mine.length, !fam, () => { fam = ''; shown = 20; rerender(); }),
      ...Array.from(fams.entries()).sort((a, b) => b[1] - a[1]).map(([f, n]) => chip(FAMILY_LABEL[f] + ' ' + n, fam === f, () => { fam = fam === f ? '' : f; shown = 20; rerender(); })),
    ) : null,
    list.length ? h('div', { class: 'job-list' }, ...list.slice(0, shown).map((r) => jobCard(r, { onOpen: openJob, onHide: (_r, el) => el.remove() }))) : h('p', { class: 'muted' }, cc.length ? 'None of its jobs are open to ' + cc.map(countryName).join(' or ') + ' right now.' : 'No jobs in this field.'),
    list.length > shown ? h('button', { class: 'btn more', onclick: () => { shown += 20; rerender(); } }, 'Show more (' + fmtInt(list.length - shown) + ' left)') : null,
  );
  const side = h('aside', { class: 'home-rail' },
    h('section', { class: 'card rail-card' },
      h('h2', null, 'Where it hires'),
      h('ul', { class: 'facts' }, ...Array.from(places.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p, n]) => h('li', null, h('span', null, p), h('b', null, fmtInt(n))))),
    ),
  );
  view.append(h('div', { class: 'home-grid' }, main, side));
}

function tile(value: string, label: string, tone = ''): HTMLElement {
  return h('div', { class: 'fy-stat' + (tone ? ' m-' + tone : '') }, h('b', null, value), h('span', null, label));
}
