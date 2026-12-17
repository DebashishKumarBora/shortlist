// The emails Shortlist writes for you: a note to the recruiter after you apply, an application by email when the
// posting asks for one, a short note to the hiring manager, a referral ask, two polite follow-ups and a thank-you
// after an interview. Every word comes from your facts and the job's own words, and each one goes through the
// same truth check as your CV before it can be sent.
import { claimYears, skillYears, type Facts } from '../studio/facts.ts';
import { findSkills } from '../core/kb.ts';
import { cleanTitle, joinList, type Tailored } from '../studio/tailor.ts';
import { article, plainCompany, proofSentence } from '../studio/letter.ts';
import type { ContactRole } from './contacts.ts';

export type MailKind = 'after-apply' | 'apply-by-email' | 'hiring' | 'referral' | 'followup1' | 'followup2' | 'thanks' | 'test';

export interface Draft {
  kind: MailKind;
  subject: string;
  body: string;
}

export const KIND_LABEL: Record<MailKind, string> = {
  'after-apply': 'Note after applying',
  'apply-by-email': 'Application by email',
  hiring: 'Note to the hiring manager',
  referral: 'Referral ask',
  followup1: 'Follow-up',
  followup2: 'Last follow-up',
  thanks: 'Thank-you after the interview',
  test: 'Test email',
};

/** The kind of first email that suits who you are writing to. */
export function kindFor(role: ContactRole, apply: boolean, applied: boolean): MailKind {
  if (apply && !applied) return 'apply-by-email';
  if (role === 'hiring') return 'hiring';
  if (role === 'peer') return 'referral';
  return applied ? 'after-apply' : 'apply-by-email';
}

/** "Priya" from "Priya Sharma", only when it looks like a first name. */
export function firstNameOf(name?: string): string {
  const w = String(name || '').trim().split(/\s+/)[0] || '';
  return /^[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F'-]{1,30}$/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : '';
}

function greeting(name: string | undefined, company: string, role: ContactRole): string {
  const first = firstNameOf(name);
  if (first) return 'Hi ' + first + ',';
  if (role === 'careers' || role === 'recruiter' || role === 'other') return 'Hello ' + company + ' hiring team,';
  return 'Hello,';
}

function signature(f: Facts): string[] {
  const link = (f.links || []).find((l) => /linkedin\.com/i.test(l));
  return [f.name || '', f.phone || '', link ? link.replace(/^https?:\/\/(www\.)?/i, '') : ''].filter(Boolean);
}

function experienceLine(f: Facts): string {
  const years = claimYears(f);
  const latest = f.roles[0];
  if (years >= 1 && latest) return 'I have ' + years + '+ years of experience, most recently as ' + article(latest.title) + ' ' + latest.title + (latest.company ? ' at ' + plainCompany(latest.company) : '') + '.';
  if (latest) return 'Most recently I worked as ' + article(latest.title) + ' ' + latest.title + (latest.company ? ' at ' + plainCompany(latest.company) : '') + '.';
  const edu = f.education[0];
  if (edu?.degree) return 'I recently completed ' + article(edu.degree) + ' ' + edu.degree + (edu.school ? ' at ' + edu.school : '') + '.';
  return '';
}

function bestProof(t: Tailored): string {
  const best = t.roles.flatMap((r) => r.bullets.map((b) => ({ r, b }))).sort((a, b) => b.b.score - a.b.score)[0];
  return best ? proofSentence(plainCompany(best.r.company), best.b.text) : '';
}

/** Skills the job asks for that your roles show, not ones you only list: "the work I do" must be true. */
function skillsLine(f: Facts, t: Tailored, n = 2): string[] {
  return t.skills.matched.filter((x) => findSkills(x).some((h) => skillYears(f, h.skill) > 0)).slice(0, n).map((x) => t.skills.prose[x] || x);
}

/** One line that lets a person say "wrong inbox" and be left alone. Replies like that stop every later email. */
export const WRONG_INBOX = 'If this is not the right inbox, just let me know and I will not write again.';

function done(kind: MailKind, subject: string, lines: string[]): Draft {
  const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return { kind, subject: subject.replace(/\s+/g, ' ').trim(), body };
}

/** The first email to a contact about a job. */
export function firstEmail(f: Facts, t: Tailored, kind: MailKind, who: { name?: string; role: ContactRole }): Draft {
  const job = cleanTitle(t.job.title) || 'the open role';
  const company = plainCompany(t.job.company || '') || 'your company';
  const two = skillsLine(f, t);
  const proof = bestProof(t);
  const exp = experienceLine(f);
  const sig = signature(f);
  const hello = greeting(who.name, company, who.role);
  const me = f.name || 'Candidate';
  if (kind === 'apply-by-email') {
    return done(kind, 'Application for ' + job + ': ' + me, [
      hello, '',
      'I would like to apply for the ' + job + ' role at ' + company + '. ' + exp,
      proof ? '\n' + proof : '',
      '', 'My CV is attached.' + (two.length === 2 ? ' It shows my work with ' + two[0] + ' and ' + two[1] + ' in more detail.' : ''),
      'I would be glad to talk whenever suits you.',
      '', WRONG_INBOX,
      '', 'Thank you,', ...sig,
    ]);
  }
  if (kind === 'hiring') {
    return done(kind, job + ' role: a short note from ' + me, [
      hello, '',
      'I applied for the ' + job + ' role at ' + company + ' and wanted to write to you directly. ' + exp,
      proof ? '\n' + proof : '',
      two.length ? '\nThe role asks for ' + joinList(two) + ', and that is the work I do.' : '',
      '', 'My CV is attached in case it is useful. I would welcome a short conversation about the team and the role.',
      '', WRONG_INBOX,
      '', 'Best regards,', ...sig,
    ]);
  }
  if (kind === 'referral') {
    return done(kind, 'Question about the ' + job + ' role at ' + company, [
      hello, '',
      'I saw the ' + job + ' opening at ' + company + ' and I am applying. ' + exp,
      proof ? '\n' + proof : '',
      '', 'Since you work there, would you be open to a quick chat about the team, or to referring me if you think I could be a fit? My CV is attached. Either way, thank you for reading.',
      '', WRONG_INBOX,
      '', 'Best,', ...sig,
    ]);
  }
  // A note to the recruiter after applying: the classic short email, now addressed to a person when you know one.
  return done('after-apply', 'Application for ' + job + ': ' + me, [
    hello, '',
    'I just applied for the ' + job + ' role. ' + exp,
    proof ? '\n' + proof : '',
    '', 'My CV is attached.' + (two.length === 2 ? ' I would be glad to share more about my work with ' + two[0] + ' and ' + two[1] + '.' : ' I would be glad to share more about my work.'),
    '', WRONG_INBOX,
    '', 'Thank you,', ...sig,
  ]);
}

/** Two polite follow-ups in the same thread. The second closes the loop, so nobody is chased forever. */
export function followUps(f: Facts, t: Tailored, who: { name?: string; role: ContactRole }): [Draft, Draft] {
  const job = cleanTitle(t.job.title) || 'the open role';
  const company = plainCompany(t.job.company || '') || 'your company';
  const first = firstNameOf(who.name);
  const hi = first ? 'Hi ' + first + ',' : 'Hello again,';
  const two = skillsLine(f, t, 1);
  const sig = signature(f);
  const one = done('followup1', '', [
    hi, '',
    'I wanted to follow up on my note about the ' + job + ' role at ' + company + '. I am still very interested' + (two.length ? ', and my work with ' + two[0] + ' fits what the role asks for' : '') + '.',
    '', 'Is there anything else I can share that would help?',
    '', 'Thank you,', ...sig.slice(0, 1),
  ]);
  const last = done('followup2', '', [
    hi, '',
    'One last note about the ' + job + ' role. If the timing is not right, or the role has been filled, no need to reply: I will leave it here.',
    '', 'Thank you for your time, and I hope we cross paths again.',
    '', 'Best,', ...sig.slice(0, 1),
  ]);
  return [one, last];
}

/** A thank-you after an interview, with an optional line about something you discussed, in your own words. */
export function thankYou(f: Facts, job: { title: string; company: string }, who: { name?: string }, topic = ''): Draft {
  const title = cleanTitle(job.title) || 'the role';
  const company = plainCompany(job.company || '') || 'your team';
  const first = firstNameOf(who.name);
  const t = topic.trim().replace(/[.!\s]+$/, '');
  return done('thanks', 'Thank you: ' + title + ' interview', [
    first ? 'Hi ' + first + ',' : 'Hello,', '',
    'Thank you for taking the time to talk with me about the ' + title + ' role at ' + company + '.' + (t ? ' I especially enjoyed our conversation about ' + t.charAt(0).toLowerCase() + t.slice(1) + '.' : ''),
    '', 'It made me even more excited about the role. Please let me know if I can share anything else.',
    '', 'Best regards,', ...signature(f),
  ]);
}

/** A LinkedIn connection note: under 300 characters, which is LinkedIn's limit. You send it yourself. */
export function linkedInNote(f: Facts, t: Tailored, role: ContactRole, name?: string): string {
  const job = cleanTitle(t.job.title) || 'open';
  const company = plainCompany(t.job.company || '');
  const first = firstNameOf(name);
  const hi = first ? 'Hi ' + first + ', ' : 'Hi, ';
  const latest = f.roles[0];
  const me = latest ? (latest.title + (latest.company ? ' at ' + plainCompany(latest.company) : '')) : '';
  const ask = role === 'peer' ? 'I would love to hear what the team is like.' : role === 'hiring' ? 'I would love to learn more about the team.' : 'I would be glad to share more.';
  let s = hi + 'I applied for the ' + job + ' role at ' + company + '.' + (me ? ' I am currently ' + article(me) + ' ' + me + '.' : '') + ' ' + ask;
  if (s.length > 300) s = hi + 'I applied for the ' + job + ' role at ' + company + '. ' + ask;
  return s.slice(0, 300);
}

/** A follow-up's subject keeps the thread: "Re: " plus the first email's subject. */
export function replySubject(subject: string): string {
  return /^re:/i.test(subject) ? subject : 'Re: ' + subject;
}
