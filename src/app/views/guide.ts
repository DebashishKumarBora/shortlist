// The handbook: how to use every page of Shortlist, with pictures of the real app. Numbered circles and arrows on each
// picture match the numbered notes below it. Pictures and where each mark sits come from guide/shots.json, made by
// scripts/guide-shots.mjs; phones get pictures taken on a phone.
import { h, icon, clear } from '../ui.ts';
import { S, nav } from '../main.ts';
import { isAdmin } from '../cloud/api.ts';
import { CHAPTERS, type Chapter, type Block, type Shot, type Mark } from '../guide-content.ts';

interface Pos {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Variant {
  w: number;
  h: number;
  marks: (Pos | null)[];
}
interface Manifest {
  v: string;
  shots: Record<string, { d?: Variant; m?: Variant }>;
}

let manifestP: Promise<Manifest | null> | null = null;
function manifest(): Promise<Manifest | null> {
  if (!manifestP) {
    manifestP = fetch('guide/shots.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
      .catch(() => null);
  }
  return manifestP;
}

const PHONE = 700;
const narrow = () => window.innerWidth < PHONE;

function chapters(): Chapter[] {
  return CHAPTERS.filter((c) => !c.admin || isAdmin());
}

export function renderGuide(view: HTMLElement): void {
  const list = chapters();
  const id = S.params.get('c') || '';
  const ch = list.find((c) => c.id === id) || null;
  const q = (S.params.get('q') || '').trim();
  const search = h('input', { class: 'input gd-search', type: 'search', placeholder: 'Search the handbook', 'aria-label': 'Search the handbook', value: q }) as HTMLInputElement;
  let t = 0;
  search.addEventListener('input', () => {
    window.clearTimeout(t);
    t = window.setTimeout(() => {
      const v = search.value.trim();
      const box = view.querySelector('.gd-body');
      if (!box) return;
      box.replaceChildren(v.length >= 2 ? results(v, list) : ch ? article(ch, list) : index(list));
      if (v.length < 2 && ch) mountFigures(box as HTMLElement);
    }, 160);
  });
  view.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', null, 'How to use Shortlist'),
        h('p', { class: 'muted' }, 'The handbook: every page, part by part, with pictures, and how to do everything from your first CV to your offer.'),
      ),
    ),
    h('div', { class: 'gd-searchrow' }, icon('search', 'ico ico-sm'), search),
  );
  const body = h('div', { class: 'gd-body' }, q.length >= 2 ? results(q, list) : ch ? article(ch, list) : index(list));
  view.append(body);
  if (ch && q.length < 2) {
    mountFigures(body);
    const s = S.params.get('s');
    if (s) window.setTimeout(() => document.getElementById('g-' + ch.id + '-' + s)?.scrollIntoView({ block: 'start' }), 60);
  }
}

// ---------- the front page ----------

function index(list: Chapter[]): HTMLElement {
  const first = list[0];
  return h('div', { class: 'gd-index' },
    h('section', { class: 'card gd-hero' },
      h('div', { class: 'gd-hero-text' },
        h('h2', null, 'New here? Start with the tour'),
        h('p', { class: 'muted' }, 'Ten minutes from zero to knowing every page: what each part means, what you can do with it, and the exciting bits worth trying first.'),
        h('div', { class: 'row-wrap' },
          h('button', { class: 'btn primary', onclick: () => nav('guide?c=' + first.id) }, icon('play'), 'Start reading'),
          h('button', { class: 'btn', onclick: () => nav('guide?c=start') }, icon('upload'), 'Set up in 3 minutes'),
        ),
      ),
      h('ol', { class: 'gd-journey' },
        ...['Add your CV', 'See your matches', 'Tailor a CV', 'Apply with the helper', 'Email the recruiter', 'Prepare and practise'].map((s, i) => h('li', null, h('span', { class: 'step-n' }, String(i + 1)), s)),
      ),
    ),
    h('div', { class: 'gd-cards' },
      ...list.map((c, i) => h('button', { class: 'card gd-card', onclick: () => nav('guide?c=' + c.id) },
        h('span', { class: 'gd-card-ico' }, icon(c.icon)),
        h('span', { class: 'gd-card-text' },
          h('span', { class: 'gd-card-n muted small' }, 'Chapter ' + (i + 1)),
          h('b', null, c.title),
          h('span', { class: 'muted small' }, c.blurb),
        ),
        icon('chevron', 'ico ico-sm'),
      )),
    ),
  );
}

// ---------- a chapter ----------

function article(ch: Chapter, list: Chapter[]): HTMLElement {
  const i = list.indexOf(ch);
  const prev = list[i - 1];
  const next = list[i + 1];
  const toc = h('nav', { class: 'gd-toc', 'aria-label': 'Chapters' },
    h('button', { class: 'gd-toc-home link small', onclick: () => nav('guide') }, icon('book', 'ico ico-xs'), 'All chapters'),
    h('ol', null, ...list.map((c, n) => h('li', { class: c === ch ? 'on' : '' },
      h('button', { onclick: () => nav('guide?c=' + c.id), 'aria-current': c === ch ? 'page' : undefined }, h('span', { class: 'gd-toc-n' }, String(n + 1)), c.title),
      c === ch ? h('ol', { class: 'gd-toc-sec' }, ...c.sections.map((s) => h('li', null, h('button', { onclick: () => document.getElementById('g-' + c.id + '-' + s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, s.title)))) : null,
    ))),
  );
  const pick = h('select', { class: 'select gd-pick', 'aria-label': 'Chapter', onchange: (e: Event) => nav('guide?c=' + (e.target as HTMLSelectElement).value) },
    ...list.map((c, n) => h('option', { value: c.id, selected: c === ch }, n + 1 + '. ' + c.title)),
  );
  return h('div', { class: 'gd-layout' },
    toc,
    h('article', { class: 'gd-article' },
      h('div', { class: 'gd-phonebar' }, h('button', { class: 'btn small ghost', onclick: () => nav('guide') }, icon('book', 'ico ico-xs'), 'All'), pick),
      h('header', { class: 'gd-head' },
        h('span', { class: 'gd-head-ico' }, icon(ch.icon)),
        h('div', null, h('p', { class: 'muted small' }, 'Chapter ' + (i + 1) + ' of ' + list.length), h('h2', null, ch.title), h('p', { class: 'muted' }, ch.blurb)),
      ),
      ...ch.sections.map((s) => h('section', { class: 'gd-sec', id: 'g-' + ch.id + '-' + s.id },
        h('h3', null, s.title),
        ...s.blocks.map((b) => block(b)),
      )),
      h('div', { class: 'gd-next' },
        prev ? h('button', { class: 'btn ghost', onclick: () => nav('guide?c=' + prev.id) }, icon('back', 'ico ico-sm'), h('span', null, h('small', { class: 'muted' }, 'Back'), prev.title)) : h('span'),
        next ? h('button', { class: 'btn', onclick: () => nav('guide?c=' + next.id) }, h('span', null, h('small', { class: 'muted' }, 'Next'), next.title), icon('chevron', 'ico ico-sm')) : h('button', { class: 'btn', onclick: () => nav('guide') }, 'Back to all chapters'),
      ),
    ),
  );
}

function block(b: Block): HTMLElement {
  if ('p' in b) return h('p', { class: 'gd-p' }, b.p);
  if ('steps' in b) return h('ol', { class: 'gd-steps' }, ...b.steps.map((s, i) => h('li', null, h('span', { class: 'step-n' }, String(i + 1)), h('span', null, s))));
  if ('list' in b) return h('ul', { class: 'gd-list' }, ...b.list.map((s) => h('li', null, s)));
  if ('tip' in b) return h('div', { class: 'gd-call tip' }, icon('info', 'ico ico-sm'), h('p', null, h('b', null, 'Tip: '), b.tip));
  if ('wow' in b) return h('div', { class: 'gd-call wow' }, icon('spark', 'ico ico-sm'), h('p', null, h('b', null, 'Worth trying: '), b.wow));
  if ('warn' in b) return h('div', { class: 'gd-call warn' }, icon('alert', 'ico ico-sm'), h('p', null, h('b', null, 'Good to know: '), b.warn));
  if ('open' in b) return h('div', { class: 'gd-open' }, h('button', { class: 'btn primary', onclick: () => nav(b.open) }, b.label, icon('chevron', 'ico ico-sm')));
  if ('faq' in b) return h('div', { class: 'gd-faq' }, ...b.faq.map(([q, a]) => h('details', null, h('summary', null, q), h('p', null, a))));
  if ('terms' in b) return h('dl', { class: 'gd-terms' }, ...b.terms.flatMap(([t, d]) => [h('dt', null, t), h('dd', null, d)]));
  return figureShell(b.shot);
}

// ---------- pictures with arrows ----------

function figureShell(shot: Shot): HTMLElement {
  const fig = h('figure', { class: 'gd-fig', 'data-shot': shot.id });
  (fig as unknown as { shot: Shot }).shot = shot;
  return fig;
}

function mountFigures(root: HTMLElement): void {
  const figs = Array.from(root.querySelectorAll<HTMLElement>('.gd-fig'));
  if (!figs.length) return;
  manifest().then((man) => {
    for (const fig of figs) paintFigure(fig, man);
  });
  // Pictures taken on a phone for phones, and on a computer for wider screens.
  let wasNarrow = narrow();
  const onResize = () => {
    if (!root.isConnected) {
      window.removeEventListener('resize', onResize);
      return;
    }
    if (narrow() !== wasNarrow) {
      wasNarrow = narrow();
      manifest().then((man) => figs.forEach((f) => paintFigure(f, man)));
    }
  };
  window.addEventListener('resize', onResize);
}

function marksFor(shot: Shot, v: 'd' | 'm'): { mark: Mark; i: number }[] {
  return shot.marks.map((mark, i) => ({ mark, i })).filter(({ mark }) => (v === 'm' ? mark.phone !== false : mark.desktop !== false));
}

function paintFigure(fig: HTMLElement, man: Manifest | null): void {
  const shot = (fig as unknown as { shot: Shot }).shot;
  const entry = man?.shots[shot.id];
  const v: 'd' | 'm' | null = entry ? (narrow() && entry.m ? 'm' : entry.d ? 'd' : entry.m ? 'm' : null) : null;
  const variant = v && entry ? entry[v]! : null;
  // Marks with a spot in the picture come first, numbered; the rest follow as plain notes.
  const all = marksFor(shot, v || (narrow() ? 'm' : 'd'));
  const marks = all.filter(({ i }) => !variant || variant.marks[i]);
  const rest = variant ? all.filter(({ i }) => !variant.marks[i]) : [];
  const legend = h('ol', { class: 'gd-legend' },
    ...marks.map(({ mark }, n) => h('li', { 'data-n': String(n + 1), tabindex: '0' },
      h('span', { class: 'gd-num' }, String(n + 1)),
      h('span', null, h('b', null, mark.title), ' ', mark.text),
    )),
    ...rest.map(({ mark }) => h('li', { class: 'plain' }, h('span', { class: 'gd-num off' }, icon('info', 'ico ico-xs')), h('span', null, h('b', null, mark.title), ' ', mark.text))),
  );
  if (!variant || !v) {
    fig.replaceChildren(h('figcaption', { class: 'muted small' }, shot.caption), legend);
    return;
  }
  const img = h('img', { src: 'guide/' + shot.id + '-' + v + '.webp?v=' + man!.v, alt: shot.caption, loading: 'lazy', decoding: 'async', width: String(variant.w), height: String(variant.h) }) as HTMLImageElement;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'gd-svg');
  svg.setAttribute('aria-hidden', 'true');
  const frame = h('div', { class: 'gd-frame' + (v === 'm' ? ' phone' : '') }, img);
  frame.appendChild(svg);
  fig.replaceChildren(frame, h('figcaption', { class: 'muted small' }, shot.caption), legend);
  const boxes = marks.map(({ i }) => variant.marks[i]!);
  const draw = () => drawMarks(svg, boxes, variant, img.clientWidth, img.clientHeight);
  if (img.complete) draw();
  img.addEventListener('load', draw);
  if ('ResizeObserver' in window) new ResizeObserver(draw).observe(img);
  // Point at a note to light up its mark; tap a mark to read its note.
  const light = (n: string | null) => {
    frame.classList.toggle('focus', !!n);
    svg.querySelectorAll('.gd-mk').forEach((g) => g.classList.toggle('on', g.getAttribute('data-n') === n));
    legend.querySelectorAll('li').forEach((li) => li.classList.toggle('on', li.getAttribute('data-n') === n));
  };
  legend.querySelectorAll('li').forEach((li) => {
    li.addEventListener('mouseenter', () => light(li.getAttribute('data-n')));
    li.addEventListener('focus', () => light(li.getAttribute('data-n')));
    li.addEventListener('click', () => light(li.getAttribute('data-n')));
  });
  legend.addEventListener('mouseleave', () => light(null));
  svg.addEventListener('click', (e) => {
    const g = (e.target as Element).closest('.gd-mk');
    if (!g) return;
    const n = g.getAttribute('data-n');
    light(n);
    legend.querySelector('li[data-n="' + n + '"]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

/** Rings around each part, a numbered circle beside it, and an arrow from the circle to the part. */
function drawMarks(svg: SVGSVGElement, boxes: Pos[], variant: Variant, W: number, H: number): void {
  if (!W || !H) return;
  const ns = 'http://www.w3.org/2000/svg';
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('width', String(W));
  svg.setAttribute('height', String(H));
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const k = W / variant.w;
  const R = W < 420 ? 11 : 13;
  const GAP = R * 2 + 12;
  const placed: { x: number; y: number }[] = [];
  const el = (tag: string, attrs: Record<string, string | number>, parent: Element) => {
    const e = document.createElementNS(ns, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent.appendChild(e);
    return e;
  };
  const free = (x: number, y: number) => x - R >= 2 && y - R >= 2 && x + R <= W - 2 && y + R <= H - 2 && placed.every((p) => Math.hypot(p.x - x, p.y - y) > R * 2 + 4);
  boxes.forEach((b, n) => {
    const x = Math.max(1, b.x * k);
    const y = Math.max(1, b.y * k);
    const w = Math.min(W - x - 1, b.w * k);
    const hh = Math.min(H - y - 1, b.h * k);
    const g = el('g', { class: 'gd-mk', 'data-n': n + 1 }, svg);
    el('rect', { x: x - 3, y: y - 3, width: w + 6, height: hh + 6, rx: 9, class: 'gd-ring' }, g);
    // Beside the part, on whichever side has room: left, above, right, below, else just inside its corner.
    const tries = [
      { x: x - GAP + 4, y: y + Math.min(hh / 2, 26) },
      { x: x + Math.min(w / 2, 30), y: y - GAP + 4 },
      { x: x + w + GAP - 4, y: y + Math.min(hh / 2, 26) },
      { x: x + Math.min(w / 2, 30), y: y + hh + GAP - 4 },
      { x: x - GAP + 4, y: y + hh - R },
      { x: x + w + GAP - 4, y: y + hh - R },
    ];
    let spot = tries.find((t) => free(t.x, t.y));
    let arrow = true;
    if (!spot) {
      spot = { x: x + R + 6, y: y + R + 6 };
      for (let d = 0; d < 6 && !free(spot.x, spot.y); d++) spot = { x: spot.x + R * 2 + 6, y: spot.y };
      arrow = false;
    }
    placed.push(spot);
    if (arrow) {
      // The nearest point on the part's edge, and an arrowhead there.
      const tx = Math.max(x, Math.min(spot.x, x + w));
      const ty = Math.max(y, Math.min(spot.y, y + hh));
      const dx = tx - spot.x;
      const dy = ty - spot.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const sx = spot.x + ux * (R + 2);
      const sy = spot.y + uy * (R + 2);
      const hx = tx - ux * 2;
      const hy = ty - uy * 2;
      const bx = hx - ux * 9;
      const by = hy - uy * 9;
      const d = 'M' + sx + ' ' + sy + 'L' + bx + ' ' + by;
      el('path', { d, class: 'gd-halo' }, g);
      el('path', { d, class: 'gd-arrow' }, g);
      el('path', { d: 'M' + hx + ' ' + hy + 'L' + (bx - uy * 5) + ' ' + (by + ux * 5) + 'L' + (bx + uy * 5) + ' ' + (by - ux * 5) + 'Z', class: 'gd-tip' }, g);
    }
    el('circle', { cx: spot.x, cy: spot.y, r: R, class: 'gd-badge' }, g);
    const t = el('text', { x: spot.x, y: spot.y + 0.5, class: 'gd-badge-n', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
    t.textContent = String(n + 1);
  });
}

// ---------- search ----------

function textOf(b: Block): string {
  if ('p' in b) return b.p;
  if ('steps' in b) return b.steps.join(' ');
  if ('list' in b) return b.list.join(' ');
  if ('tip' in b) return b.tip;
  if ('wow' in b) return b.wow;
  if ('warn' in b) return b.warn;
  if ('faq' in b) return b.faq.map((x) => x.join(' ')).join(' ');
  if ('terms' in b) return b.terms.map((x) => x.join(' ')).join(' ');
  if ('shot' in b) return b.shot.caption + ' ' + b.shot.marks.map((m) => m.title + ' ' + m.text).join(' ');
  return '';
}

function results(q: string, list: Chapter[]): HTMLElement {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits: { c: Chapter; s: string; title: string; snippet: string; score: number }[] = [];
  for (const c of list) {
    for (const s of c.sections) {
      const text = s.blocks.map(textOf).join(' ');
      const all = (c.title + ' ' + s.title + ' ' + text).toLowerCase();
      if (!words.every((w) => all.includes(w))) continue;
      const at = text.toLowerCase().indexOf(words[0]);
      const snippet = at < 0 ? text.slice(0, 140) : (at > 50 ? '...' : '') + text.slice(Math.max(0, at - 50), at + 110) + '...';
      const score = words.reduce((n, w) => n + (s.title.toLowerCase().includes(w) ? 3 : 0) + (c.title.toLowerCase().includes(w) ? 2 : 0), 0);
      hits.push({ c, s: s.id, title: s.title, snippet, score });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return h('div', { class: 'gd-results' },
    h('p', { class: 'muted small' }, hits.length ? hits.length + (hits.length === 1 ? ' place' : ' places') + ' in the handbook' : 'Nothing found for "' + q + '". Try one word, such as "follow-up", "helper" or "match".'),
    ...hits.slice(0, 30).map((r) => h('button', { class: 'card gd-hit', onclick: () => nav('guide?c=' + r.c.id + '&s=' + r.s) },
      h('span', { class: 'muted small' }, r.c.title),
      h('b', null, r.title),
      h('span', { class: 'small' }, r.snippet),
    )),
  );
}

export { clear };
