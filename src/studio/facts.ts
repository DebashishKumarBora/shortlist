// The fact bank: everything the CV studio may say about you, taken from your CV and confirmed or added by you.
// Nothing outside these facts ever reaches a tailored CV, a cover letter or an email.
import type { CvProfile } from '../ats/parse.ts';
import { fmtYM, totalYears, type YM } from '../ats/dates.ts';
import { findSkills, kb, skillName } from '../core/kb.ts';
import { normKey } from '../core/text.ts';

export interface FBullet {
  id: string;
  text: string;
  /** Added in the studio by you, not read from your CV file. */
  mine?: boolean;
}

export interface FRole {
  id: string;
  title: string;
  company: string;
  location?: string;
  start?: YM;
  end?: YM | 'present';
  bullets: FBullet[];
}

export interface FEdu {
  id: string;
  text: string;
  degree?: string;
  school?: string;
  year?: number;
  grade?: string;
  level?: number;
}

export interface FProject {
  id: string;
  name: string;
  bullets: FBullet[];
}

export interface Facts {
  v: 1;
  name: string;
  email?: string;
  phone?: string;
  location?: string;
  country?: string;
  links: string[];
  headline?: string;
  summary?: string;
  roles: FRole[];
  education: FEdu[];
  projects: FProject[];
  /** Skill names: the knowledge base's names where it knows the skill, your wording otherwise. */
  skills: string[];
  certs: string[];
  languages: string[];
  awards: string[];
  file?: string;
  importedAt: number;
  updatedAt: number;
}

const BRANDS = new Set(('google meta microsoft adobe salesforce hubspot amazon apple oracle sap tableau excel looker power jira figma canva shopify ' +
  'wordpress zoho mailchimp semrush ahrefs moz python java javascript typescript react angular vue node docker kubernetes linkedin facebook ' +
  'instagram twitter youtube tiktok snapchat pinterest snowflake databricks slack notion asana trello zendesk freshdesk freshworks intercom ' +
  'stripe twilio github gitlab bitbucket azure firebase mongodb postgresql mysql redis kafka spark hadoop airflow pandas numpy scikit ' +
  'tensorflow pytorch keras openai marketo pardot braze clevertap moengage webengage mixpanel amplitude hotjar optimizely segment ' +
  'quickbooks tally netsuite workday successfactors darwinbox keka naukri indeed glassdoor unity unreal blender autocad solidworks ' +
  'matlab sas spss stata alteryx informatica talend qlik sisense metabase superset dbt terraform ansible jenkins ' +
  'freshsales freshdesk freshworks datadog splunk confluence klaviyo braze clevertap moengage webengage iterable pendo posthog heap okta crowdstrike ' +
  'sentinelone nessus qualys qradar arcsight pinecone weaviate milvus qdrant chromadb jmeter loadrunner gatling cucumber specflow drupal joomla ' +
  'contentful strapi outreach salesloft gong zoominfo apollo taleo icims smartrecruiters greenhouse lever bamboohr greythr razorpay paytm postman ' +
  'swagger kibana grafana prometheus kafka rabbitmq celery django flask fastapi laravel symfony rails nextjs nuxt svelte flutter kotlin swift ' +
  'xcode android ios selenium cypress playwright appium jest mocha pytest junit testng postgres mongo cassandra dynamodb bigquery redshift ' +
  'databricks airbyte fivetran segment hightouch census looker datastudio powerbi qliksense git epic cerner meditech moodle blackboard ' +
  'kali nmap uipath zapier n8n stitch superset redash lightgbm catboost tensorrt cuda openshift terragrunt opentofu solaris istio envoy ' +
  'linkerd bugzilla unbounce instapage sprout buffer woocommerce elementor wix squarespace callrail factset pitchbook refinitiv eikon ' +
  'paypal ethereum solidity abaqus altium kicad orcad systemverilog vivado quartus zigbee lorawan staad etabs tekla navisworks aspen ' +
  'arcgis qgis autosar mongoose postgis protobuf webgl cordova articulate captivate autodesk inventor freertos apache delta unity ' +
  'moodle canvas talentlms hubspot').split(/\s+/));

/** "Performance Marketing" is a concept; "Google Ads", "SQL", "GA4" and "HubSpot" are names. */
export function isGenericSkill(name: string): boolean {
  if (/[\d/.#+&]|[A-Z]{2,}|[a-z][A-Z]/.test(name)) return false;
  return !BRANDS.has(name.split(/\s+/)[0].toLowerCase());
}

/** A tool or term name rather than an ordinary word: "Google Ads", "GA4", "node.js", not "dashboards". */
export function nameLike(s: string): boolean {
  // A capital only at the start is just the start of a sentence ("Marketing analytics"), not a name.
  return /[A-Z0-9]/.test(s.slice(1)) || /^[A-Z0-9]{2,}$/.test(s) || /\w\.\w/.test(s);
}

let idSeq = 0;
export function newId(prefix: string): string {
  idSeq = (idSeq + 1) % 1e6;
  return prefix + Date.now().toString(36).slice(-4) + idSeq.toString(36) + Math.floor(Math.random() * 1296).toString(36);
}

const BULLET_CHARS = /^[\s•·▪●◦○■□➢➤►▶✓✔\-*–]+/;

/** Lines of one section, split into entries: a heading line followed by its bullets. */
function entriesOf(p: CvProfile, kind: string): { head: string; items: string[] }[] {
  const out: { head: string; items: string[] }[] = [];
  const marks = p.sections;
  marks.forEach((m, i) => {
    if (m.kind !== kind) return;
    const end = i + 1 < marks.length ? marks[i + 1].line : p.lines.length;
    for (const raw of p.lines.slice(m.line + 1, end)) {
      const t = raw.trim();
      if (!t) continue;
      const isBullet = BULLET_CHARS.test(t) && !/^\d/.test(t);
      const text = t.replace(BULLET_CHARS, '').trim();
      if (!text) continue;
      if (!isBullet && (text.length < 90 || !out.length)) out.push({ head: text, items: [] });
      else if (out.length) out[out.length - 1].items.push(text);
      else out.push({ head: '', items: [text] });
    }
  });
  return out;
}

/** Builds the fact bank from what the ATS check read in your CV. */
export function factsFromCv(p: CvProfile, file?: string, now = Date.now()): Facts {
  const K = kb();
  // Your skills list: what you listed, plus tools you named in your own words elsewhere ("SQL", "Google Ads").
  // A generic word that only implies a skill ("payments" for Fintech) is not listed for you.
  const skillNames = new Set<string>();
  const byId = new Map<number, string>();
  // 1. Your skills section, in your own words: "Photoshop" stays Photoshop, "Talent Acquisition" stays Talent Acquisition.
  const listLines = new Set<number>();
  p.sections.forEach((m, i) => {
    if (m.kind !== 'skills') return;
    const end = i + 1 < p.sections.length ? p.sections[i + 1].line : p.lines.length;
    for (let l = m.line + 1; l < end; l++) listLines.add(l);
  });
  const all = p.lines.join('\n');
  for (const h of findSkills(all, { listLines })) {
    if (!listLines.has(h.line) || byId.has(h.skill)) continue;
    const s = K.skills[h.skill];
    if (!s || s.cat === 'soft') continue;
    const surface = all.slice(h.start, h.end).trim();
    const own = normKey(surface) === normKey(s.name) || !/[A-Za-z]/.test(surface) ? s.name : surface.charAt(0).toUpperCase() + surface.slice(1);
    byId.set(h.skill, own);
  }
  for (const id of p.listed) {
    const s = K.skills[id];
    if (s && s.cat !== 'soft' && !byId.has(id)) byId.set(id, s.name);
  }
  // 2. Tools you name in your bullets, summary, projects and certificates ("SQL", "Google Ads", "Freshsales").
  //    Not your titles, degrees, employers or schools: "Zephyr Logistics" says nothing about logistics, and a word that only
  //    implies a skill ("payments", "data science role") is not listed for you. One tap adds those if they are true.
  const prose = [p.summary || '', ...p.roles.flatMap((r) => r.bullets), ...entriesOf(p, 'projects').flatMap((e) => e.items), ...p.certs].join('\n');
  for (const h of findSkills(prose)) {
    const s = K.skills[h.skill];
    if (!s || s.cat === 'soft' || byId.has(h.skill)) continue;
    const surface = prose.slice(h.start, h.end);
    const lineStart = prose.lastIndexOf('\n', h.start - 1) + 1;
    const before = prose.slice(lineStart, h.start);
    const midSentence = /\S/.test(before) && !/[.!?:;•-]\s*$/.test(before);
    // In your own words: "AWS" from "AWS Certified Cloud Practitioner" stays AWS, never "Amazon Web Services".
    const own = normKey(surface) === normKey(s.name) ? s.name : surface.charAt(0).toUpperCase() + surface.slice(1);
    if (nameLike(surface) || (midSentence && /^[A-Z]/.test(surface)) || !isGenericSkill(s.name)) byId.set(h.skill, own);
  }
  for (const n of byId.values()) skillNames.add(n);
  const text = all;
  const lowerKnown = Array.from(skillNames).map((x) => x.toLowerCase());
  for (const raw of p.rawSkills) {
    const r = raw.trim();
    if (r.length < 3 || r.length > 32) continue;
    if (lowerKnown.some((k) => k.includes(r.toLowerCase()))) continue;
    if (new RegExp('[/&+]\\s*' + r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b|\\b' + r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[/&+]', 'i').test(text)) continue;
    skillNames.add(r);
  }
  const roles: FRole[] = p.roles
    .filter((r) => r.title || r.company)
    .map((r, i) => ({
      id: 'r' + i,
      title: (r.title || '').trim(),
      company: (r.company || '').trim(),
      location: r.location?.trim() || undefined,
      start: r.start,
      end: r.end,
      bullets: r.bullets.map((b) => b.replace(BULLET_CHARS, '').trim()).filter((b) => b.length > 2).map((text, j) => ({ id: 'r' + i + 'b' + j, text })),
    }));
  const projects: FProject[] = entriesOf(p, 'projects').map((e, i) => ({
    id: 'p' + i,
    name: e.head || 'Project ' + (i + 1),
    bullets: e.items.map((text, j) => ({ id: 'p' + i + 'b' + j, text })),
  }));
  const awards = entriesOf(p, 'awards').flatMap((e) => [e.head, ...e.items]).filter((x) => x && x.length > 2).slice(0, 12);
  const links = Array.from(new Set([p.linkedin, p.github, ...p.links].filter((x): x is string => !!x).map((x) => x.replace(/^https?:\/\//, '').replace(/\/$/, '')))).slice(0, 4);
  return {
    v: 1,
    name: p.name || '',
    email: p.email,
    phone: p.phone,
    location: p.location,
    country: p.country,
    links,
    headline: p.headline,
    summary: p.summary,
    roles,
    education: p.education.map((e, i) => ({ id: 'e' + i, text: e.text, degree: e.degree, school: e.school, year: e.year, grade: e.grade, level: e.level })),
    projects,
    skills: Array.from(skillNames),
    certs: p.certs.slice(),
    languages: p.languages.slice(),
    awards,
    file,
    importedAt: Math.floor(now / 1000),
    updatedAt: Math.floor(now / 1000),
  };
}

export function allBullets(f: Facts): { b: FBullet; role?: FRole; project?: FProject }[] {
  return [
    ...f.roles.flatMap((role) => role.bullets.map((b) => ({ b, role }))),
    ...f.projects.flatMap((project) => project.bullets.map((b) => ({ b, project }))),
  ];
}

/** Every sentence of confirmed fact, for checking claims against. */
export function factsText(f: Facts): string {
  return [
    f.name, f.email, f.phone, f.location, ...f.links, f.headline, f.summary,
    ...f.roles.flatMap((r) => [r.title, r.company, r.location, ...r.bullets.map((b) => b.text)]),
    ...f.education.map((e) => [e.text, e.degree, e.school, e.grade, e.year].filter(Boolean).join(' ')),
    ...f.projects.flatMap((p) => [p.name, ...p.bullets.map((b) => b.text)]),
    ...f.skills, ...f.certs, ...f.languages, ...f.awards,
  ].filter(Boolean).join('\n');
}

/** Knowledge-base ids of every skill the facts show: the skills list plus skills named inside bullets. */
export function skillIdsOf(f: Facts): Set<number> {
  const K = kb();
  const ids = new Set<number>();
  for (const s of f.skills) {
    const id = K.skillByName.get(s.toLowerCase());
    if (id !== undefined) ids.add(id);
    else for (const h of findSkills(s, { listLines: new Set([0]) })) ids.add(h.skill);
  }
  for (const { b } of allBullets(f)) for (const h of findSkills(b.text)) ids.add(h.skill);
  if (f.summary) for (const h of findSkills(f.summary)) ids.add(h.skill);
  for (const c of f.certs) for (const h of findSkills(c)) ids.add(h.skill);
  return ids;
}

/** Years of work that show a skill: the roles whose bullets or title name it, overlaps counted once.
 *  A broad skill your title already says counts too: a Marketing Analyst role shows marketing analytics. */
export function skillYears(f: Facts, id: number, now = new Date()): number {
  const name = kb().skills[id]?.name || '';
  const roles = f.roles.filter((r) => r.bullets.some((b) => findSkills(b.text).some((h) => h.skill === id)) || findSkills(r.title).some((h) => h.skill === id) || titleCovers(r.title, name));
  return roles.length ? totalYears(roles, now) : 0;
}

/** Years you state yourself for a skill: "9 years of experience in talent acquisition, payroll..." gives 9 for payroll.
 *  Who you say you are counts for broad skills: "Marketing analyst with 4 years of experience" gives 4 for marketing analytics. */
export function statedSkillYears(f: Facts, id: number): number {
  const name = kb().skills[id]?.name || '';
  let best = 0;
  for (const sent of [f.summary || '', f.headline || ''].join('. ').split(/(?<=[.!?])\s+/)) {
    const m = sent.match(/\b(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs)\b/i);
    if (!m) continue;
    const who = sent.match(/^\s*([A-Za-z][\w&/+-]*(?:\s+[A-Za-z][\w&/+-]*){0,4}?)\s+(?:with|who|having)\b/);
    if (findSkills(sent).some((h) => h.skill === id) || (who && titleCovers(who[1], name))) best = Math.max(best, Number(m[1]));
  }
  return best;
}

/** Does a job title already say this broad skill? "Marketing Analyst" says marketing analytics. Never a named tool. */
export function titleCovers(title: string, skill: string): boolean {
  if (!title || !skill || !isGenericSkill(skill)) return false;
  const st = (w: string) => (/^analy/.test(w) ? 'analy' : w.length > 4 ? w.replace(/(?:ing|ed|es|s|ly)$/, '') : w);
  const want = normKey(skill).split(' ').filter((w) => w.length > 2).map(st);
  const have = new Set(normKey(title).split(' ').map(st));
  return want.length > 0 && want.every((w) => have.has(w));
}

/** Skills you listed but never showed inside a role or project. */
export function evidenceOf(f: Facts, id: number): { roles: number; latestEnd?: number } {
  let roles = 0;
  let latestEnd: number | undefined;
  const nowY = new Date().getFullYear();
  for (const r of f.roles) {
    if (r.bullets.some((b) => findSkills(b.text).some((h) => h.skill === id)) || findSkills(r.title).some((h) => h.skill === id)) {
      roles++;
      const y = r.end === 'present' ? nowY : r.end?.y ?? r.start?.y;
      if (y && (!latestEnd || y > latestEnd)) latestEnd = y;
    }
  }
  return { roles, latestEnd };
}

/** Years of experience you state yourself ("4+ years of experience"), if any. Generated text never claims more. */
export function statedYears(f: Facts): number | undefined {
  const m = [f.summary || '', f.headline || ''].join(' ').match(/\b(\d{1,2})\s*\+?\s*(?:years?|yrs)\b/i);
  return m ? Number(m[1]) : undefined;
}

/** Whole years for generated sentences: from your role dates, but never more than you say yourself. */
export function claimYears(f: Facts, now = new Date()): number {
  const y = Math.floor(yearsOf(f, now));
  const s = statedYears(f);
  return s !== undefined ? Math.min(y, s) || y : y;
}

export function yearsOf(f: Facts, now = new Date()): number {
  return totalYears(f.roles.filter((r) => !/\b(intern|trainee|apprentice)\b/i.test(r.title)), now);
}

export function datesOf(r: { start?: YM; end?: YM | 'present' }): string {
  const a = fmtYM(r.start);
  const b = fmtYM(r.end);
  if (a && b) return a + ' – ' + b;
  return a || b || '';
}

export function sameSkill(a: string, b: string): boolean {
  if (normKey(a) === normKey(b)) return true;
  const K = kb();
  const ia = K.skillByName.get(a.toLowerCase()) ?? findSkills(a, { listLines: new Set([0]) })[0]?.skill;
  const ib = K.skillByName.get(b.toLowerCase()) ?? findSkills(b, { listLines: new Set([0]) })[0]?.skill;
  return ia !== undefined && ia === ib;
}

export function skillLabel(id: number): string {
  return skillName(id);
}

/** A short health check of the fact bank, shown before tailoring. */
export function factGaps(f: Facts): string[] {
  const out: string[] = [];
  if (!f.name) out.push('Your name is missing.');
  if (!f.email) out.push('Your email is missing.');
  if (!f.phone) out.push('Your phone number is missing.');
  if (!f.roles.length) out.push('No roles yet. Add your experience so the studio has something to tailor.');
  const noBullets = f.roles.filter((r) => !r.bullets.length);
  if (noBullets.length) out.push(noBullets.length + (noBullets.length === 1 ? ' role has' : ' roles have') + ' no bullet points: ' + noBullets.map((r) => r.title || r.company).join(', ') + '.');
  const undated = f.roles.filter((r) => !r.start);
  if (undated.length) out.push(undated.length + (undated.length === 1 ? ' role has' : ' roles have') + ' no start date, so years of experience may read short.');
  if (!f.skills.length) out.push('No skills listed yet.');
  return out;
}
