// Interview prep, the thinking part: which questions a job is likely to bring, the questions worth asking back, and
// the stories from your own facts that answer "tell me about a time". Pure functions, shared by the app and tests.
import { QUESTIONS_TXT } from '../core/kb-data.ts';
import type { Facts } from '../studio/facts.ts';

export type QGroup = 'about' | 'skills' | 'work' | 'field' | 'closing';

export interface Question {
  id: string;
  text: string;
  group: QGroup;
  /** For "tell me about a time" questions: the theme a story should show. */
  theme?: string;
  skill?: string;
}

export const GROUP_LABEL: Record<QGroup, string> = {
  about: 'You and why this job',
  skills: 'Your skills',
  work: 'How you work: tell me about a time',
  field: 'For this kind of role',
  closing: 'At the end',
};

export const THEME_LABEL: Record<string, string> = {
  impact: 'Results',
  teamwork: 'Teamwork',
  conflict: 'Disagreement',
  failure: 'A mistake',
  priorities: 'Priorities',
  ambiguity: 'Unclear problems',
  stakeholders: 'Explaining and persuading',
  customers: 'Customers',
  learning: 'Learning fast',
  leadership: 'Leading',
};

interface Bank {
  motivation: string[];
  closing: string[];
  ask: string[];
  behavior: Map<string, string[]>;
  family: Map<string, string[]>;
  level: Map<string, string[]>;
  skills: { names: string[]; qs: string[] }[];
}

let cache: Bank | null = null;

export function bank(): Bank {
  if (cache) return cache;
  const b: Bank = { motivation: [], closing: [], ask: [], behavior: new Map(), family: new Map(), level: new Map(), skills: [] };
  let list: string[] | null = null;
  for (const raw of QUESTIONS_TXT.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^\[(\w+)(?::\s*(.+))?\]$/);
    if (m) {
      const kind = m[1];
      const arg = (m[2] || '').trim().toLowerCase();
      list = [];
      if (kind === 'motivation') b.motivation = list;
      else if (kind === 'closing') b.closing = list;
      else if (kind === 'ask') b.ask = list;
      else if (kind === 'behavior') b.behavior.set(arg, list);
      else if (kind === 'family') b.family.set(arg, list);
      else if (kind === 'level') b.level.set(arg, list);
      else if (kind === 'skill') b.skills.push({ names: arg.split('|').map((s) => s.trim()).filter(Boolean), qs: list });
      else list = null;
      continue;
    }
    if (list) list.push(line);
  }
  return (cache = b);
}

/** A short stable id for a question, so practice history follows it. */
export function qid(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return 'q' + (h >>> 0).toString(36);
}

function fill(text: string, job: PrepJob): string {
  const company = job.company || 'the company';
  return text.replace(/\{company\}/g, company).replace(/\{title\}/g, job.title || 'role');
}

function pick<T>(list: T[], seed: string, n: number): T[] {
  if (list.length <= n) return list.slice();
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const out: T[] = [];
  for (let i = 0; out.length < n && i < list.length * 2; i++) {
    const x = list[(h + i * 7) % list.length];
    if (!out.includes(x)) out.push(x);
  }
  return out;
}

const THEME_CUES: [string, RegExp][] = [
  ['teamwork', /\b(team|collaborat\w*|cross[- ]functional|work closely|partner(ing)? with)\b/i],
  ['stakeholders', /\b(stakeholders?|present\w*|communicat\w*|influenc\w*|explain|leadership team|executives?)\b/i],
  ['customers', /\b(customers?|clients?|users?|patients?|students?|guests?)\b/i],
  ['priorities', /\b(prioriti[sz]\w*|deadlines?|multiple (projects|tasks)|fast[- ]paced|high[- ]volume|multitask\w*)\b/i],
  ['ambiguity', /\b(ambigu\w*|start[- ]?up|self[- ]starter|uncertain\w*|from scratch|0 to 1|zero to one|ownership)\b/i],
  ['learning', /\b(learn\w*|curious|curiosity|new tools|grow(th)? mindset|upskill\w*)\b/i],
  ['conflict', /\b(negotiat\w*|push back|disagree\w*|challenge the status quo|tough conversations?)\b/i],
  ['leadership', /\b(lead(ing)? (a|the) team|mentor\w*|manage (a|the) team|people manag\w*|coach\w*|line manag\w*)\b/i],
];

export interface PrepJob {
  title: string;
  company: string;
  family?: string;
  seniority?: string;
  /** The skills the job asks for, by name. */
  skills: string[];
  /** The job description, to read which themes it stresses. */
  text?: string;
}

/** The themes a job's description stresses, most likely first; results and mistakes are always asked. */
export function themesFor(job: PrepJob): string[] {
  const text = (job.text || '') + ' ' + job.title;
  const out = ['impact', 'failure'];
  const senior = job.seniority === 'lead' || job.seniority === 'manager' || job.seniority === 'director' || job.seniority === 'exec';
  if (senior) out.push('leadership');
  for (const [theme, re] of THEME_CUES) if (!out.includes(theme) && re.test(text)) out.push(theme);
  if (!out.includes('teamwork')) out.push('teamwork');
  return out.slice(0, 6);
}

/** Likely questions for one job: about you, your skills (yours first), how you work, the field, and the end. */
export function questionsFor(job: PrepJob, mine: string[] = []): Question[] {
  const b = bank();
  const seed = job.company + '|' + job.title;
  const out: Question[] = [];
  const add = (text: string, group: QGroup, extra: Partial<Question> = {}) => {
    const t = fill(text, job);
    if (!out.some((q) => q.text === t)) out.push({ id: qid(t), text: t, group, ...extra });
  };
  // About you, why them and why now are asked almost everywhere; one more varies by job.
  for (const q of [...b.motivation.slice(0, 3), ...pick(b.motivation.slice(3), seed, 1)]) if (q) add(q, 'about');
  const have = new Set(mine.map((s) => s.toLowerCase()));
  const asked = job.skills.map((s) => s.toLowerCase());
  const matched = b.skills.filter((s) => s.names.some((n) => asked.includes(n)));
  matched.sort((a, b2) => Number(b2.names.some((n) => have.has(n))) - Number(a.names.some((n) => have.has(n))));
  for (const s of matched.slice(0, 4)) {
    const name = s.names.find((n) => asked.includes(n)) || s.names[0];
    for (const q of pick(s.qs, seed, 2)) add(q, 'skills', { skill: name });
  }
  for (const theme of themesFor(job)) {
    const list = b.behavior.get(theme) || [];
    const q = pick(list, seed + theme, 1)[0];
    if (q) add(q, 'work', { theme });
  }
  const sen = job.seniority === 'manager' || job.seniority === 'director' || job.seniority === 'exec' ? 'manager' : job.seniority === 'lead' ? 'lead' : '';
  if (sen) for (const q of pick(b.level.get(sen) || [], seed, 2)) add(q, 'field');
  for (const q of pick(b.family.get(job.family || '') || [], seed, 3)) add(q, 'field');
  for (const q of b.closing) add(q, 'closing');
  return out;
}

/** Questions worth asking them, for this job. */
export function questionsToAsk(job: PrepJob, n = 6): string[] {
  const b = bank();
  return pick(b.ask, job.company + job.title, n).map((q) => fill(q, job));
}

// ---------- your stories ----------

export interface Story {
  id: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  /** Where it came from in your facts. */
  from?: string;
  updatedAt: number;
}

const STORY_CUES: [string, RegExp][] = [
  ['impact', /\d|\b(grew|increased|reduced|cut|saved|improved|doubled|tripled|launched|delivered)\b/i],
  ['teamwork', /\b(team|with (the )?\w+ team|cross[- ]functional|partnered|collaborat\w*|together)\b/i],
  ['leadership', /\b(led|lead|managed|mentored|coached|trained|hired|supervised|owned)\b/i],
  ['customers', /\b(customers?|clients?|users?|patients?|students?)\b/i],
  ['stakeholders', /\b(stakeholders?|presented|reported to|leadership|executives?|convinced|aligned)\b/i],
  ['priorities', /\b(deadlines?|prioriti[sz]\w*|under pressure|on time|ahead of schedule)\b/i],
  ['learning', /\b(learned|taught myself|new (tool|language|platform)|certif\w*|self[- ]taught)\b/i],
  ['ambiguity', /\b(from scratch|first|new (process|function|market)|set up|built)\b/i],
  ['failure', /\b(fixed|recovered|turned around|resolved|after (a|an) (outage|incident|error|issue))\b/i],
];

/** The behavior themes a story can answer. */
export function themesOf(text: string): string[] {
  return STORY_CUES.filter(([, re]) => re.test(text)).map(([t]) => t);
}

export function storyText(s: Story): string {
  return [s.situation, s.task, s.action, s.result].filter(Boolean).join(' ');
}

/** Story starters from your strongest bullets (the ones with a result). The situation is yours to fill in: Shortlist never invents it. */
export function suggestStories(f: Facts, have: Story[] = [], max = 6): Story[] {
  const used = new Set(have.map((s) => s.from).filter(Boolean));
  const out: Story[] = [];
  for (const r of f.roles) {
    for (const b of r.bullets) {
      if (out.length >= max) return out;
      if (used.has(b.id) || !/\d/.test(b.text) || b.text.length < 30) continue;
      const result = (b.text.match(/[^,;]*\d[^,;]*/) || [''])[0].trim();
      out.push({
        id: 's-' + b.id,
        title: (r.company ? r.company + ': ' : '') + b.text.split(/\s+/).slice(0, 7).join(' ').replace(/[,;:.]+$/, ''),
        situation: '',
        task: '',
        action: b.text.trim(),
        result: result && result !== b.text.trim() ? result : '',
        from: b.id,
        updatedAt: Date.now(),
      });
    }
  }
  return out;
}

/** Your stories that fit a theme, best first. */
export function storiesFor(theme: string, stories: Story[]): Story[] {
  return stories.filter((s) => themesOf(storyText(s) + ' ' + s.title).includes(theme)).sort((a, b) => Number(!!b.situation) - Number(!!a.situation));
}
