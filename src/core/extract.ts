// Pulls structured facts out of job titles and descriptions: salary, years, degree, visa, level, family.
import { kb } from './kb.ts';
import { plainDashes, normKey } from './text.ts';
import type { Family, JobType, Period, RawSalary, Salary, Seniority } from './types.ts';
import { DEGREE } from './types.ts';

// ---------- salary ----------

const CUR_SYMBOL: [RegExp, string][] = [
  [/₹|\brs\.?(?=\s?\d)|\binr\b|\brupees?\b|\blpa\b|\blakhs?\b|\blacs?\b|\bcrores?\b/i, 'INR'],
  [/£|\bgbp\b/i, 'GBP'],
  [/€|\beur\b|\beuros?\b/i, 'EUR'],
  [/\bc\$|\bcad\b/i, 'CAD'],
  [/\ba\$|\baud\b/i, 'AUD'],
  [/\bs\$|\bsgd\b/i, 'SGD'],
  [/\baed\b|\bdirhams?\b/i, 'AED'],
  [/\bchf\b/i, 'CHF'],
  [/\bjpy\b|¥/i, 'JPY'],
  [/\bpln\b|\bzł/i, 'PLN'],
  [/\bsek\b/i, 'SEK'],
  [/\bbrl\b|r\$/i, 'BRL'],
  [/\bmxn\b/i, 'MXN'],
  [/\$|\busd\b|\bdollars?\b/i, 'USD'],
];

const BOUNDS: Record<string, [number, number]> = {
  USD: [12000, 1500000], CAD: [15000, 1500000], AUD: [15000, 1500000], SGD: [15000, 1500000],
  GBP: [9000, 1000000], EUR: [9000, 1000000], CHF: [20000, 1500000], INR: [100000, 100000000],
  AED: [30000, 5000000], JPY: [1500000, 150000000], PLN: [20000, 2000000], SEK: [100000, 10000000],
  BRL: [15000, 3000000], MXN: [60000, 10000000],
};

const PER_YEAR: Record<Period, number> = { year: 1, month: 12, week: 52, day: 260, hour: 2080 };

function toPeriod(s: string | undefined): Period | undefined {
  if (!s) return undefined;
  const v = s.toLowerCase();
  if (/hour|hr\b|hourly|\/h\b/.test(v)) return 'hour';
  if (/day|daily/.test(v)) return 'day';
  if (/week/.test(v)) return 'week';
  if (/month|mo\b|monthly|pm\b|p\.m\b/.test(v)) return 'month';
  if (/year|annum|annual|yr|pa\b|p\.a|lpa|ctc/.test(v)) return 'year';
  return undefined;
}

function finish(min: number | undefined, max: number | undefined, cur: string, per: Period, text?: string): Salary | undefined {
  if (!min && !max) return undefined;
  if (min && max && min > max) [min, max] = [max, min];
  const k = PER_YEAR[per];
  const amin = min ? Math.round(min * k) : undefined;
  const amax = max ? Math.round(max * k) : undefined;
  const b = BOUNDS[cur];
  const probe = amax || amin || 0;
  if (b && (probe < b[0] || probe > b[1])) return undefined;
  if (amin && amax && amax > amin * 4) return undefined;
  return { min, max, cur, per, amin, amax, text: text ? text.trim().slice(0, 80) : undefined };
}

export function salaryFromRaw(r: RawSalary | undefined): Salary | undefined {
  if (!r) return undefined;
  if ((r.min || r.max) && r.currency) {
    const per = toPeriod(r.period) || ((r.max || r.min || 0) < 500 ? 'hour' : (r.max || r.min || 0) < 20000 && r.currency !== 'INR' ? 'month' : 'year');
    return finish(r.min || undefined, r.max || undefined, r.currency.toUpperCase().slice(0, 3), per, r.text);
  }
  if (r.text) return parseSalary(r.text);
  return undefined;
}

function num(s: string, unit: string | undefined): number {
  const v = /^\d{1,3}(\.\d{3})+$/.test(s) ? parseFloat(s.replace(/\./g, '')) : parseFloat(s.replace(/,/g, ''));
  const u = (unit || '').toLowerCase();
  if (/^k$/.test(u)) return v * 1000;
  if (/^(m|mn|million)$/.test(u)) return v * 1000000;
  if (/^(l|lakh|lakhs|lac|lacs|lpa)$/.test(u)) return v * 100000;
  if (/^(cr|crore|crores)$/.test(u)) return v * 10000000;
  return v;
}

const AMT = String.raw`(\d{1,3}(?:[,.]\d{2,3})+|\d+(?:\.\d+)?)\s*(k|m|mn|million|l|lakhs?|lacs?|lpa|cr|crores?)?\b`;
const RANGE = new RegExp(AMT + String.raw`\s*(?:-|to|and)\s*(?:[^\d\s]{0,4}\s*)?` + AMT, 'i');
const SINGLE = new RegExp(AMT, 'i');

/** Reads salary text like "$120,000 - $150,000", "₹12-18 LPA", "£45k–£55k", "$50/hr", "INR 6,00,000 per annum". */
export function parseSalary(text: string | undefined): Salary | undefined {
  if (!text) return undefined;
  const t = plainDashes(text);
  let cur = '';
  for (const [re, c] of CUR_SYMBOL) {
    if (re.test(t)) {
      cur = c;
      break;
    }
  }
  if (!cur) return undefined;
  const m = t.match(RANGE);
  let min: number | undefined;
  let max: number | undefined;
  let tail = '';
  if (m) {
    const u2 = m[4] || m[2];
    const u1 = m[2] || (m[4] && /^(k|l|lakhs?|lacs?|lpa|cr|crores?)$/i.test(m[4]) ? m[4] : undefined);
    min = num(m[1], u1);
    max = num(m[3], u2);
    tail = t.slice((m.index || 0) + m[0].length, (m.index || 0) + m[0].length + 30);
  } else {
    const s = t.match(SINGLE);
    if (!s) return undefined;
    min = num(s[1], s[2]);
    tail = t.slice((s.index || 0) + s[0].length, (s.index || 0) + s[0].length + 30);
  }
  let per = toPeriod(tail) || toPeriod(t);
  if (!per) {
    const v = max || min || 0;
    per = cur === 'INR' ? (v < 200000 ? 'month' : 'year') : v < 300 ? 'hour' : v < 15000 ? 'month' : 'year';
  }
  if (/lpa|lakhs?|lacs?|crore|\bctc\b/i.test(t)) per = 'year';
  return finish(min, max, cur, per, text);
}

const SAL_LINE = /(salary|compensation|pay range|pay band|base pay|ctc|package|stipend|remuneration|\bpay\b|per annum|lpa|\/hr|per hour|annual base|base salary|OTE|wage)/i;

/** Finds the most likely salary statement inside a job description. */
export function salaryFromText(desc: string): Salary | undefined {
  const lines = desc.split('\n');
  for (const l of lines) {
    if (l.length > 400) continue;
    if (SAL_LINE.test(l) && /\d/.test(l)) {
      const s = parseSalary(l);
      if (s) return s;
    }
  }
  return undefined;
}

// ---------- years of experience ----------

const WORDNUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15 };

/** Minimum years of experience a job asks for, when it says so. */
export function yearsRequired(text: string): number | undefined {
  const t = plainDashes(text).replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)\b/gi, (w) => String(WORDNUM[w.toLowerCase()]));
  const found: number[] = [];
  const pats = [
    /(\d{1,2})\s*\+?\s*(?:-|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/gi,
    /(?:minimum|min\.?|at least|over|more than|minimum of)\s*(?:of\s*)?(\d{1,2})\s*\+?\s*(?:years?|yrs?)/gi,
    /(\d{1,2})\s*\+\s*(?:years?|yrs?)/gi,
    /(\d{1,2})\s*(?:years?|yrs?)(?:'|’)?\s*(?:of\s+)?(?:[\w/&+.-]+\s+){0,5}?(?:experience|exp\b|background|track record)/gi,
    /experience\s*(?:of|:)?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/gi,
  ];
  for (const re of pats) {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(t))) {
      const ctx = t.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).toLowerCase();
      if (/\b(old|age|aged|warranty|anniversary|founded|in business|history|since|guarantee|ago)\b/.test(ctx)) continue;
      const v = parseInt(m[1], 10);
      if (v >= 0 && v <= 25) found.push(v);
    }
  }
  if (!found.length) return undefined;
  return Math.min(...found);
}

// ---------- degree ----------

const DEG_PATTERNS: [number, RegExp][] = [
  [DEGREE.doctorate, /\b(ph\.?\s?d|doctorate|doctoral degree|d\.?phil)\b/i],
  [DEGREE.master, /\b(master'?s|masters|m\.\s?s\.?(?=\s+(?:in|degree))|ms\s+(?:in|degree)|m\.?sc\b|mba\b|m\.?\s?tech\b|m\.e\.|mca\b|pgdm\b|post[- ]?graduate degree|post[- ]?graduation|advanced degree|graduate degree)\b/i],
  [DEGREE.bachelor, /\b(bachelor'?s|bachelors|b\.\s?s\.?(?=\s+(?:in|degree))|bs\s+(?:in|degree)|ba\s+(?:in|degree)|b\.\s?a\.?(?=\s+in)|b\.?sc\b|b\.?\s?tech\b|b\.e\.|bca\b|bba\b|b\.?com\b|undergraduate degree|university degree|college degree|4[- ]year degree|four[- ]year degree|degree in\b|graduate in\b|any graduate|graduation)\b/i],
  [DEGREE.diploma, /\b(associate'?s? degree|diploma)\b/i],
  [DEGREE.school, /\b(high school|hsc\b|12th|10\+2|secondary school|ged\b)\b/i],
];

/** The lowest degree level a job mentions in its requirements (0 none .. 5 doctorate), plus "or equivalent" softness. */
export function degreeRequired(text: string): { level?: number; soft: boolean } {
  const levels: number[] = [];
  for (const [lvl, re] of DEG_PATTERNS) if (re.test(text)) levels.push(lvl);
  if (!levels.length) return { soft: false };
  const soft = /or equivalent|equivalent (practical |work )?experience|or relevant experience|or related experience|degree preferred|preferred:? degree/i.test(text);
  return { level: Math.min(...levels), soft };
}

/** Degree level of a single CV education line. */
export function degreeLevelOf(text: string): number | undefined {
  for (const [lvl, re] of DEG_PATTERNS) if (re.test(text)) return lvl;
  if (/\b(b\.?e\b|be\s+\(|bachelor|b\.a\b|b\.s\b|bs\b|ba\b)/i.test(text)) return DEGREE.bachelor;
  if (/\b(m\.?s\b|ms\b|m\.a\b|ma\b)/i.test(text) && /\b(univ|institute|college|school)/i.test(text)) return DEGREE.master;
  return undefined;
}

// ---------- visa ----------

const VISA_NO = /\b(no (visa )?sponsorship|not (be )?(able|eligible) to (provide )?(visa )?sponsor|unable to (provide )?(visa )?sponsor|cannot (provide )?(visa )?sponsor|can ?not sponsor|without (the need for )?(current or future )?(visa )?sponsorship|sponsorship (is )?not (available|offered|provided)|does not (offer|provide) (visa )?sponsorship|will not (provide )?(visa )?sponsor|do not (offer|provide) (visa )?sponsorship|not sponsor)/i;
const VISA_YES = /\b(visa sponsorship (is )?(available|provided|offered)|(we|will|can|do) (also )?(offer |provide )?(visa )?sponsor(ship)?\b(?! not)|sponsorship (is )?available|h-?1b sponsorship|offer(s)? (visa )?sponsorship|visa support|relocation and visa|work permit (support|assistance)|blue card)/i;

export function visaInfo(text: string): 'yes' | 'no' | undefined {
  if (VISA_NO.test(text)) return 'no';
  if (VISA_YES.test(text)) return 'yes';
  return undefined;
}

// ---------- employment type ----------

export function jobType(hint: string | undefined, title: string, text = ''): JobType {
  const h = (hint || '').toLowerCase();
  const t = title.toLowerCase();
  if (/intern|co-?op|apprentice|trainee|working student/.test(t) || /intern/.test(h)) return 'internship';
  if (/part[- ]?time/.test(h) || /part[- ]?time/.test(t)) return 'part-time';
  if (/contract|freelance|consultant \(contract\)|fixed[- ]term/.test(h) || /\b(contract|contractor|freelance)\b/.test(t)) return 'contract';
  if (/temp|seasonal/.test(h) || /\b(temporary|seasonal)\b/.test(t)) return 'temporary';
  if (/full[- ]?time|permanent|regular/.test(h)) return 'full-time';
  if (/\bpart[- ]time\b/i.test(text.slice(0, 600))) return 'part-time';
  return h || text ? 'full-time' : '';
}

// ---------- titles: normalize, level, family, similarity ----------

export interface TitleInfo {
  norm: string;
  core: string[];
  seniority?: Seniority;
  family: Family;
  role?: string;
}

const LEVEL_TOKEN = /^(i{1,3}|iv|v|[1-5]|l[1-9]|e[1-9]|p[1-9]|ic[1-9]|m[1-9]|t[1-9])$/i;

// Titles repeat across thousands of jobs, and matching asks about the same few CV titles each time.
const infoCache = new Map<string, TitleInfo>();
const synCache = new Map<string, Set<string>>();

/** What a job title says: its core words, level, field and role. Remembered per title; callers only read it. */
export function titleInfo(title: string): TitleInfo {
  let hit = infoCache.get(title);
  if (!hit) {
    if (infoCache.size > 40000) {
      infoCache.clear();
      synCache.clear();
    }
    hit = readTitle(title);
    infoCache.set(title, hit);
  }
  return hit;
}

function readTitle(title: string): TitleInfo {
  const K = kb();
  const base = normKey(title.replace(/\([^)]*\)/g, ' ').replace(/\s[-,|/:]\s.*$/, (m) => (m.length > 30 ? '' : m)));
  const raw = base.split(' ').filter(Boolean);
  const words: string[] = [];
  for (const w of raw) {
    const ex = K.abbrev.get(w);
    if (ex) words.push(...ex.split(' '));
    else words.push(w);
  }
  const norm = words.join(' ');
  let seniority: Seniority | undefined;
  const lvl = (s: Seniority) => {
    const order: Seniority[] = ['intern', 'entry', 'mid', 'senior', 'lead', 'manager', 'director', 'exec'];
    if (!seniority || order.indexOf(s) > order.indexOf(seniority)) seniority = s;
  };
  for (let i = 0; i < words.length; i++) {
    const two = words[i] + ' ' + (words[i + 1] || '');
    const s2 = K.seniority.get(two);
    if (s2) {
      lvl(s2);
      i++;
      continue;
    }
    const s1 = K.seniority.get(words[i]);
    if (!s1) continue;
    if (words[i] === 'associate' && i > 0 && words[i - 1] !== 'senior') continue;
    if (/^(i|1|2|3|4|ii|iii|iv)$/.test(words[i]) && i === 0) continue;
    if (words[i] === 'lead' && /^(generation|gen|qualification|nurturing|management|routing|scoring)$/.test(words[i + 1] || '')) continue;
    lvl(s1);
  }
  if (/\bhead of\b/.test(norm)) lvl('director');
  if (/\bvice president\b|\bchief\b/.test(norm)) lvl('exec');
  if (/^(managing )?partner\b/.test(norm) || /\b(equity|managing|senior) partner$/.test(norm)) lvl('exec');
  // Managers of people, not "account manager" or "product manager" style individual roles.
  if (/\bmanager\b/.test(norm) && !/\b(account|product|project|program|programme|community|social media|content|marketing|relationship|case|property|office|success|territory|brand|campaign|category|key account|sales)\b.*\bmanager\b/.test(norm)) lvl('manager');
  let family: Family = 'other';
  for (const f of K.families) {
    const n = f.tokens.length;
    for (let i = 0; i + n <= words.length; i++) {
      let ok = true;
      for (let k = 0; k < n; k++) if (words[i + k] !== f.tokens[k] && words[i + k] !== f.tokens[k] + 's') ok = false;
      if (ok) {
        family = f.family;
        break;
      }
    }
    if (family !== 'other') break;
  }
  if (family === 'other' && /\bengineer(ing)?\b/.test(norm)) family = 'eng';
  if (family === 'other' && /\banalyst\b/.test(norm)) family = 'data';
  if (family === 'other' && /\bmanager\b/.test(norm)) family = 'ops';
  const role = words.slice().reverse().find((w) => K.roles.has(w));
  const SENIOR_WORDS = new Set(Array.from(K.seniority.keys()).flatMap((k) => k.split(' ')).filter((w) => w !== 'lead' && w !== 'head'));
  const core = words.filter((w) => !SENIOR_WORDS.has(w) && !LEVEL_TOKEN.test(w) && !/^(of|and|the|for|in|to|a|an|at|with|remote|hybrid|onsite|new|grad|graduate)$/.test(w));
  return { norm, core, seniority, family, role };
}

const SYN: Record<string, string> = {
  developer: 'engineer', programmer: 'engineer', engineers: 'engineer', developers: 'engineer',
  specialist: 'specialist', executive: 'specialist', officer: 'specialist', associate: 'specialist',
  consultant: 'consultant', advisor: 'consultant', adviser: 'consultant',
  representative: 'representative', rep: 'representative',
  frontend: 'frontend', 'front': 'frontend', backend: 'backend', 'back': 'backend',
  analytics: 'analyst', analysis: 'analyst', analyst: 'analyst',
  mgr: 'manager', management: 'manager', lead: 'lead', head: 'lead',
};

function synset(words: string[]): Set<string> {
  return new Set(words.map((w) => SYN[w] || w.replace(/s$/, '')));
}

/** 0..1 similarity between two job titles, for matching a CV's titles against a job. */
export function titleSimilarity(a: string, b: string): number {
  const A = titleInfo(a);
  const B = titleInfo(b);
  if (!A.core.length || !B.core.length) return 0;
  const sa = synCache.get(a) || synCache.set(a, synset(A.core)).get(a)!;
  const sb = synCache.get(b) || synCache.set(b, synset(B.core)).get(b)!;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  const jac = inter / (sa.size + sb.size - inter);
  const fam = A.family !== 'other' && A.family === B.family ? 1 : 0;
  const role = A.role && B.role && (SYN[A.role] || A.role) === (SYN[B.role] || B.role) ? 1 : 0;
  return Math.min(1, 0.45 * fam + 0.4 * jac + 0.15 * role + (jac === 1 ? 0.15 : 0));
}

export function seniorityFromYears(y: number | undefined): Seniority | undefined {
  if (y === undefined) return undefined;
  if (y < 1) return 'entry';
  if (y < 3) return 'entry';
  if (y < 5) return 'mid';
  if (y < 8) return 'senior';
  return 'lead';
}
