// Tracker: every job you saved or applied to, by where it stands. On a computer, drag a card to another column;
// on a phone, pick a stage at the top and use Move on a card. Jobs found anywhere else can be added by hand.
import { h, icon, ring, sheet, toast, timeAgo, chip } from '../ui.ts';
import { S, nav, track, untrack, noteOn, rerender, matchOf } from '../main.ts';
import { store, type SavedJob, type Stage } from '../store.ts';
import { rowById, detailOf } from '../data.ts';
import { openJob } from './detail.ts';
import { companyMark } from './cards.ts';
import { studioStore } from '../studio-store.ts';
import { applyStrip } from './apply.ts';
import { outreachStrip, mailLine } from './outreach.ts';

export const STAGES: { id: Stage; label: string; hint: string; verb: string }[] = [
  { id: 'saved', label: 'Saved', hint: 'Jobs you bookmarked', verb: 'Saved' },
  { id: 'applied', label: 'Applied', hint: 'Sent, waiting to hear', verb: 'Applied' },
  { id: 'interview', label: 'Interview', hint: 'Talking with them', verb: 'Interview since' },
  { id: 'offer', label: 'Offer', hint: 'An offer to weigh', verb: 'Offer since' },
  { id: 'closed', label: 'Closed', hint: 'Turned down, withdrawn or filled', verb: 'Closed' },
];

const stageOfItem = (t: SavedJob): Stage => t.stage || 'saved';

function move(t: SavedJob, to: Stage): void {
  if (stageOfItem(t) === to) return;
  track(t, to);
  const label = STAGES.find((s) => s.id === to)!.label;
  toast(t.title + ' moved to ' + label);
  rerender();
}

export function renderTracker(view: HTMLElement): void {
  const all = S.saved;
  const by = new Map<Stage, SavedJob[]>(STAGES.map((s) => [s.id, []]));
  for (const t of all) by.get(stageOfItem(t))!.push(t);
  for (const list of by.values()) list.sort((a, b) => (b.moved || b.at) - (a.moved || a.at));
  const active = (by.get('applied')!.length + by.get('interview')!.length + by.get('offer')!.length);
  view.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', null, 'Tracker'),
        h('p', { class: 'muted' }, all.length ? all.length + (all.length === 1 ? ' job on your tracker' : ' jobs on your tracker') + (active ? ', ' + active + ' in progress.' : '.') : 'Every job you save or apply to, and where it stands.'),
      ),
      h('button', { class: 'btn', onclick: addSheet }, icon('plus'), 'Add a job'),
    ),
  );
  // On phones these pages live under the tracker.
  view.append(h('nav', { class: 'chip-row track-links', 'aria-label': 'More for your applications' },
    h('button', { class: 'chip', onclick: () => nav('outreach') }, icon('outreach', 'ico ico-xs'), 'Outreach'),
    h('button', { class: 'chip', onclick: () => nav('prep') }, icon('prep', 'ico ico-xs'), 'Interview prep'),
    h('button', { class: 'chip', onclick: () => nav('insights') }, icon('chart', 'ico ico-xs'), 'Insights'),
    h('button', { class: 'chip', onclick: () => nav('apply') }, icon('send', 'ico ico-xs'), 'Apply queue'),
  ));
  const strip = applyStrip();
  if (strip) view.append(strip);
  const reach = outreachStrip();
  if (reach) view.append(reach);
  if (!all.length) {
    view.append(h('section', { class: 'card track-empty' },
      h('div', { class: 'cta-icon' }, icon('board')),
      h('div', null,
        h('h2', null, 'Nothing tracked yet'),
        h('p', { class: 'muted' }, 'Tap the bookmark on any job to save it here. Mark it applied from the job or its apply kit, then move it along as you hear back: interview, offer or closed.'),
      ),
      h('div', { class: 'row-wrap' },
        h('button', { class: 'btn primary', onclick: () => nav('home') }, icon('spark'), 'My top picks'),
        h('button', { class: 'btn', onclick: addSheet }, icon('plus'), 'Add a job from elsewhere'),
      ),
    ));
    return;
  }
  // Phones show one stage at a time.
  const asked = S.params.get('stage') as Stage | null;
  const current: Stage = asked && by.has(asked) ? asked : STAGES.find((s) => by.get(s.id)!.length)?.id || 'saved';
  view.append(h('div', { class: 'chip-row stage-tabs', role: 'tablist', 'aria-label': 'Stages' },
    ...STAGES.map((s) => {
      const c = chip(s.label + ' ' + by.get(s.id)!.length, s.id === current, () => nav('tracker?stage=' + s.id));
      c.setAttribute('role', 'tab');
      c.setAttribute('aria-selected', s.id === current ? 'true' : 'false');
      return c;
    }),
  ));
  view.append(h('div', { class: 'board' }, ...STAGES.map((s) => column(s, by.get(s.id)!, s.id === current))));
}

function column(s: (typeof STAGES)[number], items: SavedJob[], current: boolean): HTMLElement {
  const col = h('section', { class: 'tcol st-' + s.id + (current ? ' current' : ''), 'aria-label': s.label + ', ' + items.length },
    h('header', { class: 'tcol-head' }, h('span', { class: 'tcol-dot' }), h('h2', null, s.label), h('b', null, String(items.length)), h('small', { class: 'muted' }, s.hint)),
    items.length
      ? h('div', { class: 'tcol-list' }, ...items.map((t) => tcard(t)))
      : h('p', { class: 'tcol-empty' }, s.id === 'saved' ? 'Bookmark jobs to keep them here.' : 'Drag a card here, or use Move on a card.'),
  );
  col.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    col.classList.add('over');
  });
  col.addEventListener('dragleave', (e) => {
    if (!col.contains(e.relatedTarget as Node | null)) col.classList.remove('over');
  });
  col.addEventListener('drop', (e) => {
    e.preventDefault();
    col.classList.remove('over');
    const id = e.dataTransfer?.getData('text/plain');
    const t = S.saved.find((x) => x.id === id);
    if (t) move(t, s.id);
  });
  return col;
}

function tcard(t: SavedJob): HTMLElement {
  const row = rowById(t.id);
  const live = row ? matchOf(row) : null;
  const score = live ?? t.match ?? null;
  const st = stageOfItem(t);
  const stage = STAGES.find((s) => s.id === st)!;
  const v = studioStore.variantFor(t.id) || studioStore.variants().find((x) => x.id === t.id);
  const moveSel = h('select', { class: 'select tc-move', 'aria-label': 'Move ' + t.title + ' to', onclick: (e: Event) => e.stopPropagation(), onchange: (e: Event) => move(t, (e.target as HTMLSelectElement).value as Stage) },
    ...STAGES.map((s) => h('option', { value: s.id, selected: s.id === st }, s.id === st ? 'Move' : s.label)),
  ) as HTMLSelectElement;
  const el = h('article', { class: 'tcard', draggable: 'true', 'data-id': t.id, tabindex: '0', 'aria-label': t.title + ' at ' + t.company + ', ' + stage.label, onclick: () => openTracked(t), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && e.target === el) openTracked(t); } },
    h('div', { class: 'tc-top' },
      companyMark(t.company || t.title, 36),
      h('div', { class: 'tc-main' },
        h('h3', null, t.title),
        t.company ? h('p', { class: 'small tc-co' }, t.company) : null,
        t.loc ? h('p', { class: 'muted small' }, t.loc) : null,
      ),
    ),
    t.note ? h('p', { class: 'tc-note' }, t.note) : null,
    h('div', { class: 'tc-foot' },
      h('span', { class: 'muted small' }, stage.verb + ' ' + timeAgo(t.moved || t.at)),
      mailLine(t.id) || (v ? h('span', { class: 'tag' + (v.status === 'applied' ? ' good' : '') }, icon('studio', 'ico ico-xs'), v.status === 'applied' ? 'Kit sent' : 'Kit ready') : null),
      score !== null ? ring(score, 32, 'Match', 'match') : null,
    ),
    h('div', { class: 'tc-actions' },
      moveSel,
      st === 'interview' ? h('button', { class: 'icon-btn', 'aria-label': 'Prepare for the interview', title: 'Interview prep', onclick: (e: Event) => { e.stopPropagation(); nav('prep?job=' + encodeURIComponent(t.id)); } }, icon('prep')) : null,
      h('button', { class: 'icon-btn', 'aria-label': t.note ? 'Edit note' : 'Add a note', onclick: (e: Event) => { e.stopPropagation(); noteSheet(t); } }, icon('pen')),
      h('button', { class: 'icon-btn', 'aria-label': 'Remove from tracker', onclick: (e: Event) => { e.stopPropagation(); untrack(t.id); toast('Removed from your tracker'); rerender(); } }, icon('trash')),
    ),
  );
  el.addEventListener('dragstart', (e) => {
    e.dataTransfer?.setData('text/plain', t.id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    el.classList.add('dragging');
  });
  el.addEventListener('dragend', () => el.classList.remove('dragging'));
  return el;
}

/** Opens a tracked job: the full job when it is in the index, otherwise what you saved about it. */
function openTracked(t: SavedJob): void {
  const row = rowById(t.id);
  if (row) {
    openJob(row);
    return;
  }
  const s = sheet(t.title, { wide: true });
  const link = h('a', { class: 'btn primary', href: t.url || '#', target: '_blank', rel: 'noopener', 'aria-disabled': t.url ? undefined : 'true' }, icon('link'), 'Open posting');
  const note = h('p', { class: 'muted small' }, t.url || t.id.startsWith('x-') ? '' : 'Looking this job up in the index');
  const v = studioStore.variantFor(t.id) || studioStore.variants().find((x) => x.id === t.id);
  s.body.append(
    h('header', { class: 'dh' }, companyMark(t.company || t.title, 52), h('div', { class: 'dh-main' }, h('h2', { class: 'dh-title' }, t.title), h('p', { class: 'dh-co' }, h('span', null, [t.company, t.loc].filter(Boolean).join(', '))))),
    h('div', { class: 'dh-actions' },
      link,
      v ? h('button', { class: 'btn', onclick: () => { s.close(); nav('studio?v=' + v.id); } }, icon('studio'), 'Open apply kit') : !t.id.startsWith('x-') ? h('button', { class: 'btn', onclick: () => { s.close(); nav('studio?job=' + t.id); } }, icon('bolt'), 'Apply kit') : null,
      h('button', { class: 'btn ghost', onclick: () => { s.close(); noteSheet(t); } }, icon('pen'), t.note ? 'Edit note' : 'Add a note'),
    ),
    note,
  );
  if (t.note) s.body.append(h('section', { class: 'detail-sec' }, h('h3', null, 'Your note'), h('p', null, t.note)));
  if (!t.url && !t.id.startsWith('x-')) {
    detailOf(t.id).then((d) => {
      if (d) {
        link.setAttribute('href', d.a || d.u);
        link.removeAttribute('aria-disabled');
        note.textContent = 'This job is no longer in the current list. The posting may have closed.';
      } else note.textContent = 'This job is no longer in the index. The company may have filled or closed it.';
    });
  }
}

function noteSheet(t: SavedJob): void {
  const s = sheet('Note for ' + t.title);
  const ta = h('textarea', { class: 'input area', rows: '5', maxlength: '600', 'aria-label': 'Note', placeholder: 'For example: Spoke to the recruiter on Monday. Second round next week.' }) as HTMLTextAreaElement;
  ta.value = t.note || '';
  s.body.append(
    h('p', { class: 'muted small' }, 'Only you see this. It stays in this browser.'),
    ta,
    h('div', { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => { noteOn(t.id, ta.value); s.close(); toast('Note saved'); rerender(); } }, 'Save note'),
    ),
  );
  ta.focus();
}

/** A job from LinkedIn, Naukri, a referral or anywhere else, tracked beside the rest. */
function addSheet(): void {
  const s = sheet('Add a job to your tracker');
  const title = h('input', { class: 'input', 'aria-label': 'Job title', placeholder: 'For example: Marketing Analyst', maxlength: '120' }) as HTMLInputElement;
  const company = h('input', { class: 'input', 'aria-label': 'Company', placeholder: 'Company name', maxlength: '80' }) as HTMLInputElement;
  const url = h('input', { class: 'input', type: 'url', 'aria-label': 'Link to the posting', placeholder: 'https://', maxlength: '400' }) as HTMLInputElement;
  const stage = h('select', { class: 'select', 'aria-label': 'Stage' }, ...STAGES.map((x) => h('option', { value: x.id, selected: x.id === 'applied' }, x.label))) as HTMLSelectElement;
  s.body.append(
    h('p', { class: 'muted' }, 'For jobs you found somewhere else. To tailor a CV for one, paste its description in the CV studio.'),
    h('label', { class: 'field' }, h('span', null, 'Job title'), title),
    h('label', { class: 'field' }, h('span', null, 'Company'), company),
    h('label', { class: 'field' }, h('span', null, 'Link (optional)'), url),
    h('label', { class: 'field' }, h('span', null, 'Stage'), stage),
    h('div', { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => {
        const tt = title.value.trim();
        if (!tt) {
          toast('Add the job title first');
          title.focus();
          return;
        }
        const link = /^https?:\/\/\S+$/i.test(url.value.trim()) ? url.value.trim() : undefined;
        const t = track({ id: 'x-' + Math.random().toString(36).slice(2, 10), title: tt, company: company.value.trim() }, stage.value as Stage);
        if (link) {
          t.url = link;
          store.setSaved(S.saved);
        }
        s.close();
        toast('Added to ' + STAGES.find((x) => x.id === stage.value)!.label);
        nav('tracker?stage=' + stage.value);
      } }, icon('plus'), 'Add job'),
    ),
  );
  title.focus();
}

