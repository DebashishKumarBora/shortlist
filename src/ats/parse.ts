// The CV parser: finds contact details, sections, roles with dates, education and skills, from one reading of a CV.
import { findSkills, kb } from '../core/kb.ts';
import { parseLocation } from '../core/location.ts';
import { degreeLevelOf, titleInfo } from '../core/extract.ts';
import { cleanChars, plainDashes } from '../core/text.ts';
import { dateOnly, findRanges, singleDates, totalYears, type YM } from './dates.ts';
import type { Line } from './doc.ts';
import { startsWithActionVerb } from './lexicon.ts';

export type SectionKind =
  | 'summary' | 'experience' | 'education' | 'skills' | 'projects' | 'certifications' | 'awards'
  | 'publications' | 'languages' | 'volunteer' | 'interests' | 'personal' | 'references' | 'contact' | 'other';

export interface Role {
  title?: string;
  company?: string;
  location?: string;
  start?: YM;
  end?: YM | 'present';
  dateText?: string;
  bullets: string[];
  line: number;
}

export interface Education {
  text: string;
  degree?: string;
  level?: number;
  school?: string;
  year?: number;
  grade?: string;
}

export interface CvProfile {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  country?: string;
  linkedin?: string;
  github?: string;
  links: string[];
  headline?: string;
  summary?: string;
  sections: { kind: SectionKind; title: string; line: number; standard: boolean }[];
  roles: Role[];
  education: Education[];
  skills: number[];
  listed: number[];
  evidence: Record<number, { inRoles: number; latestEnd?: number; inProjects: boolean }>;
  rawSkills: string[];
  certs: string[];
  languages: string[];
  personal: string[];
  totalYears: number;
  words: number;
  lines: string[];
}

const SECTION_WORDS: [SectionKind, string[]][] = [
  ['experience', ['experience', 'work experience', 'professional experience', 'employment history', 'employment', 'work history', 'career history', 'relevant experience', 'professional background', 'experience summary', 'internships', 'internship', 'internship experience', 'industrial experience', 'positions held', 'job history', 'professional history', 'work experience and internships', 'experience and internships', 'career', 'employment record', 'industry experience', 'professional experiences', 'work experiences']],
  ['education', ['education', 'academic background', 'academic qualifications', 'educational qualifications', 'educational qualification', 'qualifications', 'academics', 'education and training', 'education and certifications', 'academic details', 'scholastic profile', 'educational background', 'academic profile', 'academic qualification', 'education details', 'academic credentials']],
  ['skills', ['skills', 'technical skills', 'key skills', 'core skills', 'core competencies', 'competencies', 'areas of expertise', 'expertise', 'skills and tools', 'tools', 'technologies', 'tech stack', 'technical proficiencies', 'skill set', 'skillset', 'it skills', 'computer skills', 'software skills', 'professional skills', 'key competencies', 'strengths', 'toolkit', 'tools and technologies', 'skills and abilities', 'technical expertise', 'skills summary', 'relevant skills', 'skills and competencies', 'technical competencies']],
  ['summary', ['summary', 'professional summary', 'profile', 'professional profile', 'career summary', 'career objective', 'objective', 'about me', 'about', 'executive summary', 'personal statement', 'overview', 'career profile', 'introduction', 'profile summary', 'summary of qualifications', 'professional overview', 'career overview']],
  ['projects', ['projects', 'academic projects', 'personal projects', 'key projects', 'project experience', 'selected projects', 'side projects', 'portfolio', 'project work', 'major projects', 'notable projects']],
  ['certifications', ['certifications', 'certificates', 'licenses', 'licenses and certifications', 'licences', 'certification', 'courses', 'training', 'trainings', 'professional development', 'courses and certifications', 'online courses', 'certifications and training', 'licenses and certificates', 'accreditations']],
  ['awards', ['awards', 'honors', 'honours', 'achievements', 'accomplishments', 'awards and achievements', 'recognition', 'scholarships', 'honors and awards', 'key achievements']],
  ['publications', ['publications', 'research', 'papers', 'research experience', 'research and publications']],
  ['languages', ['languages', 'language proficiency', 'languages known', 'language skills']],
  ['volunteer', ['volunteer', 'volunteering', 'volunteer experience', 'community service', 'extracurricular', 'extracurricular activities', 'extra curricular activities', 'leadership and activities', 'activities', 'positions of responsibility', 'leadership', 'leadership experience']],
  ['interests', ['interests', 'hobbies', 'hobbies and interests', 'personal interests']],
  ['personal', ['personal details', 'personal information', 'personal data', 'declaration', 'personal particulars']],
  ['references', ['references', 'referees']],
  ['contact', ['contact', 'contact information', 'contact details']],
];

const SECTION_MAP = new Map<string, SectionKind>();
for (const [k, words] of SECTION_WORDS) for (const w of words) SECTION_MAP.set(w, k);

const BULLET = /^\s*([•·▪●◦○■□✓✔➢➤►▶◆◇*\-–\u2014>]|\d{1,2}[.)])\s+/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{3,5}(?:[\s.-]?\d{2,4})?/g;

export function headingKey(text: string): string {
  let t = cleanChars(text).trim();
  // "E X P E R I E N C E" style letter spacing.
  if (/^([A-Za-z]\s){3,}[A-Za-z]$/.test(t)) t = t.replace(/\s/g, '');
  return t.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function sectionOf(text: string): SectionKind | null {
  const raw = text.trim();
  if (!raw || raw.length > 48) return null;
  if (BULLET.test(raw)) return null;
  if (/[.!?]$/.test(raw) && raw.split(/\s+/).length > 3) return null;
  if (/:/.test(raw) && raw.indexOf(':') < raw.length - 1) {
    const head = raw.slice(0, raw.indexOf(':'));
    const k = SECTION_MAP.get(headingKey(head));
    return k && head.split(/\s+/).length <= 4 ? k : null;
  }
  const key = headingKey(raw);
  if (!key || key.split(' ').length > 5) return null;
  return SECTION_MAP.get(key) || null;
}

function isBullet(t: string) {
  return BULLET.test(t);
}

function stripBullet(t: string) {
  return t.replace(BULLET, '').trim();
}

function phoneIn(text: string): string | undefined {
  PHONE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PHONE.exec(text))) {
    const s = m[0].trim();
    const digits = s.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 13) continue;
    if (/^(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}$/.test(s)) continue;
    if (/^(19|20)\d{2}(19|20)\d{2}$/.test(digits)) continue;
    return s;
  }
  return undefined;
}

const NAME_STOP = /\b(curriculum|vitae|resume|résumé|cv|profile|contact|page|email|phone|mobile|address|linkedin|github|portfolio)\b/i;

function looksLikeName(t: string): boolean {
  const s = t.replace(/[|•·,]+.*$/, '').trim();
  if (!s || s.length > 40 || /\d|@|\//.test(s) || NAME_STOP.test(s)) return false;
  const words = s.split(/\s+/);
  if (words.length < 2 || words.length > 4) return false;
  if (sectionOf(s)) return false;
  const ti = titleInfo(s);
  if (ti.role && words.length <= 3 && kb().roles.has(words[words.length - 1].toLowerCase())) return false;
  // Letters from any alphabet: José, Søren, Zoë, Ólafur and O'Brien are names too.
  return words.every((w) => /^\p{Lu}[\p{L}\p{M}'’.-]*$/u.test(w) || /^\p{Lu}+$/u.test(w) || /^\p{Ll}{1,3}$/u.test(w));
}

function splitSegments(text: string): string[] {
  return plainDashes(text)
    .split(/\s{3,}|\t|\s[|•·]\s|\s\|\s?|\s-\s|\s@\s|\bat\b(?=\s+[A-Z])|,\s(?=[A-Z][a-z])|,\s(?=[A-Z]{2,}[\s,]|[A-Z]{2,}$)|\s{2}(?=[A-Z(])/)
    .map((s) => s.replace(/^[\s,|:()-]+|[\s,|:()-]+$/g, '').trim())
    .filter((s) => s.length > 1);
}

const COMPANY_HINT = /\b(inc|llc|ltd|limited|pvt|private|plc|gmbh|corp|corporation|company|co\.|technologies|technology|solutions|systems|services|group|labs|bank|university|institute|college|consulting|consultants|software|studio|studios|agency|partners|associates|foundation|ventures|capital|health|hospital|media|networks|industries|enterprises|international|global|analytics|infotech|digital)\b/i;

function scoreTitle(s: string): number {
  const ti = titleInfo(s);
  let n = 0;
  if (ti.role) n += 2;
  if (ti.family !== 'other') n += 1;
  if (ti.seniority) n += 0.5;
  if (COMPANY_HINT.test(s)) n -= 1.5;
  if (s.split(/\s+/).length > 7) n -= 1;
  return n;
}

function scoreCompany(s: string): number {
  let n = 0;
  if (COMPANY_HINT.test(s)) n += 2;
  if (/^[A-Z0-9]/.test(s)) n += 0.5;
  if (titleInfo(s).role) n -= 1.5;
  if (s.split(/\s+/).length > 6) n -= 1;
  return n;
}

function isPlace(s: string): boolean {
  if (/^(remote|hybrid|on-?site|work from home|wfh)$/i.test(s.trim())) return true;
  const p = parseLocation(s);
  return p.places.length > 0 && s.split(/\s+/).length <= 5 && !COMPANY_HINT.test(s) && scoreTitle(s) < 2;
}

function fillRole(role: Role, headers: string[]) {
  const segs: string[] = [];
  for (const h of headers) {
    let t = h;
    const r = findRanges(t)[0];
    if (r) {
      if (!role.start) {
        role.start = r.start;
        role.end = r.end;
        role.dateText = r.raw.trim();
      }
      t = t.slice(0, r.index) + '   ' + t.slice(r.index + r.raw.length);
    } else if (!role.start) {
      const singles = singleDates(t);
      if (singles.length === 1 && dateOnly(t)) {
        role.start = singles[0];
        role.end = singles[0];
        role.dateText = t.trim();
        t = '';
      }
    }
    segs.push(...splitSegments(t));
  }
  const rest: string[] = [];
  for (const s of segs) {
    if (!role.location && isPlace(s)) role.location = s;
    else rest.push(s);
  }
  if (!rest.length) return;
  if (rest.length === 1) {
    if (scoreTitle(rest[0]) >= 2) role.title = rest[0];
    else role.company = rest[0];
    return;
  }
  let bestT = -1;
  let bestTS = -Infinity;
  rest.forEach((s, i) => {
    const sc = scoreTitle(s) - i * 0.05;
    if (sc > bestTS) {
      bestTS = sc;
      bestT = i;
    }
  });
  let bestC = -1;
  let bestCS = -Infinity;
  rest.forEach((s, i) => {
    if (i === bestT) return;
    const sc = scoreCompany(s) - i * 0.05;
    if (sc > bestCS) {
      bestCS = sc;
      bestC = i;
    }
  });
  if (bestTS >= 1) role.title = rest[bestT];
  if (bestC >= 0) role.company = rest[bestC];
  if (!role.title && bestT >= 0 && bestT !== bestC) role.title = rest[bestT];
}

const DANGLING = /(\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*)?(?:19|20)\d{2}\s*[-\u2013\u2014]\s*((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?)?\s*$/i;
const LEAD = /^\s*((?:19|20)\d{2}|present|current|now|till date|to date|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*(?:19|20)\d{2})\b/i;

/** Narrow date columns wrap "Jan 2021 -" onto one line and "Present" onto the next. Put them back together. */
export function joinSplitDates(lines: string[]): string[] {
  const out = lines.slice();
  for (let i = 0; i + 1 < out.length; i++) {
    const segs = out[i].split(/(\s{3,})/);
    const first = segs[0];
    if (!DANGLING.test(first) || findRanges(first).length) continue;
    const next = out[i + 1];
    const m = next.match(LEAD);
    if (!m) continue;
    segs[0] = first.trimEnd() + ' ' + m[1];
    out[i] = segs.join('');
    out[i + 1] = next.slice(m[0].length).replace(/^\s+/, '');
  }
  return out;
}

function parseRoles(lines: string[], offset: number, meta: (Line | undefined)[] = []): Role[] {
  const roles: Role[] = [];
  const xs = meta.map((m) => m?.x).filter((x): x is number => typeof x === 'number');
  const baseX = xs.length ? Math.min(...xs) : undefined;
  const isDesc = (t: string, i: number) => {
    if (isBullet(t)) return true;
    const m = meta[i];
    const words = t.split(/\s+/).length;
    if (baseX !== undefined && m?.x !== undefined && m.x > baseX + 6 && !findRanges(t).length) {
      const seg = splitSegments(t)[0] || t;
      const roleHeader = scoreTitle(seg) >= 2 && words <= 14 && !startsWithActionVerb(t);
      if (!roleHeader && !(COMPANY_HINT.test(t) && words <= 8)) return true;
    }
    if (startsWithActionVerb(t) && words >= 4 && !findRanges(t).length) return true;
    if (/[.;]$/.test(t) && words > 6) return true;
    return words > 14;
  };
  interface Group {
    headers: string[];
    bullets: string[];
    line: number;
    hasDate: boolean;
  }
  const groups: Group[] = [];
  let cur: Group | null = null;
  const startGroup = (i: number): Group => {
    const g: Group = { headers: [], bullets: [], line: offset + i, hasDate: false };
    groups.push(g);
    return g;
  };
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    const hasDate = findRanges(t).length > 0 || dateOnly(t);
    const headerish = !isDesc(t, i) && t.length <= 150;
    if (headerish) {
      const c: Group | null = cur;
      const joinDate = c !== null && dateOnly(t) && !c.hasDate && c.bullets.length === 0;
      if (!joinDate && (c === null || c.bullets.length > 0 || (hasDate && c.hasDate) || c.headers.length >= 3)) cur = startGroup(i);
      const g = cur as Group;
      g.headers.push(t);
      if (hasDate) g.hasDate = true;
    } else {
      if (!cur) cur = startGroup(i);
      cur.bullets.push(stripBullet(t));
    }
  }
  // A sentence that landed among a role's header lines ("Cleaned survey data in Excel and presented findings") is a bullet.
  const sentenceLike = (t: string) => {
    const words = t.split(/\s+/);
    if (words.length < 6 || findRanges(t).length || /\s[|•·]\s/.test(t)) return false;
    const lower = words.filter((w) => /^[a-z]/.test(w)).length;
    return lower / words.length >= 0.5;
  };
  for (const g of groups) {
    if (g.headers.length > 1) {
      const moved = g.headers.slice(1).filter(sentenceLike);
      if (moved.length) {
        g.headers = g.headers.filter((h, k) => k === 0 || !moved.includes(h));
        g.bullets = [...moved.map(stripBullet), ...g.bullets];
      }
    }
    const role: Role = { bullets: g.bullets, line: g.line };
    fillRole(role, g.headers);
    if (!role.start && g.bullets.length) {
      const first = g.bullets.slice(0, 2).find((b) => findRanges(b).length);
      if (first) fillRole(role, [first]);
    }
    if (role.title || role.company || role.start) roles.push(role);
    else if (roles.length) roles[roles.length - 1].bullets.push(...g.headers, ...g.bullets);
  }
  return roles;
}

const DEGREE_WORDS = /\b(bachelor|master|b\.?\s?tech|m\.?\s?tech|b\.?e\.?|m\.?e\.?|b\.?sc|m\.?sc|b\.?com|m\.?com|bba|mba|bca|mca|ph\.?d|doctorate|diploma|b\.?a\.?|m\.?a\.?|b\.?s\.?|m\.?s\.?|associate|pgdm|hsc|ssc|class (x|xii|10|12)|10th|12th|higher secondary|secondary|high school|matriculation|intermediate|a-levels|gcse|cbse|icse|bachelors|masters|graduation|post graduation|llb|llm|mbbs|md|pharm|b\.?pharm|m\.?pharm|b\.?arch|m\.?arch|b\.?\s?des|m\.?\s?des|bfa|mfa|b\.?\s?ed|m\.?\s?ed|bhm|bds|mds|b\.?\s?voc|gnm|anm|d\.?\s?pharm|pgdm|pgdbm)\b/i;
const SCHOOL_WORDS = /\b(university|universiteit|universidad|institute|college|school|academy|iit|nit|iiit|iim|bits|polytechnic|vidyalaya|faculty)\b/i;

function parseEducation(lines: string[]): Education[] {
  const out: Education[] = [];
  let cur: Education | null = null;
  for (const raw of lines) {
    const t = stripBullet(raw);
    if (!t) continue;
    const deg = DEGREE_WORDS.test(t);
    const school = SCHOOL_WORDS.test(t);
    if (deg && (!cur || cur.degree)) {
      cur = { text: t };
      out.push(cur);
    } else if (!cur && school) {
      cur = { text: t };
      out.push(cur);
    } else if (cur) cur.text += ' | ' + t;
    if (!cur) continue;
    if (deg && !cur.degree) {
      cur.degree = splitSegments(t).find((s) => DEGREE_WORDS.test(s)) || t;
      cur.level = degreeLevelOf(t);
    }
    if (school && !cur.school) cur.school = splitSegments(t).find((s) => SCHOOL_WORDS.test(s)) || t;
    const years = singleDates(t).map((d) => d.y);
    if (years.length) cur.year = Math.max(cur.year || 0, ...years);
    const g = t.match(/\b(cgpa|gpa|cpi|sgpa)\s*:?\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:\/\s*(\d{1,2}(?:\.\d)?))?|\b(\d{2}(?:\.\d{1,2})?)\s*%/i);
    if (g && !cur.grade) cur.grade = g[0];
  }
  return out;
}

const PERSONAL = /\b(date of birth|d\.?o\.?b\.?|birth ?date|marital status|married|unmarried|single|religion|nationality|gender|sex:|caste|father'?s name|mother'?s name|passport no|blood group|age\s*:)\b/i;

/** Parse one reading of a CV into a profile. */
export function parseCv(input: Line[], now = new Date()): CvProfile {
  const kept = input.filter((l) => l.text.trim());
  const lines = joinSplitDates(kept.map((l) => cleanChars(l.text).replace(/\s+$/, '')));
  for (let i = lines.length - 1; i >= 0; i--) if (!lines[i].trim()) lines[i] = ' ';
  input = kept;
  const text = lines.join('\n');
  const prof: CvProfile = {
    links: [], sections: [], roles: [], education: [], skills: [], listed: [], evidence: {}, rawSkills: [], certs: [],
    languages: [], personal: [], totalYears: 0, words: (text.match(/\S+/g) || []).length, lines,
  };
  const email = text.match(EMAIL);
  if (email) prof.email = email[0];
  prof.phone = phoneIn(text.slice(0, 1500)) || phoneIn(text);
  const li = text.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_%-]+/i);
  if (li) prof.linkedin = li[0];
  const gh = text.match(/(?:https?:\/\/)?github\.com\/[A-Za-z0-9_-]+/i);
  if (gh) prof.github = gh[0];
  prof.links = Array.from(new Set((text.match(/(?:https?:\/\/|www\.)[^\s|,)]+/gi) || []).slice(0, 8)));

  // Sections
  const bodySizes = input.map((l) => l.size || 0).filter(Boolean).sort((a, b) => a - b);
  const body = bodySizes.length ? bodySizes[Math.floor(bodySizes.length / 2)] : 0;
  const marks: { kind: SectionKind; title: string; line: number; standard: boolean }[] = [];
  lines.forEach((t, i) => {
    const k = sectionOf(t);
    if (k) {
      marks.push({ kind: k, title: t.trim().replace(/:.*$/, ''), line: i, standard: true });
      return;
    }
    const l = input[i];
    const short = t.trim().split(/\s+/).length <= 4 && t.trim().length <= 36 && !/\d|@/.test(t) && !isBullet(t);
    const loud = l && ((l.size && body && l.size >= body + 1.5 && (l.bold || t === t.toUpperCase())) || (t === t.toUpperCase() && l.bold && t.trim().length >= 4));
    if (short && loud && i > 2 && !looksLikeName(t)) marks.push({ kind: 'other', title: t.trim(), line: i, standard: false });
  });
  prof.sections = marks;
  const firstSection = marks.length ? marks[0].line : Math.min(lines.length, 8);
  const ranges = marks.map((m, i) => ({ ...m, end: i + 1 < marks.length ? marks[i + 1].line : lines.length }));
  const linesOf = (kind: SectionKind) => ranges.filter((r) => r.kind === kind).flatMap((r) => {
    const first = lines[r.line];
    const tail = first.includes(':') ? first.slice(first.indexOf(':') + 1).trim() : '';
    return [...(tail ? [tail] : []), ...lines.slice(r.line + 1, r.end)];
  });

  // Header block: name, headline, location
  const header = lines.slice(0, Math.max(1, Math.min(firstSection, 10)));
  const sizes = input.slice(0, header.length).map((l) => l.size || 0);
  const maxSize = Math.max(0, ...sizes);
  let nameIdx = -1;
  if (maxSize > 0) nameIdx = header.findIndex((t, i) => sizes[i] === maxSize && looksLikeName(t));
  if (nameIdx < 0) nameIdx = header.findIndex((t) => looksLikeName(t));
  if (nameIdx < 0 && lines.length && looksLikeName(lines[0].split(/[|•,]/)[0])) nameIdx = 0;
  if (nameIdx >= 0) prof.name = header[nameIdx].replace(/[|•·,].*$/, '').trim();
  else {
    // Sidebar layouts put the name after the first sections: take the biggest name-like line on page one.
    const big = input
      .map((l, i) => ({ l, i }))
      .filter(({ l, i }) => (l.page ?? 1) === 1 && looksLikeName(lines[i]))
      .sort((a, b) => (b.l.size || 0) - (a.l.size || 0))[0];
    if (big && (big.l.size || 0) >= (body || 0) + 3) {
      prof.name = lines[big.i].replace(/[|•·,].*$/, '').trim();
      nameIdx = big.i;
      const after = lines[big.i + 1];
      if (after && !prof.headline && scoreTitle(after) >= 2 && after.length < 80) prof.headline = after.trim();
    }
  }
  for (let i = 0; i < header.length; i++) {
    if (i === nameIdx) continue;
    const t = header[i];
    if (!prof.headline && !EMAIL.test(t) && !phoneIn(t) && scoreTitle(t.split(/[|•]/)[0]) >= 2 && t.length < 80) prof.headline = t.split(/[|•]/)[0].trim();
    if (!prof.location) {
      for (const seg of t.split(/[|•·]|\s{3,}/)) {
        if (EMAIL.test(seg) || phoneIn(seg) || /linkedin|github|http/i.test(seg)) continue;
        const p = parseLocation(seg);
        if (p.places.length && seg.trim().split(/\s+/).length <= 6) {
          prof.location = seg.trim();
          prof.country = p.places[0].country;
          break;
        }
      }
    }
  }
  if (!prof.location) {
    for (const t of [...linesOf('contact'), ...lines.slice(0, 14)]) {
      if (EMAIL.test(t) || phoneIn(t) || /linkedin|github|http/i.test(t) || t.length > 60) continue;
      const p = parseLocation(t);
      if (p.places.length && t.trim().split(/\s+/).length <= 6 && !sectionOf(t) && scoreTitle(t) < 2) {
        prof.location = t.trim();
        prof.country = p.places[0].country;
        break;
      }
    }
  }
  const summaryLines = linesOf('summary');
  if (summaryLines.length) prof.summary = summaryLines.join(' ').slice(0, 1200);

  // Experience
  const expRanges = ranges.filter((r) => r.kind === 'experience');
  for (const r of expRanges) prof.roles.push(...parseRoles(lines.slice(r.line + 1, r.end), r.line + 1, input.slice(r.line + 1, r.end)));
  if (!expRanges.length) {
    // No heading at all: look for date-anchored roles anywhere outside education.
    const eduLines = new Set(ranges.filter((r) => r.kind === 'education').flatMap((r) => Array.from({ length: r.end - r.line }, (_, k) => r.line + k)));
    const loose = lines.map((t, i) => (eduLines.has(i) ? '' : t));
    const guess = parseRoles(loose.slice(firstSection), firstSection, input.slice(firstSection)).filter((x) => x.start && (x.title || x.company));
    if (guess.length >= 2) prof.roles = guess;
  }
  prof.totalYears = totalYears(prof.roles.filter((r) => !/intern|trainee/i.test(r.title || '')), now);

  // Education
  const eduLines = linesOf('education');
  prof.education = parseEducation(eduLines.length ? eduLines : lines.filter((t) => DEGREE_WORDS.test(t) && SCHOOL_WORDS.test(t)));

  // Skills
  const skillRanges = ranges.filter((r) => r.kind === 'skills');
  const listSet = new Set<number>();
  for (const r of skillRanges) for (let i = r.line; i < r.end; i++) listSet.add(i);
  const skip = new Set<number>(nameIdx >= 0 ? [nameIdx] : []);
  const hits = findSkills(text, { listLines: listSet, skipLines: skip });
  const listed = new Set<number>();
  const all = new Set<number>();
  const roleOfLine = new Map<number, number>();
  prof.roles.forEach((r, idx) => {
    const end = idx + 1 < prof.roles.length ? prof.roles[idx + 1].line : (expRanges.find((x) => x.line < r.line && x.end > r.line)?.end ?? r.line + 1 + r.bullets.length + 3);
    for (let i = r.line; i < end; i++) roleOfLine.set(i, idx);
  });
  const projectLines = new Set(ranges.filter((r) => r.kind === 'projects').flatMap((r) => Array.from({ length: r.end - r.line }, (_, k) => r.line + k)));
  for (const h of hits) {
    all.add(h.skill);
    if (listSet.has(h.line)) listed.add(h.skill);
    const ev = (prof.evidence[h.skill] = prof.evidence[h.skill] || { inRoles: 0, inProjects: false });
    const ri = roleOfLine.get(h.line);
    if (ri !== undefined) {
      ev.inRoles++;
      const r = prof.roles[ri];
      const endY = r.end === 'present' ? now.getFullYear() : r.end?.y ?? r.start?.y;
      if (endY && (!ev.latestEnd || endY > ev.latestEnd)) ev.latestEnd = endY;
    }
    if (projectLines.has(h.line)) ev.inProjects = true;
  }
  prof.skills = Array.from(all);
  prof.listed = Array.from(listed);
  const known = new Set(prof.skills.map((id) => kb().skills[id].name.toLowerCase()));
  for (const r of skillRanges) {
    for (const t of lines.slice(r.line + 1, r.end)) {
      const body2 = t.includes(':') && t.indexOf(':') < 30 ? t.slice(t.indexOf(':') + 1) : t;
      for (const part of body2.split(/[,|•·;/]|\s{3,}/)) {
        const s = stripBullet(part).trim();
        if (s && s.length <= 32 && s.split(/\s+/).length <= 4 && !known.has(s.toLowerCase()) && !findSkills(s, { listLines: new Set([0]) }).length) prof.rawSkills.push(s);
      }
    }
  }
  prof.rawSkills = Array.from(new Set(prof.rawSkills)).slice(0, 40);

  // Certifications, languages, personal details
  prof.certs = linesOf('certifications').map(stripBullet).filter((t) => t.length > 2).slice(0, 20);
  const langLines = linesOf('languages');
  const inline = lines.find((t) => /^languages?\s*(known)?\s*:/i.test(t.trim()));
  const langText = [...langLines, inline ? inline.split(':').slice(1).join(':') : ''].join(',');
  prof.languages = Array.from(new Set(langText.split(/[,|•;\n]/).map((s) => stripBullet(s).replace(/\(.*?\)|-.*$/, '').trim()).filter((s) => /^[A-Za-z]{3,15}$/.test(s)))).slice(0, 10);
  prof.personal = lines.filter((t) => PERSONAL.test(t)).slice(0, 6);
  return prof;
}
