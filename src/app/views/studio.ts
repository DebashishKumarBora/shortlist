// CV studio: a tailored CV and cover letter for each job, written only from facts you confirm, with a truth check,
// a visible diff and files proven to read cleanly in ATS software.
import { h, icon, ring, sheet, toast, timeAgo, chip, fmtInt } from '../ui.ts';
import { S, nav, rerender, matchOf, fitRow, home, track, trackedOf, stageOf } from '../main.ts';
import { studioStore, type Variant } from '../studio-store.ts';
import { factsFromCv, factGaps, newId, factsText, datesOf, type Facts, type FRole, type FBullet } from '../../studio/facts.ts';
import { tailor, type JobInput, type Tailored, type HeadlineMode, type SummaryMode } from '../../studio/tailor.ts';
import { toDoc, docText, factsDoc, letterDoc, fileName, type Doc, type Block } from '../../studio/render.ts';
import { checkTruth, checkText, type TruthReport, type Issue } from '../../studio/truth.ts';
import { changesOf, changeCounts, type Change, type Op } from '../../studio/diff.ts';
import { coverLetter, recruiterEmail, type Tone } from '../../studio/letter.ts';
import { writePdf } from '../../studio/pdf-write.ts';
import { writeDocx } from '../../studio/docx-write.ts';
import { verifyFile, type Verify } from '../../studio/verify.ts';
import { aiState, polish, type AiState } from '../../studio/polish.ts';
import { readTxt } from '../../ats/doc.ts';
import { analyze, matchJob } from '../../ats/index.ts';
import { kb } from '../../core/kb.ts';
import type { JobRow } from '../../core/row.ts';
import { rowById, detailOf, allLoadedRows } from '../data.ts';
import { loadPdfjs } from '../cv.ts';
import { companyMark } from './cards.ts';
import { buildKit } from '../../studio/kit.ts';
import { openCompose } from './compose.ts';
import { jobRef } from '../mailer.ts';
import { helperVersion } from '../helper.ts';
import { proofs } from '../apply.ts';
import { applyNow, helperCapable } from './apply.ts';

interface Result {
  t: Tailored;
  doc: Doc;
  truth: TruthReport;
  changes: Change[];
  before: number;
  after: number;
  letter: string;
  letterTruth: TruthReport;
  email: { subject: string; body: string };
}

const ST: {
  facts: Facts | null;
  v: Variant | null;
  result: Result | null;
  verify: { pdf?: Verify; docx?: Verify };
  busy: string;
  ai: AiState | null;
  loadingJob: string;
  /** Facts made from your CV in one tap, not yet looked at. */
  autoFacts: boolean;
  /** Which part of the apply kit a phone shows. */
  pane: 'cv' | 'letter' | 'email' | 'choices';
} = { facts: null, v: null, result: null, verify: {}, busy: '', ai: null, loadingJob: '', autoFacts: false, pane: 'cv' };

function facts(): Facts | null {
  if (!ST.facts) ST.facts = studioStore.facts();
  return ST.facts;
}

function saveFacts(f: Facts): void {
  ST.facts = f;
  studioStore.setFacts(f);
  ST.result = null;
  ST.verify = {};
}

/** Your facts, made from your CV the first time you open an apply kit. */
export function ensureFacts(): Facts | null {
  const f = facts();
  if (f || !S.cv) return f;
  const nf = factsFromCv(S.cv.report.profile, S.cv.report.file.name);
  saveFacts(nf);
  ST.autoFacts = true;
  return nf;
}

/** Called when your data changed on another device: the open kit and facts are read again. */
export function studioReload(): void {
  ST.facts = null;
  ST.result = null;
  if (ST.v) ST.v = studioStore.variants().find((x) => x.id === ST.v!.id) || null;
}

/** Called when the facts change elsewhere (a new CV in the ATS check). */
export function studioFactsChanged(): void {
  ST.facts = null;
  ST.result = null;
}

export function studioCount(): { total: number; applied: number } {
  const all = studioStore.variants();
  return { total: all.length, applied: all.filter((v) => v.status === 'applied').length };
}

// ---------- computing ----------

function compute(): Result | null {
  const f = facts();
  const v = ST.v;
  if (!f || !v) return null;
  const { t, doc, truth, letter, letterTruth, email } = buildKit(f, v);
  const changes = changesOf(t, f);
  // Before: your CV as the ATS check read it, when these facts came from it. After: the tailored text, read the same way.
  let before: number;
  if (S.cv && f.file && S.cv.report.file.name === f.file) before = matchJob(S.cv.report.profile, S.cv.report.readability.score, v.job).score;
  else {
    const plain = analyze(readTxt(docText(factsDoc(f)), 'facts.txt', 1));
    before = matchJob(plain.profile, plain.readability.score, v.job).score;
  }
  const tailored = analyze(readTxt(docText(doc), 'tailored.txt', 1));
  const after = Math.max(before, matchJob(tailored.profile, tailored.readability.score, v.job).score);
  if (!v.score || v.score.before !== before || v.score.after !== after) {
    v.score = { before, after };
    studioStore.saveVariant(v);
  }
  return { t, doc, truth, changes, before, after, letter, letterTruth, email };
}

function recompute(): void {
  ST.result = compute();
  ST.verify = {};
  rerender();
  verifyDocxSoon();
}

let verifyRun = 0;
async function verifyDocxSoon(): Promise<void> {
  const r = ST.result;
  const f = facts();
  if (!r || !f) return;
  const mine = ++verifyRun;
  try {
    const v = await verifyFile(writeDocx(r.doc, { page: studioStore.prefs().page }), 'docx', r.doc, f);
    if (mine !== verifyRun) return;
    ST.verify.docx = v;
    const el = document.querySelector('.st-verify');
    if (el) el.replaceWith(verifyTile());
  } catch {
    /* the tile keeps saying it checks on download */
  }
}

function updateVariant(change: (v: Variant) => void): void {
  if (!ST.v) return;
  change(ST.v);
  ST.v.opts = { ...ST.v.opts };
  studioStore.saveVariant(ST.v);
  recompute();
}

async function openForJob(jobId: string): Promise<void> {
  const existing = studioStore.variantFor(jobId);
  if (existing) {
    ST.v = existing;
    ST.result = compute();
    rerender();
    verifyDocxSoon();
    return;
  }
  const row = rowById(jobId);
  const t = trackedOf(jobId);
  const title = row?.title || t?.title || '';
  const company = row?.company || t?.company || '';
  ST.loadingJob = jobId;
  rerender();
  const d = await detailOf(jobId);
  ST.loadingJob = '';
  const text = [d?.r ? 'Requirements\n' + d.r : '', d?.d || ''].join('\n').trim();
  if (!title || text.length < 60) {
    toast('This job has no description in the index yet. Paste it instead.');
    nav('studio?tab=tailor&paste=1&title=' + encodeURIComponent(title) + '&company=' + encodeURIComponent(company));
    return;
  }
  const v: Variant = {
    id: newId('v'),
    jobId,
    job: { id: jobId, title, company, text, url: d?.a || d?.u || t?.url, location: row?.loc || t?.loc },
    createdAt: Math.floor(Date.now() / 1000),
    updatedAt: Math.floor(Date.now() / 1000),
    status: 'draft',
    opts: {},
    tone: studioStore.prefs().tone,
  };
  studioStore.saveVariant(v);
  ST.v = v;
  ST.result = compute();
  rerender();
  verifyDocxSoon();
}

function openVariant(id: string): void {
  const v = studioStore.variants().find((x) => x.id === id);
  if (!v) {
    toast('That tailored CV is no longer saved');
    nav('studio?tab=saved');
    return;
  }
  ST.v = v;
  ST.result = compute();
  rerender();
  verifyDocxSoon();
}

// ---------- downloads ----------

function download(data: Uint8Array | string, name: string, type: string): void {
  const blob = new Blob([typeof data === 'string' ? data : (data.slice() as unknown as BlobPart)], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name }) as HTMLAnchorElement;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function downloadCv(kind: 'pdf' | 'docx' | 'txt'): Promise<void> {
  const r = ST.result;
  const f = facts();
  const v = ST.v;
  if (!r || !f || !v) return;
  if (!r.truth.ok) {
    toast('Fix the lines the truth check blocked first');
    document.querySelector('.st-truth')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const prefs = studioStore.prefs();
  if (kind === 'txt') {
    download(docText(r.doc), fileName(f, v.job.company, 'CV', 'txt'), 'text/plain;charset=utf-8');
    return;
  }
  ST.busy = kind === 'pdf' ? 'Making your PDF and reading it back' : 'Making your Word file and reading it back';
  paintBusy();
  try {
    let bytes: Uint8Array;
    let check: Verify;
    if (kind === 'pdf') {
      const out = writePdf(r.doc, { page: prefs.page, style: prefs.style });
      bytes = out.bytes;
      check = await verifyFile(bytes, 'pdf', r.doc, f, await loadPdfjs());
      if (out.replaced.length) toast('Shown as plain text in the PDF: ' + out.replaced.join(' '));
    } else {
      bytes = writeDocx(r.doc, { page: prefs.page });
      check = await verifyFile(bytes, 'docx', r.doc, f);
    }
    ST.verify[kind] = check;
    v.verified = { ...(v.verified || {}), [kind]: check.score, at: Math.floor(Date.now() / 1000) };
    studioStore.saveVariant(v);
    download(bytes, fileName(f, v.job.company, 'CV', kind), kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    toast(check.ok ? 'Downloaded. ATS readers got every field: ' + check.score + ' of 100.' : 'Downloaded, but a reader missed something. See the file check.');
  } catch {
    toast('The file could not be made. Try again, or copy the text instead.');
  }
  ST.busy = '';
  rerender();
}

async function downloadLetter(kind: 'pdf' | 'docx' | 'txt'): Promise<void> {
  const r = ST.result;
  const f = facts();
  const v = ST.v;
  if (!r || !f || !v) return;
  if (!r.letterTruth.ok) {
    toast('Fix the letter lines the truth check blocked first');
    return;
  }
  const d = letterDoc(f, r.letter, v.job.company);
  const prefs = studioStore.prefs();
  if (kind === 'txt') download(r.letter, fileName(f, v.job.company, 'Cover-letter', 'txt'), 'text/plain;charset=utf-8');
  else if (kind === 'pdf') download(writePdf(d, { page: prefs.page, style: prefs.style, letter: true }).bytes, fileName(f, v.job.company, 'Cover-letter', 'pdf'), 'application/pdf');
  else download(writeDocx(d, { page: prefs.page, letter: true }), fileName(f, v.job.company, 'Cover-letter', 'docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

async function copy(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(what + ' copied');
  } catch {
    const ta = h('textarea', { class: 'sr-only' }) as HTMLTextAreaElement;
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast(what + ' copied');
    } catch {
      toast('Copy is blocked in this browser');
    }
    ta.remove();
  }
}

function paintBusy(): void {
  const el = document.querySelector('.st-busy');
  if (el) el.textContent = ST.busy;
  else rerender();
}

// ---------- the screen ----------

export function renderStudio(view: HTMLElement): void {
  const tab = S.params.get('tab') || 'tailor';
  // An apply kit opened from a job: facts come from your CV in the same tap.
  const f = facts() || (tab === 'tailor' && (S.params.get('job') || S.params.get('v')) ? ensureFacts() : null);
  view.append(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'CV studio'), h('p', { class: 'muted' }, 'A tailored CV and cover letter for each job, written only from facts you confirm.'))));
  if (!f) {
    view.append(startCard(), howCard());
    return;
  }
  const n = studioStore.variants().length;
  const seg = (id: string, label: string) => h('button', { class: 'seg' + (tab === id ? ' on' : ''), role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', onclick: () => nav('studio?tab=' + id) }, label);
  view.append(h('div', { class: 'segs st-tabs', role: 'tablist', 'aria-label': 'CV studio sections' }, seg('tailor', 'Tailor'), seg('facts', 'My facts'), seg('saved', 'Saved' + (n ? ' (' + n + ')' : ''))));
  const body = h('div', { class: 'tab-body' });
  view.append(body);
  if (ST.busy) body.append(h('div', { class: 'notice info st-busy', role: 'status' }, ST.busy));
  if (tab === 'facts') {
    ST.autoFacts = false;
    renderFacts(body, f);
  }
  else if (tab === 'saved') renderSaved(body);
  else {
    const jobId = S.params.get('job') || '';
    const vid = S.params.get('v') || '';
    if (ST.loadingJob) {
      body.append(h('div', { class: 'card skeleton', 'aria-busy': 'true' }, h('p', { class: 'muted' }, 'Reading the job description')));
      return;
    }
    if (jobId && (!ST.v || ST.v.jobId !== jobId)) {
      openForJob(jobId);
      body.append(h('div', { class: 'card skeleton', 'aria-busy': 'true' }, h('p', { class: 'muted' }, 'Reading the job description')));
      return;
    }
    if (vid && (!ST.v || ST.v.id !== vid)) {
      openVariant(vid);
      return;
    }
    if ((jobId || vid) && ST.v) {
      if (!ST.result) ST.result = compute();
      renderResult(body);
    } else renderPicker(body, f);
  }
}

function howCard(): HTMLElement {
  const step = (n: string, title: string, text: string) => h('div', { class: 'how-step' }, h('span', { class: 'step-n' }, n), h('b', null, title), h('p', { class: 'muted' }, text));
  return h('section', { class: 'card' },
    h('h2', null, 'How the studio works'),
    h('div', { class: 'how' },
      step('1', 'Confirm your facts', 'Your CV becomes a list of facts: roles, points, skills, education. Fix anything the parser misread and add what is missing, once.'),
      step('2', 'Tailor for a job', 'Your most relevant points go first, your tools take the names the job uses, and a summary and cover letter are written from your facts.'),
      step('3', 'Check, then download', 'A truth check blocks any claim that is not in your facts. Every PDF and Word file is read back by three ATS readers before you get it.'),
    ),
    h('p', { class: 'muted small' }, 'Nothing leaves this browser. On Chrome for desktop you can also polish wording with the AI built into the browser, and its suggestions go through the same truth check.'),
  );
}

function startCard(): HTMLElement {
  if (S.cv) {
    const p = S.cv.report.profile;
    const bullets = p.roles.reduce((n, r) => n + r.bullets.length, 0);
    return h('section', { class: 'card cta' },
      h('div', { class: 'cta-icon' }, icon('studio')),
      h('div', null,
        h('h2', null, 'Start from your CV'),
        h('p', { class: 'muted' }, 'Shortlist read ' + S.cv.report.file.name + ': ' + p.roles.length + (p.roles.length === 1 ? ' role, ' : ' roles, ') + bullets + ' bullet points and ' + p.skills.length + ' skills. These become your facts. Check them once, then tailor for any job. The studio never adds anything that is not in your facts.'),
      ),
      h('button', { class: 'btn primary', onclick: () => {
        saveFacts(factsFromCv(p, S.cv!.report.file.name));
        nav('studio?tab=facts');
        toast('Your facts are ready. Check them once.');
      } }, icon('check'), 'Use my CV'),
    );
  }
  return h('section', { class: 'card cta' },
    h('div', { class: 'cta-icon' }, icon('upload')),
    h('div', null, h('h2', null, 'Add your CV first'), h('p', { class: 'muted' }, 'The studio builds every tailored CV from the facts in your own CV. Add it in the ATS check, then come back here.')),
    h('button', { class: 'btn primary', onclick: () => nav('ats') }, icon('upload'), 'Add my CV'),
  );
}

// ---------- picking a job ----------

function renderPicker(body: HTMLElement, f: Facts): void {
  const gaps = factGaps(f);
  if (gaps.length) body.append(h('div', { class: 'notice warn' }, icon('alert'), h('div', null, h('b', null, 'Your facts need a look. '), gaps[0] + ' ', h('button', { class: 'link', onclick: () => nav('studio?tab=facts') }, 'Open My facts'))));
  const paste = S.params.get('paste') === '1';
  const saved = S.saved.map((s) => rowById(s.id)).filter((x): x is JobRow => !!x);
  const pool = allLoadedRows().filter((r) => !home().length || fitRow(r).fit === 'yes');
  const best = S.cv ? pool.map((r) => [r, matchOf(r) || 0] as [JobRow, number]).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]) : pool.slice().sort((a, b) => b.posted - a.posted).slice(0, 8);
  const row = (r: JobRow) => {
    const done = studioStore.variantFor(r.id);
    const m = matchOf(r);
    return h('div', { class: 'pick-row' },
      m !== null ? ring(m, 38, 'Quick match') : null,
      h('div', { class: 'grow' }, h('b', null, r.title), h('span', { class: 'muted small' }, r.company + ', ' + r.loc)),
      h('button', { class: 'btn small' + (done ? '' : ' primary'), onclick: () => nav('studio?job=' + r.id) }, done ? 'Open' : 'Tailor'),
    );
  };
  if (!paste) {
    body.append(
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, 'Tailor for a saved job'), saved.length > 1 ? h('button', { class: 'link', onclick: () => batch(saved) }, icon('layers', 'ico ico-xs'), 'Tailor all ' + saved.length) : null),
        saved.length ? h('div', { class: 'pick-list' }, ...saved.slice(0, 12).map(row)) : h('p', { class: 'muted' }, 'Save jobs on the Jobs screen with the bookmark, and they appear here.'),
      ),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, S.cv ? 'Your best matches' : 'Newest jobs you can apply to'), h('button', { class: 'link', onclick: () => nav('jobs') }, 'Browse jobs')),
        best.length ? h('div', { class: 'pick-list' }, ...best.map(row)) : h('p', { class: 'muted' }, 'Jobs appear here once the job index loads.'),
      ),
      h('section', { class: 'card' },
        h('h2', null, 'A job from anywhere else'),
        h('p', { class: 'muted' }, 'From LinkedIn, Naukri, a company site or an email: paste the description.'),
        h('div', { class: 'row-wrap' }, h('button', { class: 'btn', onclick: () => nav('studio?tab=tailor&paste=1') }, icon('copy'), 'Paste a job')),
      ),
    );
    return;
  }
  const title = h('input', { class: 'input', placeholder: 'For example: Performance Marketing Manager', value: S.params.get('title') || '', 'aria-label': 'Job title' }) as HTMLInputElement;
  const company = h('input', { class: 'input', placeholder: 'Company name', value: S.params.get('company') || '', 'aria-label': 'Company' }) as HTMLInputElement;
  const text = h('textarea', { class: 'input area', rows: '10', placeholder: 'Paste the full job description, including the requirements', 'aria-label': 'Job description' }) as HTMLTextAreaElement;
  const link = h('input', { class: 'input', type: 'url', inputmode: 'url', placeholder: 'https://', value: S.params.get('url') || '', 'aria-label': 'Link to the job' }) as HTMLInputElement;
  body.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Paste a job'), h('button', { class: 'link', onclick: () => nav('studio?tab=tailor') }, 'Back')),
    h('label', { class: 'field' }, h('span', null, 'Job title'), title),
    h('label', { class: 'field' }, h('span', null, 'Company'), company),
    h('label', { class: 'field' }, h('span', null, 'Link to the job (optional)'), link, h('small', { class: 'muted' }, 'With a link, the Shortlist helper can open the application and fill it for you.')),
    h('label', { class: 'field' }, h('span', null, 'Job description'), text),
    h('div', { class: 'row-end' }, h('button', { class: 'btn primary', onclick: () => {
      if (text.value.trim().length < 80) {
        toast('Paste the full job description first');
        return;
      }
      const url = jobLink(link.value);
      if (link.value.trim() && !url) {
        toast('That link does not look like a web address. Check it, or leave it empty.');
        return;
      }
      const v: Variant = {
        id: newId('v'),
        job: { title: title.value.trim() || 'This job', company: company.value.trim(), text: text.value.trim(), url: url || undefined },
        createdAt: Math.floor(Date.now() / 1000),
        updatedAt: Math.floor(Date.now() / 1000),
        status: 'draft',
        opts: {},
        tone: studioStore.prefs().tone,
      };
      studioStore.saveVariant(v);
      nav('studio?v=' + v.id);
    } }, icon('studio'), 'Tailor my CV')),
  ));
}

async function batch(rows: JobRow[]): Promise<void> {
  let done = 0;
  let skipped = 0;
  for (const r of rows) {
    ST.busy = 'Tailoring ' + (done + skipped + 1) + ' of ' + rows.length + ': ' + r.title;
    paintBusy();
    if (studioStore.variantFor(r.id)) {
      done++;
      continue;
    }
    const d = await detailOf(r.id);
    const text = [d?.r ? 'Requirements\n' + d.r : '', d?.d || ''].join('\n').trim();
    if (text.length < 60) {
      skipped++;
      continue;
    }
    const v: Variant = { id: newId('v'), jobId: r.id, job: { id: r.id, title: r.title, company: r.company, text, url: d?.a || d?.u, location: r.loc }, createdAt: Math.floor(Date.now() / 1000), updatedAt: Math.floor(Date.now() / 1000), status: 'draft', opts: {}, tone: studioStore.prefs().tone };
    ST.v = v;
    compute();
    done++;
    await new Promise((res) => requestAnimationFrame(() => res(null)));
  }
  ST.busy = '';
  ST.v = null;
  ST.result = null;
  toast(done + ' tailored CVs ready' + (skipped ? '. ' + skipped + ' jobs had no description yet.' : '.'));
  nav('studio?tab=saved');
}

// ---------- the result ----------

function renderResult(body: HTMLElement): void {
  const r = ST.result;
  const v = ST.v!;
  const f = facts()!;
  if (!r) return;
  const prefs = studioStore.prefs();
  // The kit needs the full width on big screens: CV on the left, everything you send with it on the right.
  body.parentElement?.classList.add('view-kit');
  const tabs: [typeof ST.pane, string][] = [['cv', 'CV'], ['letter', 'Letter'], ['email', 'Email'], ['choices', 'Choices']];
  const segs = h('div', { class: 'segs kit-tabs', role: 'tablist', 'aria-label': 'Apply kit parts' });
  const kit = h('div', { class: 'kit', 'data-pane': ST.pane },
    segs,
    h('div', { class: 'kit-main' },
      preview(r, prefs.style),
      changesCard(r.changes),
      gapsCard(r.t, f),
    ),
    h('aside', { class: 'kit-side' },
      h('div', { class: 'st-scores', 'data-p': 'cv' }, scoreTile(r), truthTile(r.truth), verifyTile()),
      downloadBar(),
      letterCard(r, v),
      emailCard(r),
      controls(r, prefs),
    ),
  );
  for (const [id, label] of tabs) {
    segs.append(h('button', { class: 'seg' + (ST.pane === id ? ' on' : ''), role: 'tab', 'aria-selected': ST.pane === id ? 'true' : 'false', 'data-pane': id, onclick: () => {
      ST.pane = id;
      kit.dataset.pane = id;
      for (const b of Array.from(segs.children)) {
        const on = (b as HTMLElement).dataset.pane === id;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      }
    } }, label));
  }
  body.append(kitHead(v));
  if (ST.autoFacts) body.append(h('div', { class: 'notice info slim' }, icon('info'), h('div', null, 'Made from your CV in one tap. Check your facts once, so every kit says only what is true. ', h('button', { class: 'link', onclick: () => nav('studio?tab=facts') }, 'Open My facts'))));
  body.append(kit);
}

/** A web address someone typed or pasted, cleaned up, or '' when it is not one. */
function jobLink(raw: string): string {
  const t = raw.trim();
  if (!t) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : '';
  } catch {
    return '';
  }
}

function linkSheet(v: Variant): void {
  const s = sheet('Add the job link');
  const input = h('input', { class: 'input', type: 'url', inputmode: 'url', placeholder: 'https://', 'aria-label': 'Link to the job' }) as HTMLInputElement;
  s.body.append(
    h('p', { class: 'muted' }, 'Paste the address of the job posting or its application page. The Shortlist helper opens it and fills the form.'),
    h('label', { class: 'field' }, h('span', null, 'Link to the job'), input),
    h('div', { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => {
        const url = jobLink(input.value);
        if (!url) {
          toast('That does not look like a web address');
          return;
        }
        updateVariant((x) => { x.job.url = url; });
        s.close();
        toast('Link added');
      } }, 'Save link'),
    ),
  );
  input.focus();
}

/** Marks the kit's status. Applied puts the job on your tracker too. */
function setStatus(s: Variant['status']): void {
  const v = ST.v;
  if (!v) return;
  updateVariant((x) => { x.status = s; });
  if (s === 'applied') {
    const id = v.jobId || v.id;
    const now = stageOf(id);
    if (now !== 'interview' && now !== 'offer') track({ id, title: v.job.title, company: v.job.company || '', loc: v.job.location }, 'applied');
    toast('Marked applied. It is on your tracker.');
  }
}

function kitHead(v: Variant): HTMLElement {
  const status = (s: Variant['status'], label: string) => chip(label, v.status === s, () => setStatus(s));
  const proof = v.status === 'applied' ? proofs().find((p) => p.kitId === v.id) : undefined;
  const send = v.status !== 'ready' ? null
    : helperVersion() ? h('button', { class: 'btn small primary', onclick: () => applyNow(v) }, icon('send', 'ico ico-xs'), 'Apply with the helper')
    : helperCapable() ? h('button', { class: 'btn small', onclick: () => nav('apply') }, icon('puzzle', 'ico ico-xs'), 'Add the helper to send it')
    : null;
  return h('section', { class: 'card st-job kit-head' },
    companyMark(v.job.company || v.job.title, 52),
    h('div', { class: 'grow' },
      h('p', { class: 'muted small' }, 'Apply kit for'),
      h('h2', null, v.job.title),
      h('p', { class: 'muted' }, [v.job.company, v.job.location].filter(Boolean).join(', ')),
    ),
    h('div', { class: 'st-job-actions' },
      h('div', { class: 'chip-row', role: 'group', 'aria-label': 'Status' }, status('draft', 'Draft'), status('ready', 'Approved'), status('applied', 'Applied')),
      v.status === 'ready' && !send ? h('p', { class: 'muted small' }, 'Approved. Send it from Shortlist on your computer, where the helper fills the form.') : null,
      proof ? h('p', { class: 'proof-text small' }, icon('check', 'ico ico-xs'), h('span', null, 'The site confirmed it ' + timeAgo(Math.floor(proof.at / 1000)) + (proof.text ? ': "' + proof.text + '"' : '.'))) : null,
      h('div', { class: 'row-wrap' },
        send,
        v.job.url ? h('a', { class: 'btn small', href: v.job.url, target: '_blank', rel: 'noopener' }, icon('link', 'ico ico-xs'), 'Job posting') : h('button', { class: 'btn small', onclick: () => linkSheet(v) }, icon('link', 'ico ico-xs'), 'Add the job link'),
        h('button', { class: 'btn small ghost', onclick: () => { ST.v = null; ST.result = null; ST.pane = 'cv'; nav('studio?tab=tailor'); } }, 'Another job'),
      ),
    ),
  );
}

function scoreTile(r: Result): HTMLElement {
  const up = r.after - r.before;
  return h('section', { class: 'card st-tile' },
    h('div', { class: 'st-rings' }, ring(r.before, 46, 'ATS match before'), icon('chevron', 'ico ico-sm muted'), ring(r.after, 58, 'ATS match after')),
    h('div', null, h('b', null, 'ATS match'), h('span', { class: 'muted small' }, up > 0 ? 'Up ' + up + ' points from your current CV, read from the full job description.' : 'From the full job description. The same as your current CV until you close a gap below.')),
  );
}

function truthTile(t: TruthReport): HTMLElement {
  const blocked = t.issues.filter((i) => i.level === 'blocked');
  const checks = t.issues.filter((i) => i.level === 'check');
  return h('section', { class: 'card st-tile st-truth tone-' + (blocked.length ? 'bad' : 'ok') },
    h('div', { class: 'st-badge' }, icon(blocked.length ? 'alert' : 'shield')),
    h('div', null,
      h('b', null, blocked.length ? 'Truth check: ' + blocked.length + (blocked.length === 1 ? ' line blocked' : ' lines blocked') : 'Truth check passed'),
      h('span', { class: 'muted small' }, blocked.length ? blocked.map((i) => '"' + i.claim + '": ' + i.fix).join(' ') : fmtInt(t.claims) + ' claims checked. Every number, skill, employer and title traces to your facts.' + (checks.length ? ' ' + checks.length + ' new names to check.' : '')),
    ),
  );
}

function verifyTile(): HTMLElement {
  const p = ST.verify.pdf;
  const d = ST.verify.docx;
  const best = p || d;
  return h('section', { class: 'card st-tile st-verify' },
    best ? ring(best.score, 46, 'ATS file check') : h('div', { class: 'st-badge' }, icon('ats')),
    h('div', null,
      h('b', null, 'ATS file check'),
      h('span', { class: 'muted small' }, best
        ? (best.ok ? 'Read back by the strict, standard and smart readers: name, contact, every role with dates, education and skills all came through.' : 'A reader missed: ' + best.checks.filter((c) => !c.ok).map((c) => c.label.toLowerCase()).join(', ') + '.') + (p ? ' PDF ' + p.score + '.' : '') + (d ? ' Word ' + d.score + '.' : '')
        : 'Checking the Word file. The PDF is checked when you download it.'),
    ),
  );
}

function downloadBar(): HTMLElement {
  const blocked = ST.result && !ST.result.truth.ok;
  return h('div', { class: 'st-download', 'data-p': 'cv' },
    h('button', { class: 'btn primary', disabled: !!ST.busy || !!blocked, onclick: () => downloadCv('pdf') }, icon('download'), 'Download PDF'),
    h('button', { class: 'btn', disabled: !!ST.busy || !!blocked, onclick: () => downloadCv('docx') }, icon('doc'), 'Word'),
    h('button', { class: 'btn', disabled: !!blocked, onclick: () => ST.result && copy(docText(ST.result.doc), 'CV text') }, icon('copy'), 'Copy text'),
  );
}

function controls(r: Result, prefs: ReturnType<typeof studioStore.prefs>): HTMLElement {
  const seg = (on: boolean, label: string, click: () => void, title?: string) => h('button', { class: 'seg' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', title, onclick: click }, label);
  const hMode = r.t.headline.mode;
  const hLabels: Record<HeadlineMode, string> = { target: 'Job title', mine: 'My headline', latest: 'Latest title' };
  const setPrefs = (p: Partial<typeof prefs>) => {
    studioStore.setPrefs({ ...prefs, ...p });
    recompute();
  };
  return h('section', { class: 'card st-controls', 'data-p': 'choices' },
    h('h3', null, 'Choices for this job'),
    h('div', { class: 'st-control' }, h('span', null, 'Headline'), h('div', { class: 'segs' }, ...r.t.headline.options.map((o) => seg(hMode === o.mode, hLabels[o.mode], () => updateVariant((x) => { x.opts.headline = o.mode; if (x.opts.edits) delete x.opts.edits.headline; }), o.note)))),
    h('p', { class: 'muted small st-note' }, r.t.headline.options.find((o) => o.mode === hMode)?.note || ''),
    h('div', { class: 'st-control' }, h('span', null, 'Summary'), h('div', { class: 'segs' },
      seg(r.t.summary.mode === 'mine', 'My summary', () => (r.t.summary.canUseMine ? updateVariant((x) => { x.opts.summary = 'mine' as SummaryMode; if (x.opts.edits) delete x.opts.edits.summary; }) : toast('Your CV has no summary yet. Add one in My facts.'))),
      seg(r.t.summary.mode === 'new', 'Written for this job', () => updateVariant((x) => { x.opts.summary = 'new' as SummaryMode; if (x.opts.edits) delete x.opts.edits.summary; })),
    )),
    h('div', { class: 'st-control' }, h('span', null, 'Length'), h('div', { class: 'segs' },
      seg(r.t.pages === 1, 'One page', () => updateVariant((x) => { x.opts.pages = 1; })),
      seg(r.t.pages === 2, 'Two pages', () => updateVariant((x) => { x.opts.pages = 2; })),
    )),
    h('div', { class: 'st-control' }, h('span', null, 'Look'), h('div', { class: 'segs' },
      seg(prefs.style === 'modern', 'Modern', () => setPrefs({ style: 'modern' })),
      seg(prefs.style === 'classic', 'Classic', () => setPrefs({ style: 'classic' })),
      seg(prefs.page === 'A4', 'A4', () => setPrefs({ page: 'A4' }), 'Paper size used in India, the UK and Europe'),
      seg(prefs.page === 'Letter', 'US Letter', () => setPrefs({ page: 'Letter' }), 'Paper size used in the US and Canada'),
    )),
  );
}

function preview(r: Result, style: string): HTMLElement {
  const paper = h('div', { class: 'paper style-' + style, role: 'document', 'aria-label': 'Tailored CV preview' });
  const blocks = r.doc.blocks;
  const issuesByBlock = new Map<number, Issue[]>();
  for (const i of r.truth.issues) issuesByBlock.set(i.block, [...(issuesByBlock.get(i.block) || []), i]);
  let list: HTMLElement | null = null;
  let roleId = '';
  const droppedFor = (id: string) => r.t.roles.find((x) => x.id === id)?.dropped || [];
  const flushDropped = () => {
    const d = roleId ? droppedFor(roleId) : [];
    if (d.length && list) list.after(h('button', { class: 'p-dropped', onclick: () => droppedSheet(roleId) }, icon('plus', 'ico ico-xs'), d.length + (d.length === 1 ? ' more point' : ' more points') + ' left out for this job'));
  };
  blocks.forEach((b: Block, i) => {
    const bad = issuesByBlock.get(i)?.some((x) => x.level === 'blocked');
    const cls = (base: string) => base + (bad ? ' p-bad' : '') + (b.was ? ' p-changed' : '');
    if (b.kind !== 'bullet') {
      if (list && b.kind !== 'heading') list = null;
    }
    if (b.kind === 'name') paper.append(h('div', { class: 'p-name' }, b.text));
    else if (b.kind === 'contact') paper.append(h('div', { class: 'p-contact' }, b.text.split(' | ').join('  |  ')));
    else if (b.kind === 'headline') paper.append(h('button', { class: cls('p-headline p-edit'), onclick: () => editSheet('headline', 'Headline', b.text) }, b.text));
    else if (b.kind === 'heading') {
      flushDropped();
      roleId = '';
      list = null;
      paper.append(h('div', { class: 'p-heading' }, b.text));
    } else if (b.kind === 'para') paper.append(h('button', { class: cls('p-para p-edit'), onclick: () => editSheet('summary', 'Summary', b.text) }, b.text));
    else if (b.kind === 'role') {
      flushDropped();
      roleId = b.src?.find((s) => s.k === 'role')?.id || '';
      list = null;
      paper.append(h('div', { class: 'p-role' }, b.text));
    } else if (b.kind === 'meta') paper.append(h('div', { class: 'p-meta' }, b.text));
    else if (b.kind === 'bullet') {
      if (!list) {
        list = h('ul', { class: 'p-list' });
        paper.append(list);
      }
      const li = h('li', null, b.id ? h('button', { class: cls('p-bullet p-edit'), onclick: () => lineSheet(b) }, b.text, b.was ? h('span', { class: 'p-dot', 'aria-label': 'Reworded' }) : null) : h('span', { class: 'p-bullet' }, b.text));
      list.append(li);
    } else paper.append(h('div', { class: cls('p-line') }, b.text));
  });
  flushDropped();
  return h('section', { class: 'card st-preview', 'data-p': 'cv' },
    h('div', { class: 'card-head' }, h('h3', null, 'Your tailored CV'), h('span', { class: 'muted small' }, 'Tap any line to see why it is there, edit it or leave it out')),
    paper,
  );
}

function opsView(ops: Op[] | undefined): HTMLElement {
  return h('span', { class: 'diff' }, ...(ops || []).map((o) => (o.t === 'eq' ? o.s : h(o.t === 'add' ? 'ins' : 'del', null, o.s))));
}

function changesCard(cs: Change[]): HTMLElement {
  const n = changeCounts(cs);
  const parts = [n.moved && n.moved + ' moved up', n.reworded && n.reworded + ' reworded', n.dropped && n.dropped + ' left out', n.added && n.added + ' added by you'].filter(Boolean);
  return h('section', { class: 'card st-changes', 'data-p': 'cv' },
    h('div', { class: 'card-head' }, h('h3', null, 'What changed from your CV'), h('span', { class: 'muted small' }, parts.join(', ') || 'Nothing yet')),
    cs.length ? h('ul', { class: 'changes' }, ...cs.slice(0, 40).map((c) => h('li', { class: 'ch ch-' + c.kind },
      h('div', { class: 'ch-head' }, h('span', { class: 'ch-kind' }, KIND[c.kind]), h('span', { class: 'muted small' }, c.where)),
      c.ops ? h('p', { class: 'ch-text' }, opsView(c.ops)) : null,
      h('p', { class: 'muted small' }, c.label),
    ))) : h('p', { class: 'muted' }, 'This CV is the same as your own. Every point already fits this job.'),
  );
}

const KIND: Record<Change['kind'], string> = { headline: 'Headline', summary: 'Summary', skills: 'Skills', reworded: 'Reworded', moved: 'Moved', dropped: 'Left out', added: 'Added', order: 'Order' };

function gapsCard(t: Tailored, f: Facts): HTMLElement {
  const g = t.gaps;
  const anything = g.req.length || g.pref.length || g.implied.length || g.certs.length || g.years || g.degree;
  if (!anything) return h('section', { class: 'card st-gaps', 'data-p': 'cv' }, h('h3', null, 'Gaps'), h('p', { class: 'muted' }, 'Your facts cover everything this job asks for.'));
  const chipList = (items: string[], cls: string, onclick: (s: string) => void) => h('div', { class: 'skill-chips' }, ...items.map((s) => h('button', { class: 'skill ' + cls, onclick: () => onclick(s) }, icon('plus', 'ico ico-xs'), s)));
  return h('section', { class: 'card st-gaps', 'data-p': 'cv' },
    h('h3', null, 'Gaps: what the job asks for that your facts do not show'),
    h('p', { class: 'muted small' }, 'The studio never adds these by itself. If one is true, add it to your facts with a line about where you used it: every future CV gets it too.'),
    g.implied.length ? [h('h4', null, 'Your own words point to these. Add them to your skills?'), chipList(g.implied, 'have', (s) => addSkill(f, s, false))] : null,
    g.req.length ? [h('h4', null, 'Required'), chipList(g.req, 'miss', (s) => addSkill(f, s, true))] : null,
    g.pref.length ? [h('h4', null, 'Nice to have'), chipList(g.pref, 'miss', (s) => addSkill(f, s, true))] : null,
    g.certs.length ? h('p', null, h('b', null, 'Certificates asked for: '), g.certs.join(', ') + '.') : null,
    g.years ? h('p', null, g.years) : null,
    g.degree ? h('p', null, g.degree) : null,
  );
}

function addSkill(f: Facts, skill: string, askProof: boolean): void {
  const s = sheet('Add ' + skill + ' to your facts');
  const roleSel = h('select', { class: 'select', 'aria-label': 'Role' }, ...f.roles.map((r) => h('option', { value: r.id }, [r.title, r.company].filter(Boolean).join(', '))), h('option', { value: '' }, 'No role: skills list only')) as HTMLSelectElement;
  const proof = h('textarea', { class: 'input area', rows: '3', placeholder: 'For example: Built monthly ' + skill + ' reports for the sales team', 'aria-label': 'Where you used it' }) as HTMLTextAreaElement;
  s.body.append(h('div', { class: 'sheet-stack' },
    h('p', null, 'Add it only if it is true. It joins your skills list, and the line you write below joins that role.'),
    askProof ? [h('label', { class: 'field' }, h('span', null, 'Where did you use it? (best for ATS ranking)'), proof), h('label', { class: 'field' }, h('span', null, 'In which role'), roleSel)] : null,
    h('div', { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => {
        const nf: Facts = JSON.parse(JSON.stringify(f));
        if (!nf.skills.some((x) => x.toLowerCase() === skill.toLowerCase())) nf.skills.push(skill);
        const line = proof.value.trim();
        if (askProof && line && roleSel.value) {
          const role = nf.roles.find((r) => r.id === roleSel.value);
          role?.bullets.push({ id: newId('b'), text: line, mine: true });
        }
        saveFacts(nf);
        s.close();
        recompute();
        toast(skill + ' added to your facts');
      } }, icon('check'), 'Yes, add it'),
    ),
  ));
}

function editSheet(key: 'summary' | 'headline', label: string, current: string): void {
  const v = ST.v!;
  const f = facts()!;
  const s = sheet('Edit the ' + label.toLowerCase() + ' for this job', { wide: true });
  const ta = h('textarea', { class: 'input area', rows: key === 'summary' ? '6' : '2', 'aria-label': label }) as HTMLTextAreaElement;
  ta.value = current;
  const out = h('div', { class: 'st-check' });
  const check = () => {
    const t = checkText(ta.value, f, { jobTitle: v.job.title, company: v.job.company, allowJobTitle: true });
    out.innerHTML = '';
    const blocked = t.issues.filter((i) => i.level === 'blocked');
    out.append(blocked.length
      ? h('div', { class: 'notice warn slim' }, icon('alert'), h('div', null, ...blocked.map((i) => h('p', null, h('b', null, i.claim + ': '), i.fix))))
      : h('p', { class: 'muted small' }, icon('shield', 'ico ico-xs'), ' Truth check passes.'));
    return t.ok;
  };
  ta.addEventListener('input', check);
  const aiRow = h('div', { class: 'st-ai' });
  s.body.append(
    h('p', { class: 'muted small' }, 'This edit applies to this job only. Change your facts in My facts to change every CV.'),
    ta,
    out,
    aiRow,
    h('div', { class: 'row-between' },
      h('button', { class: 'btn ghost', onclick: () => { updateVariant((x) => { if (x.opts.edits) delete x.opts.edits[key]; }); s.close(); } }, icon('undo'), 'Undo my edit'),
      h('button', { class: 'btn primary', onclick: () => {
        if (!check()) {
          toast('Fix the blocked parts first');
          return;
        }
        updateVariant((x) => { x.opts.edits = { ...(x.opts.edits || {}), [key]: ta.value.trim() }; });
        s.close();
      } }, 'Save for this job'),
    ),
  );
  check();
  if (key === 'summary') aiButton(aiRow, 'summary', () => ta.value, (txt) => { ta.value = txt; check(); });
}

async function aiButton(row: HTMLElement, kind: 'summary' | 'letter', get: () => string, put: (t: string) => void): Promise<void> {
  if (ST.ai === null) ST.ai = await aiState();
  if (ST.ai === 'none' || ST.ai === 'unavailable') return;
  const f = facts()!;
  const v = ST.v!;
  const status = h('span', { class: 'muted small' });
  const btn = h('button', { class: 'btn small', onclick: async () => {
    btn.setAttribute('disabled', '');
    status.textContent = ST.ai === 'available' ? 'Polishing on this device' : 'Getting the on-device model ready';
    try {
      const out = await polish(kind, get(), { job: v.job.title, company: v.job.company, facts: factsText(f) }, (p) => { status.textContent = 'Downloading the on-device model: ' + p + '%'; });
      const t = checkText(out, f, { jobTitle: v.job.title, company: v.job.company, allowJobTitle: true });
      if (!t.ok) {
        status.textContent = 'The AI added things that are not in your facts (' + t.issues.filter((i) => i.level === 'blocked').map((i) => i.claim).join(', ') + '), so your text stays.';
      } else {
        put(out);
        status.textContent = 'Polished on this device. Truth check passes. Review it before saving.';
      }
    } catch {
      status.textContent = 'The on-device AI could not run this time.';
    }
    btn.removeAttribute('disabled');
  } }, icon('spark', 'ico ico-xs'), 'Polish wording on this device');
  row.append(btn, status);
}

function lineSheet(b: Block): void {
  const v = ST.v!;
  const f = facts()!;
  const s = sheet('This point', { wide: true });
  const ta = h('textarea', { class: 'input area', rows: '3', 'aria-label': 'Wording for this job' }) as HTMLTextAreaElement;
  ta.value = b.text;
  const out = h('div', { class: 'st-check' });
  const check = () => {
    const t = checkText(ta.value, f, { jobTitle: v.job.title, company: v.job.company });
    out.innerHTML = '';
    const blocked = t.issues.filter((i) => i.level === 'blocked');
    out.append(blocked.length ? h('div', { class: 'notice warn slim' }, icon('alert'), h('div', null, ...blocked.map((i) => h('p', null, h('b', null, i.claim + ': '), i.fix)))) : h('p', { class: 'muted small' }, icon('shield', 'ico ico-xs'), ' Truth check passes.'));
    return t.ok;
  };
  ta.addEventListener('input', check);
  s.body.append(h('div', { class: 'sheet-stack' },
    b.why?.length ? h('section', { class: 'detail-sec' }, h('h3', null, 'Why it is here'), h('ul', { class: 'plain tips' }, ...b.why.map((w) => h('li', null, w)))) : null,
    b.was ? h('section', { class: 'detail-sec' }, h('h3', null, 'Your words'), h('p', null, b.was), h('p', { class: 'muted small' }, 'Changed for this job: ', opsView((changesOf(ST.result!.t, f).find((c) => c.id === b.id && c.kind === 'reworded') || {}).ops))) : null,
    h('section', { class: 'detail-sec' }, h('h3', null, 'Wording for this job'), ta, out),
    h('div', { class: 'row-between' },
      h('div', { class: 'row-wrap' },
        h('button', { class: 'btn ghost', onclick: () => { updateVariant((x) => { x.opts.keep = { ...(x.opts.keep || {}), [b.id!]: false }; }); s.close(); toast('Left out of this CV'); } }, icon('hide'), 'Leave out'),
        b.was ? h('button', { class: 'btn ghost', onclick: () => { updateVariant((x) => { x.opts.edits = { ...(x.opts.edits || {}), [b.id!]: b.was! }; }); s.close(); } }, icon('undo'), 'Use my words') : null,
      ),
      h('button', { class: 'btn primary', onclick: () => {
        if (!check()) {
          toast('Fix the blocked parts first');
          return;
        }
        updateVariant((x) => { x.opts.edits = { ...(x.opts.edits || {}), [b.id!]: ta.value.trim() }; });
        s.close();
      } }, 'Save for this job'),
    ),
  ));
  check();
}

function droppedSheet(roleId: string): void {
  const r = ST.result!.t.roles.find((x) => x.id === roleId);
  if (!r) return;
  const s = sheet('Left out for this job');
  s.body.append(
    h('p', { class: 'muted' }, 'These points from ' + [r.title, r.company].filter(Boolean).join(', ') + ' are in your facts but not in this CV.'),
    h('ul', { class: 'plain left-out' }, ...r.dropped.map((d) => h('li', null,
      h('p', null, d.text),
      h('div', { class: 'row-between' }, h('span', { class: 'muted small' }, d.why[0] || ''), h('button', { class: 'btn small', onclick: () => { updateVariant((x) => { x.opts.keep = { ...(x.opts.keep || {}), [d.id]: true }; }); s.close(); toast('Put back'); } }, icon('plus', 'ico ico-xs'), 'Put back')),
    ))),
  );
}

function letterCard(r: Result, v: Variant): HTMLElement {
  const tones: [Tone, string][] = [['warm', 'Warm'], ['formal', 'Formal'], ['short', 'Short']];
  const blocked = r.letterTruth.issues.filter((i) => i.level === 'blocked');
  return h('section', { class: 'card st-letter', 'data-p': 'letter' },
    h('div', { class: 'card-head' }, h('h3', null, 'Cover letter'), h('div', { class: 'segs' }, ...tones.map(([t, l]) => h('button', { class: 'seg' + (v.tone === t ? ' on' : ''), 'aria-pressed': v.tone === t ? 'true' : 'false', onclick: () => { studioStore.setPrefs({ ...studioStore.prefs(), tone: t }); updateVariant((x) => { x.tone = t; if (x.opts.edits) delete x.opts.edits.letter; }); } }, l)))),
    blocked.length ? h('div', { class: 'notice warn slim' }, icon('alert'), h('div', null, ...blocked.map((i) => h('p', null, h('b', null, i.claim + ': '), i.fix)))) : h('p', { class: 'muted small' }, icon('shield', 'ico ico-xs'), ' Every claim in this letter comes from your facts.'),
    h('div', { class: 'letter' }, ...r.letter.split(/\n{2,}/).map((p) => h('p', null, ...p.split('\n').flatMap((l, i) => (i ? [h('br'), l] : [l]))))),
    h('div', { class: 'row-wrap' },
      h('button', { class: 'btn', onclick: () => copy(r.letter, 'Cover letter') }, icon('copy'), 'Copy'),
      h('button', { class: 'btn', onclick: () => downloadLetter('pdf') }, icon('download'), 'PDF'),
      h('button', { class: 'btn', onclick: () => downloadLetter('docx') }, icon('doc'), 'Word'),
      h('button', { class: 'btn ghost', onclick: () => letterEdit(r.letter) }, icon('pen'), 'Edit'),
    ),
  );
}

/** A short note to the recruiter, from the same facts as the letter. */
function emailCard(r: Result): HTMLElement {
  const mail = 'mailto:?subject=' + encodeURIComponent(r.email.subject) + '&body=' + encodeURIComponent(r.email.body);
  return h('section', { class: 'card st-email-card', 'data-p': 'email' },
    h('div', { class: 'card-head' }, h('h3', null, 'Email to the recruiter'), h('span', { class: 'muted small' }, 'Short, from your facts')),
    h('p', { class: 'email-subject' }, h('span', { class: 'muted' }, 'Subject: '), r.email.subject),
    h('pre', { class: 'email-body' }, r.email.body),
    h('div', { class: 'row-wrap' },
      ST.v ? h('button', { class: 'btn primary', onclick: () => { const v = ST.v!; openCompose(jobRef(v.jobId || v.id, { title: v.job.title, company: v.job.company || '', loc: v.job.location })); } }, icon('send'), 'Send from my Gmail') : null,
      h('button', { class: 'btn', onclick: () => copy(r.email.subject + '\n\n' + r.email.body, 'Email') }, icon('copy'), 'Copy'),
      h('a', { class: 'btn', href: mail }, icon('mail'), 'Open in my email app'),
    ),
  );
}

function letterEdit(current: string): void {
  const v = ST.v!;
  const f = facts()!;
  const s = sheet('Edit the cover letter', { wide: true });
  const ta = h('textarea', { class: 'input area', rows: '14', 'aria-label': 'Cover letter' }) as HTMLTextAreaElement;
  ta.value = current;
  const out = h('div', { class: 'st-check' });
  const check = () => {
    const t = checkText(ta.value, f, { jobTitle: v.job.title, company: v.job.company, allowJobTitle: true });
    out.innerHTML = '';
    const blocked = t.issues.filter((i) => i.level === 'blocked');
    out.append(blocked.length ? h('div', { class: 'notice warn slim' }, icon('alert'), h('div', null, ...blocked.map((i) => h('p', null, h('b', null, i.claim + ': '), i.fix)))) : h('p', { class: 'muted small' }, icon('shield', 'ico ico-xs'), ' Truth check passes.'));
    return t.ok;
  };
  ta.addEventListener('input', check);
  const aiRow = h('div', { class: 'st-ai' });
  s.body.append(ta, out, aiRow, h('div', { class: 'row-between' },
    h('button', { class: 'btn ghost', onclick: () => { updateVariant((x) => { if (x.opts.edits) delete x.opts.edits.letter; }); s.close(); } }, icon('undo'), 'Back to the written letter'),
    h('button', { class: 'btn primary', onclick: () => {
      if (!check()) {
        toast('Fix the blocked parts first');
        return;
      }
      updateVariant((x) => { x.opts.edits = { ...(x.opts.edits || {}), letter: ta.value.trim() }; });
      s.close();
    } }, 'Save'),
  ));
  check();
  aiButton(aiRow, 'letter', () => ta.value, (txt) => { ta.value = txt; check(); });
}

// ---------- saved CVs ----------

function renderSaved(body: HTMLElement): void {
  const all = studioStore.variants();
  if (!all.length) {
    body.append(h('section', { class: 'card' }, h('h2', null, 'No tailored CVs yet'), h('p', { class: 'muted' }, 'Each job you tailor for is saved here with its own CV, cover letter and status.'), h('button', { class: 'btn primary', onclick: () => nav('studio?tab=tailor') }, icon('studio'), 'Tailor for a job')));
    return;
  }
  const counts = { draft: 0, ready: 0, applied: 0 };
  for (const v of all) counts[v.status]++;
  body.append(
    h('p', { class: 'muted' }, all.length + ' tailored CVs: ' + counts.applied + ' applied, ' + counts.ready + ' ready, ' + counts.draft + ' drafts.'),
    h('div', { class: 'saved-list' }, ...all.map((v) => h('article', { class: 'card saved-item' },
      h('div', { class: 'grow' },
        h('div', { class: 'row-wrap' }, h('span', { class: 'tag ' + (v.status === 'applied' ? 'good' : v.status === 'ready' ? 'new' : '') }, v.status === 'applied' ? 'Applied' : v.status === 'ready' ? 'Approved' : 'Draft'), v.verified?.pdf ? h('span', { class: 'tag' }, 'PDF checked ' + v.verified.pdf) : null),
        h('h3', null, v.job.title),
        h('p', { class: 'muted small' }, [v.job.company, 'updated ' + timeAgo(v.updatedAt)].filter(Boolean).join(', ')),
      ),
      v.score ? h('div', { class: 'st-rings small' }, ring(v.score.before, 34, 'Match before'), icon('chevron', 'ico ico-xs muted'), ring(v.score.after, 40, 'Match after')) : null,
      h('div', { class: 'saved-actions' },
        h('button', { class: 'btn small primary', onclick: () => nav('studio?v=' + v.id) }, 'Open'),
        h('button', { class: 'icon-btn', 'aria-label': 'Delete this tailored CV', onclick: () => {
          studioStore.deleteVariant(v.id);
          if (ST.v?.id === v.id) {
            ST.v = null;
            ST.result = null;
          }
          rerender();
          toast('Deleted');
        } }, icon('trash')),
      ),
    ))),
  );
}

// ---------- my facts ----------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function renderFacts(body: HTMLElement, f0: Facts): void {
  const f: Facts = JSON.parse(JSON.stringify(f0));
  const commit = () => saveFacts(f);
  const input = (value: string | undefined, label: string, set: (v: string) => void, opts: { area?: boolean; rows?: number; placeholder?: string } = {}) => {
    const el = (opts.area ? h('textarea', { class: 'input area', rows: String(opts.rows || 3), 'aria-label': label, placeholder: opts.placeholder || '' }) : h('input', { class: 'input', 'aria-label': label, placeholder: opts.placeholder || '' })) as HTMLInputElement | HTMLTextAreaElement;
    el.value = value || '';
    el.addEventListener('change', () => {
      set(el.value.trim());
      commit();
    });
    return h('label', { class: 'field' }, h('span', null, label), el);
  };
  const gaps = factGaps(f);
  const fromCv = S.cv && f.file !== S.cv.report.file.name;
  body.append(
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Your facts'), h('span', { class: 'muted small' }, f.file ? 'From ' + f.file : 'Added by you')),
      h('p', { class: 'muted' }, 'Everything the studio may say about you. Changes save as you go and apply to every new tailored CV. Lines you add here are marked as yours.'),
      gaps.length ? h('ul', { class: 'plain tips' }, ...gaps.map((g) => h('li', null, g))) : h('p', { class: 'tone-ok small' }, icon('check', 'ico ico-xs'), ' Your facts look complete.'),
      fromCv ? h('div', { class: 'notice info slim' }, icon('info'), h('div', null, 'Your ATS check has a newer CV, ' + S.cv!.report.file.name + '. ', h('button', { class: 'link', onclick: () => {
        const s = sheet('Replace your facts?');
        s.body.append(h('p', null, 'Your facts will be read again from ' + S.cv!.report.file.name + '. Lines you added here will be lost.'), h('div', { class: 'row-end' }, h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Keep my facts'), h('button', { class: 'btn primary', onclick: () => { saveFacts(factsFromCv(S.cv!.report.profile, S.cv!.report.file.name)); s.close(); rerender(); toast('Facts read again from your CV'); } }, 'Replace')));
      } }, 'Read my facts from it'))) : null,
    ),
    h('section', { class: 'card facts-sec' },
      h('h3', null, 'Contact'),
      h('div', { class: 'grid-2 tight' },
        input(f.name, 'Name', (v) => { f.name = v; }),
        input(f.email, 'Email', (v) => { f.email = v || undefined; }),
        input(f.phone, 'Phone', (v) => { f.phone = v || undefined; }),
        input(f.location, 'City and country', (v) => { f.location = v || undefined; }),
      ),
      input(f.links.join(', '), 'Links (LinkedIn, portfolio), separated by commas', (v) => { f.links = v.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4); }),
      input(f.headline, 'Headline', (v) => { f.headline = v || undefined; }, { placeholder: 'For example: Digital Marketing Specialist' }),
      input(f.summary, 'Summary', (v) => { f.summary = v || undefined; }, { area: true, rows: 4 }),
    ),
    h('section', { class: 'card facts-sec' },
      h('div', { class: 'card-head' }, h('h3', null, 'Experience'), h('button', { class: 'link', onclick: () => { f.roles.unshift({ id: newId('r'), title: '', company: '', bullets: [] }); commit(); rerender(); } }, icon('plus', 'ico ico-xs'), 'Add a role')),
      ...f.roles.map((r, i) => roleEditor(f, r, i, commit)),
    ),
    tokensCard('Skills', f.skills, kb().skills.map((s) => s.name), (v) => { f.skills = v; commit(); }),
    h('section', { class: 'card facts-sec' },
      h('div', { class: 'card-head' }, h('h3', null, 'Education'), h('button', { class: 'link', onclick: () => { f.education.push({ id: newId('e'), text: '' }); commit(); rerender(); } }, icon('plus', 'ico ico-xs'), 'Add')),
      ...f.education.map((e, i) => h('div', { class: 'edu-edit' },
        input(e.text, 'As it should read', (v) => { e.text = v; const m = v.match(/^(.*?)(?:,|\s\|)/); if (!e.degree && m) e.degree = m[1]; }),
        h('button', { class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { f.education.splice(i, 1); commit(); rerender(); } }, icon('trash')),
      )),
    ),
    tokensCard('Certifications', f.certs, [], (v) => { f.certs = v; commit(); }),
    tokensCard('Languages', f.languages, [], (v) => { f.languages = v; commit(); }),
    tokensCard('Awards', f.awards, [], (v) => { f.awards = v; commit(); }),
  );
}

function roleEditor(f: Facts, r: FRole, index: number, commit: () => void): HTMLElement {
  const field = (value: string | undefined, label: string, set: (v: string) => void) => {
    const el = h('input', { class: 'input', 'aria-label': label }) as HTMLInputElement;
    el.value = value || '';
    el.addEventListener('change', () => {
      set(el.value.trim());
      commit();
    });
    return h('label', { class: 'field' }, h('span', null, label), el);
  };
  const ym = (label: string, get: () => { y: number; m?: number } | 'present' | undefined, set: (v: { y: number; m?: number } | 'present' | undefined) => void, allowPresent: boolean) => {
    const cur = get();
    const mSel = h('select', { class: 'select', 'aria-label': label + ' month' }, h('option', { value: '' }, 'Month'), ...MONTHS.map((m, i) => h('option', { value: String(i + 1), selected: cur && cur !== 'present' && cur.m === i + 1 }, m))) as HTMLSelectElement;
    const yIn = h('input', { class: 'input num', type: 'number', min: '1960', max: '2035', placeholder: 'Year', 'aria-label': label + ' year', value: cur && cur !== 'present' ? String(cur.y) : '' }) as HTMLInputElement;
    const now = allowPresent ? (h('input', { type: 'checkbox', checked: cur === 'present', 'aria-label': 'I work here now' }) as HTMLInputElement) : null;
    const apply = () => {
      if (now?.checked) set('present');
      else if (yIn.value) set({ y: Number(yIn.value), m: mSel.value ? Number(mSel.value) : undefined });
      else set(undefined);
      commit();
    };
    mSel.addEventListener('change', apply);
    yIn.addEventListener('change', apply);
    now?.addEventListener('change', apply);
    return h('div', { class: 'field' }, h('span', null, label), h('div', { class: 'row-wrap' }, mSel, yIn, now ? h('label', { class: 'switch small' }, now, h('span', null, 'Now')) : null));
  };
  const bullets = h('ul', { class: 'plain bullet-edit' }, ...r.bullets.map((b: FBullet, i) => {
    const ta = h('textarea', { class: 'input area', rows: '2', 'aria-label': 'Bullet ' + (i + 1) }) as HTMLTextAreaElement;
    ta.value = b.text;
    ta.addEventListener('change', () => {
      b.text = ta.value.trim();
      commit();
    });
    return h('li', null,
      ta,
      h('div', { class: 'bullet-tools' },
        b.mine ? h('span', { class: 'tag new' }, 'Added by you') : null,
        h('button', { class: 'icon-btn', 'aria-label': 'Move up', disabled: i === 0, onclick: () => { r.bullets.splice(i - 1, 0, r.bullets.splice(i, 1)[0]); commit(); rerender(); } }, icon('up')),
        h('button', { class: 'icon-btn', 'aria-label': 'Remove this bullet', onclick: () => { r.bullets.splice(i, 1); commit(); rerender(); } }, icon('trash')),
      ),
    );
  }));
  return h('div', { class: 'role-edit' },
    h('div', { class: 'role-edit-head' },
      h('b', null, r.title || r.company || 'New role'),
      h('span', { class: 'muted small' }, datesOf(r)),
      h('div', { class: 'row-wrap' },
        index > 0 ? h('button', { class: 'icon-btn', 'aria-label': 'Move role up', onclick: () => { f.roles.splice(index - 1, 0, f.roles.splice(index, 1)[0]); commit(); rerender(); } }, icon('up')) : null,
        h('button', { class: 'icon-btn', 'aria-label': 'Remove this role', onclick: () => { f.roles.splice(index, 1); commit(); rerender(); } }, icon('trash')),
      ),
    ),
    h('div', { class: 'grid-2 tight' },
      field(r.title, 'Job title', (v) => { r.title = v; }),
      field(r.company, 'Company', (v) => { r.company = v; }),
      field(r.location, 'Location', (v) => { r.location = v || undefined; }),
      h('div', null),
      ym('Started', () => r.start, (v) => { r.start = v === 'present' ? undefined : v; }, false),
      ym('Ended', () => r.end, (v) => { r.end = v; }, true),
    ),
    bullets,
    h('button', { class: 'btn small', onclick: () => { r.bullets.push({ id: newId('b'), text: '', mine: true }); commit(); rerender(); } }, icon('plus', 'ico ico-xs'), 'Add a bullet'),
  );
}

function tokensCard(title: string, values: string[], suggestions: string[], onChange: (v: string[]) => void): HTMLElement {
  let vals = values.slice();
  const list = h('div', { class: 'tokens' });
  const id = 'st' + title.replace(/\W/g, '');
  const inp = h('input', { class: 'input', placeholder: 'Add, then press Enter', list: suggestions.length ? id : undefined, 'aria-label': 'Add to ' + title }) as HTMLInputElement;
  const draw = () => {
    list.innerHTML = '';
    for (const v of vals) list.append(h('span', { class: 'token' }, v, h('button', { 'aria-label': 'Remove ' + v, onclick: () => { vals = vals.filter((x) => x !== v); onChange(vals); draw(); } }, icon('close', 'ico ico-xs'))));
  };
  const add = () => {
    const v = inp.value.trim();
    if (v && !vals.some((x) => x.toLowerCase() === v.toLowerCase())) {
      vals = [...vals, v];
      onChange(vals);
      draw();
    }
    inp.value = '';
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
  inp.addEventListener('change', () => {
    if (suggestions.includes(inp.value)) add();
  });
  draw();
  return h('section', { class: 'card facts-sec' }, h('h3', null, title), h('div', { class: 'token-box' }, list, inp, suggestions.length ? h('datalist', { id }, ...suggestions.slice(0, 900).map((s) => h('option', { value: s }))) : null));
}
