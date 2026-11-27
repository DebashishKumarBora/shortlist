// Tiny DOM helpers, icons and formatters for the dashboard.

type Child = Node | string | number | false | null | undefined | Child[];
type Attrs = Record<string, unknown>;

export function h(tag: string, attrs: Attrs | null = null, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'html') el.innerHTML = String(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

const PATHS: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  jobs: 'M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 12h18',
  ats: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13l2 2 4-4',
  sources: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  filter: 'M4 5h16M7 12h10M10 19h4',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5 10 17 19 7',
  plus: 'M12 5v14M5 12h14',
  bookmark: 'M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z',
  hide: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.8 9.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.6 3.7M6.6 6.6C4.4 8 3 10.2 2.5 12c1 2.5 4.5 7 9.5 7a9.6 9.6 0 0 0 5.4-1.6',
  link: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  pin: 'M12 21s-7-6.3-7-12a7 7 0 1 1 14 0c0 5.7-7 12-7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  money: 'M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 10v.01M18 14v.01',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  alert: 'M12 3 2 20h20zM12 10v4M12 17v.01',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8v.01',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  chevron: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  radar: 'M12 12 19 5M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12v.01',
  building: 'M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3',
  doc: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6',
  lock: 'M6 11h12v10H6zM8 11V8a4 4 0 1 1 8 0v3',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  layers: 'M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 18l10 5 10-5',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
  studio: 'M7 3h7l5 5v5M14 3v5h5M6 4v16a1 1 0 0 0 1 1h5M14.5 21l1-3.5 5-5a1.8 1.8 0 0 1 2.5 2.5l-5 5z',
  pen: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM14 6l4 4',
  copy: 'M9 9h10v12H9zM5 15V4a1 1 0 0 1 1-1h10',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z M8.5 12l2.5 2.5 4.5-5',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
};

export function icon(name: string, cls = 'ico'): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', PATHS[name] || PATHS.info);
  svg.appendChild(p);
  return svg;
}

export function timeAgo(sec: number, now = Date.now() / 1000): string {
  const d = Math.max(0, now - sec);
  if (d < 90) return 'just now';
  if (d < 3600) return Math.round(d / 60) + ' min ago';
  if (d < 86400) return Math.round(d / 3600) + 'h ago';
  const days = Math.round(d / 86400);
  return days === 1 ? '1 day ago' : days + ' days ago';
}

const SYM: Record<string, string> = { USD: '$', INR: '₹', GBP: '£', EUR: '€', CAD: 'C$', AUD: 'A$', SGD: 'S$', JPY: '¥' };

export function money(amount: number, cur: string): string {
  if (cur === 'INR') {
    if (amount >= 10000000) return '₹' + trim(amount / 10000000) + ' Cr';
    return '₹' + trim(amount / 100000) + 'L';
  }
  const s = SYM[cur] || cur + ' ';
  if (amount >= 1000000) return s + trim(amount / 1000000) + 'M';
  if (amount >= 1000) return s + Math.round(amount / 1000) + 'k';
  return s + Math.round(amount);
}

function trim(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}

export function payRange(sal: { amin: number; amax: number; cur: string } | undefined): string {
  if (!sal) return '';
  const a = sal.amin ? money(sal.amin, sal.cur) : '';
  const b = sal.amax && sal.amax !== sal.amin ? money(sal.amax, sal.cur) : '';
  return (a && b ? a + ' to ' + b : a || b) + (sal.cur === 'INR' ? ' a year' : ' a year');
}

export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-IN');
}

export function ring(score: number, size = 44, label?: string): HTMLElement {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const tone = score >= 75 ? 'ok' : score >= 55 ? 'warn' : 'bad';
  const svg = '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '" aria-hidden="true"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="ring-bg"/><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="ring-fg" stroke-dasharray="' + ((c * score) / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/></svg>';
  const fs = Math.max(11, Math.min(22, Math.round(size * 0.3)));
  return h('div', { class: 'ring tone-' + tone, style: { width: size + 'px', height: size + 'px' }, role: 'img', 'aria-label': (label || 'Score') + ' ' + score + ' out of 100', html: svg + '<b style="font-size:' + fs + 'px">' + score + '</b>' });
}

let toastTimer = 0;
export function toast(msg: string): void {
  let el = document.querySelector('.toast') as HTMLElement | null;
  if (!el) {
    el = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('on'), 2600);
}

/** A sheet: full screen on phones, a side panel on desktop. Returns the body to fill and a close function. */
export function sheet(title: string, opts: { wide?: boolean; onClose?: () => void; footer?: HTMLElement } = {}): { body: HTMLElement; close: () => void; root: HTMLElement } {
  const prevFocus = document.activeElement as HTMLElement | null;
  const body = h('div', { class: 'sheet-body' });
  const close = () => {
    root.classList.remove('on');
    document.removeEventListener('keydown', onKey);
    window.setTimeout(() => root.remove(), 260);
    document.body.classList.remove('locked');
    opts.onClose?.();
    prevFocus?.focus?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  const closeBtn = h('button', { class: 'icon-btn', 'aria-label': 'Close', 'data-act': 'close-sheet', onclick: close }, icon('close'));
  const panel = h('div', { class: 'sheet' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' }, h('h2', null, title), closeBtn),
    body,
    opts.footer ? h('div', { class: 'sheet-foot' }, opts.footer) : null,
  );
  const root = h('div', { class: 'sheet-wrap', onclick: (e: Event) => { if (e.target === root) close(); } }, panel);
  document.body.appendChild(root);
  document.body.classList.add('locked');
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => {
    root.classList.add('on');
    closeBtn.focus();
  });
  return { body, close, root };
}

export function chip(text: string, on: boolean, onclick: () => void, extra = ''): HTMLElement {
  return h('button', { class: 'chip' + (on ? ' on' : '') + (extra ? ' ' + extra : ''), 'aria-pressed': on ? 'true' : 'false', onclick }, on ? icon('check', 'ico ico-xs') : null, text);
}

export function empty(title: string, text: string, action?: HTMLElement): HTMLElement {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-mark' }, icon('search')), h('h3', null, title), h('p', null, text), action || null);
}
