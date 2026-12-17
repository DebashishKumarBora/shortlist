// Cover letters and recruiter emails, written only from your facts and the job's own words.
import { startsWithActionVerb } from '../ats/lexicon.ts';
import { claimYears, skillYears, type Facts } from './facts.ts';
import { findSkills } from '../core/kb.ts';
import { cleanTitle, domainPhrase, joinList, lowerFirst, TO_PAST, yearsDomain, type Sentence, type Tailored } from './tailor.ts';

export type Tone = 'formal' | 'warm' | 'short';

export interface Letter {
  tone: Tone;
  greeting: string;
  paragraphs: Sentence[][];
  closing: string;
  signature: string[];
  text: string;
}

export function article(word: string): string {
  return /^[aeiou]/i.test(word) && !/^(uni|use|one|eu)/i.test(word) ? 'an' : 'a';
}

/** "Zephyr Logistics Pvt Ltd" reads as "Zephyr Logistics" in a letter. The CV keeps the full name. */
export function plainCompany(name: string): string {
  let x = (name || '').trim();
  for (let i = 0; i < 3; i++) {
    const y = x.replace(/(?<!&|\band)[\s,]+(?:Pvt\.?|Private|Ltd\.?|Limited|Inc\.?|LLC|LLP|PLC|GmbH|Corp\.?|Corporation)$/i, '').trim();
    if (y === x || y.length < 2) break;
    x = y;
  }
  return x;
}

/** "At Northwind, I cut reporting time by 60%." when the bullet starts with a verb; a quoted example otherwise. */
export function proofSentence(company: string, text: string): string {
  const t = text.replace(/[.;]+$/, '');
  const first = t.split(/\s+/)[0] || '';
  const verbish = startsWithActionVerb(t) || TO_PAST.has(first.toLowerCase());
  if (verbish) return (company ? 'At ' + company + ', I ' : 'I ') + lowerFirst(t) + '.';
  return 'One example' + (company ? ' from ' + company : '') + ': ' + lowerFirst(t) + '.';
}

export function coverLetter(f: Facts, t: Tailored, tone: Tone = 'warm'): Letter {
  const job = cleanTitle(t.job.title) || 'this';
  const company = t.job.company || 'your team';
  const years = claimYears(f);
  const latest = f.roles[0];
  const say = (x: string) => t.skills.prose[x] || x;
  const domain = domainPhrase(f, t.jd, t.skills.matched.map(say));
  const greeting = tone === 'formal' ? 'Dear Hiring Team at ' + company + ',' : tone === 'warm' ? 'Hello ' + company + ' team,' : 'Dear Hiring Team,';
  const p1: Sentence[] = [];
  const opener = tone === 'warm' ? "I'd love to bring my experience to the " + job + ' role at ' + company + '.' : 'I am applying for the ' + job + ' role at ' + company + '.';
  p1.push({ text: opener, src: [{ k: 'job' }] });
  if (years >= 1) {
    const where = latest ? ', most recently as ' + article(latest.title) + ' ' + latest.title + (latest.company ? ' at ' + plainCompany(latest.company) : '') : '';
    // Years name a tool only when the roles that show it add up to those years.
    const yd = yearsDomain(f, t.jd, t.skills.matched.map(say), years);
    p1.push({ text: 'I have ' + years + '+ years of experience' + (yd ? ' in ' + yd : '') + where + '.', src: [{ k: 'years' }, ...(latest ? [{ k: 'role' as const, id: latest.id }] : [])] });
  } else {
    const edu = f.education[0];
    if (edu?.degree) p1.push({ text: 'I recently completed ' + article(edu.degree) + ' ' + edu.degree + (edu.school ? ' at ' + edu.school : '') + (domain ? ', with hands-on work in ' + domain : '') + '.', src: [{ k: 'edu', id: edu.id }] });
  }
  // The strongest proof for this job, preferring different roles.
  const picks: { company: string; text: string; id: string }[] = [];
  const usedRoles = new Set<string>();
  const ranked = t.roles.flatMap((r) => r.bullets.map((b) => ({ r, b }))).sort((a, b) => b.b.score - a.b.score);
  for (const { r, b } of ranked) {
    if (picks.length >= (tone === 'short' ? 1 : 3)) break;
    if (usedRoles.has(r.id) && ranked.some((x) => !usedRoles.has(x.r.id) && x.b.score >= b.score * 0.8)) continue;
    picks.push({ company: plainCompany(r.company), text: b.text, id: b.id });
    usedRoles.add(r.id);
  }
  const p2: Sentence[] = [];
  // "That is the work I do" only for skills your roles show, not ones you only list.
  const asks = t.skills.matched.filter((x) => findSkills(x).some((h) => skillYears(f, h.skill) > 0)).slice(0, 3);
  if (asks.length >= 2 && tone !== 'short') p2.push({ text: 'This role asks for ' + joinList(asks.map(say)) + ', and that is the work I do.', src: [{ k: 'skill', note: asks.join(', ') }] });
  let lastCompany = '';
  let sameRun = 0;
  for (const p of picks) {
    if (p.company && p.company === lastCompany) {
      sameRun++;
      const t0 = p.text.replace(/[.;]+$/, '');
      const first = t0.split(/\s+/)[0] || '';
      const verbish = startsWithActionVerb(t0) || TO_PAST.has(first.toLowerCase());
      p2.push({ text: verbish ? (sameRun === 1 ? 'I also ' : 'I ') + lowerFirst(t0) + '.' : 'Another example: ' + lowerFirst(t0) + '.', src: [{ k: 'bullet', id: p.id }] });
    } else {
      sameRun = 0;
      p2.push({ text: proofSentence(p.company, p.text), src: [{ k: 'bullet', id: p.id }] });
    }
    lastCompany = p.company;
  }
  const p3: Sentence[] = [];
  const strengths = t.skills.matched.filter((x) => !asks.includes(x)).slice(0, asks.length >= 2 ? 3 : 4);
  if (strengths.length && tone !== 'short') p3.push({ text: strengths.length >= 2 ? 'I would also bring ' + joinList(strengths.map(say)) + ' to the team.' : 'I would also bring hands-on experience with ' + say(strengths[0]) + '.', src: [{ k: 'skill', note: strengths.join(', ') }] });
  p3.push({
    text: tone === 'formal' ? 'I would welcome the chance to discuss how my experience fits your needs. Thank you for your time and consideration.'
      : tone === 'warm' ? "I'd welcome a conversation about how I can help " + company + '. Thank you for considering my application.'
      : 'Thank you for considering my application. I would be glad to talk.',
    src: [],
  });
  const closing = tone === 'warm' ? 'Best regards,' : 'Kind regards,';
  const signature = [f.name, [f.phone, f.email].filter(Boolean).join(' | ')].filter((x): x is string => !!x);
  const paragraphs = [p1, p2, p3].filter((p) => p.length);
  const text = [greeting, '', ...paragraphs.map((p) => p.map((s) => s.text).join(' ')).flatMap((x) => [x, '']), closing, ...signature].join('\n');
  return { tone, greeting, paragraphs, closing, signature, text };
}

/** A short note to a recruiter after applying. */
export function recruiterEmail(f: Facts, t: Tailored): { subject: string; body: string } {
  const job = cleanTitle(t.job.title) || 'the open role';
  const company = t.job.company || 'your company';
  const years = claimYears(f);
  const latest = f.roles[0];
  const best = t.roles.flatMap((r) => r.bullets.map((b) => ({ r, b }))).sort((a, b) => b.b.score - a.b.score)[0];
  const lines: string[] = [];
  lines.push('Hello ' + company + ' hiring team,', '');
  let intro = 'I just applied for the ' + job + ' role.';
  if (years >= 1 && latest) intro += ' I have ' + years + '+ years of experience, most recently as ' + article(latest.title) + ' ' + latest.title + (latest.company ? ' at ' + plainCompany(latest.company) : '') + '.';
  lines.push(intro);
  if (best) lines.push('', proofSentence(plainCompany(best.r.company), best.b.text));
  const two = t.skills.matched.slice(0, 2).map((x) => t.skills.prose[x] || x);
  lines.push('', 'My CV is attached.' + (two.length === 2 ? ' I would be glad to share more about my work with ' + two[0] + ' and ' + two[1] + '.' : ' I would be glad to share more about my work.'));
  lines.push('', 'Thank you,', f.name || '', f.phone || '');
  return { subject: 'Application for ' + job + ': ' + (f.name || 'candidate'), body: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n' };
}
