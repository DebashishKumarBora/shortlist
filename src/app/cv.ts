// Reading a CV, shared by For you, the ATS check and Profile. Each step shows when it has really finished:
// the file read, your roles and skills found, the jobs loaded, every job scored. Nothing waits on a clock.
import { analyze, readCv, summarize, CvFileError } from '../ats/index.ts';
import { S, setCv, setFilters, refreshJobs, rerender } from './main.ts';
import { loadFeed, buildFeed } from './feed.ts';
import { fmtInt } from './ui.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
let pdfjsPromise: Promise<any> | null = null;
export function loadPdfjs(): Promise<any> {
  if (!pdfjsPromise) {
    const url = new URL('vendor/pdf.min.mjs', document.baseURI).href;
    pdfjsPromise = import(/* runtime path */ url).then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', document.baseURI).href;
      return m;
    });
  }
  return pdfjsPromise;
}

export interface CvStep {
  /** What happens in this step, shown while it waits and while it runs. */
  doing: string;
  /** What it found, once done. */
  done: string;
  state: 'todo' | 'now' | 'done';
}

export const cvJob: { active: boolean; name: string; steps: CvStep[]; error: string; justDone: boolean } = { active: false, name: '', steps: [], error: '', justDone: false };

// Lets the browser paint the step that just finished before the next one starts.
const paint = () => new Promise<void>((res) => (document.hidden ? setTimeout(res, 0) : requestAnimationFrame(() => setTimeout(res, 0))));

/** Marks a step done with what it found, starts the next one, and lets the page show it. */
async function finish(i: number, found: string): Promise<void> {
  const s = cvJob.steps[i];
  s.done = found;
  s.state = 'done';
  if (cvJob.steps[i + 1]) cvJob.steps[i + 1].state = 'now';
  rerender();
  await paint();
}

/** Reads a CV file in this browser, scores every job against it, and reports each step as it finishes. */
export async function importCv(file: Blob, name: string): Promise<boolean> {
  if (cvJob.active) return false;
  cvJob.active = true;
  cvJob.name = name;
  cvJob.error = '';
  cvJob.justDone = false;
  cvJob.steps = [
    { doing: 'Read the file in this browser', done: '', state: 'now' },
    { doing: 'Find your roles, skills and years', done: '', state: 'todo' },
    { doing: S.work?.countries.length ? 'Load the jobs you can apply to' : 'Load the newest jobs', done: '', state: 'todo' },
    { doing: 'Score every job against your CV', done: '', state: 'todo' },
  ];
  rerender();
  await paint();
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf = /\.pdf$/i.test(name) || String.fromCharCode(...bytes.slice(0, 4)) === '%PDF';
    const pdfjs = isPdf ? await loadPdfjs() : undefined;
    const doc = await readCv(bytes, name, pdfjs);
    const report = analyze(doc);
    await finish(0, 'Read ' + report.file.pages + (report.file.pages === 1 ? ' page, ' : ' pages, ') + fmtInt(report.file.words) + ' words');

    const summary = summarize(report.profile);
    setCv({ report, summary, at: Math.floor(Date.now() / 1000) });
    const p = report.profile;
    const yrs = Math.round(p.totalYears);
    await finish(1, 'Found ' + p.roles.length + (p.roles.length === 1 ? ' role, ' : ' roles, ') + p.skills.length + (p.skills.length === 1 ? ' skill' : ' skills') + (yrs >= 1 ? ' and about ' + yrs + (yrs === 1 ? ' year' : ' years') + ' of experience' : ''));

    await loadFeed();
    const pool = buildFeed();
    await finish(2, fmtInt(pool.unique) + (pool.unique === 1 ? ' job to compare' : ' jobs to compare'));

    const feed = buildFeed();
    await finish(3, feed.strong || feed.good ? fmtInt(feed.strong) + ' strong and ' + fmtInt(feed.good) + ' good matches' : 'Every job scored. Your best picks are next.');

    // With a CV, the best match is the most useful order for the jobs list.
    if (S.filters.sort === 'new') setFilters({ ...S.filters, sort: 'match' }, { keepSet: true });
    cvJob.active = false;
    cvJob.justDone = true;
    rerender();
    refreshJobs();
    return true;
  } catch (e) {
    cvJob.active = false;
    cvJob.steps = [];
    cvJob.error = e instanceof CvFileError ? e.message : 'That file could not be read. Try a PDF or Word (.docx) export of your CV.';
    rerender();
    return false;
  }
}

/** One of the sample CVs that ship with the app. */
export async function importSample(file: string, label: string): Promise<boolean> {
  try {
    const res = await fetch('samples/' + file);
    if (!res.ok) throw new Error();
    return await importCv(await res.blob(), label);
  } catch {
    cvJob.error = 'The sample CV could not load. Check your connection and try again.';
    rerender();
    return false;
  }
}
