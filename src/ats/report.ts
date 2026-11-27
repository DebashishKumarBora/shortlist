// Scores a CV the way ATS software and recruiters see it: can it be read, does it fit the job, does it persuade.
import { parseCv, type CvProfile } from './parse.ts';
import { READ_LABELS, type CvDoc, type ReadName } from './doc.ts';
import { ACTION_VERBS, BUZZWORDS, WEAK_STARTS, startsWithActionVerb } from './lexicon.ts';
import { normKey } from '../core/text.ts';

export type Severity = 'critical' | 'major' | 'minor' | 'tip';

export interface Finding {
  id: string;
  severity: Severity;
  area: 'read' | 'appeal' | 'match';
  title: string;
  detail: string;
  fix: string;
  examples?: string[];
}

export interface FieldSet {
  name: boolean;
  email: boolean;
  phone: boolean;
  location: boolean;
  roles: number;
  rolesComplete: number;
  education: number;
  skills: number;
  headings: number;
}

export interface Reading {
  read: ReadName;
  label: string;
  about: string;
  text: string;
  profile: CvProfile;
  fields: FieldSet;
  coverage: number;
}

export interface CvReport {
  file: { name: string; kind: string; pages: number; words: number; bytes: number };
  readings: Record<ReadName, Reading>;
  profile: CvProfile;
  readability: { score: number; label: string; parts: { label: string; got: number; max: number; note: string }[] };
  appeal: { score: number; label: string; stats: Record<string, number> };
  findings: Finding[];
  worst: ReadName;
}

function fieldsOf(p: CvProfile): FieldSet {
  return {
    name: !!p.name,
    email: !!p.email,
    phone: !!p.phone,
    location: !!p.location,
    roles: p.roles.filter((r) => r.title || r.company).length,
    rolesComplete: p.roles.filter((r) => r.title && r.company && r.start).length,
    education: p.education.filter((e) => e.level || e.school).length,
    skills: p.skills.length,
    headings: p.sections.filter((s) => s.standard && ['experience', 'education', 'skills'].includes(s.kind)).length,
  };
}

export function scoreLabel(n: number): string {
  if (n >= 90) return 'Excellent';
  if (n >= 75) return 'Good';
  if (n >= 55) return 'Needs work';
  return 'At risk';
}

/** How well one reading kept the facts found by the best reading. */
function roleAgreement(a: CvProfile, best: CvProfile): number {
  if (!best.roles.length) return 1;
  let ok = 0;
  for (const r of best.roles) {
    const m = a.roles.find((x) => normKey(x.title || '') === normKey(r.title || '') && normKey(x.company || '') === normKey(r.company || ''));
    if (m && (m.start?.y === r.start?.y || !r.start)) ok++;
  }
  return ok / best.roles.length;
}

export function analyze(doc: CvDoc, now = new Date()): CvReport {
  const readings = {} as Record<ReadName, Reading>;
  for (const read of ['strict', 'standard', 'smart'] as ReadName[]) {
    const lines = doc.reads[read];
    const profile = parseCv(lines, now);
    readings[read] = { read, label: READ_LABELS[read].name, about: READ_LABELS[read].about, text: profile.lines.join('\n'), profile, fields: fieldsOf(profile), coverage: 0 };
  }
  const best = readings.smart.profile;
  const bf = readings.smart.fields;
  const fresher = bf.roles === 0 || (best.roles.length <= 1 && best.totalYears < 1);
  // Readability per reading, then the worst one counts.
  const partsFor = (r: Reading) => {
    const f = r.fields;
    const parts: { label: string; got: number; max: number; note: string }[] = [];
    const contact = (f.name ? 5 : 0) + (f.email ? 10 : 0) + (f.phone ? 7 : 0) + (f.location ? 3 : 0);
    parts.push({ label: 'Contact details', got: contact, max: 25, note: [f.name ? '' : 'name', f.email ? '' : 'email', f.phone ? '' : 'phone', f.location ? '' : 'location'].filter(Boolean).join(', ') });
    const expMax = fresher ? 20 : 35;
    let exp = expMax;
    if (bf.roles > 0) {
      const complete = Math.min(1, f.rolesComplete / bf.roles);
      exp = Math.round(expMax * (0.5 * complete + 0.5 * roleAgreement(r.profile, best)));
    }
    parts.push({ label: 'Work history', got: exp, max: expMax, note: bf.roles ? Math.min(f.rolesComplete, bf.roles) + ' of ' + bf.roles + ' roles read with title, company and dates' : 'No roles found' });
    const eduMax = fresher ? 25 : 15;
    const edu = bf.education ? (f.education >= bf.education ? eduMax : Math.round((eduMax * f.education) / bf.education)) : Math.round(eduMax * 0.6);
    parts.push({ label: 'Education', got: edu, max: eduMax, note: f.education + ' found' });
    const skillMax = fresher ? 20 : 15;
    const sk = Math.round(skillMax * Math.min(1, f.skills / 8));
    parts.push({ label: 'Skills', got: sk, max: skillMax, note: f.skills + ' recognized' });
    const hd = Math.round(10 * Math.min(1, f.headings / 3));
    parts.push({ label: 'Standard section names', got: hd, max: 10, note: f.headings + ' of 3 key sections named the standard way' });
    return parts;
  };
  let worst: ReadName = 'smart';
  let worstScore = 101;
  const partsByRead = {} as Record<ReadName, ReturnType<typeof partsFor>>;
  for (const read of ['smart', 'standard', 'strict'] as ReadName[]) {
    const parts = partsFor(readings[read]);
    partsByRead[read] = parts;
    const score = parts.reduce((n, p) => n + p.got, 0);
    readings[read].coverage = score;
    if (score < worstScore) {
      worstScore = score;
      worst = read;
    }
  }

  const findings: Finding[] = [];
  const F = doc.facts;
  const add = (f: Finding) => findings.push(f);
  let cap = 100;
  let penalty = 0;

  if (F.scanned || F.chars < 150) {
    cap = 5;
    add({ id: 'scanned', severity: 'critical', area: 'read', title: 'ATS software sees a blank page', detail: 'This file is a picture of text. Parsers read text, not pictures, so your name, roles and skills are invisible to them.', fix: 'Export your CV from Word, Google Docs or Canva as a text PDF (File, Download, PDF), not as a scan or screenshot.' });
  }
  if (F.garbled > 0.03) {
    cap = Math.min(cap, 30);
    add({ id: 'garbled', severity: 'critical', area: 'read', title: 'Some text comes out as gibberish', detail: 'The fonts in this file do not map letters properly, so parsers read random characters instead of words.', fix: 'Re-save the CV with a standard font such as Calibri, Arial or Georgia, then export a fresh PDF.' });
  }
  if (F.tinyText > 40) {
    penalty += 6;
    add({ id: 'tiny', severity: 'major', area: 'read', title: 'Hidden or microscopic text found', detail: 'Text smaller than 4 points looks like keyword stuffing. Some ATS flag it and recruiters distrust it.', fix: 'Remove any hidden or tiny text. Put real keywords in your experience bullets instead.' });
  }
  const sf = readings[worst].fields;
  if (worst !== 'smart' && worstScore < readings.smart.coverage - 4) {
    const lost: string[] = [];
    if (bf.name && !sf.name) lost.push('your name');
    if (bf.email && !sf.email) lost.push('your email');
    if (bf.phone && !sf.phone) lost.push('your phone');
    if (bf.rolesComplete > sf.rolesComplete) lost.push((bf.rolesComplete - sf.rolesComplete) + ' of your roles');
    if (bf.education > sf.education) lost.push('your education');
    if (bf.skills > sf.skills + 2) lost.push((bf.skills - sf.skills) + ' skills');
    const why: string[] = [];
    if (F.columns) why.push('the two-column layout');
    if (F.textBoxes) why.push('text boxes');
    if (F.headerFooterText && /@|\d{5}/.test(F.headerFooterText)) why.push('contact details in the page header');
    if (F.layoutTables) why.push('a layout table');
    add({
      id: 'layout-loss',
      severity: lost.some((l) => /email|phone|name|roles/.test(l)) ? 'critical' : 'major',
      area: 'read',
      title: 'A ' + READ_LABELS[worst].name.toLowerCase() + ' loses ' + (lost.join(', ') || 'parts of your CV'),
      detail: (why.length ? 'Because of ' + why.join(' and ') + ', ' : '') + 'this kind of parser reads your CV in a different order than you see it. Fields get mixed up or skipped before a recruiter ever searches for you.',
      fix: F.columns ? 'Use a single column. Keep contact details at the top of the page body, then Experience, Education and Skills in that order.' : F.textBoxes ? 'Move everything out of text boxes into normal paragraphs.' : 'Put contact details in the main body, not the header, and avoid layout tables.',
    });
  }
  if (!bf.email) add({ id: 'no-email', severity: 'critical', area: 'read', title: 'No email address found', detail: 'Without an email, an ATS cannot create your candidate profile or contact you.', fix: 'Add your email as plain text near your name.' });
  if (!bf.phone) add({ id: 'no-phone', severity: 'major', area: 'read', title: 'No phone number found', detail: 'Recruiters often filter for candidates they can call.', fix: 'Add your phone number with country code, for example +91 98765 43210.' });
  if (!bf.name) add({ id: 'no-name', severity: 'major', area: 'read', title: 'Your name was not recognized', detail: 'Parsers expect your name as the first, largest line of the page.', fix: 'Put your full name alone on the first line. Do not start with "Resume" or "Curriculum Vitae".' });
  if (!bf.location) add({ id: 'no-location', severity: 'minor', area: 'read', title: 'No city or country found', detail: 'Many recruiters filter candidates by location first.', fix: 'Add your city and country, for example "Pune, India", next to your contact details.' });
  if (!fresher && bf.roles && bf.rolesComplete < bf.roles) add({ id: 'roles-incomplete', severity: 'major', area: 'read', title: (bf.roles - bf.rolesComplete) + ' role(s) missing a title, company or dates', detail: 'ATS software calculates your years of experience from role dates. Missing parts can make you look less experienced than you are.', fix: 'Give every role the same pattern: Job title, Company, City, Month Year to Month Year (or Present).' });
  if (!best.sections.some((s) => s.kind === 'experience') && !fresher) add({ id: 'no-exp-heading', severity: 'major', area: 'read', title: 'No standard "Experience" heading', detail: 'Parsers look for common headings to know where your work history starts.', fix: 'Name the section "Experience" or "Work Experience".' });
  if (!best.sections.some((s) => s.kind === 'skills')) add({ id: 'no-skills-heading', severity: 'major', area: 'read', title: 'No "Skills" section', detail: 'Recruiters search ATS databases by skill. A clear skills list makes you show up in those searches.', fix: 'Add a "Skills" section with 8 to 15 tools and skills you really use, separated by commas.' });
  if (!best.sections.some((s) => s.kind === 'education')) add({ id: 'no-edu-heading', severity: 'minor', area: 'read', title: 'No "Education" section', detail: 'Many job filters check for a degree.', fix: 'Add an "Education" section with degree, school and year.' });
  const odd = best.sections.filter((s) => !s.standard);
  if (odd.length) add({ id: 'odd-headings', severity: 'minor', area: 'read', title: 'Creative section names', detail: 'Headings like "' + odd.slice(0, 2).map((o) => o.title).join('", "') + '" are not ones parsers know, so content under them can be filed in the wrong place.', fix: 'Use plain names: Summary, Experience, Education, Skills, Projects, Certifications.' });
  const hidden = F.links.filter((l) => !l.visible && !/^mailto:/i.test(l.url));
  if (hidden.length) {
    penalty += 2;
    add({ id: 'hidden-links', severity: 'minor', area: 'read', title: 'Links hidden behind words or icons', detail: 'Parsers keep the visible text, not the link. "' + hidden[0].url.replace(/^https?:\/\//, '').slice(0, 50) + '" will be lost.', fix: 'Write links out in full, for example linkedin.com/in/yourname.' });
  }
  if (F.icons > 3) {
    penalty += 2;
    add({ id: 'icons', severity: 'minor', area: 'read', title: 'Icon characters in the text', detail: 'Icon fonts show up as empty boxes or odd symbols after parsing.', fix: 'Replace icons with plain words such as "Phone:" and "Email:".' });
  }
  if (F.images > 0 && !F.scanned) {
    penalty += 1;
    add({ id: 'images', severity: 'tip', area: 'read', title: 'Images or a photo found', detail: 'ATS software ignores images. In the US, UK and many global companies, recruiters prefer CVs without photos to keep hiring fair.', fix: 'Remove the photo and any skill bars or charts. Keep your skills as words.' });
  }
  if (F.minFont && F.minFont < 8.5 && F.tinyText <= 40) {
    penalty += 2;
    add({ id: 'small-font', severity: 'minor', area: 'read', title: 'Very small text', detail: 'Text below 9 points is hard for people to read and can be misread by parsers.', fix: 'Use 10 to 12 point body text. Cut words rather than shrinking the font.' });
  }
  if (F.pages > 3) {
    penalty += 3;
    add({ id: 'long', severity: 'minor', area: 'appeal', title: 'Longer than 3 pages', detail: 'Recruiters skim. Long CVs bury your best results.', fix: 'Keep it to 1 page per 5 to 7 years of experience, 2 pages for most people.' });
  }
  if (best.personal.length) {
    penalty += 2;
    add({ id: 'personal', severity: 'minor', area: 'read', title: 'Personal details that ATS does not need', detail: 'Date of birth, marital status, religion, gender or family names are not used by ATS. Leaving them out protects your privacy and keeps the focus on your skills.', fix: 'Remove personal details and any "Declaration" section.', examples: best.personal.slice(0, 3) });
  }
  if (/\b(resume|cv|final|v\d|copy|new|updated|\(\d\))\b/i.test(F.fileName.replace(/\.[a-z]+$/i, '').replace(/[_-]/g, ' ')) && !/^[A-Za-z]+[ _-][A-Za-z]+/.test(F.fileName)) add({ id: 'filename', severity: 'tip', area: 'read', title: 'File name could be clearer', detail: 'Recruiters see your file name. "' + F.fileName + '" does not say who you are.', fix: 'Name it like "Firstname-Lastname-CV.pdf".' });
  if (doc.facts.kind === 'txt') add({ id: 'txt', severity: 'tip', area: 'read', title: 'Plain text file', detail: 'Plain text is perfectly readable by ATS, but people prefer a designed PDF or Word file.', fix: 'Upload a simple single-column PDF or .docx to job sites.' });

  // Appeal: how the writing lands with a recruiter.
  const bullets = best.roles.flatMap((r) => r.bullets).filter((b) => b.split(/\s+/).length >= 3);
  const quant = bullets.filter((b) => /\d|%|\$|₹|£|€|\bone\b|\btwo\b|\bthree\b|\bdouble|\btriple|\bhalf\b/i.test(b));
  const strong = bullets.filter((b) => startsWithActionVerb(b));
  const weak = bullets.filter((b) => WEAK_STARTS.some((w) => b.toLowerCase().startsWith(w)));
  const longB = bullets.filter((b) => b.split(/\s+/).length > 34);
  const allText = best.lines.join(' ').toLowerCase();
  const pronouns = (allText.match(/\b(i|me|my|myself)\b/g) || []).length;
  const buzz = BUZZWORDS.filter((w) => allText.includes(w));
  const firstWords = bullets.map((b) => b.split(/\s+/)[0].toLowerCase()).filter((w) => ACTION_VERBS.has(w));
  const repeats = firstWords.filter((w, i) => firstWords.indexOf(w) !== i);
  const qRatio = bullets.length ? quant.length / bullets.length : 0;
  const sRatio = bullets.length ? strong.length / bullets.length : 0;
  let appealScore = 0;
  if (bullets.length) {
    appealScore += Math.round(35 * Math.min(1, qRatio / 0.5));
    appealScore += Math.round(25 * sRatio);
    appealScore += longB.length ? Math.max(0, 10 - longB.length * 3) : 10;
    appealScore += pronouns > 2 ? 3 : 10;
    appealScore += Math.max(0, 10 - buzz.length * 4);
    appealScore += best.summary ? (best.summary.split(/\s+/).length <= 90 ? 10 : 6) : 5;
    appealScore -= Math.min(10, weak.length * 3);
  } else appealScore = fresher ? 55 : 35;
  appealScore = Math.max(0, Math.min(100, appealScore));
  if (bullets.length && qRatio < 0.4) add({ id: 'numbers', severity: 'major', area: 'appeal', title: 'Few results with numbers', detail: Math.round(qRatio * 100) + '% of your bullets show a number. Recruiters remember impact: how many, how much, how fast.', fix: 'Add a number to at least half of your bullets, for example "Cut reporting time by 40%" or "Managed a 15 lakh monthly budget".', examples: bullets.filter((b) => !quant.includes(b)).slice(0, 3) });
  if (weak.length) add({ id: 'weak-verbs', severity: 'minor', area: 'appeal', title: 'Bullets that start weakly', detail: 'Phrases like "Responsible for" describe a duty, not a result.', fix: 'Start with a strong verb such as Led, Built, Grew, Cut, Launched or Automated.', examples: weak.slice(0, 3) });
  else if (bullets.length && sRatio < 0.6) add({ id: 'verbs', severity: 'tip', area: 'appeal', title: 'Start more bullets with an action verb', detail: Math.round(sRatio * 100) + '% of bullets start with a strong verb.', fix: 'Lead with what you did: Built, Designed, Negotiated, Improved.' });
  if (longB.length) add({ id: 'long-bullets', severity: 'tip', area: 'appeal', title: 'Some bullets are very long', detail: 'Bullets over two lines get skipped by busy readers.', fix: 'Keep bullets to one or two lines. Split long ones.', examples: longB.slice(0, 2) });
  if (pronouns > 2) add({ id: 'pronouns', severity: 'tip', area: 'appeal', title: 'Written with "I" and "my"', detail: 'CVs read better without first-person words.', fix: 'Drop "I" and "my": "Led a team of 5" instead of "I led my team of 5".' });
  if (buzz.length) add({ id: 'buzzwords', severity: 'tip', area: 'appeal', title: 'Overused phrases', detail: 'Words like "' + buzz.slice(0, 3).join('", "') + '" appear on most CVs and do not prove anything.', fix: 'Replace each one with a result that shows it.' });
  if (repeats.length >= 3) add({ id: 'repeats', severity: 'tip', area: 'appeal', title: 'The same verbs repeat', detail: '"' + Array.from(new Set(repeats)).slice(0, 3).join('", "') + '" start several bullets.', fix: 'Vary verbs so each bullet reads as a different win.' });
  if (!best.summary && !fresher) add({ id: 'summary', severity: 'tip', area: 'appeal', title: 'No summary at the top', detail: 'A 2 to 3 line summary tells the recruiter in seconds what you do best.', fix: 'Add a short summary: your role, years of experience, top 3 skills and one standout result.' });

  const read = Math.max(0, Math.min(cap, worstScore - penalty));
  const order: Record<Severity, number> = { critical: 0, major: 1, minor: 2, tip: 3 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return {
    file: { name: F.fileName, kind: F.kind, pages: F.pages, words: best.words, bytes: F.bytes },
    readings,
    profile: best,
    readability: { score: read, label: scoreLabel(read), parts: partsByRead[worst] },
    appeal: { score: appealScore, label: scoreLabel(appealScore), stats: { bullets: bullets.length, quantified: quant.length, strong: strong.length, weak: weak.length, pronouns, buzzwords: buzz.length } },
    findings,
    worst,
  };
}
