// Text helpers shared by the crawler, the ATS and the app.

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', minus: '-',
  rsquo: "'", lsquo: "'", sbquo: "'", rdquo: '"', ldquo: '"', bdquo: '"', hellip: '...', bull: '•',
  middot: '·', trade: '(TM)', reg: '(R)', copy: '(C)', euro: '€', pound: '£', yen: '¥', cent: '¢',
  rarr: '->', larr: '<-', times: 'x', divide: '/', deg: '°', frac12: '1/2', frac14: '1/4', frac34: '3/4',
  shy: '', zwj: '', zwnj: '', ensp: ' ', emsp: ' ', thinsp: ' ', laquo: '"', raquo: '"', iexcl: '!',
  iquest: '?', sect: '§', para: '¶', plusmn: '+/-', eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à',
  oacute: 'ó', uacute: 'ú', iacute: 'í', ntilde: 'ñ', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä',
  szlig: 'ß', Eacute: 'É', Uuml: 'Ü', Ouml: 'Ö', Auml: 'Ä', check: '✓',
};

export function decodeEntities(s: string): string {
  if (!s || s.indexOf('&') < 0) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return ' ';
      if (code === 160) return ' ';
      if (code === 8211 || code === 8212) return '-';
      try { return String.fromCodePoint(code); } catch { return ' '; }
    }
    const v = NAMED[e] ?? NAMED[e.toLowerCase()];
    return v === undefined ? m : v;
  });
}

const BLOCK = /<\/?(p|div|br|li|ul|ol|h[1-6]|tr|table|section|article|header|footer|blockquote|pre|dd|dt|hr)\b[^>]*>/gi;

/** Converts job-post HTML (also the entity-escaped kind Greenhouse sends) to clean text with line breaks. */
export function htmlToText(html: string | undefined | null): string {
  if (!html) return '';
  let s = String(html);
  if (/&lt;\/?[a-z]/i.test(s) && !/<[a-z]/i.test(s)) s = decodeEntities(s);
  s = s.replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<li\b[^>]*>/gi, '\n• ');
  s = s.replace(BLOCK, '\n');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  return tidy(s).replace(/\n\n+(?=• )/g, '\n');
}

/** Normalizes spacing and odd characters, keeps line breaks. */
export function tidy(s: string): string {
  return cleanChars(s)
    .split('\n')
    .map((l) => l.replace(/[ \t\f\v]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Fixes ligatures, odd spaces, zero-width characters and curly quotes. */
export function cleanChars(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(/[  -   　]/g, ' ')
    .replace(/[​-‍⁠﻿­]/g, '')
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"');
}

/** Same text with every kind of dash turned into a plain hyphen, for pattern matching. */
export function plainDashes(s: string): string {
  return s.replace(/[‐-―−﹘﹣－]/g, '-');
}

export function clip(s: string, max: number): string {
  if (!s || s.length <= max) return s || '';
  const cut = s.slice(0, max);
  const at = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '));
  return (at > max * 0.6 ? cut.slice(0, at + 1) : cut).trim() + ' ...';
}

export function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => (w.length > 3 || /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w));
}

export interface Token {
  /** lower case form */
  n: string;
  /** original text */
  r: string;
  start: number;
  end: number;
}

const TOKEN = /\.?[\p{L}\p{N}](?:[\p{L}\p{N}+#]|[.\-/&'](?=[\p{L}\p{N}]))*[+#]*/gu;

export function tokenize(s: string): Token[] {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(s))) {
    const r = m[0];
    out.push({ n: r.toLowerCase(), r, start: m.index, end: m.index + r.length });
  }
  return out;
}

export const STOP = new Set(
  ('a an and are as at be but by for from has have i in into is it its of on or our so that the their them they this to ' +
    'was we were will with you your us who what when where which while within without can may must should would could ' +
    'about above across after all also am any been being both each few more most other over own same such than then there ' +
    'these those through under until up very via do does did done etc per not no nor only out off once just too here how ' +
    'why if else because between during before against among around upon able ability strong excellent good great ' +
    'experience experienced years year work working role team teams job position candidate candidates company including ' +
    'include includes using use used new well like help ensure across ideal required requirements preferred plus bonus ' +
    'skills skill knowledge understanding proven demonstrated track record familiarity familiar hands-on minimum least ' +
    'responsibilities qualifications looking join opportunity successful key etc. e.g i.e. based').split(/\s+/),
);

export function normKey(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function uniq<T>(xs: Iterable<T>): T[] {
  return Array.from(new Set(xs));
}
