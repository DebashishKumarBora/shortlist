// The truth check: every number, years claim, skill, certificate, degree, school, employer, title, award and claim of
// leading people in an output must trace to your facts. It runs on tailored CVs, cover letters, emails, your own edits
// and any AI wording, before anything can be downloaded.
//
// How it reads a claim, briefly:
// - Numbers carry their meaning: 40% is not 40 campaigns, 15 lakh is 15,00,000 and 1.5 million but not 15 crore, a
//   monthly budget is not a weekly one, a cut is not a rise, and 220 associates are not 220 engineers. A number must
//   come from a line of your facts about the same thing ("+91" in your phone is not "91% open rate"), and numbers in
//   one statement come from one role or project: coverage from one job and services from another do not merge.
// - Understating is fine and rounding stays close: "1,000+" may stand for 1,200, "about 2,000" for 1,800.
// - Years come from your role dates or what you state yourself, never from any other number. Years of a skill
//   ("3 years of PostgreSQL", "Kubernetes (4 years)", "5 years of ICU experience") count only the roles that show it.
// - Skills match by identity: Java is not JavaScript, Looker is not Looker Studio, ACLS is not BLS.
// - Titles keep their level: Junior Analyst is not Analyst, an internship is not a Data Scientist job, and a title at
//   an employer is the title you held there. Employers, schools, degrees, the years you joined and graduated,
//   certificates, awards and leading people all trace to your facts.
// - The job's title and the employer's name may appear where they name the job or the employer ("the Data Analyst
//   role at Acme", "Acme's mission", "Dear Acme team,"), never as proof of a skill, a number or a title you hold.
import { findSkills, kb, type SkillHit } from '../core/kb.ts';
import { normKey } from '../core/text.ts';
import { hash53 } from '../core/hash.ts';
import { totalYears } from '../ats/dates.ts';
import { ACTION_VERBS } from '../ats/lexicon.ts';
import { skillIdsOf, skillYears, statedSkillYears, statedYears, yearsOf, type Facts } from './facts.ts';
import { cleanTitle, identityOf, isGenericSkill, onlyJunior, ROLE_NOUNS } from './tailor.ts';
import type { Block } from './render.ts';

export type ClaimKind = 'number' | 'skill' | 'cert' | 'degree' | 'school' | 'employer' | 'title' | 'lead' | 'name' | 'years' | 'contact' | 'award';

export interface Issue {
  block: number;
  text: string;
  claim: string;
  kind: ClaimKind;
  /** blocked: not in your facts. check: a new name we cannot verify. */
  level: 'blocked' | 'check';
  fix: string;
}

export interface TruthReport {
  ok: boolean;
  claims: number;
  issues: Issue[];
}

export interface TruthContext {
  /** The job's title: allowed where it names the job ("the Data Analyst role"), never as proof of anything you did. */
  jobTitle?: string;
  /** The employer's name: allowed in greetings and where it names the employer ("the role at Acme", "help Acme"). */
  company?: string;
  /** Kept for callers; the headline is always checked as a claim about you. */
  allowJobTitle?: boolean;
}

type Add = (kind: ClaimKind, claim: string, level: Issue['level'], fix: string) => void;

// ---------- small helpers ----------

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const blank = (s: string) => s.replace(/[^\n]/g, ' ');
const round1 = (x: number) => Math.round(x * 10) / 10;

const STOP = new Set(('the and for with from into onto over under per via across through that this these those was were are has have had ' +
  'our your their his her its them they then than also more most less each every all any some such very using used use new other ' +
  'within while about after before during which who whom whose what when where why how not but can will would should could may might ' +
  'must out own same both few many much year years yrs month months percent cent times time day days week weeks one two three four five ' +
  'six seven eight nine ten twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion lakh lakhs crore crores ' +
  'dozen decade over more than nearly almost around about approximately least plus lead monthly weekly daily nightly yearly annual annually ' +
  'quarterly hourly fortnightly quarter quarters shift shifts').split(/\s+/));

function stem(w: string): string {
  const x = w.toLowerCase();
  return x.length > 4 ? x.replace(/(?:ing|ed|es|s|ly)$/, '') : x;
}

/** Nouns compare by their singular: employees and employee, companies and company. */
function nounStem(w: string): string {
  const x = w.toLowerCase();
  if (x.length > 4 && x.endsWith('ies')) return x.slice(0, -3) + 'y';
  if (x.length > 3 && x.endsWith('s') && !/(?:ss|us|is)$/.test(x)) return x.slice(0, -1);
  return x;
}

/** Content words of a piece of text, lightly stemmed, for "is this number about the same thing?". */
function wordsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().match(/[a-z][a-z0-9+#]*/g) || []) {
    if (w.length < 3 || STOP.has(w)) continue;
    out.add(stem(w));
  }
  return out;
}

function overlaps(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) if (b.has(x)) return true;
  return false;
}

interface Span {
  text: string;
  start: number;
  end: number;
}

/** Sentences and clauses: numbers are read in the clause they sit in. */
function clauses(text: string): Span[] {
  const out: Span[] = [];
  const re = /[^.!?;\n]+(?:\.(?=\d)[^.!?;\n]*)*[.!?;]?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) if (m[0].trim()) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

/** A clause cut at commas and joining words: the part of a sentence a number belongs to. */
function segmentsOf(text: string): Span[] {
  const out: Span[] = [];
  const re = /,\s+|;\s*|\s+(?:and|while|whilst|but|as well as|where|which|whereas)\s+|\s+[–—-]\s+/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), start: last, end: m.index });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), start: last, end: text.length });
  return out;
}

/** Segments joined back into statements: a new statement starts with a verb or a person ("and cleaned data for 3 clients"). */
function statementsOf(text: string): Span[] {
  const out: Span[] = [];
  for (const s of segmentsOf(text)) {
    const first = (s.text.trim().split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z]/g, '');
    const fresh = !out.length || ACTION_VERBS.has(first) || /^[a-z]{3,}ed$/.test(first) || /^(?:i|we|she|he|they)$/.test(first);
    if (fresh) out.push({ ...s });
    else {
      const p = out[out.length - 1];
      p.end = s.end;
      p.text = text.slice(p.start, p.end);
    }
  }
  return out;
}

/** "Tableau's" reads as Tableau: the possessive hides no skill. */
const depossess = (t: string) => t.replace(/(\w)'s\b/g, '$1  ');

// ---------- numbers ----------

type NumKind = 'pct' | 'money' | 'mult' | 'count' | 'year';

interface Num {
  v: number;
  kind: NumKind;
  cur?: string;
  /** Written with a scale word or letter (15 lakh, 2M, 50K). */
  scaled?: boolean;
  start: number;
  end: number;
  raw: string;
  /** A doubling word ("doubled", "in half") rather than digits. */
  verb?: string;
  /** "1,000+", "over 40": at least. "about 2,000": within a tenth. */
  qual?: 'min' | 'approx';
}

const SCALE: Record<string, number> = {
  k: 1e3, thousand: 1e3, thousands: 1e3, m: 1e6, mn: 1e6, million: 1e6, millions: 1e6, b: 1e9, bn: 1e9, billion: 1e9, billions: 1e9,
  l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7,
};
const CUR: Record<string, string> = { '₹': 'INR', rs: 'INR', 'rs.': 'INR', inr: 'INR', $: 'USD', usd: 'USD', 'us$': 'USD', '£': 'GBP', gbp: 'GBP', '€': 'EUR', eur: 'EUR', aed: 'AED', sgd: 'SGD', cad: 'CAD', aud: 'AUD' };
// Scale words in any case: "15 Lakhs", "1.2 Crore", "2 Million".
const UNIT_RE = '%|percent\\b|per cent\\b|pct\\b|x\\b|X\\b|times\\b|k\\b|K\\b|M\\b|Mn\\b|mn\\b|MN\\b|B\\b|bn\\b|Bn\\b|BN\\b|L\\b|[Ll]akhs?\\b|LAKHS?\\b|[Ll]acs?\\b|LACS?\\b|Cr\\b|cr\\b|CR\\b|[Cc]rores?\\b|CRORES?\\b|[Mm]illions?\\b|MILLIONS?\\b|[Bb]illions?\\b|BILLIONS?\\b|[Tt]housands?\\b|THOUSANDS?\\b';
const NUM_RE = new RegExp('(?<![\\w.])(?:(₹|\\$|£|€|Rs\\.?|INR|USD|US\\$|GBP|EUR|AED|SGD|CAD|AUD)\\s?)?(\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)(?:\\s?(' + UNIT_RE + '))?(?:\\s?(INR|USD|GBP|EUR|AED|SGD|CAD|AUD)\\b)?(\\+)?', 'g');
const MIN_BEFORE = /\b(?:over|more than|at least|upwards of|in excess of|north of|above|beyond|exceeding)\s+$/i;
const APPROX_BEFORE = /(?:\b(?:about|around|approximately|approx\.?|nearly|almost|roughly|close to|some|circa)|~)\s*$/i;

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BIG: Record<string, number> = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, million: 1e6, crore: 1e7, crores: 1e7, billion: 1e9 };
const MULT_VERBS: [RegExp, number, string][] = [
  [/\b(?:doubl(?:ed|ing|e))\b/i, 2, 'doubl'],
  [/\b(?:tripl(?:ed|ing|e))\b/i, 3, 'tripl'],
  [/\b(?:quadrupl(?:ed|ing|e))\b/i, 4, 'quadrupl'],
  [/\b(?:halv(?:ed|ing|e))\b|\b(?:in|by)\s+half\b/i, 0.5, 'halv'],
];

/** Numbers written in words: "twenty-eight", "a dozen", "two hundred", "a decade", "six-plus". */
function wordNumbers(text: string): { v: number; start: number; end: number; decade: boolean }[] {
  const toks: { w: string; start: number; end: number }[] = [];
  const re = /[A-Za-z]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) toks.push({ w: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length });
  const isNum = (w: string) => w in UNITS || w in TENS || w in BIG || w === 'dozen' || w === 'decade';
  const out: { v: number; start: number; end: number; decade: boolean }[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const lead = (t.w === 'a' || t.w === 'an' || t.w === 'half') && toks[i + 1] && (isNum(toks[i + 1].w) || (toks[i + 1].w === 'a' && toks[i + 2] && /^(dozen|decade)$/.test(toks[i + 2].w)));
    if (!isNum(t.w) && !lead) continue;
    let j = i;
    let total = 0;
    let cur = 0;
    let half = false;
    let decade = false;
    let any = false;
    let lastEnd = t.end;
    for (; j < toks.length; j++) {
      const w = toks[j].w;
      if (j > i && !/^[\s-]+$/.test(text.slice(toks[j - 1].end, toks[j].start)) && !(w !== 'and' && /^\s+and\s+$/.test(text.slice(toks[j - 1].end, toks[j].start)))) break;
      if (w === 'a' || w === 'an') {
        if (j === i || toks[j - 1].w === 'half') continue;
        break;
      }
      if (w === 'half') {
        half = true;
        continue;
      }
      if (w === 'and') continue;
      if (w in UNITS) cur += UNITS[w];
      else if (w in TENS) cur += TENS[w];
      else if (w === 'hundred') cur = (cur || 1) * 100;
      else if (w in BIG) {
        total += (cur || 1) * BIG[w];
        cur = 0;
      } else if (w === 'dozen') cur = (cur || 1) * 12;
      else if (w === 'decade') {
        cur = (cur || 1) * 10;
        decade = true;
      } else break;
      any = true;
      lastEnd = toks[j].end;
    }
    if (!any) continue;
    let v = total + cur;
    if (half) v *= 0.5;
    const start = t.start;
    const end = lastEnd;
    const words = text.slice(start, end).toLowerCase();
    // "one of", "one-on-one", "two-step": not amounts. "six-plus years" is one.
    const after = text.slice(end, end + 12);
    if (/^-[a-z]/i.test(after) && !/^-(?:year|month|week|day|fold|times|plus)/i.test(after)) {
      i = j - 1;
      continue;
    }
    if ((words === 'one' || words === 'a' || words === 'an') && !/^\s*-?\s*(?:\+|plus)?\s*(?:years?|months?|percent|per cent|%)/i.test(after)) {
      i = j - 1;
      continue;
    }
    out.push({ v, start, end, decade });
    i = j - 1;
  }
  return out;
}

function qualify(text: string, n: Num, plus: boolean): void {
  const before = text.slice(Math.max(0, n.start - 24), n.start);
  const after = text.slice(n.end, n.end + 12);
  if (plus || /^\s*-?\s*plus\b/i.test(after) || /^\s*or more\b/i.test(after) || MIN_BEFORE.test(before)) n.qual = 'min';
  else if (APPROX_BEFORE.test(before)) n.qual = 'approx';
}

/** Every number in a text, with its meaning. Ranges share their unit: "from 40 to 75 percent". */
function numbersIn(text: string): Num[] {
  const out: Num[] = [];
  NUM_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUM_RE.exec(text))) {
    const curRaw = (m[1] || m[4] || '').toLowerCase();
    const unit = (m[3] || '').toLowerCase().trim();
    let v = Number(m[2].replace(/,/g, ''));
    if (!Number.isFinite(v)) continue;
    let kind: NumKind = 'count';
    let scaled = false;
    if (unit === '%' || unit === 'percent' || unit === 'per cent' || unit === 'pct') kind = 'pct';
    else if (unit === 'x' || unit === 'times') kind = 'mult';
    else if (unit && SCALE[unit] !== undefined) {
      v *= SCALE[unit];
      scaled = true;
    }
    const cur = curRaw ? CUR[curRaw] || CUR[curRaw.replace(/\.$/, '')] : undefined;
    if (cur) kind = kind === 'count' ? 'money' : kind;
    if (kind === 'count' && !scaled && !cur && /^(?:19[5-9]\d|20\d\d)$/.test(m[2])) kind = 'year';
    const n: Num = { v, kind, cur, scaled, start: m.index, end: m.index + m[0].length, raw: m[0].trim() };
    qualify(text, n, !!m[5]);
    out.push(n);
  }
  for (const w of wordNumbers(text)) {
    if (out.some((n) => w.start < n.end && n.start < w.end)) continue;
    const after = text.slice(w.end, w.end + 16).toLowerCase();
    let kind: NumKind = 'count';
    if (/^\s*(?:%|percent|per cent)/.test(after)) kind = 'pct';
    else if (/^\s*times\b/.test(after)) kind = 'mult';
    const n: Num = { v: w.v, kind, start: w.start, end: w.end, raw: text.slice(w.start, w.end) };
    qualify(text, n, false);
    out.push(n);
  }
  // Durations in words: "a year of experience", "a couple of years", "several years".
  const VAGUE = /\b(a|an|one|a couple of|a few|several|many)\s+(?=(?:years?|months?)\b)/gi;
  let vq: RegExpExecArray | null;
  while ((vq = VAGUE.exec(text))) {
    const before = text.slice(Math.max(0, vq.index - 12), vq.index);
    if (/\b(?:once|twice|thrice|times|per|every)\s*$/i.test(before) || /^\s*(?:years?|months?)\s+ago\b/i.test(text.slice(vq.index + vq[0].length))) continue;
    if (out.some((n) => vq!.index < n.end && n.start < vq!.index + vq![0].length)) continue;
    const w = vq[1].toLowerCase();
    const v = w === 'a couple of' ? 2 : w === 'a few' ? 2 : w === 'several' ? 3 : w === 'many' ? 5 : 1;
    out.push({ v, kind: 'count', start: vq.index, end: vq.index + vq[1].length, raw: vq[1] });
  }
  for (const [re, v, verb] of MULT_VERBS) {
    const g = new RegExp(re.source, 'gi');
    let x: RegExpExecArray | null;
    while ((x = g.exec(text))) out.push({ v, kind: 'mult', start: x.index, end: x.index + x[0].length, raw: x[0], verb });
  }
  out.sort((a, b) => a.start - b.start);
  // "₹15-20 lakh", "from 40 to 75 percent", "40-75%": the first number takes the unit of the second.
  for (let i = 0; i + 1 < out.length; i++) {
    const a = out[i];
    const b = out[i + 1];
    if (a.verb || b.verb) continue;
    const between = text.slice(a.end, b.start);
    if (!/^\s*(?:-|–|to|and|or)\s*(?:₹|\$|£|€|Rs\.?|INR)?\s*$/i.test(between)) continue;
    if (a.kind === 'count' && !a.scaled && (b.kind === 'pct' || b.kind === 'mult')) a.kind = b.kind;
    if (!a.scaled && b.scaled) {
      const unit = b.raw.match(/(k|K|M|Mn|mn|MN|B|bn|Bn|BN|L|lakhs?|Lakhs?|lacs?|Lacs?|Cr|cr|CR|crores?|Crores?|millions?|Millions?|billions?|Billions?|thousands?|Thousands?)\+?$/);
      if (unit && SCALE[unit[1].toLowerCase()]) {
        a.v *= SCALE[unit[1].toLowerCase()];
        a.scaled = true;
      }
    }
    if ((b.kind === 'money' || a.kind === 'money') && (a.kind === 'count' || a.kind === 'money')) {
      a.cur = a.cur || b.cur;
      if (a.cur) a.kind = 'money';
    }
  }
  return out;
}

function sameValue(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 0.001);
}

// ---------- what a number is about ----------

interface NumCtx {
  /** Content words around it, without skill names: "Google Ads" proves nothing about revenue. */
  words: Set<string>;
  /** Rates: per day, monthly, a shift, in a quarter. */
  per: Set<string>;
  dir?: 'up' | 'down';
  /** What is counted: "220 associates", "8 services". */
  noun?: string;
  /** A change ("by 18%") or a level ("to 75%"). */
  rel?: 'delta' | 'level';
}

const PER_UNIT: Record<string, string> = { second: 's', sec: 's', minute: 'min', min: 'min', hour: 'h', hr: 'h', day: 'd', night: 'd', week: 'w', fortnight: 'f', month: 'm', quarter: 'q', year: 'y', yr: 'y', annum: 'y', shift: 'shift' };
const PER_ADJ: Record<string, string> = { hourly: 'h', daily: 'd', nightly: 'd', weekly: 'w', fortnightly: 'f', monthly: 'm', quarterly: 'q', yearly: 'y', annual: 'y', annually: 'y', annualised: 'y', annualized: 'y' };

interface Mark {
  at: number;
  unit: string;
  /** "per day", "a month", "in FY 2020-21" belong to the number before them; "monthly", "annual" to the nearest. */
  after: boolean;
}

function periodMarks(s: string): Mark[] {
  const out: Mark[] = [];
  for (const m of s.matchAll(/\b(?:per|a|an|each|every)\s+(second|sec|minute|min|hour|hr|day|night|week|fortnight|month|quarter|year|yr|annum|shift)s?\b(?!\s+(?:of|ago|later|earlier|after|before|long|old)\b)|\/\s*(second|sec|minute|min|hour|hr|day|week|fortnight|month|quarter|year|yr|shift)\b/gi)) out.push({ at: m.index || 0, unit: PER_UNIT[(m[1] || m[2]).toLowerCase()], after: true });
  for (const m of s.matchAll(/\b(hourly|daily|nightly|weekly|fortnightly|monthly|quarterly|yearly|annual|annually|annuali[sz]ed)\b/gi)) out.push({ at: m.index || 0, unit: PER_ADJ[m[1].toLowerCase()], after: false });
  for (const m of s.matchAll(/\bper annum\b|\bp\.\s?a\.|\bFY\b|\bARR\b/g)) out.push({ at: m.index || 0, unit: 'y', after: true });
  for (const m of s.matchAll(/\bMRR\b/g)) out.push({ at: m.index || 0, unit: 'm', after: true });
  for (const m of s.matchAll(/\bin\s+(?:my|the|a|one|his|her|their|our)\s+(?:(?:very\s+)?(?:first|second|third|fourth|final|last|single)\s+)?(day|week|month|quarter|year)\b/gi)) out.push({ at: m.index || 0, unit: PER_UNIT[m[1].toLowerCase()], after: true });
  return out;
}

/** The rates that belong to one number of a stretch of text. */
function periodsFor(s: string, at: number): Set<string> {
  const nums = numbersIn(s).filter((x) => !x.verb && x.kind !== 'year');
  const out = new Set<string>();
  for (const k of periodMarks(s)) {
    let best: Num | undefined;
    let dist = Infinity;
    for (const x of nums) {
      const d = x.end <= k.at ? k.at - x.end : x.start >= k.at ? x.start - k.at : 0;
      // After-marks prefer the number before them.
      const score = k.after && x.start >= k.at ? d + 1e6 : d;
      if (score < dist) {
        dist = score;
        best = x;
      }
    }
    if (!best || (best.start <= at && at < best.end) || nums.length <= 1) out.add(k.unit);
  }
  return out;
}

const UP = /\b(?:increas\w*|grew|grow|grows|grown|growing|rais(?:e|ed|es|ing)|boost\w*|lift\w*|doubl\w*|tripl\w*|quadrupl\w*|expand\w*|gain\w*|rose|ris(?:e|es|ing)|higher|uplift\w*|jump\w*|climb\w*|surg(?:e|ed|ing)|accelerat\w*|maximi[sz]\w*|exceed\w*|beat|beating|outperform\w*)\b/i;
const DOWN = /\b(?:reduc\w*|cut|cuts|cutting|decreas\w*|lower(?:ed|ing|s)?|drop(?:ped|ping|s)?|declin\w*|fell|fall(?:s|ing)?|shr[iu]nk\w*|shrank|slash\w*|trim(?:med|ming|s)?|minimi[sz]\w*|halv\w*|sav(?:e|ed|es|ing)|fewer|eliminat\w*|missed)\b|\b(?:brought|bring|bringing|cut)\s+down\b|\b(?:in|by)\s+half\b/i;

function directionOf(s: string): 'up' | 'down' | undefined {
  const up = UP.test(s);
  const down = DOWN.test(s);
  return up && !down ? 'up' : down && !up ? 'down' : undefined;
}

const NP_STOP = new Set(('in on for with across from to at by of per a an the using through via and or that which who while during into over ' +
  'under within than as each every this these those my our your their his her its is are was were be been being has have had will would can ' +
  'could should may might must if when where after before since until about around between among against without worth valued totalling ' +
  'totaling including plus more less such so then also both all any some most many much built made sold won led ran run got grew cut hit ' +
  'saw took gave left across every').split(/\s+/));

/** The thing a number counts: "8 new sales reps" counts reps, "a 120-component system" counts components. */
function nounAfter(text: string, n: Num): string | undefined {
  let rest = text.slice(n.end);
  const hy = rest.match(/^-(?!plus\b)([A-Za-z]{2,})/i);
  if (hy) return nounStem(hy[1]);
  rest = rest.replace(/^\s*(?:\+|-?\s*plus\b|or more\b)/i, '');
  const run = rest.match(/^\s+((?:[A-Za-z][\w'’.-]*[\s,;:!?)]*){1,5})/);
  if (!run) return undefined;
  let head: string | undefined;
  for (const raw of run[1].split(/\s+/).slice(0, 5)) {
    const w = raw.toLowerCase().replace(/[.,;:!?)'’]+$/, '');
    if (!w || NP_STOP.has(w) || w in UNITS || w in TENS || w in BIG) break;
    // "12 weekly dashboards" counts dashboards; "2M requests daily" counts requests.
    if (w in PER_ADJ) {
      if (head) break;
      continue;
    }
    if (head && w.length >= 4 && /(?:ed|ing)$/.test(w)) break;
    head = w;
    if (/[.,;:!?)]$/.test(raw)) break;
  }
  return head && head.length > 1 ? nounStem(head) : undefined;
}

// Words that count the same things: "1,000 people a month" and "1,000 monthly users".
const NOUN_GROUPS: Set<string>[] = [
  'people person user customer client visitor member subscriber reader learner student viewer listener shopper buyer borrower follower consumer individual attendee participant',
  'employee staff people person worker personnel headcount associate hire colleague fte',
  'request call query hit',
  'test session',
  'bug issue defect ticket incident',
  'account client customer deal logo',
  'lead prospect inquiry enquiry',
  'service microservice',
  'college campus university institute school',
  'row record entry',
  'office location site branch centre center',
  'squad team pod',
  'demo demonstration meeting presentation',
  'component element',
  'screen page',
  'executive exec',
  'rep representative agent seller salesperson',
].map((g) => new Set(g.split(' ')));

function sameNoun(a: string, b: string): boolean {
  return a === b || NOUN_GROUPS.some((g) => g.has(a) && g.has(b));
}

// Everyday rewordings of the same act or thing: "handled ad spend" is "managed a budget".
const CTX_SYN: Record<string, string> = {
  spend: 'budget', outlay: 'budget',
  handl: 'manag', own: 'manag', ran: 'manag', run: 'manag', oversaw: 'manag', overse: 'manag', administer: 'manag', control: 'manag',
  built: 'build', creat: 'build', develop: 'build', made: 'build', produc: 'build', design: 'build',
  reduc: 'cut', lower: 'cut', decreas: 'cut', drop: 'cut', dropp: 'cut', slash: 'cut', trim: 'cut', trimm: 'cut',
  grew: 'grow', increas: 'grow', rais: 'grow', boost: 'grow', lift: 'grow', improv: 'grow',
  sal: 'revenue', booking: 'revenue', arr: 'revenue',
  customer: 'client',
};

/** Words of a text with skill names and digits taken out, rewordings folded together. */
function plainWords(s: string): Set<string> {
  let t = s;
  for (const h of findSkills(t)) t = t.slice(0, h.start) + blank(t.slice(h.start, h.end)) + t.slice(h.end);
  return new Set(Array.from(wordsOf(t), (w) => CTX_SYN[w] || w));
}

/** "by 18%" is a change; "to 75%" and "from 40%" are levels. */
const REL_Q = '(?:(?:over|about|nearly|almost|around|roughly|more than|at least|some)\\s+)?';
const REL_DELTA = new RegExp('\\bby\\s+' + REL_Q + '$', 'i');
const REL_LEVEL = new RegExp('\\b(?:to|from|reach(?:ed|ing)?|hit(?:ting)?|at)\\s+' + REL_Q + '$', 'i');
function relOf(text: string, n: Num): 'delta' | 'level' | undefined {
  const before = text.slice(Math.max(0, n.start - 32), n.start);
  if (REL_DELTA.test(before)) return 'delta';
  if (REL_LEVEL.test(before)) return 'level';
  return undefined;
}

/** What a number is about, read in its own sentence: the part between commas and joining words around it. */
function numCtx(text: string, n: Num, clause: Span = { text, start: 0, end: text.length }): NumCtx {
  const rel = n.start - clause.start;
  const seg = segmentsOf(clause.text).find((s) => s.start <= rel && rel < s.end) || { text: clause.text, start: 0, end: clause.text.length };
  let words = plainWords(seg.text);
  if (!words.size) words = plainWords(clause.text);
  // Direction belongs to the stretch between this number and its neighbours, a rate to the number it sits by:
  // in "cut cost per lead by 18% with a ₹15 lakh monthly budget", monthly is the budget's.
  const at = rel - seg.start;
  let from = 0;
  let to = seg.text.length;
  for (const x of numbersIn(seg.text)) {
    if (x.verb) continue;
    if (x.end <= at) from = Math.max(from, x.end);
    else if (x.start > at) to = Math.min(to, x.start);
  }
  const win = seg.text.slice(from, to);
  return { words, per: periodsFor(seg.text, at), dir: directionOf(win), noun: n.verb ? undefined : nounAfter(text, n), rel: n.verb ? undefined : relOf(text, n) };
}

// ---------- titles, employers, schools, degrees, certificates, awards ----------

const ROLE_SET = new Set(ROLE_NOUNS.split('|'));
// The same role words the studio uses for titles.
const ROLE_CAP = '(?:' + ROLE_NOUNS.split('|').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('|') + '|VP|CTO|CEO|CFO|COO|CMO)s?';
const TITLE_WORD = "(?:[A-Z][\\w&./+'’-]*|of|and|&)";
// "Software Engineer II at Zephyr" is a grade; "As a Junior Analyst I built" is a person.
const ROMAN = '(?:\\s+(?:I{1,3}|IV)(?=\\s*(?:$|[,(|–-]|\\s+(?:at|in|with)\\b)))?';
// "Head of Marketing Analytics", "Director of HR": a title that names its field after "of".
const OF_TITLE = "(?:(?:Senior|Sr\\.?|Associate|Assistant|Deputy|Group|Global|Regional|Executive)\\s+)?(?:Head|Director|VP|Vice President|Chief|Manager|Lead|General Manager)\\s+of\\s+(?:[A-Z][\\w&./+'’-]*)(?:\\s+(?:[A-Z][\\w&./+'’-]*|and|&))*?(?=\\s+(?:at|@)\\b|\\s*[,.;:)]|\\s*$)";
const TITLE_PHRASE = '(' + OF_TITLE + '|(?:' + TITLE_WORD + '\\s+){0,4}' + ROLE_CAP + ROMAN + ')';
const ORG = "((?:[A-Z][\\w&.'’-]*|&)(?:\\s+(?:[A-Z][\\w&.'’-]*|&|of|and|de|la)){0,6})";
const ORG_LAZY = "((?:[A-Z][\\w&.'’-]*|&)(?:\\s+(?:[A-Z][\\w&.'’-]*|&|of|and|de|la)){0,6}?)";
const TITLE_AT = new RegExp('\\b' + TITLE_PHRASE + '\\s+(?:at|@)\\s+' + ORG, 'g');
const AS_TITLE = new RegExp('\\b(?:[Aa]s|am|was|[Cc]urrently|[Pp]reviously|[Ff]ormerly|[Bb]ecame|[Pp]romoted to|[Ww]ork(?:ed|ing)? as|[Ss]erv(?:ed|ing) as)\\s+(?:an?\\s+|the\\s+)?' + TITLE_PHRASE, 'g');
// "I am a senior analyst", "I worked as a data scientist at Lumos": titles in plain words.
const LOOSE_LEAD = /\b(?:I\s+am|I['’]m|I\s+was|I['’]ve\s+been|I\s+have\s+been|I\s+had\s+been|(?:[Ww]ork(?:ed|ing|s)?|[Ss]erv(?:ed|ing|e)|[Ee]mployed|[Hh]ired|[Jj]oined|[Ii]nterned|[Ss]tarted)\s+as|[Pp]romoted\s+to|[Cc]urrently)(?:\s+(?:currently|now|still|previously|formerly|already|presently))?\s+(?:an?|the)\s+/g;

// Where you worked, said every way people say it. "at" names an employer; "with" and "for" may name a tool or a team.
const EMPLOY_AT = new RegExp("\\b(?:[Ww]ork(?:ed|ing|s)?|[Ee]mployed|[Ii]nterned|[Ii]ntern(?:ing|ed)|[Ss]erv(?:ed|ing)|[Cc]onsult(?:ed|ing)|[Pp]reviously|[Ff]ormerly|[Cc]urrently|[Bb]een|[Ss]tayed|[Ss]pent\\s+\\S+\\s+(?:years?|months?))\\s+(?:[a-z]+\\s+){0,3}?(?:at|@)\\s+" + ORG, 'g');
const EMPLOY_WITH = new RegExp("\\b(?:[Ww]ork(?:ed|ing|s)?|[Ee]mployed|[Ii]nterned|[Ii]ntern(?:ing|ed)|[Ss]erv(?:ed|ing)|[Cc]onsult(?:ed|ing)|[Pp]reviously|[Ff]ormerly|[Cc]urrently|[Bb]een|[Ss]tayed)\\s+(?:[a-z]+\\s+){0,3}?(?:for|with)\\s+" + ORG, 'g');
const AS_AT = new RegExp("\\b(?:[Ww]ork(?:ed|ing|s)?|[Ss]erv(?:ed|ing)|[Ee]mployed|[Hh]ired|[Jj]oined|[Ii]nterned|[Ss]tarted)\\s+as\\s+(?:an?\\s+|the\\s+)?(?:[\\w&./+'’-]+\\s+){1,5}?(?:at|@)\\s+" + ORG, 'g');
const JOINED = new RegExp('\\b[Jj]oined\\s+' + ORG, 'g');
const AT_START = new RegExp('(?:^|[.!?]\\s+)At\\s+' + ORG_LAZY + '(?=\\s*,|\\s+(?:I|we|my|our)\\b)', 'g');
const DURING = new RegExp("\\b[Dd]uring\\s+(?:my|our|the)\\s+(?:[\\w'’-]+\\s+){0,2}?(?:years?|months?|time|tenure|stint|internship|days|role|job|work|period)\\s+(at|with)\\s+" + ORG, 'g');
const WHILE_AT = new RegExp('\\b[Ww]hile\\s+(?:(?:working|employed|interning|I\\s+was|I\\s+worked)\\s+)?(at|with)\\s+' + ORG, 'g');
const IN_MY_ROLE = new RegExp("\\b[Ii]n\\s+my\\s+(?:[\\w'’-]+\\s+){0,2}?(?:role|job|position|time|tenure|stint|years?|work|internship)\\s+(at|with)\\s+" + ORG, 'g');
const MY_TIME = new RegExp("\\b[Mm]y\\s+(?:[\\w'’-]+\\s+){0,2}?(?:time|tenure|stint|years?|months?|role|job|internship|days)\\s+(at|with)\\s+" + ORG, 'g');
const FORMER = new RegExp("\\b(?:[Ff]ormer(?:ly)?|[Ee]x-)\\s*((?:[A-Z][\\w&.'’-]*\\s+){1,3})(?:[a-z][\\w-]*\\s+){0,2}(?:" + ROLE_NOUNS + ')s?\\b', 'g');
// Companies named in a clause as where something happened: "at Salesforce", "joined Bluefin".
const ORG_MENTION = new RegExp('(?:\\b[Aa]t|@|\\b[Jj]oined|\\b[Ww]ith)\\s+' + ORG, 'g');
const ORG_AT_AFTER = new RegExp('^\\s*(?:-\\s*)?(?:\\+|plus)?\\s*(?:-\\s*)?(?:years?|yrs?|months?)?\\s*(?:of\\s+\\w+\\s+)?(at|with)\\s+' + ORG);
const ORG_AT_BEFORE = new RegExp('\\b(at|with)\\s+' + ORG + '\\s+(?:for\\s+)?(?:(?:over|more than|nearly|almost|about|around|roughly|the (?:past|last))\\s+)?$');

const IDENTITY = new RegExp("^\\s*((?:[A-Za-z][\\w&./+'’-]*\\s+){0,4}(?:" + ROLE_NOUNS + ')s?)\\s+(?:with|who|having)\\b', 'i');
const SENIOR = /\b(senior|sr\.?|lead|principal|staff|head|chief|director|vp|avp|svp|evp|vice president|manager|charge|supervising|supervisory|matron|superintendent|deputy)\b/gi;
const LEVEL_SET = new Set(['senior', 'sr', 'lead', 'principal', 'staff', 'head', 'chief', 'director', 'vp', 'avp', 'svp', 'evp', 'manager', 'president', 'charge', 'supervising', 'supervisory', 'matron', 'superintendent', 'deputy']);
// Words that set a title's level down: dropping one ("Junior Analyst" as "Analyst") makes the title untrue.
const JUNIOR = /\b(junior|jr\.?|intern|internship|trainee|apprentice|assistant|associate|graduate|entry[- ]level|fresher|student|aspiring|future|budding|wannabe)\b/i;
const TEAM_WORDS = /^\s+(?:teams?|department|group|stakeholders|leaders|leadership|clients|customers|partners|vendors|colleagues|members|squad|unit|function|org)\b/i;
const ASPIRE = /(?:\b(?:role|position|opening|opportunit(?:y|ies)|apply|applying|applied|application|looking|seeking|hope|hoping|want|wanting|wish|interested|aspire|aspiring|grow|growing|become|becoming|transition|move into|career as|join|joining|eager|keen|excited|thrilled|plan|planning|aim|aiming|goal|dream|ready to)\b|\blove to\b|['’]d love\b|\bwould love\b|\blook(?:ing)? forward\b)[^.]{0,40}$/i;

// Leading people. A team of reports is people; a budget, a payroll run or team meetings are not.
const LEAD_NOUNS = 'team|teams|group|squad|squads|department|staff|crew|unit|people|engineers|analysts|developers|designers|interns|direct reports|members|associates|executives|employees|reps|representatives|agents|nurses|specialists|coordinators|juniors|trainees|volunteers|writers|editors|teachers|tutors|technicians|recruiters|consultants|testers|operators|officers|accountants|marketers|scientists|researchers|managers|workers|students';
const NOT_PEOPLE = 'operations|ops|analytics|data|processes|process|policies|policy|programs?|programmes?|budgets?|strategy|platforms?|tools?|systems?|software|experience|issues|matters|scheduling|schedules?|rosters?|payroll|onboarding|training|engagement|records|attendance|meetings?|standups?|stand-ups?|calls?|events?|offsites?|communications?|newsletters?|channels?|calendars?|charters?|rituals?|retros?|retrospectives?|syncs?|workshops?|reviews?|goals|okrs?|kpis?|metrics|dashboards?|reports?|documentation|wikis?|sites?|portals?|pages?|accounts?|membership|culture|time';
const LEAD_VERB = '(?:led|lead(?:ing)?|leader\\s+of|manag(?:ed|e|es|ing)|line[- ]managed|supervis(?:ed|e|es|ing)|mentor(?:ed|s|ing)?|head(?:ed|ing)?|oversaw|oversee(?:s|ing)?|direct(?:ed|s|ing)?|coach(?:ed|es|ing)?|ran|run(?:s|ning)?|built and (?:led|managed)|hired and (?:led|managed)|responsible\\s+for|in\\s+charge\\s+of|accountable\\s+for)';
const LEAD = new RegExp('\\b' + LEAD_VERB + '\\s+(?:a\\s+|an\\s+|the\\s+|my\\s+|our\\s+|their\\s+)?(?:(?:team|group)\\s+of\\s+)?(?:\\d[\\d,]*\\+?[- ]?(?:member|person|people|strong)?\\s+|(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|several|many|multiple)\\s+)?(?:(?:small|large|cross[- ]functional|global|remote|local|new|core|offshore|distributed|(?!(?:for|of|to|in|on|with|at|by|from|and|or)\\b)[a-z]+)\\s+){0,2}?(?:' + LEAD_NOUNS + ')\\b(?!\\s+(?:' + NOT_PEOPLE + ')\\b)', 'i');
const LEAD2 = /\b(?:team|tech|technical|engineering|project|squad|group|pod|design|product|qa|ux|ui|program|programme|delivery|shift|ward|unit|creative|research|hr|operations|ops|scrum|module|workstream|feature|release|platform|frontend|backend|mobile|web|devops|security|infra|infrastructure|support|service|store|floor|site|area|zone|regional|country|cluster|circle)\s+lead(?:ers?)?\b(?![\s-]*(?:gen|generation|scoring|qualification|nurtur\w*|management|list|lists|pipeline|source|sources|magnet|form|forms|capture|conversion|quality|volume|flow|time|times)\b)|\bleading\s+(?:a|the)\s+team\b/i;
const LEAD3 = /\b(?:marketing|sales|growth|account|content|data|analytics|seo|social|brand|campaign|channel)\s+lead(?:ers?)?\b(?=\s+(?:for|on|of|at|across|in)\b|\s*[,.;)]|\s*$)|\b(?:as|was|am|is|became|served as|worked as)\s+(?:an?\s+|the\s+)?(?:marketing|sales|growth|account|content|data|analytics|seo|social|brand|campaign|channel)\s+lead(?:ers?)?\b/i;
const LEAD_TITLE = /\b(?:lead|manager|head|director|supervisor|principal|chief|vp|vice president|president|founder|co-founder|team lead|owner)\b/i;

const leadIn = (s: string) => LEAD.test(s) || LEAD2.test(s) || LEAD3.test(s);

const SCHOOL_ACRO = 'IIT|IIM|NIT|IIIT|BITS|ISB|XLRI|AIIMS|NIFT|NID|SRCC|IISc|NMIMS|IISER|SPJIMR|IIFT|TISS|NLSIU|SCMHRD|SIBM|JNU|NLU';
const SCHOOL = new RegExp("\\b((?:" + SCHOOL_ACRO + ")(?:\\s+[A-Z][a-z]+)?|(?:[A-Z][\\w.'’-]*\\s+){1,5}(?:University|College|Institute|School|Academy|Polytechnic|Vidyalaya)(?:\\s+of\\s+(?:[A-Z][\\w.'’-]*\\s?){1,4})?|(?:University|Institute|College|School|Academy)\\s+of\\s+(?:[A-Z][\\w.'’-]*\\s?){1,4})", 'g');
const STUDIED = new RegExp('\\b(?:[Ss]tudied|[Gg]raduat(?:e|ed|ing)|[Aa]lumn(?:us|a|i|ae)|[Aa]ttended|[Ee]nrolled|[Cc]ompleted\\s+(?:my\\s+)?(?:degree|studies|graduation|education|course|schooling))\\s+(?:at|from|of|in)\\s+(?:the\\s+)?' + ORG, 'g');
const SCHOOL_LEAD = new Set(['from', 'graduated', 'graduate', 'studied', 'attended', 'at', 'of', 'in']);

type Level = 'doctor' | 'master' | 'bachelor' | 'diploma';
interface Deg {
  level: Level;
  abbr?: string;
  implied: string[];
  fields: string[];
  raw: string;
}
const DEG_TOKENS: [RegExp, Level, string | undefined, string[]][] = [
  [/\bPh\.?\s?D\b\.?|\bDPhil\b|\bDoctorate\b|\bPharm\.?\s?D\b\.?/g, 'doctor', 'phd', []],
  [/\bM\.?\s?B\.?\s?A\b\.?/g, 'master', 'mba', ['business', 'management', 'administration']],
  [/\bPGDM\b|\bPGDBM\b|\bPGDBA\b/g, 'master', 'pgdm', ['business', 'management']],
  [/\bM\.?\s?Tech\b\.?/g, 'master', 'mtech', ['engineering', 'technology']],
  [/\bM\.?\s?Des\b\.?/g, 'master', 'mdes', ['design']],
  [/\bM\.?\s?Arch\b\.?/g, 'master', 'march', ['architecture']],
  [/\bM\.?\s?Pharm(?:a)?\b\.?/g, 'master', 'mpharm', ['pharmacy']],
  [/\bM\.?\s?Ed\b\.?(?=[\s,(]|$)/g, 'master', 'med', ['education']],
  [/\bMFA\b/g, 'master', 'mfa', ['fine', 'arts']],
  [/\bMDS\b(?=\s+(?:in|from|degree)\b|\s*[,(]|$)/g, 'master', 'mds', ['dental', 'surgery']],
  [/\bLL\.?\s?M\b\.?(?=\s+(?:in|from|degree)\b|\s*[,(]|$)/g, 'master', 'llm', ['law', 'laws']],
  [/\bMSW\b/g, 'master', 'msw', ['social', 'work']],
  [/\bMPH\b/g, 'master', 'mph', ['public', 'health']],
  [/\bM\.E\.?(?=[\s,(]|$)|\bME(?=\s+(?:in|of)\b|\s*\()/g, 'master', 'me', ['engineering']],
  [/\bM\.?\s?Sc\b\.?/g, 'master', 'msc', ['science']],
  [/\bM\.S\.?(?=[\s,(]|$)|\bMS(?=\s+(?:in|of)\b|\s*\()/g, 'master', 'ms', ['science']],
  [/\bM\.A\.?(?=[\s,(]|$)|\bMA(?=\s+(?:in|of)\b|\s*\()/g, 'master', 'ma', ['arts']],
  [/\bM\.?\s?Com\b\.?/g, 'master', 'mcom', ['commerce']],
  [/\bMCA\b/g, 'master', 'mca', ['computer', 'applications']],
  [/\bMaster'?s\b|\bMasters\b|\bMaster of\b|\bmaster'?s degree\b/gi, 'master', undefined, []],
  [/\bB\.?\s?Tech\b\.?/g, 'bachelor', 'btech', ['engineering', 'technology']],
  [/\bB\.?\s?Des\b\.?/g, 'bachelor', 'bdes', ['design']],
  [/\bB\.?\s?Arch\b\.?/g, 'bachelor', 'barch', ['architecture']],
  [/\bB\.?\s?Pharm(?:a)?\b\.?/g, 'bachelor', 'bpharm', ['pharmacy']],
  [/\bB\.?\s?Ed\b\.?(?=[\s,(]|$)/g, 'bachelor', 'bed', ['education']],
  [/\bBFA\b/g, 'bachelor', 'bfa', ['fine', 'arts']],
  [/\bMBBS\b/g, 'bachelor', 'mbbs', ['medicine', 'surgery']],
  [/\bBDS\b(?=\s+(?:in|from|degree)\b|\s*[,(]|$)/g, 'bachelor', 'bds', ['dental', 'surgery']],
  [/\bLL\.?\s?B\b\.?/g, 'bachelor', 'llb', ['law', 'laws']],
  [/\bBHM\b/g, 'bachelor', 'bhm', ['hotel', 'management']],
  [/\bBSW\b/g, 'bachelor', 'bsw', ['social', 'work']],
  [/\bB\.?\s?Voc\b\.?/g, 'bachelor', 'bvoc', []],
  [/\bBMS\b/g, 'bachelor', 'bms', ['management']],
  [/\bB\.E\.?(?=[\s,(]|$)|\bBE(?=\s+(?:in|of)\b|\s*\()/g, 'bachelor', 'be', ['engineering']],
  [/\bB\.?\s?Sc\b\.?/g, 'bachelor', 'bsc', ['science']],
  [/\bB\.S\.?(?=[\s,(]|$)|\bBS(?=\s+(?:in|of)\b|\s*\()/g, 'bachelor', 'bs', ['science']],
  [/\bB\.A\.?(?=[\s,(]|$)|\bBA(?=\s+(?:in|of)\b|\s*\()/g, 'bachelor', 'ba', ['arts']],
  [/\bB\.?\s?Com\b\.?/g, 'bachelor', 'bcom', ['commerce']],
  [/\bBBA\b|\bBBM\b/g, 'bachelor', 'bba', ['business', 'management', 'administration']],
  [/\bBCA\b/g, 'bachelor', 'bca', ['computer', 'applications']],
  [/\bBachelor'?s\b|\bBachelors\b|\bBachelor of\b|\bbachelor'?s degree\b/gi, 'bachelor', undefined, []],
  [/\bD\.?\s?Pharm(?:a)?\b\.?/g, 'diploma', 'dpharm', ['pharmacy']],
  [/\bGNM\b|\bANM\b/g, 'diploma', 'gnm', ['nursing']],
  [/\bDiploma\b/gi, 'diploma', undefined, []],
];
const FIELD_WORDS = new Set(('engineering technology science sciences arts commerce business management administration economics statistics mathematics maths ' +
  'physics chemistry biology biotechnology law medicine pharmacy architecture design computer computing applications information finance accounting ' +
  'accountancy marketing psychology sociology english journalism communication communications media electronics electrical mechanical civil ' +
  'chemical data analytics humanities history philosophy education nursing hotel hospitality fashion').split(/\s+/));
const FIELD_STOP = new Set(['and', 'of', 'in', 'the', 'with', 'honours', 'hons', 'degree', 'graduate', 'from', 'at', 'university', 'college', 'institute', 'school']);
// Short forms of fields: an MBA in HR is an MBA in Human Resource Management.
const FIELD_ALIAS: Record<string, string[]> = {
  hr: ['human', 'resource'], hrm: ['human', 'resource'], it: ['information', 'technology'], cs: ['computer', 'science'], cse: ['computer', 'science'],
  ece: ['electronics', 'communication'], eee: ['electrical', 'electronics'], ee: ['electrical'], mech: ['mechanical'], ai: ['artificial', 'intelligence'],
  ml: ['machine', 'learning'], ds: ['data', 'science'], comm: ['communication'], econ: ['economics'], stats: ['statistics'], maths: ['mathematics'], math: ['mathematics'],
};
const FIELD_RUN = '((?:[A-Z][A-Za-z]+|and|&)(?:[\\s,]+(?:[A-Z][A-Za-z]+|and|&)){0,4})';
const FIELD_AFTER = new RegExp('^\\s*(?:degree\\s+)?(?:\\(\\s*)?(?:(?:in|of)\\s+)?' + FIELD_RUN + '(?:\\s+(?:in|with speciali[sz]ation in|speciali[sz]ing in|majoring in|major in)\\s+' + FIELD_RUN + ')?');

function degreesIn(text: string): (Deg & { start: number; end: number })[] {
  const out: (Deg & { start: number; end: number })[] = [];
  for (const [re, level, abbr, implied] of DEG_TOKENS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const start = m.index;
      const end = m.index + m[0].length;
      if (out.some((d) => start < d.end && d.start < end)) continue;
      const fm = text.slice(end, end + 100).match(FIELD_AFTER);
      const fields = fm ? [fm[1], fm[2] || ''].join(' ').toLowerCase().split(/[\s,&]+/).filter((w) => w && !FIELD_STOP.has(w)) : [];
      out.push({ level, abbr, implied, fields, raw: m[0], start, end });
    }
  }
  // "Commerce graduate", "Engineering graduate": a field claim.
  const g = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+graduate\b/g;
  let x: RegExpExecArray | null;
  while ((x = g.exec(text))) {
    const fields = x[1].toLowerCase().split(/\s+/);
    if (!fields.every((w) => FIELD_WORDS.has(w))) continue;
    if (out.some((d) => x!.index < d.end && d.start < x!.index + x![0].length)) continue;
    out.push({ level: 'bachelor', implied: [], fields, raw: x[0], start: x.index, end: x.index + x[0].length });
  }
  return out;
}

// Certificates by their short names. Words that are also everyday terms (CPC is cost per click, CSM a customer
// success manager) are read only as "CSM certified", through the phrases below.
const CERT_ACRONYM = /\b(PMP|CAPM|PMI-ACP|CPA|CFA|ACCA|CIMA|CISSP|CISM|CISA|CEH|OSCP|CCNA|CCNP|CCIE|PRINCE2|CSPO|PSM|PSPO|SAFe|SHRM-(?:CP|SCP)|SPHR|PHR|CIPD|ITIL|TOGAF|CKA|CKAD|CKS|RHCE|RHCSA|FRM|CFP|CAIA|ACLS|PALS|BLS|NRP|TNCC|CCRN|NCLEX(?:-(?:RN|PN))?|GAIQ|Six Sigma(?:\s+(?:Green|Black|Yellow|White)\s+Belt)?|CompTIA\s+[A-Z][\w+]*|(?:AZ|DP|PL|SC|AI|MB)-\d{3})\b/g;
const CERT_NOUN = '(?:[Cc]ertified|[Cc]ertification|[Cc]ertificate|[Cc]redential|[Qq]ualification|[Ll]icen[cs]e|[Ll]icen[cs]ed)s?';
const CERT_PHRASES: RegExp[] = [
  new RegExp('\\b((?:[A-Z][\\w+.#/-]*\\s+){1,6})' + CERT_NOUN + '\\b', 'g'),
  /\bCertified\s+(?:in\s+|as\s+(?:an?\s+)?)?([A-Z][\w+.#/-]*(?:\s+(?:[A-Z][\w+.#/-]*|of|and|for|in|&)){0,5})/g,
  // "SHRM-CP certified HR Business Partner": the certificate is the word before, not the title after.
  /(?<![A-Z][\w+.#/-]*\s)\bcertified\s+(?:in\s+|as\s+(?:an?\s+)?)?([A-Z][\w+.#/-]*(?:\s+(?:[A-Z][\w+.#/-]*|of|and|for|in|&)){0,5})/g,
  /\b[Cc]ertific(?:ation|ate)s?\s+(?:in|for|of)\s+([A-Z][\w+.#/-]*(?:\s+(?:[A-Z][\w+.#/-]*|of|and|for|&)){0,5})/g,
  /\b((?:AWS|Azure|Google Cloud|GCP|Salesforce|Microsoft|Oracle|Cisco|Red Hat|HubSpot|Meta|Google|Databricks|Snowflake|Tableau|Adobe)\s+Certified(?:\s+[A-Z][\w-]*){1,4})/g,
  // "NCLEX-RN qualified", "ACCA qualified".
  /\b([A-Z][\w-]*(?:\s+[A-Z0-9][\w-]*){0,3})\s+qualified\b(?!\s+(?:leads?|opportunit\w*|prospects?|pipeline|accounts?|candidates?|buyers?|traffic))/g,
];
const CERT_LEAD_STOP = new Set(['a', 'an', 'the', 'and', 'my', 'holds', 'hold', 'earned', 'completed', 'obtained', 'received', 'achieved', 'got', 'passed', 'professional', 'i', 'we']);
const CERT_WORDS = new Set(['certified', 'certification', 'certificate', 'credential', 'qualification', 'licence', 'license', 'licensed', 'qualified', 'holder']);
const NOT_CERTS = new Set(['mit', 'apache', 'gpl', 'bsd', 'creative commons', 'open source', 'software', 'sales', 'marketing', 'highly', 'fully', 'well']);

function certPhrase(raw: string): string {
  const words = normKey(raw).split(' ').filter(Boolean);
  while (words.length && (CERT_LEAD_STOP.has(words[0]) || ACTION_VERBS.has(words[0]))) words.shift();
  while (words.length && ['and', 'of', 'for', 'in'].includes(words[words.length - 1])) words.pop();
  return words.join(' ');
}

// Awards and ranks: a Kaggle Grandmaster or a hackathon winner is in your facts or not said.
const AWARD = /\b(Grand ?masters?|Champions?(?:hips?)?|Winners?|Finalists?|Semi-?finalists?|Medall?ists?|(?:Gold|Silver|Bronze) Medal(?:l?ists?)?|Toppers?|Rank Holders?|Laureates?|Awardees?|(?:First|1st|Second|2nd|Third|3rd) (?:Prize|Place|Position)|Runners?[- ]up)\b/gi;
const WON = /\b[Ww]on\s+(?:the\s+|an?\s+)?((?:[A-Z][\w&'’-]*\s+){0,5}(?:Award|Prize|Medal|Trophy|Hackathon|Championship|Challenge|Cup|Competition|Olympiad|Scholarship|Fellowship|Grant)s?)\b/g;

// Words that start sentences or name ordinary things; never treated as new names.
const COMMON = new Set(('a an the and or but for with from into onto over under at by of in on to as is are was were be been being this that these those ' +
  'i we you he she it they my our your their his her its me us them who what when where why how which ' +
  'dear hiring team manager recruiter hello hi thanks thank kind regards best sincerely warm yours cheers ' +
  'summary skills experience projects education certifications awards languages also tools strengths recent results skilled ' +
  'january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec present ' +
  'monday tuesday wednesday thursday friday saturday sunday remote hybrid onsite india english hindi ' +
  'data analytics marketing sales product design engineering operations finance people customer success programming cloud devops security ' +
  'ai machine learning project management healthcare legal education rs inr usd lakh crore hands-on end-to-end cross-functional full-stack another one example').split(/\s+/));

// Greetings and sign-offs name people and teams; they claim nothing about you.
const GREET = /^\s*(?:(?:Dear|Hello|Hi|Hey|Greetings|Good\s+(?:morning|afternoon|evening))\b|To\s+(?:the|whom|all)\b)/;
const SIGN_OFF = /^\s*(?:(?:Kind|Best|Warm|Warmest|Many|With\s+(?:best|kind|warm))\s+)?(?:regards|wishes|thanks|thank you|sincerely|yours sincerely|yours faithfully|yours truly|cheers|best)\b/i;

function isGreeting(t: string): boolean {
  const s = t.trim();
  if (/\d/.test(s) || s.length > 90) return false;
  if (!GREET.test(s) && !SIGN_OFF.test(s)) return false;
  return /,\s*$/.test(s) || s.split(/\s+/).length <= 6;
}

// ---------- the fact bank ----------

interface FactNum extends Num {
  line: number;
  group: string;
  ctx: NumCtx;
}

interface BankDeg extends Deg {
  words: Set<string>;
  year?: number;
}

interface Company {
  key: string;
  name: string;
  roles: Facts['roles'];
  idx: number[];
}

interface Bank {
  lines: string[];
  lineWords: Set<string>[];
  /** Words of each line without skill names. */
  linePlain: Set<string>[];
  /** Where each line comes from: r0 is your first role, p0 your first project, e0 your first school, sum your summary. */
  lineGroup: string[];
  nums: FactNum[];
  years: Set<number>;
  eduYears: Set<number>;
  have: Set<number>;
  listable: Set<number>;
  customSkills: Set<string>;
  titles: string[];
  titleWords: string;
  identity: string;
  companies: Company[];
  certText: string;
  /** The words of each certificate line. */
  certSets: Set<string>[];
  degrees: BankDeg[];
  eduText: string;
  eduAcronyms: Set<string>;
  maxYears: number;
  allYears: number;
  leads: boolean;
  /** Which roles and projects show leading people: r0, p1. */
  groupLeads: Map<string, boolean>;
  all: string;
  allNorm: string;
  allWords: Set<string>;
  contact: string[];
  phone: string;
  /** Employer and school names as you wrote them: names, never skill claims ("Zephyr Logistics"). */
  names: { name: string; skill: boolean }[];
  bulletGroup: Map<string, string>;
}

const COMPANY_SUFFIX = /\b(?:pvt|private|ltd|limited|inc|incorporated|llc|llp|plc|gmbh|corp|corporation|co|company)\b/g;
const companyKey = (s: string) => normKey(s).replace(COMPANY_SUFFIX, ' ').replace(/\s+/g, ' ').trim();

/** A name that is itself a skill: an employer called Salesforce. "Zephyr Logistics" is a company that names a field. */
function skillName(name: string): boolean {
  if (kb().skillByName.has(name.toLowerCase())) return true;
  return findSkills(name).some((h) => h.start === 0 && h.end >= name.trim().length);
}

/** Mostly skill names: "SQL and Looker Studio" after "work with" names tools, not an employer. */
function mostlySkills(text: string): boolean {
  const hits = findSkills(text, { listLines: new Set([0]) });
  return hits.length > 0 && hits.reduce((n, h) => n + (h.end - h.start), 0) >= text.replace(/\s+|\band\b|[.,&]/g, '').length * 0.6;
}

/** "Zephyr Logistics Pvt Ltd" is also written "Zephyr Logistics". */
function nameForms(name: string): string[] {
  const out = [name.trim()];
  let x = name.trim();
  for (let i = 0; i < 3; i++) {
    const y = x.replace(/[\s,]+(?:Pvt\.?|Private|Ltd\.?|Limited|Inc\.?|LLC|LLP|PLC|GmbH|Corp\.?|Corporation|Co\.?|Company)$/i, '').trim();
    if (y === x || y.length < 3) break;
    out.push(y);
    x = y;
  }
  return out;
}

/** Initials of the names in a text: "National Institute of Design" is NID. */
function acronymsOf(s: string): string[] {
  const out: string[] = [];
  for (const part of s.split(/[,;()|]/)) {
    const ws = part.trim().split(/\s+/).filter((w) => /^[A-Z][a-z]/.test(w) && !/\./.test(w));
    if (ws.length >= 2) out.push(ws.map((w) => w[0]).join(''));
    for (const w of part.split(/\s+/)) if (/^[A-Z]{2,7}$/.test(w)) out.push(w);
  }
  return out;
}

function degreeWords(t: string): Set<string> {
  const words = new Set<string>();
  for (const w of normKey(t).split(' ').filter(Boolean)) {
    words.add(w);
    words.add(nounStem(w));
    for (const a of FIELD_ALIAS[w] || []) words.add(a);
  }
  return words;
}

const bankCache = new WeakMap<Facts, { sig: number; bank: Bank }>();

function bankOf(f: Facts): Bank {
  const sig = hash53(JSON.stringify(f));
  const hit = bankCache.get(f);
  if (hit && hit.sig === sig) return hit.bank;
  const K = kb();
  const lines: string[] = [];
  const lineGroup: string[] = [];
  const push = (s: string | undefined, group: string) => {
    if (s && s.trim()) {
      for (const c of clauses(s)) {
        if (!c.text.trim()) continue;
        lines.push(c.text.trim());
        lineGroup.push(group);
      }
    }
  };
  push(f.headline, 'sum');
  push(f.summary, 'sum');
  f.roles.forEach((r, i) => {
    push(r.title, 'r' + i);
    push(r.company, 'r' + i);
    for (const b of r.bullets) push(b.text, 'r' + i);
  });
  f.education.forEach((e, i) => push([e.text, e.degree, e.school, e.grade, e.year].filter(Boolean).join(', '), 'e' + i));
  f.projects.forEach((p, i) => {
    push(p.name, 'p' + i);
    for (const b of p.bullets) push(b.text, 'p' + i);
  });
  f.certs.forEach((x, i) => push(x, 'c' + i));
  f.awards.forEach((x, i) => push(x, 'a' + i));
  for (const x of f.languages) push(x, 'lang');
  const lineWords = lines.map(wordsOf);
  const linePlain = lines.map(plainWords);
  const nums: FactNum[] = [];
  lines.forEach((l, i) => {
    for (const n of numbersIn(l)) nums.push({ ...n, line: i, group: lineGroup[i], ctx: numCtx(l, n) });
  });
  const years = new Set<number>();
  for (const r of f.roles) {
    if (r.start) years.add(r.start.y);
    if (r.end && r.end !== 'present') years.add(r.end.y);
  }
  const eduYears = new Set<number>();
  for (const e of f.education) if (e.year) eduYears.add(e.year);
  for (const n of nums) {
    if (n.kind !== 'year') continue;
    years.add(n.v);
    if (n.group.startsWith('e')) eduYears.add(n.v);
  }
  for (const y of eduYears) years.add(y);
  const listable = new Set<number>();
  const customSkills = new Set<string>();
  for (const s of f.skills) {
    const id = K.skillByName.get(s.toLowerCase()) ?? findSkills(s, { listLines: new Set([0]) })[0]?.skill;
    if (id !== undefined) listable.add(id);
    customSkills.add(normKey(s));
  }
  // Evidence of a skill: your skills list, bullets, summary and certificates, plus your titles, degrees, projects,
  // languages and awards. Never an employer's name: "Zephyr Logistics" is not logistics.
  const have = skillIdsOf(f);
  for (const id of listable) have.add(id);
  for (const t of [...f.roles.map((r) => r.title), f.headline || '', ...f.education.map((e) => e.text), ...f.projects.map((p) => p.name), ...f.awards]) for (const h of findSkills(t)) have.add(h.skill);
  for (const l of f.languages) for (const h of findSkills(l, { listLines: new Set([0]) })) have.add(h.skill);
  const titles = [f.headline, ...f.roles.map((r) => r.title)].filter((x): x is string => !!x).map(normKey);
  const companies: Company[] = [];
  f.roles.forEach((r, i) => {
    if (!r.company) return;
    const key = companyKey(r.company);
    const c = companies.find((x) => x.key === key);
    if (c) {
      c.roles.push(r);
      c.idx.push(i);
    } else companies.push({ key, name: r.company, roles: [r], idx: [i] });
  });
  const certLines = [...f.certs, ...lines.filter((l) => /certif|credential|qualif|licen[cs]/i.test(l))];
  const degrees: BankDeg[] = f.education.flatMap((e) => {
    const t = [e.degree, e.text].filter(Boolean).join(' ');
    const words = degreeWords(t);
    const y = e.year || numbersIn(e.text).find((n) => n.kind === 'year')?.v;
    return degreesIn(t).map((d) => ({ ...d, words, year: y }));
  });
  const eduRaw = f.education.map((e) => [e.text, e.school || ''].join(', '));
  const eduAcronyms = new Set<string>(eduRaw.flatMap(acronymsOf));
  const groupLeads = new Map<string, boolean>();
  f.roles.forEach((r, i) => groupLeads.set('r' + i, r.bullets.some((b) => leadIn(b.text)) || LEAD_TITLE.test(r.title)));
  f.projects.forEach((p, i) => groupLeads.set('p' + i, p.bullets.some((b) => leadIn(b.text))));
  const bulletGroup = new Map<string, string>();
  f.roles.forEach((r, i) => r.bullets.forEach((b) => bulletGroup.set(b.id, 'r' + i)));
  f.projects.forEach((p, i) => p.bullets.forEach((b) => bulletGroup.set(b.id, 'p' + i)));
  const stated = statedYears(f) || 0;
  const all = lines.join('\n').toLowerCase();
  const allNorm = ' ' + normKey(lines.join(' ')) + ' ';
  const bank: Bank = {
    lines,
    lineWords,
    linePlain,
    lineGroup,
    nums,
    years,
    eduYears,
    have,
    listable,
    customSkills,
    titles,
    titleWords: ' ' + titles.join(' ') + ' ',
    identity: normKey(identityOf(f.summary)),
    companies,
    certText: ' ' + certLines.map(normKey).join(' | ') + ' ',
    certSets: certLines.map((l) => new Set(normKey(l).split(' ').filter(Boolean))),
    degrees,
    eduText: ' ' + normKey(eduRaw.join(' , ')) + ' ',
    eduAcronyms,
    maxYears: Math.max(yearsOf(f), stated),
    allYears: Math.max(totalYears(f.roles), stated),
    leads: [f.headline || '', f.summary || '', ...f.roles.flatMap((r) => r.bullets.map((b) => b.text)), ...f.projects.flatMap((p) => p.bullets.map((b) => b.text))].some(leadIn) || f.roles.some((r) => LEAD_TITLE.test(r.title)) || LEAD_TITLE.test(f.headline || ''),
    groupLeads,
    all,
    allNorm,
    allWords: new Set(allNorm.split(' ').filter(Boolean)),
    contact: [f.email, f.phone, f.location, ...f.links, f.name].filter((x): x is string => !!x && x.trim().length >= 3).sort((a, b) => b.length - a.length),
    phone: (f.phone || '').replace(/\D/g, ''),
    names: Array.from(new Set([...f.roles.map((r) => r.company), ...f.education.map((e) => e.school || '')].flatMap(nameForms).filter((x) => x.length >= 3)))
      .sort((a, b) => b.length - a.length)
      .map((name) => ({ name, skill: skillName(name) })),
    bulletGroup,
  };
  bankCache.set(f, { sig, bank });
  return bank;
}

function companyOf(bank: Bank, org: string): Company | undefined {
  const k = companyKey(org);
  if (!k) return undefined;
  return bank.companies.find((c) => c.key === k || (k.length >= 4 && c.key.startsWith(k + ' ')) || (c.key.length >= 4 && k.startsWith(c.key + ' ')));
}

/** Known employers named in a text as where something happened. */
function knownOrgs(bank: Bank, text: string): Company[] {
  const out: Company[] = [];
  ORG_MENTION.lastIndex = 0;
  for (const m of text.matchAll(ORG_MENTION)) {
    const c = companyOf(bank, m[1].replace(/\s+(?:and|of|de|la)$/i, ''));
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

/** A claimed title is yours when it is one of your titles, or a shorter form of one that drops no level word. */
function titleHeldIn(pool: string[], claim: string): boolean {
  const c = normKey(claim);
  if (!c) return true;
  return pool.some((t) => {
    if (t === c) return true;
    if (!(' ' + t + ' ').includes(' ' + c + ' ')) return false;
    // "Analyst" from "Junior Analyst" drops the level that makes it true.
    const dropped = (' ' + t + ' ').replace(' ' + c + ' ', ' ');
    return !JUNIOR.test(dropped);
  });
}

function titleHeld(bank: Bank, claim: string, roles?: Facts['roles']): boolean {
  return titleHeldIn(roles ? roles.map((r) => normKey(r.title)) : bank.titles, claim);
}

// ---------- masking what names the job, the employer and you ----------

function maskRefs(text: string, bank: Bank, ctx: TruthContext): string {
  let t = text;
  const hide = (re: RegExp) => {
    t = t.replace(re, (...a: unknown[]) => {
      const parts = (a.slice(1, -2) as (string | undefined)[]);
      return parts.map((p, i) => (i === 1 ? blank(p || '') : p || '')).join('');
    });
  };
  // Your own contact details and name, as confirmed: signatures and greetings.
  for (const c of bank.contact) t = t.split(c).join(blank(c));
  // Your phone written another way: "+91-98200-11223", "98200 11223".
  if (bank.phone.length >= 8) {
    t = t.replace(/\+?\d[\d\s().-]{6,}\d/g, (s) => {
      const d = s.replace(/\D/g, '');
      return d.length >= 8 && bank.phone.endsWith(d) ? blank(s) : s;
    });
  }
  const co = (ctx.company || '').trim();
  if (co.length >= 2) {
    const e = esc(co);
    // Greetings and naming the employer: "Dear Acme team", "the role at Acme", "help Acme", "join Acme".
    hide(new RegExp('(\\b(?:Hello|Hi|Hey|Dear|To(?:\\s+the)?|Hiring Team at|team at|join|joining|help|helping|contribute to|excited about|excited by|passionate about|admire|admired|role at|position at|opening at|opportunity at|opportunities at|career at|careers at|to work at|to work with|to join|apply to|applying to|applied to|application to|apply at|applying at|people at|everyone at|engineers at|culture at|interview with|conversation with)\\s+)(' + e + ')(\\b)', 'gi'));
    hide(new RegExp('()(' + e + ')(\\s+(?:hiring\\s+|recruiting\\s+|recruitment\\s+|talent\\s+(?:acquisition\\s+)?|people\\s+|HR\\s+|careers?\\s+)?team\\b)', 'gi'));
    // "Acme's mission", "Snowflake's customers": the employer's own things, not your skills.
    hide(new RegExp("()(" + e + ")((?:'s|’s)\\s+(?:mission|vision|values|culture|team|teams|people|growth|story|journey|approach|commitment|focus|impact|success|customers|clients|users|community|reputation|brand|history|leadership|goals|plans|investors|employees|founders|hiring|careers|work|offices?|expansion|recognition|standards)\\b)", 'gi'));
    // "Snowflake has changed how teams share data": a sentence about the employer that says nothing about you.
    t = t.replace(new RegExp("(^|[.!?]\\s+)(" + e + ")((?:'s|’s)?(?:\\s+[a-z][\\w-]*){0,2}\\s+(?:is|are|was|were|has|have|had|helps|builds|built|makes|made|offers|serves|powers|changed|continues|leads|stands|means|gives|lets|brings|keeps|creates|develops|provides|sells|runs|enables|empowers|connects|became|grew|launched|operates)\\b)", 'g'), (all: string, a: string, b: string, c: string, off: number, s: string) => {
      const rest = s.slice(off + all.length).split(/[,;.!?]/)[0];
      return /\b(?:I|I['’]m|I['’]ve|I['’]d|my|me|mine|we|our|us)\b/.test(c + rest) ? all : a + blank(b) + c;
    });
    // "I would love to do it at Figma": the employer as an aim.
    t = t.replace(new RegExp('(\\b(?:love|like|hope|want|excited|eager|keen|glad|happy|thrilled)\\s+to\\s+(?:[\\w\'’]+\\s+){0,5}?(?:at|with|for)\\s+)(' + e + ')(\\b)', 'gi'), (_all: string, a: string, b: string, c: string) => a + blank(b) + c);
  }
  const titles = Array.from(new Set([ctx.jobTitle || '', cleanTitle(ctx.jobTitle || '')])).filter((x) => x.trim().length >= 3).sort((a, b) => b.length - a.length);
  for (const jt of titles) {
    const e = esc(jt.trim());
    hide(new RegExp('(\\b(?:the|this|your|a|an)\\s+)(' + e + ')(\\s+(?:role|position|opening|job|opportunity|vacancy|post|team)\\b)', 'gi'));
    hide(new RegExp('(\\b(?:for|applying for|applied for|application for|apply for|interest in|interested in)\\s+(?:the\\s+)?)(' + e + ')(\\b)', 'gi'));
    // "I would love to join Acme as a Senior Marketing Analyst": the job, as an aim.
    t = t.replace(new RegExp('(\\b(?:as|become|becoming|into)\\s+(?:an?\\s+|the\\s+|your\\s+|their\\s+)?)(' + e + ')(?![\\w])', 'gi'), (all: string, a: string, b: string, off: number, s: string) => (ASPIRE.test(s.slice(0, off)) ? a + blank(b) : all));
  }
  return t;
}

// ---------- the check ----------

/** Checks blocks of an output against your facts. */
export function checkTruth(blocks: Block[], f: Facts, ctx: TruthContext = {}): TruthReport {
  const K = kb();
  const bank = bankOf(f);
  const issues: Issue[] = [];
  let claims = 0;
  let section = '';
  const companyWords = normKey(ctx.company || '');
  const jobWords = normKey(ctx.jobTitle || '');
  let reported = new Set<string>();

  blocks.forEach((b, i) => {
    if (b.kind === 'heading') {
      section = b.text.toLowerCase();
      return;
    }
    const text = b.text;
    if (!text.trim()) return;
    reported = new Set<string>();
    const add: Add = (kind, claim, level, fix) => issues.push({ block: i, text, claim, kind, level, fix });

    if (b.kind === 'name') {
      claims++;
      if (f.name && normKey(text) !== normKey(f.name)) add('contact', text, 'blocked', 'Your name must match your facts.');
      return;
    }
    if (b.kind === 'contact') {
      for (const p of b.parts || text.split('|').map((x) => ({ text: x.trim() }))) {
        claims++;
        if (!bank.contact.some((c) => c.toLowerCase() === p.text.toLowerCase().trim())) add('contact', p.text, 'blocked', 'Contact details come only from your facts. Change them in My facts.');
      }
      return;
    }
    // Role and education lines: titles, employers, projects and degrees exactly as in your facts.
    if (b.kind === 'role' && (section.startsWith('experience') || section.startsWith('projects') || section.startsWith('education'))) {
      claims++;
      const k = normKey(text);
      const ok = f.roles.some((r) => normKey(r.title) === k || normKey(r.company) === k) || f.projects.some((p) => normKey(p.name) === k) || f.education.some((e) => normKey(e.degree || '') === k || normKey(e.text) === k || normKey(e.text).startsWith(k + ' '));
      if (!ok) add('title', text, 'blocked', 'Job titles, project names and degrees stay exactly as in your facts.');
      return;
    }
    if (b.kind === 'meta' && section.startsWith('experience')) {
      claims++;
      const company = text.split(/,|\|/)[0].trim();
      if (company && !f.roles.some((r) => normKey(r.company) === normKey(company)) && !bank.all.includes(company.toLowerCase())) add('employer', company, 'blocked', 'Employers stay exactly as in your facts.');
      checkNumbers(text, add);
      return;
    }
    if (b.kind === 'meta') {
      checkNumbers(text, add);
      return;
    }
    if (isGreeting(text)) {
      claims++;
      return;
    }

    const masked = maskRefs(text, bank, ctx);
    // A bullet of one role or project keeps that role's numbers and that role's leading of people.
    let scope: string | undefined;
    if (b.kind === 'bullet') for (const s of b.src || []) if (s.k === 'bullet' && s.id && bank.bulletGroup.has(s.id)) scope = bank.bulletGroup.get(s.id);

    // The headline: a title about you, then skills.
    if (b.kind === 'headline') {
      const segs = masked.split('|');
      identityTitle(segs[0].trim(), add);
      const rest = segs.slice(1).join('|');
      if (rest.trim()) {
        const off = masked.indexOf('|');
        checkSkills(masked.slice(0, off + 1).replace(/[^|]/g, ' ') + rest, true, add);
      }
      checkNumbers(masked, add);
      return;
    }

    // A sentence that opens with who you are: "Senior Python Developer with 3+ years".
    for (const c of clauses(masked)) {
      const id = c.text.match(IDENTITY);
      if (id) identityTitle(id[1], add);
    }

    checkNumbers(masked, add, scope);
    checkSkills(maskNames(masked), b.kind === 'line' && section.startsWith('skills'), add, b.kind === 'line');
    checkCerts(masked, add);
    checkDegrees(masked, add);
    checkSchools(masked, add);
    checkEmployment(masked, add);
    checkTitles(masked, add);
    checkLeadership(masked, add, scope);
    checkAwards(masked, add);
    checkNames(masked, i, add);
  });

  // ---- the parts ----

  /** Your employer and school names hidden, so "Zephyr Logistics" is not read as logistics. An employer whose name is
   *  a skill (Salesforce) is hidden only where it names where you worked: "Proficient in Salesforce" stays a claim. */
  function maskNames(text: string): string {
    let t = text;
    for (const { name, skill } of bank.names) {
      if (!skill) {
        t = t.split(name).join(blank(name));
        continue;
      }
      const e = esc(name);
      t = t.replace(new RegExp("((?:\\b(?:[Aa]t|[Jj]oined|[Jj]oining|[Ll]eft|[Ll]eaving|[Ff]rom)|@|\\b(?:[Bb]een|[Ss]tayed|[Ww]ork(?:ed|ing|s)?|[Ee]mployed|[Ii]nterned|[Ss]erved|[Cc]onsulted)\\s+(?:with|for|at)|\\b(?:years?|months?|time|tenure|stint|role|job|position|internship)\\s+(?:at|with))\\s+)(" + e + ')(?![\\w-])', 'g'), (_all: string, a: string, b: string) => a + blank(b));
      t = t.replace(new RegExp('^(\\s*)(' + e + ')(?=\\s*[,|(])'), (_all: string, a: string, b: string) => a + blank(b));
    }
    return t;
  }

  function employer(orgRaw: string, end: number, masked: string, add: Add, strong: boolean): boolean {
    const org = orgRaw.replace(/\s+(?:and|of|de|la)$/i, '').replace(/(?<![A-Z])\.$/, '').trim();
    if (!org || reported.has(org.toLowerCase())) return true;
    const words = normKey(org).split(' ');
    if (words.every((w) => COMMON.has(w))) return true;
    if (!strong && words.every((w) => COMMON.has(w) || K.skillByName.has(w))) return true;
    if (TEAM_WORDS.test(masked.slice(end))) return true;
    if (!strong && mostlySkills(org)) return true;
    if (companyOf(bank, org)) return true;
    claims++;
    reported.add(org.toLowerCase());
    add('employer', org, 'blocked', 'This employer is not in your facts. Employers stay exactly as in your facts.');
    return false;
  }

  function identityTitle(title: string, add: Add) {
    const t = title.replace(/\s+/g, ' ').trim();
    if (!t) return;
    claims++;
    const k = normKey(t);
    if (bank.titles.includes(k)) return;
    // Seniority you hold in a title of yours.
    for (const m of t.matchAll(SENIOR)) {
      const w = m[1].toLowerCase().replace(/\.$/, '');
      const after = t.slice((m.index || 0) + m[0].length);
      if (w === 'lead' && /^\s*(?:generation|gen)\b/i.test(after)) continue;
      if (w === 'staff' && !/^\s*(?:software|data|machine|ml|product|backend|frontend|full|platform|security|site|research|infrastructure)?\s*(?:engineer|scientist|designer|developer)\b/i.test(after)) continue;
      const alias = w === 'sr' ? 'senior' : w === 'vp' ? 'vice president' : w;
      if (!bank.titleWords.includes(' ' + w + ' ') && !bank.titleWords.includes(' ' + alias + ' ')) {
        add('title', m[1], 'blocked', 'None of your titles says ' + m[1] + '. Titles use only the levels you hold.');
        return;
      }
    }
    for (const h of findSkills(depossess(t))) {
      claims++;
      if (!bank.have.has(h.skill)) add('skill', t.slice(h.start, h.end), 'blocked', 'This skill is not in your facts, so it cannot be in your title.');
    }
    const noun = t.toLowerCase().match(new RegExp('\\b(' + ROLE_NOUNS + ')s?\\b', 'g'));
    const last = noun ? noun[noun.length - 1].replace(/s$/, '') : '';
    if (last && !bank.titleWords.includes(last) && !(f.summary || '').toLowerCase().includes(last)) add('title', t, 'check', 'None of your roles uses this title. Check it describes you.');
    else if (onlyJunior(f) && !JUNIOR.test(t)) add('title', t, 'blocked', 'Your roles so far are internships, so this reads as a job you have not held. Add Junior, Intern or Aspiring.');
  }

  function checkNumbers(masked: string, add: Add, scope?: string) {
    // A number inside a product's name is part of the name: "Google Analytics 4", "Python 3", "Office 365".
    const names = findSkills(masked).map((h) => [h.start, h.end]);
    // Percentile names: "p99 latency" is not "p95 latency".
    for (const m of masked.matchAll(/\b[pP](\d{2,3}(?:\.\d+)?)\b/g)) {
      claims++;
      if (!new RegExp('\\bp' + esc(m[1]) + '\\b').test(bank.all)) add('number', m[0], 'blocked', 'This figure is not in your facts.');
    }
    const nums = numbersIn(masked).filter((n) => {
      if (names.some(([a, z]) => n.start >= a && n.end <= z)) return false;
      // A name with a number in your facts ("Windows 11"), never a sentence's first word ("Hired 220").
      const prev = masked.slice(0, n.start).match(/(^|[.!?:;•]\s*)?([A-Za-z][\w.+#-]*)\s$/);
      return !(prev && prev[1] === undefined && /^[A-Z]/.test(prev[2]) && !ACTION_VERBS.has(prev[2].toLowerCase()) && !n.verb && n.kind === 'count' && bank.all.includes((prev[2] + ' ' + n.raw.replace(/\+$/, '')).toLowerCase()));
    });
    if (!nums.length) return;
    const cls = clauses(masked);
    const clauseAt = (pos: number): Span => cls.find((c) => c.start <= pos && pos < c.end) || { text: masked, start: 0, end: masked.length };
    const done = new Set<Num>();
    for (const n of nums) if (!n.verb && yearsClaim(n)) done.add(n);
    // Years named in the text: in your facts, and where it matters, the right ones.
    for (const n of nums) {
      if (done.has(n) || n.kind !== 'year') continue;
      done.add(n);
      claims++;
      checkYear(n, clauseAt(n.start), add);
    }
    // Amounts, rates and counts: the same value about the same thing.
    const matched: [Num, Set<string>][] = [];
    for (const n of nums) {
      if (done.has(n)) continue;
      claims++;
      const c = clauseAt(n.start);
      const nc = numCtx(masked, n, c);
      const groups = new Set<string>();
      for (const x of bank.nums) if (numMatches(n, nc, x)) groups.add(x.group);
      // "Doubled" in your own words.
      if (!groups.size && n.verb) bank.lines.forEach((l, li) => {
        if (l.toLowerCase().includes(n.verb!) && overlaps(nc.words, bank.linePlain[li])) groups.add(bank.lineGroup[li]);
      });
      if (!groups.size) {
        add('number', n.raw, 'blocked', 'This number is not in your facts, or not about the same thing. Use a number from your own work, or add it in My facts if it is true.');
        continue;
      }
      matched.push([n, groups]);
    }
    if (!matched.length) return;
    // A number stays with the role or project it came from.
    for (const [n, g] of matched) {
      if (g.has('sum')) continue;
      const c = clauseAt(n.start);
      let allowed: string[] | undefined;
      if (scope) allowed = [scope];
      else {
        const cos = knownOrgs(bank, c.text);
        if (cos.length === 1) allowed = cos[0].idx.map((x) => 'r' + x);
      }
      if (allowed && !allowed.some((x) => g.has(x))) add('number', n.raw, 'blocked', 'This number belongs to another role or project in your facts. Keep it with the work it was about.');
    }
    // Numbers in one statement come from one role or project.
    for (const c of cls) {
      for (const st of statementsOf(c.text)) {
        const inS = matched.filter(([n, g]) => !g.has('sum') && n.start >= c.start + st.start && n.start < c.start + st.end);
        if (inS.length < 2) continue;
        let common = new Set(inS[0][1]);
        for (const [, g] of inS.slice(1)) common = new Set([...common].filter((x) => g.has(x)));
        if (!common.size) add('number', inS.map(([n]) => n.raw).join(' and '), 'blocked', 'These numbers come from different roles or projects in your facts. Keep each number with the work it was about.');
      }
    }

    function yearsClaim(n: Num): boolean {
      const after = masked.slice(n.end, n.end + 30);
      const ym = after.match(/^\s*(?:-\s*)?(\+|plus)?\s*(?:-\s*)?(years?|yrs?|months?)\b/i);
      const isDecade = /decade/i.test(n.raw);
      if (!ym && !isDecade) return false;
      claims++;
      const months = !!ym && /^m/i.test(ym[2]);
      const before = masked.slice(Math.max(0, n.start - 40), n.start);
      const loose = /(?:\b(?:nearly|almost|close to|about|around|approximately|roughly)|~)\s*$/i.test(before);
      const c = clauseAt(n.start);
      const head = c.text.slice(0, n.start - c.start);
      const tail = c.text.slice(n.end - c.start).split(/,\s*(?:most recently|where|including|and I)\b|\band I\b|[.;]/)[0];
      const intern = /\bintern(?:ship)?s?\b/i.test(c.text);
      const value = months ? n.v / 12 : n.v;
      const slack = (loose ? 0.5 : 0) + 0.05;
      const unit = months ? ' months' : ' years';
      if (value > (intern || months ? bank.allYears : bank.maxYears) + slack) {
        add('years', n.raw + unit, 'blocked', 'Your role dates add up to about ' + round1(bank.maxYears) + ' years.');
        return true;
      }
      // Years at an employer: "4 years at Bluefin Retail", "at Bluefin Retail for over 2 years".
      const oa = tail.match(ORG_AT_AFTER);
      const ob = head.match(ORG_AT_BEFORE);
      for (const om of [oa, ob]) {
        if (!om) continue;
        const org = om[2].replace(/\s+(?:and|of|de|la)$/i, '').trim();
        if (normKey(org).split(' ').every((w) => COMMON.has(w))) continue;
        const co = companyOf(bank, org);
        if (!co) {
          // "4 years with Python" names a tool; "4 years at Amazon" names an employer.
          if (om[1].toLowerCase() === 'at') {
            employer(org, 0, '', add, true);
            return true;
          }
          continue;
        }
        const y = totalYears(co.roles);
        if (value > y + slack) add('years', n.raw + unit + ' at ' + org, 'blocked', 'Your dates at ' + org + ' add up to about ' + round1(y) + ' years.');
        return true;
      }
      // Years of a skill: "3 years of PostgreSQL", "5 years of ICU experience".
      let hits: { h: SkillHit; shown: string }[] = findSkills(tail).map((h) => ({ h, shown: tail.slice(h.start, h.end) }));
      // Or a named tool the years are tied to: "Kubernetes (4 years)", "used Looker Studio for 4 years",
      // "Looker Studio expert with 4 years".
      if (!hits.length) {
        const tight = /[(:–—-]\s*$/.test(head);
        const forYears = /\bfor\s+(?:(?:over|more than|nearly|almost|about|around|roughly|the (?:past|last))\s+)?$/i.test(head);
        const expertWith = /\b(?:expert|user|power user|practitioner|guru|ninja|enthusiast|pro)\s+with\s+(?:(?:over|more than|nearly|almost|about|around)\s+)?$/i.test(head);
        if (tight || forYears || expertWith) {
          const pre = findSkills(maskNames(head)).filter((h) => !isGenericSkill(K.skills[h.skill]?.name || ''));
          hits = (tight ? pre.slice(-1) : pre).map((h) => ({ h, shown: head.slice(h.start, h.end) }));
        }
      }
      for (const { h, shown } of hits) {
        const name = K.skills[h.skill]?.name || '';
        claims++;
        const y = Math.max(skillYears(f, h.skill), statedSkillYears(f, h.skill));
        if (value <= y + slack) continue;
        const said = bank.lines.some((l) => numbersIn(l).some((x) => sameValue(x.v, n.v)) && /\b(?:years?|yrs?)\b/i.test(l) && findSkills(l).some((x) => x.skill === h.skill));
        if (said) continue;
        add('years', n.raw + unit + ' of ' + shown, 'blocked', y ? 'Your roles that show ' + name + ' add up to about ' + round1(y) + ' years.' : 'None of your roles shows ' + name + ', so years of it cannot be claimed.');
      }
      return true;
    }
  }

  function numMatches(n: Num, nc: NumCtx, x: FactNum): boolean {
    if (n.verb) {
      if (!overlaps(nc.words, bank.linePlain[x.line])) return false;
      if (nc.dir && x.ctx.dir && nc.dir !== x.ctx.dir) return false;
      if (x.verb === n.verb) return true;
      if (x.kind === 'mult' && !x.verb && sameValue(x.v, n.v)) return true;
      return x.kind === 'pct' && sameValue(x.v, n.v === 0.5 ? 50 : (n.v - 1) * 100);
    }
    if (x.kind === 'year' || x.verb) return false;
    let ok = sameValue(x.v, n.v);
    // "1,000+ leads" when you qualified 1,200; "about 2,000" for 1,800.
    if (!ok && n.qual === 'min') ok = x.v >= n.v;
    if (!ok && n.qual === 'approx') ok = Math.abs(x.v - n.v) <= Math.abs(n.v) * 0.1;
    if (!ok) return false;
    let kindOk = false;
    if (n.kind === 'pct') kindOk = x.kind === 'pct';
    else if (n.kind === 'mult') kindOk = x.kind === 'mult';
    else if (n.kind === 'money') kindOk = (x.kind === 'money' && (!n.cur || !x.cur || n.cur === x.cur)) || (x.kind === 'count' && !!x.scaled);
    else kindOk = x.kind === 'count' || x.kind === 'money';
    if (!kindOk) return false;
    if (!overlaps(nc.words, bank.linePlain[x.line])) return false;
    // A monthly budget is not a weekly one; requests a day are not requests a second.
    for (const p of nc.per) if (!x.ctx.per.has(p)) return false;
    // A cut is not a rise.
    if (nc.dir && x.ctx.dir && nc.dir !== x.ctx.dir) return false;
    // 220 associates are not 220 engineers.
    if (nc.noun && x.ctx.noun && !sameNoun(nc.noun, x.ctx.noun)) return false;
    // Raising coverage to 75% is not raising it by 75%.
    if (nc.rel && x.ctx.rel && nc.rel !== x.ctx.rel) return false;
    return true;
  }

  function checkYear(n: Num, c: Span, add: Add) {
    if (!bank.years.has(n.v)) {
      add('number', n.raw, 'blocked', 'This year is not in your facts.');
      return;
    }
    const rel = n.start - c.start;
    const before = c.text.slice(0, rel);
    // Graduation and degree years come from your education, and a degree's year is that degree's.
    const degs = degreesIn(c.text);
    if (degs.length || /\b(?:[Gg]raduat\w*|[Cc]lass of|[Bb]atch of|[Pp]assed out|[Cc]onvocat\w*|[Aa]lumn\w*)\b/.test(c.text)) {
      let allowed = bank.eduYears;
      if (degs.length) {
        const ys = new Set<number>();
        for (const d of degs) for (const fd of bank.degrees) if (fd.year && degreeMatches(d, fd)) ys.add(fd.year);
        if (ys.size) allowed = ys;
      }
      if (allowed.size && !allowed.has(n.v)) add('number', n.raw, 'blocked', 'Your education shows ' + Array.from(allowed).sort().join(' and ') + ', not ' + n.v + '.');
      return;
    }
    // A year at an employer falls inside your dates there; the year you joined is the year you started.
    const cos = knownOrgs(bank, c.text);
    if (cos.length !== 1) return;
    const co = cos[0];
    const starts = co.roles.map((r) => r.start?.y).filter((y): y is number => !!y);
    if (!starts.length) return;
    const ends = co.roles.map((r) => (r.end === 'present' ? new Date().getFullYear() : r.end?.y)).filter((y): y is number => !!y);
    const lo = Math.min(...starts);
    const hi = Math.max(...starts, ...ends);
    if (/\b(?:[Jj]oined|[Ss]tarted\s+(?:at|with)|[Hh]ired\s+(?:at|by))\b[^.;]*$/.test(before)) {
      if (!starts.includes(n.v)) add('number', n.raw, 'blocked', 'You joined ' + co.name + ' in ' + starts.join(' and ') + '.');
    } else if (n.v < lo || n.v > hi) add('number', n.raw, 'blocked', 'Your dates at ' + co.name + ' run from ' + lo + ' to ' + hi + '.');
  }

  function checkSkills(text: string, skillsLine: boolean, add: Add, listContext = false) {
    const t = depossess(text);
    const judge = (h: SkillHit, shown: string) => {
      claims++;
      if (skillsLine) {
        if (!bank.listable.has(h.skill) && !bank.customSkills.has(normKey(shown))) add('skill', shown, 'blocked', 'Your skills list holds only skills you listed. Add it in My facts if you have it.');
      } else if (!bank.have.has(h.skill) && !bank.customSkills.has(normKey(shown)) && !titleShows(K.skills[h.skill]?.name || shown)) {
        add('skill', shown, 'blocked', 'This skill is not in your facts.');
      }
    };
    const hits = findSkills(t, skillsLine || listContext ? { listLines: new Set([0]) } : {});
    for (const h of hits) judge(h, t.slice(h.start, h.end));
    if (skillsLine || listContext) return;
    // "Proficient in Sketch": what follows a word like proficient is a list of skills, single words included.
    const PROFICIENT = /\b(?:proficient|proficiency|skilled|experienced|expert|expertise|fluent|versed|hands-on(?:\s+experience)?|working knowledge|knowledge|familiar|familiarity|comfortable|competent|adept|trained|certified)\s+(?:in|with|at|of|on)\s+/gi;
    for (const m of t.matchAll(PROFICIENT)) {
      const from = (m.index || 0) + m[0].length;
      const tail = t.slice(from).split(/[.;!?:]|\s+(?:to|which|that|where|who|for|across|at|from|while|because)\s+/)[0];
      for (const raw of tail.split(/,|\band\b|\bor\b|\/|&/)) {
        const item = raw.trim();
        if (!item || item.split(/\s+/).length > 4) continue;
        for (const h of findSkills(item, { listLines: new Set([0]) })) {
          if (normKey(item.slice(h.start, h.end)) !== normKey(item)) continue;
          if (hits.some((x) => x.skill === h.skill)) continue;
          judge(h, item);
        }
      }
    }
  }

  /** A generic skill your own titles already say: "Marketing Analyst" shows marketing analytics. Never a named tool. */
  function titleShows(name: string): boolean {
    if (!isGenericSkill(name)) return false;
    const st = (w: string) => (/^analy/.test(w) ? 'analy' : stem(w));
    const want = normKey(name).split(' ').filter((w) => w.length > 2).map(st);
    const have = new Set([...bank.titles, normKey(f.summary || '')].join(' ').split(' ').map(st));
    return want.length > 0 && want.every((w) => have.has(w));
  }

  function checkCerts(masked: string, add: Add) {
    const seen = new Set<string>();
    const flat = ' ' + bank.all.replace(/[^a-z0-9+]+/g, ' ') + ' ';
    CERT_ACRONYM.lastIndex = 0;
    for (const m of masked.matchAll(CERT_ACRONYM)) {
      const c = normKey(m[1]);
      if (seen.has(c)) continue;
      seen.add(c);
      claims++;
      if (!flat.includes(' ' + c + ' ') && !bank.certText.includes(' ' + c + ' ')) add('cert', m[1], 'blocked', 'This certificate is not in your facts.');
    }
    // "Google Analytics Individual Qualification (GAIQ)": a short name in brackets beside a certificate word.
    if (new RegExp(CERT_NOUN + '|\\bholder\\b|\\bqualified\\b', 'i').test(masked)) {
      for (const m of masked.matchAll(/\(([A-Z]{2,6}(?:-[A-Z]{1,4})?)\)/g)) {
        const c = normKey(m[1]);
        if (seen.has(c)) continue;
        seen.add(c);
        claims++;
        if (!flat.includes(' ' + c + ' ')) add('cert', m[1], 'blocked', 'This certificate is not in your facts.');
      }
    }
    for (const re of CERT_PHRASES) {
      re.lastIndex = 0;
      for (const m of masked.matchAll(re)) {
        const p = certPhrase(m[1]);
        if (!p || seen.has(p) || NOT_CERTS.has(p) || p.split(' ').every((w) => COMMON.has(w))) continue;
        seen.add(p);
        claims++;
        const words = p.split(' ').filter((w) => !CERT_WORDS.has(w));
        const held = bank.certText.includes(' ' + p + ' ') || (words.length > 0 && bank.certSets.some((set) => words.every((w) => set.has(w))));
        if (!held) add('cert', m[1].trim(), 'blocked', 'This certificate is not in your facts.');
      }
    }
  }

  function fieldHeld(w: string, fd: BankDeg): boolean {
    if (fd.words.has(w) || fd.words.has(nounStem(w)) || fd.implied.includes(w) || fd.fields.includes(w)) return true;
    const al = FIELD_ALIAS[w];
    return !!al && al.every((x) => fd.words.has(x));
  }

  function degreeMatches(d: Deg, fd: BankDeg): boolean {
    if (fd.level !== d.level) return false;
    if (d.abbr && fd.abbr && d.abbr !== fd.abbr) return false;
    if (d.abbr && !fd.abbr && d.implied.length && !d.implied.some((w) => fd.words.has(w) || fd.fields.includes(w))) return false;
    return d.fields.every((w) => fieldHeld(w, fd));
  }

  function checkDegrees(masked: string, add: Add) {
    for (const d of degreesIn(masked)) {
      claims++;
      if (bank.degrees.some((fd) => degreeMatches(d, fd))) continue;
      const fields = Array.from(new Set(d.fields));
      const shown = d.raw + (fields.length && !d.raw.toLowerCase().includes(fields[0]) ? (/\bof$/i.test(d.raw) ? ' ' : ' in ') + fields.join(' ') : '');
      add('degree', shown, 'blocked', 'This degree is not in your education.');
    }
  }

  function schoolOk(raw: string): boolean {
    const words = normKey(raw).split(' ').filter(Boolean);
    while (words.length && (COMMON.has(words[0]) || ACTION_VERBS.has(words[0]) || SCHOOL_LEAD.has(words[0]))) words.shift();
    if (!words.length) return true;
    const p = words.join(' ');
    if (bank.eduText.includes(' ' + p + ' ') || bank.allNorm.includes(' ' + p + ' ')) return true;
    // "Mumbai University" is "University of Mumbai".
    const a = p.match(/^(.+?) (university|college|institute)$/);
    if (a && bank.eduText.includes(' ' + a[2] + ' of ' + a[1] + ' ')) return true;
    const b = p.match(/^(university|college|institute) of (.+)$/);
    if (b && bank.eduText.includes(' ' + b[2] + ' ' + b[1] + ' ')) return true;
    // "NID Ahmedabad": the short name of your school, then a place in your facts.
    const toks = raw.trim().split(/\s+/).filter((x) => !SCHOOL_LEAD.has(x.toLowerCase()) && x.toLowerCase() !== 'the');
    const first = (toks[0] || '').replace(/[^A-Za-z]/g, '');
    if (/^[A-Z]{2,7}$/.test(first) && (bank.eduAcronyms.has(first) || bank.eduText.includes(' ' + first.toLowerCase() + ' '))) {
      return toks.slice(1).every((x) => {
        const w = normKey(x);
        return !w || bank.allWords.has(w) || COMMON.has(w);
      });
    }
    return false;
  }

  function checkSchools(masked: string, add: Add) {
    const seen = new Set<string>();
    const judge = (raw: string) => {
      const k = normKey(raw);
      if (!k || seen.has(k)) return;
      seen.add(k);
      const words = k.split(' ').filter((w) => !COMMON.has(w) && !SCHOOL_LEAD.has(w));
      if (!words.length) return;
      claims++;
      if (!schoolOk(raw)) add('school', raw.trim(), 'blocked', 'This school is not in your education.');
    };
    SCHOOL.lastIndex = 0;
    for (const m of masked.matchAll(SCHOOL)) {
      const words = normKey(m[1]).split(' ').filter(Boolean);
      while (words.length && (COMMON.has(words[0]) || ACTION_VERBS.has(words[0]) || SCHOOL_LEAD.has(words[0]))) words.shift();
      if (words.length < 2 && !new RegExp('^(?:' + SCHOOL_ACRO.toLowerCase() + ')$').test(words[0] || '')) continue;
      judge(m[1]);
    }
    // "Studied at NMIMS Mumbai", "Graduated from NID Ahmedabad", "alumnus of IIT Delhi".
    STUDIED.lastIndex = 0;
    for (const m of masked.matchAll(STUDIED)) judge(m[1].replace(/\s+(?:and|of|de|la)$/i, ''));
  }

  function checkEmployment(masked: string, add: Add) {
    const run = (re: RegExp, strongOf: (m: RegExpMatchArray) => boolean, orgOf: (m: RegExpMatchArray) => string) => {
      re.lastIndex = 0;
      for (const m of masked.matchAll(re)) {
        const org = orgOf(m);
        const end = (m.index || 0) + m[0].length;
        // "At Acme, I would help the team": the employer you are applying to, as an aim.
        if (companyWords && normKey(org) === companyWords && /\b(?:would|could|will|can|'d|’d|hope|hoping|look forward|plan|aim)\b/i.test(masked)) continue;
        employer(org, end, masked, add, strongOf(m));
      }
    };
    run(EMPLOY_AT, () => true, (m) => m[1]);
    run(EMPLOY_WITH, () => false, (m) => m[1]);
    run(AS_AT, () => true, (m) => m[1]);
    run(JOINED, () => true, (m) => m[1]);
    run(AT_START, () => true, (m) => m[1]);
    for (const re of [DURING, WHILE_AT, IN_MY_ROLE, MY_TIME]) run(re, (m) => m[1].toLowerCase() === 'at', (m) => m[2]);
    // "Former Swiggy analyst", "Ex-Google engineer".
    FORMER.lastIndex = 0;
    for (const m of masked.matchAll(FORMER)) {
      const org = m[1].trim();
      const words = normKey(org).split(' ');
      if (words.every((w) => COMMON.has(w) || LEVEL_SET.has(w) || JUNIOR.test(w) || bank.titleWords.includes(' ' + w + ' '))) continue;
      employer(org, (m.index || 0) + m[0].length, masked, add, true);
    }
  }

  function checkTitles(masked: string, add: Add) {
    TITLE_AT.lastIndex = 0;
    for (const m of masked.matchAll(TITLE_AT)) {
      const title = m[1].replace(/^(?:of|and|&)\s+/i, '').trim();
      const org = m[2].replace(/\s+(?:and|of|de|la)$/i, '').trim();
      const c = companyOf(bank, org);
      claims++;
      if (!c) {
        employer(org, (m.index || 0) + m[0].length, masked, add, true);
        continue;
      }
      if (!titleHeld(bank, title, c.roles)) add('title', title + ' at ' + org, 'blocked', 'Your title at ' + org + ' was ' + c.roles.map((r) => r.title).join(' and ') + '. Titles stay as in your facts.');
    }
    AS_TITLE.lastIndex = 0;
    for (const m of masked.matchAll(AS_TITLE)) {
      if (ASPIRE.test(masked.slice(0, m.index || 0))) continue;
      const title = m[1].trim();
      claims++;
      if (!titleHeld(bank, title)) add('title', title, 'blocked', 'This title is not one of your roles. Titles stay as in your facts.');
    }
    // Titles in plain words: "I am a senior marketing analyst", "I worked as a data scientist at Lumos".
    LOOSE_LEAD.lastIndex = 0;
    for (const m of masked.matchAll(LOOSE_LEAD)) {
      if (ASPIRE.test(masked.slice(0, m.index || 0))) continue;
      const from = (m.index || 0) + m[0].length;
      const rest = masked.slice(from);
      const toks: { w: string; end: number }[] = [];
      for (const t of rest.matchAll(/[A-Za-z][\w&/+'’-]*/g)) {
        if (toks.length >= 5) break;
        const gap = rest.slice(toks.length ? toks[toks.length - 1].end : 0, t.index);
        if (toks.length && !/^\s+$/.test(gap)) break;
        if (!toks.length && gap.trim()) break;
        toks.push({ w: t[0], end: (t.index || 0) + t[0].length });
      }
      let idx = -1;
      for (let k = 0; k < Math.min(toks.length, 4); k++) {
        const w = toks[k].w.toLowerCase();
        if (/^(?:at|in|with|for|on|who|and|or|to|of|from|since)$/.test(w)) break;
        if (ROLE_SET.has(w) || ROLE_SET.has(w.replace(/s$/, ''))) idx = k;
      }
      if (idx < 0) continue;
      const claim = toks.slice(0, idx + 1).map((t) => t.w).join(' ');
      const om = rest.slice(toks[idx].end).match(new RegExp('^\\s+(?:at|with|for)\\s+' + ORG));
      looseTitle(claim, om ? om[1].replace(/\s+(?:and|of|de|la)$/i, '').trim() : undefined, add);
    }
  }

  function looseTitle(claim: string, org: string | undefined, add: Add) {
    claims++;
    const c = org ? companyOf(bank, org) : undefined;
    if (org && !c) return;
    const pool = c ? c.roles.map((r) => normKey(r.title)) : [...bank.titles, bank.identity].filter(Boolean);
    if (titleHeldIn(pool, claim)) return;
    const words = normKey(claim).split(' ').filter(Boolean);
    const where = c ? ' at ' + c.name : '';
    for (const w of words) {
      if (LEVEL_SET.has(w) && !pool.some((t) => (' ' + t + ' ').includes(' ' + w + ' '))) {
        add('title', claim, 'blocked', 'None of your titles' + where + ' says ' + w + '. Titles use only the levels you hold.');
        return;
      }
    }
    const noun = (words[words.length - 1] || '').replace(/s$/, '');
    const withNoun = pool.filter((t) => t.split(' ').some((x) => x.replace(/s$/, '') === noun));
    if (!withNoun.length) {
      add('title', claim, 'blocked', c ? 'Your title' + where + ' was ' + c.roles.map((r) => r.title).join(' and ') + '. Titles stay as in your facts.' : 'None of your roles is a ' + noun + '. Titles stay as in your facts.');
      return;
    }
    if (withNoun.every((t) => JUNIOR.test(t)) && !JUNIOR.test(claim)) add('title', claim, 'blocked', 'Your title' + where + ' was ' + withNoun[0] + '. Keep the word that sets its level.');
  }

  function checkLeadership(masked: string, add: Add, scope?: string) {
    const m = masked.match(LEAD) || masked.match(LEAD2) || masked.match(LEAD3);
    if (!m) return;
    claims++;
    const claim = m[0].trim();
    if (!bank.leads) {
      add('lead', claim, 'blocked', 'Leading people is not in your facts. Add it to a role in My facts if it is true.');
      return;
    }
    // Led a team at Salesforce only if a Salesforce role shows it.
    const at = m.index || 0;
    const c = clauses(masked).find((x) => x.start <= at && at < x.end);
    const cos = c ? knownOrgs(bank, c.text) : [];
    let groups: string[] | undefined;
    let where = '';
    if (cos.length === 1) {
      groups = cos[0].idx.map((x) => 'r' + x);
      where = 'at ' + cos[0].name;
    } else if (scope) {
      groups = [scope];
      where = 'in this role';
    }
    if (groups && !groups.some((g) => bank.groupLeads.get(g))) add('lead', claim, 'blocked', 'Your facts show leading people in another role, not ' + where + '.');
  }

  function checkAwards(masked: string, add: Add) {
    const flat = bank.all.replace(/[\s-]+/g, '');
    AWARD.lastIndex = 0;
    for (const m of masked.matchAll(AWARD)) {
      const w = m[1];
      // "I champion accessibility": a verb, not a title.
      if (/^champion/i.test(w) && !/^C/.test(w)) continue;
      if (/^Champion/.test(w) && /(?:^|[.!?]\s+)$/.test(masked.slice(0, m.index || 0)) && /^\s+(?:of|for)\b/i.test(masked.slice((m.index || 0) + w.length))) continue;
      claims++;
      const key = w.toLowerCase().replace(/[\s-]+/g, '').replace(/s$/, '').replace(/medallist/, 'medalist');
      if (!flat.includes(key) && !flat.replace(/medallist/g, 'medalist').includes(key)) add('award', w, 'blocked', 'This award or rank is not in your facts.');
    }
    WON.lastIndex = 0;
    for (const m of masked.matchAll(WON)) {
      claims++;
      const p = normKey(m[1]);
      if (!bank.allNorm.includes(' ' + p + ' ')) add('award', m[1], 'blocked', 'This award is not in your facts.');
    }
  }

  function checkNames(masked: string, i: number, add: Add) {
    const re = /\b[A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*)*/g;
    let wm: RegExpExecArray | null;
    const flagged = new Set(issues.filter((x) => x.block === i).map((x) => x.claim.toLowerCase()));
    while ((wm = re.exec(masked))) {
      const w = wm[0];
      const startOfSentence = wm.index === 0 || /[.!?:;•]\s*$/.test(masked.slice(0, wm.index));
      if (startOfSentence && !w.includes(' ') && (ACTION_VERBS.has(w.toLowerCase()) || /^[A-Z][a-z]+(?:-[a-z]+)*$/.test(w))) continue;
      if (flagged.has(w.toLowerCase())) continue;
      const parts = w.replace(/[.']+$/, '').split(/\s+/).filter((x, k) => !COMMON.has(x.toLowerCase().replace(/[.']/g, '')) && !(k === 0 && startOfSentence && ACTION_VERBS.has(x.toLowerCase())));
      if (!parts.length) continue;
      const phrase = parts.join(' ');
      if (phrase.length < 3) continue;
      const pl = phrase.toLowerCase();
      if (bank.all.includes(pl) || companyWords.includes(normKey(pl)) || jobWords.includes(normKey(pl))) continue;
      if (parts.every((x) => bank.all.includes(x.toLowerCase()) || companyWords.split(' ').includes(normKey(x)) || K.skillByName.has(x.toLowerCase()))) continue;
      if (findSkills(phrase).length) continue;
      if (flagged.has(pl)) continue;
      claims++;
      add('name', phrase, 'check', 'This name is not in your facts. Check it is right.');
    }
  }

  // One issue per claim per line.
  const seen = new Set<string>();
  const unique = issues.filter((x) => {
    const k = x.block + '|' + x.kind + '|' + x.claim.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { ok: !unique.some((x) => x.level === 'blocked'), claims, issues: unique };
}

/** Plain text checked the same way: for letters, emails and AI wording. */
export function checkText(text: string, f: Facts, ctx: TruthContext = {}): TruthReport {
  const blocks: Block[] = text.split(/\n+/).filter((l) => l.trim()).map((l) => ({ kind: 'para', text: l }));
  return checkTruth(blocks, f, ctx);
}
