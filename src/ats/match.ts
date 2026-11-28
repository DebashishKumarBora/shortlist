// Job match: scores a CV against one job the way recruiter searches and ATS ranking work.
import { parseJd, type JdInfo } from '../core/jd.ts';
import { kb, skillName } from '../core/kb.ts';
import { titleInfo, titleSimilarity } from '../core/extract.ts';
import { normKey } from '../core/text.ts';
import { DEGREE_NAMES } from '../core/types.ts';
import type { JobRow } from '../core/row.ts';
import type { CvProfile } from './parse.ts';
import { scoreLabel } from './report.ts';

export interface MatchPart {
  key: string;
  label: string;
  score: number;
  weight: number;
  detail: string;
}

export interface MatchResult {
  score: number;
  raw: number;
  label: string;
  capped: boolean;
  parts: MatchPart[];
  req: { have: number[]; missing: number[] };
  pref: { have: number[]; missing: number[] };
  keywords: { have: string[]; missing: string[] };
  searches: { query: string; found: boolean }[];
  knockouts: string[];
  tips: string[];
  jd: JdInfo;
}

/** A small summary of the CV that the Jobs list uses for instant match rings. */
export interface CvSummary {
  skills: number[];
  titles: string[];
  years: number;
  degree: number;
  families: string[];
}

export function summarize(p: CvProfile): CvSummary {
  const titles = [p.headline, ...p.roles.map((r) => r.title)].filter((t): t is string => !!t).slice(0, 5);
  return {
    skills: p.skills,
    titles,
    years: p.totalYears,
    degree: Math.max(-1, ...p.education.map((e) => e.level ?? -1)),
    families: Array.from(new Set(titles.map((t) => titleInfo(t).family))),
  };
}

function skillCredit(p: CvProfile, id: number, nowYear: number): number {
  if (!p.skills.includes(id)) return 0;
  const ev = p.evidence[id];
  if (ev?.inRoles) return ev.latestEnd && nowYear - ev.latestEnd > 5 ? 0.8 : 1;
  if (ev?.inProjects) return 0.85;
  return 0.8;
}

export function matchJob(p: CvProfile, readability: number, job: { title: string; text: string; mode?: string; country?: string }, now = new Date()): MatchResult {
  const jd = parseJd(job.text, job.title);
  const year = now.getFullYear();
  const cvText = ' ' + normKey(p.lines.join(' ')) + ' ';
  const parts: MatchPart[] = [];
  let wReq = 35;
  let wPref = 10;
  let wTitle = 15;
  let wYears = 15;
  let wDeg = 10;
  let wKey = 15;
  if (!jd.pref.length) {
    wReq += wPref;
    wPref = 0;
  }
  if (jd.years === undefined) {
    wTitle += 5;
    wReq += wYears - 5;
    wYears = 0;
  }
  if (jd.degree === undefined) {
    wKey += wDeg;
    wDeg = 0;
  }
  const reqHave: number[] = [];
  const reqMiss: number[] = [];
  let reqScore = 0;
  for (const id of jd.req) {
    const c = skillCredit(p, id, year);
    if (c > 0) reqHave.push(id);
    else reqMiss.push(id);
    reqScore += c;
  }
  const reqFrac = jd.req.length ? reqScore / jd.req.length : 0.6;
  parts.push({ key: 'req', label: 'Required skills', score: reqFrac, weight: wReq, detail: jd.req.length ? reqHave.length + ' of ' + jd.req.length + ' required skills found in your CV' : 'This job lists no clear required skills' });
  const prefHave = jd.pref.filter((id) => p.skills.includes(id));
  const prefMiss = jd.pref.filter((id) => !p.skills.includes(id));
  if (wPref) parts.push({ key: 'pref', label: 'Nice-to-have skills', score: jd.pref.length ? prefHave.length / jd.pref.length : 1, weight: wPref, detail: prefHave.length + ' of ' + jd.pref.length + ' bonus skills' });
  const titles = [p.headline, ...p.roles.map((r) => r.title)].filter((t): t is string => !!t);
  let tBest = 0;
  let tWho = '';
  titles.forEach((t, i) => {
    const w = i === 0 ? 1 : i === 1 ? 0.95 : 0.8;
    const s = titleSimilarity(job.title, t) * w;
    if (s > tBest) {
      tBest = s;
      tWho = t;
    }
  });
  parts.push({ key: 'title', label: 'Job title match', score: tBest, weight: wTitle, detail: tWho ? 'Closest title on your CV: ' + tWho : 'No job titles found on your CV' });
  const jobFam = titleInfo(job.title).family;
  const relevantYears = jobFam === 'other' ? p.totalYears : (() => {
    const rel = p.roles.filter((r) => r.title && (titleInfo(r.title).family === jobFam || titleSimilarity(r.title, job.title) > 0.4));
    let months = 0;
    for (const r of rel) {
      if (!r.start) continue;
      const a = r.start.y * 12 + (r.start.m || 1);
      const b = r.end === 'present' || !r.end ? year * 12 + now.getMonth() + 1 : r.end.y * 12 + (r.end.m || 12);
      months += Math.max(0, b - a);
    }
    return Math.min(p.totalYears || months / 12, months / 12);
  })();
  if (wYears) {
    const need = jd.years || 0;
    const s = need === 0 ? 1 : Math.min(1, relevantYears / need);
    parts.push({ key: 'years', label: 'Years of experience', score: s, weight: wYears, detail: 'Job asks for ' + need + '+ years. Your related experience: about ' + Math.round(relevantYears * 10) / 10 + ' years' });
  }
  if (wDeg) {
    const have = Math.max(-1, ...p.education.map((e) => e.level ?? -1));
    const need = jd.degree!;
    const s = have < 0 ? 0.5 : have >= need ? 1 : jd.degreeSoft ? 0.65 : 0.25;
    parts.push({ key: 'degree', label: 'Education', score: s, weight: wDeg, detail: 'Job asks for ' + DEGREE_NAMES[need].toLowerCase() + (jd.degreeSoft ? ' or equivalent experience' : '') + '. Yours: ' + (have >= 0 ? DEGREE_NAMES[have].toLowerCase() : 'not found') });
  }
  const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, '');
  const cvStems = new Set(cvText.split(' ').filter(Boolean).map(stem));
  const kHave = jd.keywords.filter((k) => normKey(k).split(' ').every((w) => cvStems.has(stem(w))));
  const kMiss = jd.keywords.filter((k) => !kHave.includes(k));
  parts.push({ key: 'keywords', label: 'Job keywords', score: jd.keywords.length ? kHave.length / jd.keywords.length : 1, weight: wKey, detail: kHave.length + ' of ' + jd.keywords.length + ' important words from the job appear in your CV' });

  const raw = Math.round(parts.reduce((n, x) => n + x.score * x.weight, 0));
  const knockouts: string[] = [];
  const certText = p.lines.join(' ').toLowerCase();
  const missingCerts = jd.certs.filter((c) => !certText.includes(c.toLowerCase()));
  let score = raw;
  if (missingCerts.length) {
    knockouts.push('The job asks for ' + missingCerts.join(', ') + ', which your CV does not mention.');
    score = Math.min(score, 60);
  }
  if (job.mode === 'onsite' && job.country && p.country && job.country !== p.country) knockouts.push('This is an on-site job in another country from the one on your CV. Check relocation and work permit needs.');
  if (jd.visa === 'no' && job.country && p.country && job.country !== p.country) knockouts.push('This employer says it cannot sponsor work visas.');
  const capAt = Math.round(40 + 0.6 * readability);
  const capped = score > capAt;
  score = Math.min(score, capAt);

  const searches: { query: string; found: boolean }[] = [];
  const has = (id: number) => p.skills.includes(id);
  const top = jd.req.slice().sort((a, b) => (jd.freq.get(b) || 0) - (jd.freq.get(a) || 0));
  const core = titleInfo(job.title).core.slice(-2).join(' ');
  if (core) {
    const titleHit = titles.some((t) => normKey(t).includes(normKey(core)) || titleSimilarity(t, job.title) > 0.55);
    searches.push({ query: '"' + core + '"', found: titleHit });
    if (top.length >= 2) searches.push({ query: '"' + core + '" AND ' + skillName(top[0]) + ' AND ' + skillName(top[1]), found: titleHit && has(top[0]) && has(top[1]) });
  }
  if (top.length >= 3) searches.push({ query: top.slice(0, 3).map(skillName).join(' AND '), found: top.slice(0, 3).every(has) });

  const tips: string[] = [];
  if (reqMiss.length) tips.push('If you have used ' + reqMiss.slice(0, 4).map(skillName).join(', ') + ', say so in a bullet that shows where and how. Only add skills you really have.');
  const listedOnly = reqHave.filter((id) => !p.evidence[id]?.inRoles);
  if (listedOnly.length) tips.push(listedOnly.slice(0, 3).map(skillName).join(', ') + ' appear only in your skills list. Mention them inside a role, with a result, so ranking tools count them as real experience.');
  if (tBest < 0.55 && tWho) tips.push('Your titles differ from "' + job.title + '". If it is accurate, add a headline under your name that uses the same words as the job title.');
  if (kMiss.length) tips.push('Words from the job that your CV never uses: ' + kMiss.slice(0, 6).join(', ') + '.');
  if (capped) tips.push('Your match is held back by readability. Fix the layout issues first: an ATS cannot match what it cannot read.');
  return {
    score,
    raw,
    label: scoreLabel(score),
    capped,
    parts,
    req: { have: reqHave, missing: reqMiss },
    pref: { have: prefHave, missing: prefMiss },
    keywords: { have: kHave, missing: kMiss },
    searches,
    knockouts,
    tips,
    jd,
  };
}

/** A job card's match, with what it is made of: the reason line under each job comes from here. */
export interface QuickMatch {
  score: number;
  /** The job's key skills on your CV, and the ones missing. */
  have: number[];
  missing: number[];
  /** Years the job asks for, or that its level implies; -1 when neither says. */
  need: number;
  needStated: boolean;
  /** The closest of your titles, 0 to 1. */
  title: number;
  /** 'over' when the job sits below your experience, 'under' when well above it. */
  level: 'ok' | 'under' | 'over';
}

// Years a level usually asks for when the posting does not say.
const LEVEL_YEARS: Record<string, number> = { intern: 0, entry: 0, mid: 2, senior: 5, lead: 7, manager: 5, director: 10, exec: 15 };

/** Instant match for a job card, from the index row alone. */
export function matchInfo(r: JobRow, cv: CvSummary): QuickMatch {
  const K = kb();
  const hard = (id: number) => K.skills[id]?.cat !== 'soft';
  const key = r.req.length ? r.req : r.skills.filter(hard).slice(0, 8);
  const keySet = new Set(key);
  const mine = new Set(cv.skills);
  const have = key.filter((id) => mine.has(id));
  const missing = key.filter((id) => !mine.has(id));
  const reqS = key.length ? have.length / key.length : 0.5;
  // Other tools the job mentions count a little, so knowing its three key tools but none of the ten others is not a perfect match.
  const others = r.skills.filter((id) => !keySet.has(id) && hard(id)).slice(0, 12);
  const otherS = others.length ? others.filter((id) => mine.has(id)).length / others.length : reqS;
  const skillS = 0.8 * reqS + 0.2 * otherS;
  let t = 0;
  for (const x of cv.titles) t = Math.max(t, titleSimilarity(x, r.title));
  const fam = cv.families.includes(r.family) ? 1 : 0;
  const needStated = r.years >= 0;
  const need = needStated ? r.years : LEVEL_YEARS[r.seniority] ?? -1;
  // A level's usual years count for less than years the posting states.
  const yrs = need <= 0 ? 1 : needStated ? Math.min(1, cv.years / need) : Math.min(1, 0.35 + (0.65 * cv.years) / need);
  const deg = r.degree < 0 ? 1 : cv.degree < 0 ? 0.6 : cv.degree >= r.degree ? 1 : 0.4;
  let score = 100 * (0.5 * skillS + 0.25 * Math.max(t, fam * 0.6) + 0.17 * yrs + 0.08 * deg);
  let level: QuickMatch['level'] = 'ok';
  // An internship or a first job is a poor fit for someone with real experience, however well the skills line up.
  if (r.seniority === 'intern' && cv.years >= 1.5) {
    score *= 0.72;
    level = 'over';
  } else if (r.seniority === 'entry' && cv.years >= 6) {
    score *= 0.85;
    level = 'over';
  } else if (need > 0 && cv.years < need * 0.6) level = 'under';
  return { score: Math.round(score), have, missing, need, needStated, title: t, level };
}

export function quickMatch(r: JobRow, cv: CvSummary): number {
  return matchInfo(r, cv).score;
}
