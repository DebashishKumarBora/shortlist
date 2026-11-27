// The tailoring engine: one CV per job, built only from your facts.
// It chooses, orders and lightly rewords what you wrote. It never adds a skill, number, employer or title you did not confirm.
import { parseJd, type JdInfo } from '../core/jd.ts';
import { findSkills, kb, skillName } from '../core/kb.ts';
import { titleInfo, titleSimilarity } from '../core/extract.ts';
import { normKey, tokenize } from '../core/text.ts';
import { startsWithActionVerb } from '../ats/lexicon.ts';
import { allBullets, claimYears, datesOf, isGenericSkill, nameLike, skillIdsOf, skillYears, statedSkillYears, yearsOf, type Facts, type FBullet, type FEdu, type FRole } from './facts.ts';

export interface JobInput {
  id?: string;
  title: string;
  company: string;
  text: string;
  url?: string;
  location?: string;
}

/** Where a line came from. */
export interface Src {
  k: 'bullet' | 'role' | 'skill' | 'edu' | 'cert' | 'project' | 'contact' | 'summary' | 'headline' | 'years' | 'award' | 'lang' | 'job';
  id?: string;
  note?: string;
}

export interface TBullet {
  id: string;
  text: string;
  /** Your original wording, when the studio changed it. */
  was?: string;
  score: number;
  why: string[];
  mine?: boolean;
  /** Position in your CV, to show what moved. */
  pos: number;
}

export interface TRole {
  id: string;
  title: string;
  company: string;
  location?: string;
  dates: string;
  bullets: TBullet[];
  dropped: TBullet[];
}

export interface TProject {
  id: string;
  name: string;
  bullets: TBullet[];
  score: number;
}

export type SectionKey = 'summary' | 'skills' | 'experience' | 'projects' | 'education' | 'certifications' | 'awards' | 'languages';

export interface Sentence {
  text: string;
  src: Src[];
}

export interface Tailored {
  job: JobInput;
  jd: JdInfo;
  headline: { text: string; mode: HeadlineMode; options: { mode: HeadlineMode; text: string; note: string }[] };
  summary: { text: string; mode: SummaryMode; sentences: Sentence[]; canUseMine: boolean };
  skills: { groups: { label: string; items: string[] }[]; matched: string[]; listedFromFacts: string[]; missingReq: string[]; missingPref: string[]; prose: Record<string, string> };
  roles: TRole[];
  projects: TProject[];
  education: FEdu[];
  certs: string[];
  awards: string[];
  languages: string[];
  order: SectionKey[];
  gaps: { req: string[]; pref: string[]; certs: string[]; implied: string[]; years?: string; degree?: string };
  stats: { kept: number; reworded: number; moved: number; dropped: number; aligned: number };
  pages: 1 | 2;
}

export type HeadlineMode = 'target' | 'mine' | 'latest';
export type SummaryMode = 'mine' | 'new';

export interface TailorOptions {
  headline?: HeadlineMode | 'auto';
  summary?: SummaryMode | 'auto';
  pages?: 1 | 2 | 'auto';
  /** Force a bullet in (true) or out (false), by id. */
  keep?: Record<string, boolean>;
  /** Your own edits to lines in this tailored copy, by bullet id or 'summary' / 'headline'. */
  edits?: Record<string, string>;
  now?: Date;
}

// ---------- wording ----------

// [gerund, present, past] for the openers we may rewrite. Only verbs whose meaning is clear at the start of a bullet.
const VERBS: [string, string, string][] = [
  ['managing', 'Manage', 'Managed'], ['leading', 'Lead', 'Led'], ['running', 'Run', 'Ran'], ['overseeing', 'Oversee', 'Oversaw'],
  ['handling', 'Handle', 'Handled'], ['creating', 'Create', 'Created'], ['building', 'Build', 'Built'], ['developing', 'Develop', 'Developed'],
  ['maintaining', 'Maintain', 'Maintained'], ['coordinating', 'Coordinate', 'Coordinated'], ['planning', 'Plan', 'Planned'],
  ['executing', 'Execute', 'Executed'], ['designing', 'Design', 'Designed'], ['supervising', 'Supervise', 'Supervised'],
  ['preparing', 'Prepare', 'Prepared'], ['conducting', 'Conduct', 'Conducted'], ['monitoring', 'Monitor', 'Monitored'],
  ['tracking', 'Track', 'Tracked'], ['analyzing', 'Analyze', 'Analyzed'], ['analysing', 'Analyse', 'Analysed'],
  ['delivering', 'Deliver', 'Delivered'], ['driving', 'Drive', 'Drove'], ['implementing', 'Implement', 'Implemented'],
  ['writing', 'Write', 'Wrote'], ['training', 'Train', 'Trained'], ['ensuring', 'Ensure', 'Ensured'], ['providing', 'Provide', 'Provided'],
  ['supporting', 'Support', 'Supported'], ['reporting', 'Report', 'Reported'], ['optimizing', 'Optimize', 'Optimized'],
  ['optimising', 'Optimise', 'Optimised'], ['launching', 'Launch', 'Launched'], ['generating', 'Generate', 'Generated'],
  ['producing', 'Produce', 'Produced'], ['organizing', 'Organize', 'Organized'], ['organising', 'Organise', 'Organised'],
  ['negotiating', 'Negotiate', 'Negotiated'], ['mentoring', 'Mentor', 'Mentored'], ['reviewing', 'Review', 'Reviewed'],
  ['testing', 'Test', 'Tested'], ['researching', 'Research', 'Researched'], ['owning', 'Own', 'Owned'], ['administering', 'Administer', 'Administered'],
  ['scheduling', 'Schedule', 'Scheduled'], ['recruiting', 'Recruit', 'Recruited'], ['hiring', 'Hire', 'Hired'], ['onboarding', 'Onboard', 'Onboarded'],
  ['selling', 'Sell', 'Sold'], ['improving', 'Improve', 'Improved'], ['automating', 'Automate', 'Automated'], ['streamlining', 'Streamline', 'Streamlined'],
  ['establishing', 'Establish', 'Established'], ['collaborating', 'Collaborate', 'Collaborated'], ['communicating', 'Communicate', 'Communicated'],
  ['presenting', 'Present', 'Presented'], ['curating', 'Curate', 'Curated'], ['editing', 'Edit', 'Edited'], ['publishing', 'Publish', 'Published'],
  ['auditing', 'Audit', 'Audited'], ['coaching', 'Coach', 'Coached'], ['directing', 'Direct', 'Directed'], ['facilitating', 'Facilitate', 'Facilitated'],
  ['processing', 'Process', 'Processed'], ['resolving', 'Resolve', 'Resolved'], ['setting up', 'Set up', 'Set up'], ['liaising', 'Liaise', 'Liaised'],
];
const BY_GERUND = new Map(VERBS.map((v) => [v[0], v]));

// Present-tense openers safe to put in the past for a role you have left. Words that are often nouns ("Lead", "Report") are not here.
export const TO_PAST = new Map<string, string>([
  ['manage', 'Managed'], ['build', 'Built'], ['create', 'Created'], ['develop', 'Developed'], ['coordinate', 'Coordinated'],
  ['analyze', 'Analyzed'], ['analyse', 'Analysed'], ['implement', 'Implemented'], ['maintain', 'Maintained'], ['optimize', 'Optimized'],
  ['optimise', 'Optimised'], ['oversee', 'Oversaw'], ['execute', 'Executed'], ['deliver', 'Delivered'], ['launch', 'Launched'],
  ['negotiate', 'Negotiated'], ['mentor', 'Mentored'], ['prepare', 'Prepared'], ['conduct', 'Conducted'], ['monitor', 'Monitored'],
  ['improve', 'Improved'], ['increase', 'Increased'], ['reduce', 'Reduced'], ['generate', 'Generated'], ['collaborate', 'Collaborated'],
  ['organize', 'Organized'], ['organise', 'Organised'], ['establish', 'Established'], ['streamline', 'Streamlined'], ['automate', 'Automated'],
  ['administer', 'Administered'], ['supervise', 'Supervised'], ['write', 'Wrote'], ['produce', 'Produced'], ['ensure', 'Ensured'],
  ['achieve', 'Achieved'], ['exceed', 'Exceeded'], ['spearhead', 'Spearheaded'], ['facilitate', 'Facilitated'], ['resolve', 'Resolved'],
  ['liaise', 'Liaised'], ['communicate', 'Communicated'], ['identify', 'Identified'], ['evaluate', 'Evaluated'], ['execute', 'Executed'],
]);

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Rewrites a weak opener ("Responsible for managing...") with your own verb, and fixes tense for past roles. Meaning never changes. */
export function strengthen(text: string, current: boolean): { text: string; why?: string } {
  const t = text.trim().replace(/\s+/g, ' ');
  const verbOf = (gerund: string) => {
    const v = BY_GERUND.get(gerund.toLowerCase());
    return v ? (current ? v[1] : v[2]) : undefined;
  };
  let m = t.match(/^(?:was\s+)?(?:responsible\s+for|in\s+charge\s+of|tasked\s+with|duties\s+included|accountable\s+for)\s+(setting up|[a-z]+ing)\b\s*(.*)$/i);
  if (m) {
    const v = verbOf(m[1]);
    if (v) return { text: (v + ' ' + m[2]).trim(), why: 'Starts with a clear verb' };
  }
  m = t.match(/^(?:was\s+)?(?:responsible\s+for|in\s+charge\s+of|accountable\s+for)\s+(?!\w+ing\b)(.+)$/i);
  if (m) return { text: (current ? 'Manage ' : 'Managed ') + m[1], why: 'Starts with a clear verb' };
  m = t.match(/^(?:was\s+|were\s+)?(?:involved\s+in|part\s+of)\s+(.+)$/i);
  if (m && !/^(a|an|the)\s+team\b/i.test(m[1])) return { text: (current ? 'Contribute to ' : 'Contributed to ') + m[1], why: 'Starts with a clear verb' };
  if (!current) {
    const w = t.match(/^([A-Za-z]+)\b(.*)$/);
    if (w) {
      const past = TO_PAST.get(w[1].toLowerCase());
      if (past && w[1][0] === w[1][0].toUpperCase() && !/^ing\b/.test(w[2])) return { text: past + w[2], why: 'Past tense for a role you have left' };
    }
  }
  return { text: t };
}

export { isGenericSkill, nameLike } from './facts.ts';

/** A renamed or shortened name of the same tool ("AdWords" and "Google Ads", "Postgres" and "PostgreSQL"), not a different
 *  version or product ("Java 8" and "Java 17", "DNS" and "DHCP"). */
export function safeRename(from: string, to: string): boolean {
  const dig = (x: string) => (x.match(/\d+/g) || []).join('.');
  if (dig(from) && dig(to) && dig(from) !== dig(to)) return false;
  const acr = (x: string) => /^[A-Z0-9-]{2,6}$/.test(x.replace(/\s+/g, ''));
  if (acr(from) && acr(to)) return false;
  return true;
}

/** "A/B tests" and "A/B testing" are the same words in another form: swapping them would only break the grammar. */
function sameWords(a: string, b: string): boolean {
  const st = (x: string) => normKey(x).split(' ').map((w) => w.replace(/(ings?|ed|es|s)$/, '')).join(' ');
  const A = st(a);
  const B = st(b);
  return A === B || A.startsWith(B) || B.startsWith(A);
}

/** Uses the job's own name for a tool you named differently ("AdWords" becomes "Google Ads"). Same tool, same claim.
 *  Ordinary words are never swapped, so "payments team" stays "payments team". */
function alignTerms(text: string, forms: Map<number, string>): { text: string; terms: string[] } {
  const hits = findSkills(text);
  if (!hits.length) return { text, terms: [] };
  let out = '';
  let at = 0;
  const terms: string[] = [];
  for (const h of hits) {
    const want = forms.get(h.skill);
    const have = text.slice(h.start, h.end);
    if (want && nameLike(want) && nameLike(have) && normKey(want) !== normKey(have) && normKey(want) === normKey(kb().skills[h.skill]?.name || '') && !sameWords(want, have) && safeRename(have, want) && !text.toLowerCase().includes(want.toLowerCase())) {
      out += text.slice(at, h.start) + want;
      terms.push(want);
    } else out += text.slice(at, h.end);
    at = h.end;
  }
  out += text.slice(at);
  return { text: out, terms };
}

const METRIC = /(\d[\d,.]*\s?(%|percent|x\b|k\b|m\b|cr\b|crore|lakhs?|l\b|mn\b|bn\b|million|billion|hours?|hrs|days|weeks|people|users|clients|customers|accounts|leads|campaigns|projects|countries|markets|stores|properties|communities|members|reports|dashboards)|[₹$£€]\s?\d|\b(doubled|tripled|halved)\b)/i;

function stemSet(text: string): Set<string> {
  return new Set(tokenize(text).map((t) => t.n.replace(/(ing|ed|es|s)$/, '')));
}

interface Ctx {
  req: Set<number>;
  pref: Set<number>;
  all: Set<number>;
  keywords: string[];
  forms: Map<number, string>;
  family: string;
}

function scoreBullet(text: string, ctx: Ctx): { score: number; why: string[]; skills: number[] } {
  const why: string[] = [];
  let score = 0;
  const ids = Array.from(new Set(findSkills(text).map((h) => h.skill)));
  const req = ids.filter((id) => ctx.req.has(id));
  const pref = ids.filter((id) => ctx.pref.has(id) && !ctx.req.has(id));
  const other = ids.filter((id) => !ctx.req.has(id) && !ctx.pref.has(id) && ctx.all.has(id));
  if (req.length) {
    score += 3 * req.length;
    why.push('Shows ' + req.map((id) => ctx.forms.get(id) || skillName(id)).join(', ') + ', which the job requires');
  }
  if (pref.length) {
    score += 1.5 * pref.length;
    why.push('Shows ' + pref.map((id) => ctx.forms.get(id) || skillName(id)).join(', ') + ', a plus for this job');
  }
  if (other.length) score += 0.75 * other.length;
  const stems = stemSet(text);
  const kws = ctx.keywords.filter((k) => k.split(' ').every((w) => stems.has(w.replace(/(ing|ed|es|s)$/, ''))));
  if (kws.length) {
    score += Math.min(3, kws.length);
    why.push('Uses words from the job: ' + kws.slice(0, 3).join(', '));
  }
  if (METRIC.test(text)) {
    score += 1.5;
    why.push('Has a measurable result');
  }
  if (startsWithActionVerb(text)) score += 0.5;
  if (text.length < 25) score -= 1;
  if (text.length > 260) score -= 0.5;
  return { score, why, skills: ids };
}

// ---------- headline and summary ----------

/** Words that name a job, for telling a title from a phrase. */
export const ROLE_NOUNS = 'analyst|engineer|developer|manager|designer|scientist|intern|associate|consultant|specialist|executive|officer|lead|leader|director|head|architect|administrator|coordinator|representative|rep|accountant|writer|editor|marketer|strategist|programmer|technician|assistant|advisor|adviser|planner|producer|recruiter|trainer|teacher|educator|instructor|tutor|lecturer|professor|researcher|nurse|midwife|physician|doctor|surgeon|dentist|paramedic|caregiver|owner|founder|co-founder|cofounder|partner|president|vp|cto|ceo|cfo|coo|cmo|supervisor|agent|operator|tester|auditor|controller|buyer|copywriter|photographer|illustrator|animator|pharmacist|therapist|counselor|counsellor|psychologist|lawyer|attorney|paralegal|clerk|technologist|statistician|economist|actuary|underwriter|banker|trader|broker|freelancer|trainee|apprentice|fellow|chef|journalist|reporter|translator|interpreter|chemist|biologist|geologist|electrician|mechanic|driver|cashier|receptionist|secretary|steward|merchandiser|surveyor|inspector';
const LEVEL_WORDS = /\b(senior|sr\.?|lead|principal|staff|head|chief|director|vp|vice president|manager)\b/gi;
const TITLE_NOISE = /\s*(?:[([].*?[)\]]|[|•].*$|\s[-–]\s.*$|,\s*(?:remote|hybrid|india|bengaluru|bangalore|mumbai|pune|hyderabad|delhi|gurugram|noida|chennai|us|usa|uk)\b.*$)/gi;

export function cleanTitle(t: string): string {
  return t.replace(TITLE_NOISE, '').replace(/\s+/g, ' ').trim();
}

/** The job's title as a headline you can truthfully use: levels you hold, skills you have, or nothing.
 *  "Senior Marketing Analyst" becomes "Marketing Analyst" for a Marketing Analyst; "Senior Python Developer" is not used without Python. */
export function targetTitle(f: Facts, jobTitle: string, have: Set<number>): string | undefined {
  let t = cleanTitle(jobTitle).replace(/,.*$/, '').trim();
  const held = ' ' + [f.headline, ...f.roles.map((r) => r.title)].filter((x): x is string => !!x).map(normKey).join(' ') + ' ';
  for (const m of Array.from(t.matchAll(LEVEL_WORDS))) {
    const w = m[1].toLowerCase().replace(/\.$/, '');
    const after = t.slice((m.index || 0) + m[0].length);
    if (w === 'lead' && /^\s*(?:generation|gen)\b/i.test(after)) continue;
    if (w === 'staff' && !/^\s*(?:software|data|machine|ml|product|backend|frontend|full|platform|security|site|research|infrastructure)?\s*(?:engineer|scientist|designer|developer)\b/i.test(after)) continue;
    const alias = w === 'sr' ? 'senior' : w === 'vp' ? 'vice president' : w;
    if (held.includes(' ' + w + ' ') || held.includes(' ' + alias + ' ')) continue;
    // A level that is the job itself ("Marketing Manager", "Head of Sales") cannot be dropped: the title is not used.
    if (['manager', 'director', 'head', 'chief', 'vp', 'vice president'].includes(w)) return undefined;
    t = t.replace(m[0], ' ');
  }
  // "Software Engineer II", "Analyst Level 2": a grade you do not hold comes out too.
  t = t.replace(/\s+(?:I{1,3}|IV|V|L\d|Level\s*\d)$/i, (g) => (held.includes(' ' + normKey(g) + ' ') ? g : ''));
  t = t.replace(/\s+/g, ' ').replace(/^(?:of|and|&|,)\s+/i, '').trim();
  if (!t || !new RegExp('\\b(?:' + ROLE_NOUNS + ')s?\\b', 'i').test(t)) return undefined;
  if (findSkills(t).some((h) => !have.has(h.skill))) return undefined;
  // Every other word comes from your own titles, or names a skill you hold: "Performance Marketing Manager" for a Digital
  // Marketing Manager who lists performance marketing, "Python Developer" for a developer who uses Python. Never "Nurse
  // Educator" for a staff nurse, "ICU Nurse" without ICU work, or "Account Executive" for an inside sales executive.
  const own = new Set(normKey([f.headline || '', ...f.roles.map((r) => r.title), identityOf(f.summary)].join(' ')).split(' '));
  const words = normKey(t).split(' ').filter((w) => w && !['of', 'and', 'the', 'for', 'in'].includes(w) && !JUNIOR_WORDS.test(w));
  const leftover = words.filter((w) => !own.has(w) && !own.has(w.replace(/s$/, '')));
  if (leftover.length) {
    const phrase = leftover.join(' ');
    const hits = findSkills(phrase);
    const covered = hits.reduce((n, h) => n + normKey(phrase.slice(h.start, h.end)).split(' ').length, 0);
    if (!hits.length || covered < leftover.length || hits.some((h) => !have.has(h.skill))) return undefined;
  }
  // Only internships so far: the headline keeps an entry-level word ("Junior Data Scientist"), never a plain job title.
  if (onlyJunior(f) && !JUNIOR_WORDS.test(t)) return undefined;
  return t;
}

const JUNIOR_WORDS = /\b(?:junior|jr\.?|intern|internship|trainee|apprentice|graduate|entry[- ]level|fresher|student|associate)\b/i;

/** Who your summary says you are: "Backend engineer" from "Backend engineer with 3 years of experience...". */
export function identityOf(summary?: string): string {
  const m = (summary || '').match(/^\s*([A-Za-z][\w&/+-]*(?:\s+[A-Za-z][\w&/+-]*){0,4}?)\s+(?:with|who|having)\b/);
  return m && new RegExp('\\b(?:' + ROLE_NOUNS + '|professional|specialist|expert|marketer|engineer)s?\\b', 'i').test(m[1]) ? m[1] : '';
}

/** Every title you hold is an internship, a traineeship or similar. */
export function onlyJunior(f: Facts): boolean {
  const titles = f.roles.map((r) => r.title).filter(Boolean);
  return titles.length > 0 && titles.every((t) => /\b(?:intern|internship|trainee|apprentice|student|fresher)\b/i.test(t));
}

function headlineOptions(f: Facts, job: JobInput, need: number | undefined, years: number, matchedReq: string[], have: Set<number>): { mode: HeadlineMode; text: string; note: string }[] {
  const latest = f.roles[0]?.title || '';
  const mine = f.headline || latest;
  const out: { mode: HeadlineMode; text: string; note: string }[] = [];
  void need;
  void years;
  const withSkills = (t: string) => {
    // Skills the title already names add nothing: "Performance Marketing Manager | Performance Marketing" says it twice.
    const tail = matchedReq.filter((x) => !t.toLowerCase().includes(x.toLowerCase())).slice(0, 3);
    const s = [t, ...tail].filter(Boolean).join(' | ');
    return s.length > 90 ? [t, ...tail.slice(0, 2)].join(' | ') : s;
  };
  // The job's title, only when your experience is in the same field.
  const jt = cleanTitle(job.title);
  const jInfo = titleInfo(jt);
  const myTitles = [f.headline, ...f.roles.map((r) => r.title)].filter((x): x is string => !!x);
  const sameField = jInfo.family !== 'other' && myTitles.some((t) => titleInfo(t).family === jInfo.family || titleSimilarity(t, jt) >= 0.45);
  const target = sameField && jt ? targetTitle(f, job.title, have) : undefined;
  if (target && normKey(target) !== normKey(mine)) out.push({ mode: 'target', text: withSkills(cap(target)), note: 'Uses the job title, because your experience is in the same field. Recruiters search by title. Levels and skills you do not hold are left out.' });
  if (mine) out.push({ mode: 'mine', text: withSkills(mine), note: f.headline ? 'Your own headline, with the skills this job asks for.' : 'Your latest title, with the skills this job asks for.' });
  if (latest && latest !== mine) out.push({ mode: 'latest', text: withSkills(latest), note: 'Your latest job title.' });
  return out;
}

export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
}

export function lowerFirst(s: string): string {
  // Keep acronyms and names: only lower a capitalized ordinary word.
  return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

function domainItems(f: Facts, jd: JdInfo, matched: string[]): string[] {
  const text = stemSet([f.summary || '', ...allBullets(f).map((x) => x.b.text), ...f.roles.map((r) => r.title)].join(' '));
  const kws = jd.keywords.filter((k) => k.split(' ').length <= 2 && k.split(' ').every((w) => text.has(w.replace(/(ing|ed|es|s)$/, '')))).slice(0, 3);
  if (kws.length >= 2) return kws;
  return matched.slice(0, 3);
}

export function domainPhrase(f: Facts, jd: JdInfo, matched: string[]): string {
  return joinList(domainItems(f, jd, matched));
}

/** What "N years of experience in ..." may name: a tool only when the roles that show it add up to N years. */
export function yearsDomain(f: Facts, jd: JdInfo, matched: string[], years: number, now?: Date): string {
  const keep = domainItems(f, jd, matched).filter((x) => findSkills(x).every((h) => skillYears(f, h.skill, now) + 0.05 >= years || statedSkillYears(f, h.skill) >= years));
  return joinList(keep);
}

function buildSummary(f: Facts, t: { headline: string; years: number; matched: string[]; best: TBullet[] }, jd: JdInfo, prose: Record<string, string>, now?: Date): Sentence[] {
  const say = (x: string) => prose[x] || x;
  const out: Sentence[] = [];
  const role = t.headline.split('|')[0].trim() || f.roles[0]?.title || 'Professional';
  const domain = domainPhrase(f, jd, t.matched.map(say));
  const y = claimYears(f, now);
  if (y >= 1) {
    const yd = yearsDomain(f, jd, t.matched.map(say), y, now);
    out.push({ text: cap(role) + ' with ' + y + '+ years of experience' + (yd ? ' in ' + yd : '') + '.', src: [{ k: 'headline' }, { k: 'years', note: y + ' years from your role dates' }] });
  } else {
    const edu = f.education.find((e) => e.degree);
    out.push({ text: cap(role) + (edu?.degree ? ' with a ' + edu.degree : '') + (domain ? ', with hands-on work in ' + domain : '') + '.', src: [{ k: 'headline' }, ...(edu ? [{ k: 'edu' as const, id: edu.id }] : [])] });
  }
  const proof = t.best.slice(0, 2).map((b) => b.text.replace(/[.;]+$/, ''));
  if (proof.length) {
    out.push({ text: 'Recent results: ' + proof.map(lowerFirst).join('; ') + '.', src: t.best.slice(0, 2).map((b) => ({ k: 'bullet' as const, id: b.id })) });
  }
  if (t.matched.length) out.push({ text: 'Skilled in ' + joinList(t.matched.slice(0, 5).map(say)) + '.', src: [{ k: 'skill', note: t.matched.slice(0, 5).join(', ') }] });
  return out;
}

// ---------- skills ----------

const CAT_GROUP: Record<string, string> = {
  marketing: 'Marketing', sales: 'Sales', cs: 'Customer success', data: 'Data and analytics', bi: 'Data and analytics', db: 'Data and analytics',
  ml: 'AI and machine learning', lang: 'Programming', web: 'Engineering', backend: 'Engineering', mobile: 'Engineering', qa: 'Engineering',
  cloud: 'Cloud and DevOps', devops: 'Cloud and DevOps', security: 'Security', design: 'Design', product: 'Product', pm: 'Project management',
  finance: 'Finance', hr: 'People', ops: 'Operations', health: 'Healthcare', legal: 'Legal', edu: 'Education', eng: 'Engineering', soft: 'Strengths',
};

// ---------- the engine ----------

export function tailor(f: Facts, job: JobInput, o: TailorOptions = {}): Tailored {
  const K = kb();
  const now = o.now || new Date();
  const jd = parseJd(job.text, job.title);
  // How the job names each skill, so your CV can use the same words.
  const forms = new Map<number, string>();
  const counts = new Map<string, number>();
  for (const h of findSkills([job.title, job.text].join('\n'))) {
    const s = [job.title, job.text].join('\n').slice(h.start, h.end);
    const key = h.skill + '|' + s;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const [key] of Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || Number(nameLike(b[0].slice(b[0].indexOf('|') + 1))) - Number(nameLike(a[0].slice(a[0].indexOf('|') + 1))))) {
    const [id, s] = [Number(key.slice(0, key.indexOf('|'))), key.slice(key.indexOf('|') + 1)];
    if (!forms.has(id) && /[A-Za-z]/.test(s)) forms.set(id, s);
  }
  const ctx: Ctx = { req: new Set(jd.req), pref: new Set(jd.pref), all: new Set(jd.all), keywords: jd.keywords.map(normKey), forms, family: titleInfo(job.title).family };
  // "have": any evidence in your facts. "listable": skills you list yourself, the only ones named in headline, summary and skills.
  const have = skillIdsOf(f);
  const listable = new Set<number>();
  for (const sk of f.skills) {
    const id = K.skillByName.get(sk.toLowerCase()) ?? findSkills(sk, { listLines: new Set([0]) })[0]?.skill;
    if (id !== undefined) listable.add(id);
  }
  const years = yearsOf(f, now);
  const edits = o.edits || {};
  const keep = o.keep || {};

  // Bullets: score, reword, order.
  let reworded = 0;
  let aligned = 0;
  const prep = (b: FBullet, pos: number, current: boolean): TBullet => {
    const edited = edits[b.id];
    if (edited !== undefined && edited.trim()) {
      const sc = scoreBullet(edited, ctx);
      return { id: b.id, text: edited.trim(), was: b.text, score: sc.score, why: ['Your edit for this job', ...sc.why], mine: b.mine, pos };
    }
    const st = strengthen(b.text, current);
    const al = alignTerms(st.text, forms);
    const text = cap(al.text.replace(/\s*[.;]\s*$/, ''));
    const sc = scoreBullet(text, ctx);
    const why = [...sc.why];
    if (st.why) why.push(st.why);
    if (al.terms.length) why.push("Uses the job's word: " + al.terms.join(', '));
    const changed = !!(st.why || al.terms.length);
    if (changed) {
      reworded++;
      if (al.terms.length) aligned++;
    }
    return { id: b.id, text, was: changed ? b.text : undefined, score: sc.score, why, mine: b.mine, pos };
  };

  const roleCaps = [6, 5, 4, 3, 3, 2, 2, 2];
  const nowY = now.getFullYear();
  const roles: TRole[] = f.roles.map((r: FRole, ri) => {
    const current = r.end === 'present';
    const endY = r.end === 'present' ? nowY : r.end?.y ?? r.start?.y ?? nowY;
    const old = nowY - endY > 10;
    const all = r.bullets.map((b, i) => prep(b, i, current));
    // Recent roles count a little more.
    for (const b of all) b.score *= 1 - Math.min(0.4, ri * 0.08);
    const ranked = all.slice().sort((a, b) => b.score - a.score || a.pos - b.pos);
    let capN = old ? 1 : roleCaps[Math.min(ri, roleCaps.length - 1)];
    const forcedIn = ranked.filter((b) => keep[b.id] === true);
    const pool = ranked.filter((b) => keep[b.id] !== false && keep[b.id] !== true);
    capN = Math.max(capN, forcedIn.length);
    const kept = [...forcedIn, ...pool.slice(0, Math.max(0, capN - forcedIn.length))];
    // Keep a weak bullet out only if it adds nothing for this job and the role already has two.
    const keptSorted = kept.sort((a, b) => b.score - a.score || a.pos - b.pos);
    const keptIds = new Set(keptSorted.map((b) => b.id));
    const dropped = all.filter((b) => !keptIds.has(b.id));
    for (const d of dropped) d.why = [keep[d.id] === false ? 'You left this out' : 'Less related to this job than the bullets above', ...d.why];
    return { id: r.id, title: r.title, company: r.company, location: r.location, dates: datesOf(r), bullets: keptSorted, dropped };
  });

  // Projects: the related ones.
  const projects: TProject[] = f.projects
    .map((p) => {
      const bullets = p.bullets.map((b, i) => prep(b, i, true));
      const score = scoreBullet(p.name, ctx).score + bullets.reduce((n, b) => n + Math.max(0, b.score), 0);
      return { id: p.id, name: p.name, bullets: bullets.sort((a, b) => b.score - a.score || a.pos - b.pos).slice(0, 3), score };
    })
    .filter((p) => p.score > 1 || years < 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, years < 2 ? 4 : 3);

  // Skills: what the job asks for that you have, in the job's words, then your other related skills.
  const reqHave = jd.req.filter((id) => listable.has(id)).sort((a, b) => (jd.freq.get(b) || 0) - (jd.freq.get(a) || 0));
  const prefHave = jd.pref.filter((id) => listable.has(id));
  const otherHave = Array.from(listable).filter((id) => !reqHave.includes(id) && !prefHave.includes(id) && K.skills[id]?.cat !== 'soft');
  const jobCats = new Set([...jd.req, ...jd.pref].map((id) => K.skills[id]?.cat));
  otherHave.sort((a, b) => Number(jobCats.has(K.skills[b]?.cat)) - Number(jobCats.has(K.skills[a]?.cat)) || (jd.all.includes(b) ? 1 : 0) - (jd.all.includes(a) ? 1 : 0));
  // Your own word for each skill, as written in your skills list.
  const ownName = new Map<number, string>();
  for (const sk of f.skills) {
    const id = K.skillByName.get(sk.toLowerCase()) ?? findSkills(sk, { listLines: new Set([0]) })[0]?.skill;
    if (id !== undefined && !ownName.has(id)) ownName.set(id, sk);
  }
  // The job's name for a tool replaces yours only when it is the tool's own name ("AdWords" becomes "Google Ads"),
  // never a narrower or different one ("Google Ads" never becomes "Performance Max").
  const nameFor = (id: number) => {
    const f0 = forms.get(id);
    const mine = ownName.get(id);
    if (f0 && nameLike(f0) && normKey(f0) === normKey(K.skills[id].name) && (!mine || safeRename(mine, f0))) return f0;
    return mine || K.skills[id].name;
  };
  const matched = [...reqHave, ...prefHave].map(nameFor);
  const customs = f.skills.filter((s) => K.skillByName.get(s.toLowerCase()) === undefined && !findSkills(s, { listLines: new Set([0]) }).length);
  const jobLower = job.text.toLowerCase();
  const customHit = customs.filter((s) => jobLower.includes(s.toLowerCase()));
  const customRest = customs.filter((s) => !customHit.includes(s));
  const orderedIds = [...reqHave, ...prefHave, ...otherHave];
  const maxSkills = 22;
  const groupsMap = new Map<string, string[]>();
  const used = new Set<string>();
  const put = (label: string, name: string) => {
    if (used.has(name.toLowerCase())) return;
    used.add(name.toLowerCase());
    const g = groupsMap.get(label) || [];
    g.push(name);
    groupsMap.set(label, g);
  };
  for (const id of orderedIds) {
    if (used.size >= maxSkills) break;
    const cat = K.skills[id]?.cat || '';
    if (cat === 'soft' && !jd.req.includes(id)) continue;
    put(CAT_GROUP[cat] || 'Tools', nameFor(id));
  }
  for (const s of [...customHit, ...customRest]) if (used.size < maxSkills) put('Tools', s);
  let groups = Array.from(groupsMap.entries()).map(([label, items]) => ({ label, items }));
  // Groups the job cares about first; small leftovers merge into one line.
  const groupScore = (g: { items: string[] }) => g.items.filter((x) => matched.includes(x)).length * 10 + g.items.length;
  groups.sort((a, b) => groupScore(b) - groupScore(a));
  if (groups.length > 4) {
    const head = groups.slice(0, 3);
    const rest = groups.slice(3).flatMap((g) => g.items);
    groups = [...head, { label: 'Also', items: rest }];
  }
  if (groups.length === 1) groups[0].label = 'Skills';
  // A label like "Cloud and DevOps" names a skill itself. Use it only when you list that skill.
  const neutral = ['Tools', 'Platforms', 'Methods', 'Also'];
  for (const g of groups) {
    const claims = findSkills(g.label, { listLines: new Set([0]) }).map((h) => h.skill);
    if (claims.some((id) => !listable.has(id))) g.label = neutral.find((n) => !groups.some((x) => x.label === n)) || 'Also';
  }

  // In sentences, generic skills read in lower case ("performance marketing"); brands and acronyms keep their capitals.
  const prose: Record<string, string> = {};
  for (const name of matched) prose[name] = isGenericSkill(name) ? name.toLowerCase() : name;
  const missingReq = jd.req.filter((id) => !have.has(id)).map(nameFor);
  const missingPref = jd.pref.filter((id) => !have.has(id)).map(nameFor);
  // Skills your wording implies but you never listed: one tap adds them, if they are true.
  const implied = [...jd.req, ...jd.pref].filter((id) => have.has(id) && !listable.has(id) && K.skills[id]?.cat !== 'soft').map((id) => K.skills[id].name);
  const certText = f.certs.join(' ').toLowerCase();
  const missingCerts = jd.certs.filter((c) => !certText.includes(c.toLowerCase()));

  // Headline.
  const options = headlineOptions(f, job, jd.years, years, reqHave.map(nameFor), have);
  let hMode: HeadlineMode = o.headline && o.headline !== 'auto' ? o.headline : options[0]?.mode || 'mine';
  if (!options.some((x) => x.mode === hMode)) hMode = options[0]?.mode || 'mine';
  let headline = options.find((x) => x.mode === hMode)?.text || f.headline || f.roles[0]?.title || '';
  if (edits.headline !== undefined && edits.headline.trim()) headline = edits.headline.trim();

  // Summary.
  const best = roles.flatMap((r) => r.bullets).filter((b) => /\d/.test(b.text) || b.score >= 3).sort((a, b) => b.score - a.score);
  const newSummary = buildSummary(f, { headline, years, matched, best }, jd, prose, now);
  const canUseMine = !!f.summary && f.summary.trim().length >= 60;
  let sMode: SummaryMode = o.summary && o.summary !== 'auto' ? o.summary : canUseMine ? 'mine' : 'new';
  if (sMode === 'mine' && !canUseMine) sMode = 'new';
  let sentences: Sentence[];
  if (sMode === 'mine') {
    const al = alignTerms(f.summary!.trim(), forms);
    sentences = [{ text: al.text, src: [{ k: 'summary' }] }];
    const mentioned = findSkills(al.text).map((h) => h.skill);
    const notSaid = reqHave.filter((id) => !mentioned.includes(id)).map(nameFor);
    if (notSaid.length >= 2) sentences.push({ text: 'Skilled in ' + joinList(notSaid.slice(0, 5).map((x) => prose[x] || x)) + '.', src: [{ k: 'skill', note: notSaid.slice(0, 5).join(', ') }] });
  } else sentences = newSummary;
  let summaryText = sentences.map((s) => s.text).join(' ');
  if (edits.summary !== undefined && edits.summary.trim()) {
    summaryText = edits.summary.trim();
    sentences = [{ text: summaryText, src: [{ k: 'summary', note: 'Your edit for this job' }] }];
  }

  // Sections: experience first once you have it; education first for new graduates.
  const order: SectionKey[] = years >= 2 || f.roles.length >= 2
    ? ['summary', 'skills', 'experience', 'projects', 'education', 'certifications', 'awards', 'languages']
    : ['summary', 'education', 'skills', 'projects', 'experience', 'certifications', 'awards', 'languages'];
  const certAsked = jd.certs.length && f.certs.some((c) => jd.certs.some((x) => c.toLowerCase().includes(x.toLowerCase())));
  if (certAsked) {
    order.splice(order.indexOf('certifications'), 1);
    order.splice(order.indexOf('experience') + 1, 0, 'certifications');
  }
  const certs = f.certs.slice().sort((a, b) => Number(jd.certs.some((x) => b.toLowerCase().includes(x.toLowerCase()))) - Number(jd.certs.some((x) => a.toLowerCase().includes(x.toLowerCase()))));

  // Length: one page under seven years, unless you choose otherwise. Trim the least related bullets first.
  const pages: 1 | 2 = o.pages && o.pages !== 'auto' ? o.pages : years >= 7 ? 2 : 1;
  const budget = pages === 1 ? 54 : 104;
  const linesOf = (s: string) => Math.max(1, Math.ceil(s.length / 96));
  const estimate = () => {
    let n = 4 + linesOf(summaryText) + 2;
    n += groups.reduce((k, g) => k + linesOf(g.label + ': ' + g.items.join(', ')), 0) + 2;
    n += 2 + roles.reduce((k, r) => k + 2.4 + r.bullets.reduce((m, b) => m + linesOf(b.text), 0), 0);
    n += projects.length ? 2 + projects.reduce((k, p) => k + 1.2 + p.bullets.reduce((m, b) => m + linesOf(b.text), 0), 0) : 0;
    n += f.education.length ? 2 + f.education.length * 2 : 0;
    n += certs.length ? 2 + Math.ceil(certs.length / 2) : 0;
    n += f.awards.length ? 2 + Math.min(4, f.awards.length) : 0;
    n += f.languages.length ? 2 : 0;
    return n;
  };
  let guard = 200;
  while (estimate() > budget && guard-- > 0) {
    // The weakest bullet in any role that still has more than one, never one you chose to keep.
    let worst: { r: TRole | TProject; i: number; score: number } | null = null;
    // A bullet that is the only proof of a required skill inside a role stays: ATS tools give more credit to skills used in a role.
    const evidence = new Map<number, number>();
    for (const r of roles) for (const b of r.bullets) for (const id of new Set(findSkills(b.text).map((h) => h.skill))) if (ctx.req.has(id)) evidence.set(id, (evidence.get(id) || 0) + 1);
    for (const r of [...roles, ...projects]) {
      if (r.bullets.length <= 1) continue;
      r.bullets.forEach((b, i) => {
        if (keep[b.id] === true) return;
        if ('dropped' in r && findSkills(b.text).some((h) => ctx.req.has(h.skill) && evidence.get(h.skill) === 1)) return;
        const s = b.score;
        if (!worst || s < worst.score) worst = { r, i, score: s };
      });
    }
    if (!worst) {
      if (projects.length > 1) {
        projects.pop();
        continue;
      }
      break;
    }
    const w = worst as { r: TRole | TProject; i: number };
    const [gone] = w.r.bullets.splice(w.i, 1);
    if ('dropped' in w.r) {
      gone.why = ['Left out to fit ' + (pages === 1 ? 'one page' : 'two pages'), ...gone.why.filter((x) => !/^Left out|^Less related/.test(x))];
      w.r.dropped.push(gone);
    }
  }

  let moved = 0;
  for (const r of roles) r.bullets.forEach((b, i) => {
    if (b.pos !== i) moved++;
  });
  const kept = roles.reduce((n, r) => n + r.bullets.length, 0);
  const dropped = roles.reduce((n, r) => n + r.dropped.length, 0);
  const gaps = {
    req: missingReq,
    pref: missingPref,
    certs: missingCerts,
    implied,
    years: jd.years !== undefined && years + 0.5 < jd.years ? 'The job asks for ' + jd.years + '+ years. Your roles add up to about ' + Math.round(years * 10) / 10 + '.' : undefined,
    degree: jd.degree !== undefined && Math.max(-1, ...f.education.map((e) => e.level ?? -1)) < jd.degree && !jd.degreeSoft ? 'The job asks for a higher degree than your CV shows.' : undefined,
  };
  return {
    job,
    jd,
    headline: { text: headline, mode: hMode, options },
    summary: { text: summaryText, mode: sMode, sentences, canUseMine },
    skills: { groups, matched, listedFromFacts: [], missingReq, missingPref, prose },
    roles,
    projects,
    education: f.education,
    certs,
    awards: f.awards,
    languages: f.languages,
    order,
    gaps,
    stats: { kept, reworded, moved, dropped, aligned },
    pages,
  };
}
