// Reads a job description the way a recruiter does: what is required, what is a bonus, what the job is about.
import { findSkills, kb } from './kb.ts';
import { degreeRequired, yearsRequired, visaInfo } from './extract.ts';
import { STOP, tokenize, plainDashes } from './text.ts';

export type JdSection = 'req' | 'pref' | 'resp' | 'about' | 'benefits' | 'other';

export interface JdInfo {
  sections: { kind: JdSection; title: string; text: string }[];
  req: number[];
  pref: number[];
  all: number[];
  /** how often each skill appears, for weighting */
  freq: Map<number, number>;
  years?: number;
  degree?: number;
  degreeSoft: boolean;
  visa?: 'yes' | 'no';
  keywords: string[];
  certs: string[];
  reqText: string;
}

const HEADS: [JdSection, RegExp][] = [
  ['pref', /^(preferred|bonus|nice[- ]to[- ]have|nice to haves|good to have|pluses|plus points|extra credit|desired|desirable|it'?s a plus|preferred (skills|qualifications|experience)|bonus points|you might also have|ideally)/i],
  ['req', /^(requirements?|qualifications?|minimum qualifications|basic qualifications|required (skills|qualifications|experience)|must[- ]haves?|what (you|we)('ll| will)? (need|bring|look for|are looking for|expect)|what you bring|who you are|about you|you (have|are|bring|will have|should have)|skills( and | & )experience|skills|key skills|technical skills|experience( required)?|your (profile|skills|background|experience)|desired candidate profile|candidate profile|eligibility|we('re| are) looking for|ideal candidate|the ideal candidate|what makes you a (great|good) fit|you('ll)? be a great fit|competencies|knowledge,? skills)/i],
  ['resp', /^(responsibilities|key responsibilities|duties|job description|role description|what you('ll| will) do|what you('ll| will) be doing|the role|your role|in this role|day[- ]to[- ]day|your (mission|impact)|what the job involves|role and responsibilities|you will|job responsibilities|key result areas|kras)/i],
  ['benefits', /^(benefits|perks|what we offer|we offer|compensation|salary|pay|why (join|work)|what('s| is) in it for you|our offer|package)/i],
  ['about', /^(about (us|the company|the team|[A-Z][\w& ]+)|who we are|our (company|mission|story|team)|company (overview|description)|equal (opportunity|employment)|eeo|diversity|accommodations?|privacy)/i],
];

function headingKind(line: string): JdSection | null {
  if (/^\s*([•·▪●◦✓➢►*-]|\d{1,2}[.)])\s/.test(line)) return null;
  const l = line.replace(/^[#*\s]+/, '').replace(/[:*\s]+$/, '').trim();
  if (!l || l.length > 60 || l.split(/\s+/).length > 7) return null;
  if (/[.!?]$/.test(line.trim()) && l.split(/\s+/).length > 4) return null;
  for (const [k, re] of HEADS) if (re.test(l)) return k;
  return null;
}

export function sectionize(text: string): { kind: JdSection; title: string; text: string }[] {
  const out: { kind: JdSection; title: string; text: string }[] = [];
  let cur = { kind: 'other' as JdSection, title: '', lines: [] as string[] };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const k = headingKind(line);
    if (k) {
      if (cur.lines.length || cur.title) out.push({ kind: cur.kind, title: cur.title, text: cur.lines.join('\n') });
      cur = { kind: k, title: line.replace(/[:\s]+$/, ''), lines: [] };
      // "Requirements: Python, SQL" on one line keeps its tail.
      const tail = line.split(':').slice(1).join(':').trim();
      if (tail && tail.length > 3) cur.lines.push(tail);
    } else cur.lines.push(line);
  }
  if (cur.lines.length || cur.title) out.push({ kind: cur.kind, title: cur.title, text: cur.lines.join('\n') });
  return out;
}

const CERT = /\b(PMP|CPA|CFA(?: Level (?:I{1,3}|[123]))?|ACCA|CISSP|CISM|CISA|CEH|OSCP|CCNA|CCNP|PRINCE2|CSM|PSM|SHRM-(?:CP|SCP)|PHR|SPHR|CIPD|ITIL|Six Sigma (?:Green|Black) Belt|AWS Certified [A-Z][\w -]{3,40}|Azure (?:Administrator|Developer|Solutions Architect)[\w -]{0,30}|AZ-\d{3}|Google (?:Ads|Analytics) (?:Certification|certified)|Chartered Accountant|CA Final|Registered Nurse|RN license|BLS|ACLS|bar admission|licensed attorney|Series (?:7|63|65|66)|FRM|CMA)\b/g;

/** Main entry: parse a job description into requirement skills, years, degree and keywords. */
export function parseJd(text: string, title = ''): JdInfo {
  const sections = sectionize(text);
  const reqParts: string[] = [];
  const prefParts: string[] = [];
  const respParts: string[] = [];
  const otherParts: string[] = [];
  for (const s of sections) {
    if (s.kind === 'req') reqParts.push(s.text);
    else if (s.kind === 'pref') prefParts.push(s.text);
    else if (s.kind === 'resp') respParts.push(s.text);
    else if (s.kind === 'other') otherParts.push(s.text);
  }
  // Lines that say "preferred" or "a plus" inside a requirements list are bonuses.
  const reqLines: string[] = [];
  for (const l of reqParts.join('\n').split('\n')) {
    if (/\b(preferred|a plus|nice to have|bonus|is an advantage|desirable|ideally|good to have)\b/i.test(l)) prefParts.push(l);
    else reqLines.push(l);
  }
  const reqText = reqLines.join('\n');
  const prefText = prefParts.join('\n');
  const coreText = [reqText, respParts.join('\n'), otherParts.join('\n')].join('\n');
  const freq = new Map<number, number>();
  // Benefits, company blurbs and legal notes mention things like "insurance" that are not job skills.
  const skillText = sections.filter((s) => s.kind !== 'benefits' && s.kind !== 'about').map((s) => s.text).join('\n');
  for (const h of findSkills([title, skillText].join('\n'))) freq.set(h.skill, (freq.get(h.skill) || 0) + 1);
  const reqSet = new Set(findSkills(reqText).map((h) => h.skill));
  const prefSet = new Set(findSkills(prefText).map((h) => h.skill));
  for (const s of reqSet) prefSet.delete(s);
  if (!reqSet.size) {
    // No clear requirements section: treat skills named in the title, duties and body as required.
    for (const h of findSkills([title, coreText].join('\n'))) if (!prefSet.has(h.skill)) reqSet.add(h.skill);
  }
  // Soft skills never count as hard requirements; they stay in "all".
  const K = kb();
  const isSoft = (id: number) => K.skills[id]?.cat === 'soft';
  const req = Array.from(reqSet).filter((id) => !isSoft(id));
  const pref = Array.from(prefSet).filter((id) => !isSoft(id));
  const yearsText = reqText || coreText;
  const years = yearsRequired(yearsText) ?? yearsRequired(text);
  const deg = degreeRequired(reqText || text);
  const certs = Array.from(new Set((plainDashes(reqText || text).match(CERT) || []).map((c) => c.trim())));
  return {
    sections,
    req,
    pref,
    all: Array.from(freq.keys()),
    freq,
    years,
    degree: deg.level,
    degreeSoft: deg.soft,
    visa: visaInfo(text),
    keywords: keywords([title, reqText, respParts.join('\n')].join('\n'), new Set(Array.from(freq.keys()))),
    certs,
    reqText: reqText.slice(0, 1500),
  };
}

/** Important non-skill words and pairs, ranked by how often and how early they appear. */
const KW_SKIP = new Set(('build built building explain explaining run running join drive driving help helping make making create creating ' +
  'ensure work works manage managing lead leading develop developing support supporting provide providing deliver delivering own ' +
  'owning partner partnering collaborate collaborating design write writing bring grow growing learn love hire hiring get take ' +
  'bachelor bachelors degree degrees master masters quantitative field fields related equivalent relevant years year plus ' +
  'equal opportunity employer applicants application apply benefits salary range compensation location office remote hybrid ' +
  'ability able across based day days week weeks month months people person someone something things way ways want wants need needs ' +
  'similar clear messy turn real every weekly daily quickly fast best high quality deep hands end uses answers results result ' +
  'make sure set sets shape shaping keep stay good great excellent strong solid proven worldwide global local team teams ' +
  'role roles company companies candidate candidates opportunity opportunities environment culture mission vision values ' +
  'including include includes within also well using use used various multiple different other others new own').split(/\s+/));

export function keywords(text: string, skillSet: Set<number>, max = 14): string[] {
  const toks = tokenize(text).filter((t) => t.n.length > 2 && !STOP.has(t.n) && !KW_SKIP.has(t.n) && !/^\d+$/.test(t.n) && !/'/.test(t.n));
  const score = new Map<string, number>();
  const skillWords = new Set<string>();
  for (const id of skillSet) for (const w of kb().skills[id].name.toLowerCase().split(/\s+/)) skillWords.add(w);
  toks.forEach((t, i) => {
    if (skillWords.has(t.n)) return;
    const w = 1 + Math.max(0, 1 - i / 400);
    score.set(t.n, (score.get(t.n) || 0) + w);
    const nx = toks[i + 1];
    if (nx && nx.start - t.end <= 1 && !skillWords.has(nx.n)) {
      const bi = t.n + ' ' + nx.n;
      score.set(bi, (score.get(bi) || 0) + w * 1.6);
    }
  });
  const ranked = Array.from(score.entries())
    .filter(([k, v]) => v >= (k.includes(' ') ? 3 : 2.5))
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
  const out: string[] = [];
  for (const k of ranked) {
    if (out.length >= max) break;
    if (out.some((o) => o.includes(k) || k.includes(o))) continue;
    out.push(k);
  }
  return out;
}
