// An apply kit from your facts and one job: the tailored CV, its truth check, the cover letter and the recruiter
// email. The CV studio shows it; the apply flow sends the same thing to the helper, so both always agree.
import type { Facts } from './facts.ts';
import { tailor, type JobInput, type TailorOptions, type Tailored } from './tailor.ts';
import { toDoc, letterDoc, fileName, type Doc } from './render.ts';
import { checkTruth, checkText, type TruthReport } from './truth.ts';
import { coverLetter, recruiterEmail, type Tone } from './letter.ts';
import { writePdf } from './pdf-write.ts';

export interface KitInput {
  job: JobInput;
  opts: Pick<TailorOptions, 'headline' | 'summary' | 'pages' | 'keep' | 'edits'>;
  tone: Tone;
}

export interface Kit {
  t: Tailored;
  doc: Doc;
  truth: TruthReport;
  letter: string;
  letterTruth: TruthReport;
  email: { subject: string; body: string };
}

export function buildKit(f: Facts, v: KitInput): Kit {
  const t = tailor(f, v.job, v.opts);
  const doc = toDoc(t, f);
  const ctx = { jobTitle: v.job.title, company: v.job.company, allowJobTitle: t.headline.mode === 'target' };
  const truth = checkTruth(doc.blocks, f, ctx);
  const letter = v.opts.edits?.letter?.trim() || coverLetter(f, t, v.tone).text;
  const letterTruth = checkText(letter, f, { ...ctx, allowJobTitle: true });
  return { t, doc, truth, letter, letterTruth, email: recruiterEmail(f, t) };
}

/** The CV and cover letter as PDF files, named the way recruiters like: "Priya-Sharma-CV-Acme.pdf". */
export function kitFiles(kit: Kit, f: Facts, company: string, prefs: { page: 'A4' | 'Letter'; style: 'modern' | 'classic' }): { cv: Uint8Array; cvName: string; letter: Uint8Array; letterName: string } {
  return {
    cv: writePdf(kit.doc, { page: prefs.page, style: prefs.style }).bytes,
    cvName: fileName(f, company, 'CV', 'pdf'),
    letter: writePdf(letterDoc(f, kit.letter, company), { page: prefs.page, style: prefs.style, letter: true }).bytes,
    letterName: fileName(f, company, 'Cover-letter', 'pdf'),
  };
}
