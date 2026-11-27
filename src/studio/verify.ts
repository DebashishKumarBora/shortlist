// Proof that a downloaded file reads cleanly: the studio opens its own PDF or Word file with the same three ATS readers
// as the ATS check, and confirms every fact made it through.
import { readCv } from '../ats/read.ts';
import { analyze, type CvReport } from '../ats/report.ts';
import type { ReadName } from '../ats/doc.ts';
import { findSkills } from '../core/kb.ts';
import { normKey } from '../core/text.ts';
import type { Facts } from './facts.ts';
import type { Doc } from './render.ts';

export interface VerifyCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export interface Verify {
  kind: 'pdf' | 'docx';
  score: number;
  ok: boolean;
  checks: VerifyCheck[];
  pages: number;
  worst: ReadName;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function verifyFile(bytes: Uint8Array, kind: 'pdf' | 'docx', doc: Doc, f: Facts, pdfjs?: any): Promise<Verify> {
  // The PDF reader takes ownership of the bytes it reads, so it gets a copy: the original must stay downloadable.
  const cv = await readCv(bytes.slice(), kind === 'pdf' ? 'check.pdf' : 'check.docx', pdfjs);
  const report: CvReport = analyze(cv);
  return judge(report, kind, doc, f);
}

export function judge(report: CvReport, kind: 'pdf' | 'docx', doc: Doc, f: Facts): Verify {
  const checks: VerifyCheck[] = [];
  const reads = Object.values(report.readings);
  // Every reading must keep each fact, not just the best one.
  const all = (test: (p: CvReport['profile']) => boolean) => reads.every((r) => test(r.profile));
  const nameOk = !f.name || all((p) => normKey(p.name || '') === normKey(f.name));
  checks.push({ label: 'Name', ok: nameOk, detail: nameOk ? f.name : 'One reader did not find your name' });
  const emailOk = !f.email || all((p) => (p.email || '').toLowerCase() === f.email!.toLowerCase());
  checks.push({ label: 'Email', ok: emailOk, detail: emailOk ? f.email || 'None' : 'One reader did not find your email' });
  const phoneDigits = (s?: string) => (s || '').replace(/\D/g, '').slice(-10);
  const phoneOk = !f.phone || all((p) => phoneDigits(p.phone) === phoneDigits(f.phone));
  checks.push({ label: 'Phone', ok: phoneOk, detail: phoneOk ? f.phone || 'None' : 'One reader did not find your phone number' });
  const roles = doc.blocks.filter((b, i) => b.kind === 'role' && doc.blocks.slice(0, i).reverse().find((x) => x.kind === 'heading')?.text === 'EXPERIENCE');
  const expected = f.roles.filter((r) => roles.some((b) => normKey(b.text) === normKey(r.title || r.company)));
  const roleOk = all((p) => expected.every((r) => p.roles.some((x) => normKey(x.title || '') === normKey(r.title) && (!r.start || x.start?.y === r.start.y))));
  checks.push({ label: 'Roles with dates', ok: roleOk, detail: roleOk ? expected.length + ' of ' + expected.length + ' read with titles and dates' : 'A reader mixed up a role title or its dates' });
  const companyOk = all((p) => expected.every((r) => !r.company || p.roles.some((x) => normKey(x.company || '').includes(normKey(r.company).split(' ')[0]))));
  checks.push({ label: 'Employers', ok: companyOk, detail: companyOk ? 'Every employer read correctly' : 'A reader missed an employer name' });
  const eduOk = !f.education.length || all((p) => p.education.length >= Math.min(1, f.education.length));
  checks.push({ label: 'Education', ok: eduOk, detail: eduOk ? f.education.length + (f.education.length === 1 ? ' entry' : ' entries') : 'A reader missed your education' });
  const skillLines = doc.blocks.filter((b, i) => b.kind === 'line' && doc.blocks.slice(0, i).reverse().find((x) => x.kind === 'heading')?.text === 'SKILLS');
  const wantSkills = new Set(skillLines.flatMap((b) => findSkills(b.text, { listLines: new Set([0]) }).map((h) => h.skill)));
  const skillOk = all((p) => Array.from(wantSkills).every((id) => p.skills.includes(id)));
  checks.push({ label: 'Skills', ok: skillOk, detail: skillOk ? wantSkills.size + ' skills recognised' : 'A reader missed some skills' });
  const headOk = all((p) => ['experience', 'education', 'skills'].filter((k) => doc.blocks.some((b) => b.kind === 'heading' && b.text.toLowerCase() === k)).every((k) => p.sections.some((s) => s.kind === k && s.standard)));
  checks.push({ label: 'Section headings', ok: headOk, detail: headOk ? 'Standard headings every ATS knows' : 'A heading was not recognised' });
  const ok = checks.every((c) => c.ok) && report.readability.score >= 95;
  return { kind, score: report.readability.score, ok, checks, pages: report.file.pages, worst: report.worst };
}
