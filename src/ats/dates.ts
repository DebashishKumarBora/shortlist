// Finds date ranges in CV lines: "Jan 2020 – Present", "01/2019 - 03/2021", "2018 to 2020", "Mar'20 – Till date".
import { plainDashes } from '../core/text.ts';

export interface YM {
  y: number;
  m?: number;
}

export interface DateRange {
  start?: YM;
  end?: YM | 'present';
  raw: string;
  index: number;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
};
const SEASON: Record<string, number> = { spring: 3, summer: 6, fall: 9, autumn: 9, winter: 12 };

const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|spring|summer|fall|autumn|winter)';
const YEAR = "(?:19[5-9]\\d|20[0-4]\\d)";
const SHORTY = "(?:'|’)\\d{2}";
const ONE = '(?:' + MON + '\\.?,?\\s*(?:' + YEAR + '|' + SHORTY + ')|(?:0?[1-9]|1[0-2])\\s*[/.-]\\s*' + YEAR + '|' + YEAR + '\\s*[/.-]\\s*(?:0?[1-9]|1[0-2])(?!\\d)|' + YEAR + ')';
const NOW = '(?:present|current(?:ly)?|now|till\\s*date|to\\s*date|today|ongoing|date|continuing)';
const RANGE_RE = new RegExp('(' + ONE + ')\\s*(?:-|to|until|till|through|–|\u2014|~)\\s*(' + ONE + '|' + NOW + ')', 'gi');
const SINCE_RE = new RegExp('(?:since|from)\\s+(' + ONE + ')', 'gi');
const SINGLE_RE = new RegExp('(' + ONE + ')', 'gi');

export function parseOne(s: string): YM | undefined {
  const t = s.trim().toLowerCase().replace(/\.|,/g, ' ').replace(/\s+/g, ' ');
  let m = t.match(new RegExp('^(' + MON + ')\\s*(' + YEAR + '|' + SHORTY + ')$', 'i'));
  if (m) {
    const k = m[1].toLowerCase();
    const mon = MONTHS[k] || MONTHS[k.slice(0, 3)] || SEASON[k];
    const yr = m[2].length === 4 ? parseInt(m[2], 10) : 2000 + parseInt(m[2].slice(1), 10);
    return { y: yr > 2049 ? yr - 100 : yr, m: mon };
  }
  m = t.match(new RegExp('^(0?[1-9]|1[0-2])\\s*[/-]\\s*(' + YEAR + ')$'));
  if (m) return { y: parseInt(m[2], 10), m: parseInt(m[1], 10) };
  m = t.match(new RegExp('^(' + YEAR + ')\\s*[/-]\\s*(0?[1-9]|1[0-2])$'));
  if (m) return { y: parseInt(m[1], 10), m: parseInt(m[2], 10) };
  m = t.match(new RegExp('^(0?[1-9]|1[0-2])\\s+(' + YEAR + ')$'));
  if (m) return { y: parseInt(m[2], 10), m: parseInt(m[1], 10) };
  m = t.match(new RegExp('^(' + YEAR + ')$'));
  if (m) return { y: parseInt(m[1], 10) };
  return undefined;
}

export function findRanges(line: string): DateRange[] {
  const t = plainDashes(line);
  const out: DateRange[] = [];
  RANGE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RANGE_RE.exec(t))) {
    const start = parseOne(m[1]);
    const endRaw = m[2];
    const end = new RegExp('^' + NOW + '$', 'i').test(endRaw.trim()) ? 'present' : parseOne(endRaw);
    if (start && end && (end === 'present' || end.y >= start.y)) out.push({ start, end, raw: m[0], index: m.index });
  }
  if (!out.length) {
    SINCE_RE.lastIndex = 0;
    while ((m = SINCE_RE.exec(t))) {
      const start = parseOne(m[1]);
      if (start) out.push({ start, end: 'present', raw: m[0], index: m.index });
    }
  }
  return out;
}

/** A line that is nothing but a date or a date range. */
export function dateOnly(line: string): boolean {
  const t = plainDashes(line).replace(new RegExp(ONE, 'gi'), '').replace(new RegExp(NOW, 'gi'), '').replace(/[\s\-–\u2014|,()~:to]+/gi, '');
  return t.length === 0 && /\d/.test(line);
}

export function singleDates(line: string): YM[] {
  const out: YM[] = [];
  SINGLE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SINGLE_RE.exec(plainDashes(line)))) {
    const d = parseOne(m[1]);
    if (d) out.push(d);
  }
  return out;
}

export function monthsOf(d: YM | 'present' | undefined, now: Date): number | undefined {
  if (!d) return undefined;
  if (d === 'present') return now.getFullYear() * 12 + now.getMonth();
  return d.y * 12 + (d.m ? d.m - 1 : 0);
}

/** Total years across roles, counting overlapping roles once. */
export function totalYears(ranges: { start?: YM; end?: YM | 'present' }[], now = new Date()): number {
  const iv: [number, number][] = [];
  for (const r of ranges) {
    const a = monthsOf(r.start, now);
    let b = monthsOf(r.end, now);
    if (a === undefined) continue;
    if (b === undefined) b = a + 1;
    if (r.end && r.end !== 'present' && !r.end.m) b += 11;
    if (b >= a) iv.push([a, b + 1]);
  }
  iv.sort((x, y) => x[0] - y[0]);
  let total = 0;
  let cur: [number, number] | null = null;
  for (const v of iv) {
    if (!cur || v[0] > cur[1]) {
      if (cur) total += cur[1] - cur[0];
      cur = [v[0], v[1]];
    } else cur[1] = Math.max(cur[1], v[1]);
  }
  if (cur) total += cur[1] - cur[0];
  return Math.round((total / 12) * 10) / 10;
}

export function fmtYM(d: YM | 'present' | undefined): string {
  if (!d) return '';
  if (d === 'present') return 'Present';
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (d.m ? names[d.m - 1] + ' ' : '') + d.y;
}
