// ATS check: upload a CV, see what parsers read, fix what they miss, and match it to any job.
import { h, icon, ring, toast, timeAgo } from '../ui.ts';
import { S, setCv, nav, rerender, refreshJobs } from '../main.ts';
import { analyze, matchJob, readCv, summarize, fmtYM, READ_LABELS, CvFileError, type CvReport, type Finding, type MatchResult, type ReadName } from '../../ats/index.ts';
import { skillName } from '../../core/kb.ts';
import { detailOf, rowById, allLoadedRows } from '../data.ts';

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

let busy = '';
let match: MatchResult | null = null;
let matchFor = '';

async function handleFile(file: File | Blob, name: string): Promise<void> {
  busy = 'Reading ' + name + ' in your browser';
  rerender();
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf = /\.pdf$/i.test(name) || String.fromCharCode(...bytes.slice(0, 4)) === '%PDF';
    const pdfjs = isPdf ? await loadPdfjs() : undefined;
    const doc = await readCv(bytes, name, pdfjs);
    const report = analyze(doc);
    setCv({ report, summary: summarize(report.profile), at: Math.floor(Date.now() / 1000) });
    match = null;
    matchFor = '';
    busy = '';
    toast('Done. Your CV stayed on this device.');
    rerender();
    refreshJobs();
  } catch (e) {
    busy = '';
    rerender();
    toast(e instanceof CvFileError ? e.message : 'That file could not be read. Try a PDF or Word (.docx) export.');
  }
}

async function trySample(file: string, label: string): Promise<void> {
  try {
    const res = await fetch('samples/' + file);
    if (!res.ok) throw new Error();
    await handleFile(await res.blob(), label);
  } catch {
    toast('The sample CV could not load.');
  }
}

export function renderAts(view: HTMLElement): void {
  view.append(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'ATS check'), h('p', { class: 'muted' }, 'See your CV the way applicant tracking systems read it, then fix what they miss.'))));
  if (busy) {
    view.append(h('div', { class: 'card busy', 'aria-busy': 'true' }, h('div', { class: 'spinner' }), h('p', null, busy)));
    return;
  }
  if (!S.cv) {
    view.append(uploadCard(), howItWorks());
    return;
  }
  const r = S.cv.report;
  const tab = S.params.get('tab') || (S.params.get('job') ? 'match' : 'fixes');
  const jobId = S.params.get('job') || '';
  view.append(
    h('div', { class: 'file-bar card' },
      icon('doc'),
      h('div', { class: 'grow' }, h('b', null, r.file.name), h('span', { class: 'muted small' }, r.file.pages + (r.file.pages === 1 ? ' page, ' : ' pages, ') + r.file.words + ' words, checked ' + timeAgo(S.cv.at))),
      h('label', { class: 'btn small' }, icon('upload', 'ico ico-xs'), 'Replace', h('input', { type: 'file', accept: '.pdf,.docx,.txt,.doc', class: 'sr', onchange: (e: Event) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleFile(f, f.name); } })),
      h('button', { class: 'btn small ghost', onclick: () => { setCv(null); match = null; rerender(); toast('CV removed from this device'); } }, icon('trash', 'ico ico-xs'), 'Remove'),
    ),
    h('div', { class: 'score-cards' },
      scoreCard('ATS readability', r.readability.score, r.readability.label, 'Scored on the strictest reading, so a high score here holds up in any ATS.'),
      scoreCard('Recruiter appeal', r.appeal.score, r.appeal.label, 'How strongly your bullets show results, the way a recruiter skims.'),
      match && matchFor === jobId && jobId
        ? scoreCard('Job match', match.score, match.label, 'Against ' + (rowById(jobId)?.title || 'the selected job') + '.')
        : h('button', { class: 'score-card pick', onclick: () => nav('ats?tab=match') }, icon('jobs'), h('b', null, 'Job match'), h('span', { class: 'muted small' }, 'Pick a job or paste a description')),
    ),
    tabs(tab),
  );
  const body = h('div', { class: 'tab-body' });
  view.append(body);
  if (tab === 'fixes') renderFixes(body, r);
  else if (tab === 'sees') renderSees(body, r);
  else if (tab === 'parsers') renderParsers(body, r);
  else renderMatch(body, r, jobId);
}

function tabs(active: string): HTMLElement {
  const n = S.cv!.report.findings.filter((f) => f.severity !== 'tip').length;
  const t = (id: string, label: string) => h('button', { class: 'seg' + (active === id ? ' on' : ''), role: 'tab', 'aria-selected': active === id ? 'true' : 'false', onclick: () => nav('ats?tab=' + id + (S.params.get('job') ? '&job=' + S.params.get('job') : '')) }, label);
  return h('div', { class: 'segs', role: 'tablist' }, t('fixes', 'Fixes' + (n ? ' (' + n + ')' : '')), t('sees', 'What ATS sees'), t('parsers', 'Parser test'), t('match', 'Job match'));
}

function scoreCard(title: string, score: number, label: string, about: string): HTMLElement {
  return h('div', { class: 'score-card' }, ring(score, 66, title), h('div', null, h('b', null, title), h('span', { class: 'score-label tone-' + (score >= 75 ? 'ok' : score >= 55 ? 'warn' : 'bad') }, label), h('p', { class: 'muted small' }, about)));
}

function uploadCard(): HTMLElement {
  const input = h('input', { type: 'file', accept: '.pdf,.docx,.txt,.doc', class: 'sr', id: 'cv-file', onchange: (e: Event) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleFile(f, f.name); } });
  const zone = h('label', { class: 'dropzone', for: 'cv-file' },
    h('div', { class: 'drop-icon' }, icon('upload')),
    h('b', null, 'Drop your CV here, or choose a file'),
    h('span', { class: 'muted' }, 'PDF, Word (.docx) or text. It is read inside your browser and never uploaded.'),
    input,
  );
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    const f = (e as DragEvent).dataTransfer?.files?.[0];
    if (f) handleFile(f, f.name);
  });
  return h('section', { class: 'card upload' }, zone,
    h('div', { class: 'samples' },
      h('span', { class: 'muted' }, 'No CV handy? Try one of ours:'),
      h('button', { class: 'btn small', onclick: () => trySample('sample-cv-single-column.pdf', 'Sample CV, single column.pdf') }, 'Single-column CV'),
      h('button', { class: 'btn small', onclick: () => trySample('sample-cv-two-column.pdf', 'Sample CV, two columns.pdf') }, 'Two-column CV'),
    ),
    h('p', { class: 'privacy' }, icon('lock', 'ico ico-xs'), 'Private by design: no account, no upload, no server. Remove it any time.'),
  );
}

function howItWorks(): HTMLElement {
  return h('section', { class: 'card' },
    h('h2', null, 'How the check works'),
    h('div', { class: 'how' },
      how('1', 'Read three ways', 'Like a strict, a standard and a smart ATS parser. Columns, tables, text boxes and headers trip up the stricter ones.'),
      how('2', 'Score the strictest', 'Your readability score comes from the reading that lost the most. If it is high here, it holds everywhere.'),
      how('3', 'Match any job', 'Required skills, title, years, degree and keywords, weighted the way recruiter searches and ranking tools work.'),
    ),
    h('p', { class: 'muted small' }, 'No one outside Workday, Taleo or Greenhouse can see their private code. This check follows the public rules they all share and measures itself on a test set of CVs.'),
  );
}

function how(n: string, title: string, text: string): HTMLElement {
  return h('div', { class: 'how-step' }, h('span', { class: 'step-n' }, n), h('b', null, title), h('p', { class: 'muted' }, text));
}

const SEV: Record<Finding['severity'], { label: string; icon: string }> = {
  critical: { label: 'Fix first', icon: 'alert' },
  major: { label: 'Important', icon: 'alert' },
  minor: { label: 'Worth fixing', icon: 'info' },
  tip: { label: 'Tip', icon: 'spark' },
};

function renderFixes(body: HTMLElement, r: CvReport): void {
  if (!r.findings.length) {
    body.append(h('div', { class: 'card good' }, icon('check'), h('p', null, 'Nothing to fix. Every reading found your contact details, roles, education and skills.')));
    return;
  }
  for (const f of r.findings) {
    body.append(h('article', { class: 'finding sev-' + f.severity },
      h('div', { class: 'f-head' }, icon(SEV[f.severity].icon, 'ico ico-sm'), h('span', { class: 'f-sev' }, SEV[f.severity].label), h('span', { class: 'f-area' }, f.area === 'appeal' ? 'Recruiter appeal' : 'ATS readability')),
      h('h3', null, f.title),
      h('p', null, f.detail),
      h('p', { class: 'f-fix' }, h('b', null, 'How to fix: '), f.fix),
      f.examples?.length ? h('ul', { class: 'f-ex' }, ...f.examples.map((x) => h('li', null, x))) : null,
    ));
  }
  body.append(h('div', { class: 'card' },
    h('h3', null, 'Where the readability score comes from'),
    h('p', { class: 'muted small' }, 'From the ' + READ_LABELS[r.worst].name.toLowerCase() + ', the reading that lost the most.'),
    h('div', { class: 'parts' }, ...r.readability.parts.map((p) => h('div', { class: 'part' }, h('span', null, p.label), h('div', { class: 'bar' }, h('i', { style: { width: (p.got / p.max) * 100 + '%' } })), h('b', null, p.got + ' / ' + p.max), p.note ? h('small', { class: 'muted' }, p.note) : null))),
  ));
}

function renderSees(body: HTMLElement, r: CvReport): void {
  const p = r.profile;
  const row = (label: string, value?: string) => h('li', null, h('span', null, label), value ? h('b', null, value) : h('b', { class: 'missing' }, 'Not found'));
  body.append(
    h('div', { class: 'grid-2' },
      h('section', { class: 'card' }, h('h3', null, 'Contact'), h('ul', { class: 'facts' }, row('Name', p.name), row('Email', p.email), row('Phone', p.phone), row('Location', p.location), row('LinkedIn', p.linkedin))),
      h('section', { class: 'card' }, h('h3', null, 'Sections found'), h('div', { class: 'chip-row wrap' }, ...p.sections.map((s) => h('span', { class: 'tag' + (s.standard ? ' good' : ' warn') }, s.standard ? icon('check', 'ico ico-xs') : icon('alert', 'ico ico-xs'), s.title))), h('p', { class: 'muted small' }, 'Green headings are ones every parser recognizes.')),
    ),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', null, 'Work history'), h('span', { class: 'muted small' }, 'About ' + p.totalYears + ' years in total')),
      p.roles.length
        ? h('ol', { class: 'timeline' }, ...p.roles.map((x) => h('li', null,
            h('div', { class: 'tl-dates' }, x.start ? fmtYM(x.start) + ' to ' + fmtYM(x.end) : h('span', { class: 'missing' }, 'No dates')),
            h('div', null, h('b', null, x.title || 'Title not found'), h('span', { class: 'muted' }, (x.company || 'Company not found') + (x.location ? ', ' + x.location : '')), x.bullets.length ? h('small', { class: 'muted' }, x.bullets.length + (x.bullets.length === 1 ? ' bullet' : ' bullets')) : null),
          )))
        : h('p', { class: 'missing' }, 'No roles found.'),
    ),
    h('div', { class: 'grid-2' },
      h('section', { class: 'card' }, h('h3', null, 'Education'), p.education.length ? h('ul', { class: 'plain' }, ...p.education.map((e) => h('li', null, h('b', null, e.degree || 'Degree'), h('span', { class: 'muted' }, [e.school, e.year, e.grade].filter(Boolean).join(', '))))) : h('p', { class: 'missing' }, 'No education found.')),
      h('section', { class: 'card' }, h('h3', null, 'Skills recognized (' + p.skills.length + ')'),
        h('div', { class: 'skill-chips' }, ...p.skills.map((id) => h('span', { class: 'skill' + (p.listed.includes(id) ? '' : ' soft'), title: p.listed.includes(id) ? 'In your skills list' : 'Found in your experience text' }, skillName(id)))),
        p.rawSkills.length ? h('p', { class: 'muted small' }, 'Also listed, not in our skill list yet: ' + p.rawSkills.slice(0, 12).join(', ')) : null,
      ),
    ),
  );
}

function renderParsers(body: HTMLElement, r: CvReport): void {
  const best = r.readings.smart.fields;
  const tick = (ok: boolean, label: string) => h('li', { class: ok ? 'ok' : 'no' }, icon(ok ? 'check' : 'close', 'ico ico-xs'), label);
  body.append(h('p', { class: 'muted' }, 'The same file, read three ways. If a stricter reading loses something, some ATS software will lose it too.'));
  body.append(h('div', { class: 'parser-grid' }, ...(['strict', 'standard', 'smart'] as ReadName[]).map((k) => {
    const x = r.readings[k];
    const f = x.fields;
    const pre = h('pre', { class: 'raw', hidden: true }, x.text.slice(0, 6000));
    return h('section', { class: 'card parser' + (k === r.worst ? ' worst' : '') },
      h('div', { class: 'card-head' }, h('h3', null, x.label), h('b', { class: 'cov' }, x.coverage + ' / 100')),
      h('p', { class: 'muted small' }, x.about),
      h('ul', { class: 'ticks' },
        tick(f.name, 'Name'), tick(f.email, 'Email'), tick(f.phone, 'Phone'), tick(f.location, 'Location'),
        tick(f.rolesComplete >= best.rolesComplete && best.roles > 0, Math.min(f.rolesComplete, best.roles) + ' of ' + best.roles + ' roles complete'),
        tick(f.education >= best.education, f.education + ' education entries'),
        tick(f.skills >= best.skills - 2, f.skills + ' skills'),
      ),
      h('button', { class: 'btn small ghost', onclick: (e: Event) => { pre.hidden = !pre.hidden; (e.currentTarget as HTMLElement).textContent = pre.hidden ? 'Show what it read' : 'Hide text'; } }, 'Show what it read'),
      pre,
    );
  })));
}

function renderMatch(body: HTMLElement, r: CvReport, jobId: string): void {
  const titleIn = h('input', { class: 'input', placeholder: 'Job title, for example Data Analyst', 'aria-label': 'Job title' }) as HTMLInputElement;
  const textIn = h('textarea', { class: 'input area', rows: '8', placeholder: 'Paste the full job description here', 'aria-label': 'Job description' }) as HTMLTextAreaElement;
  const picks = [...S.saved.map((s) => rowById(s.id)).filter(Boolean), ...allLoadedRows().slice().sort((a, b) => (b.seen - a.seen)).slice(0, 40)].filter((x, i, arr) => x && arr.findIndex((y) => y!.id === x.id) === i).slice(0, 60);
  const select = h('select', { class: 'select', 'aria-label': 'Pick a job', onchange: (e: Event) => { const id = (e.target as HTMLSelectElement).value; if (id) nav('ats?tab=match&job=' + id); } },
    h('option', { value: '' }, 'Pick a saved or recent job'),
    ...picks.map((x) => h('option', { value: x!.id, selected: x!.id === jobId }, x!.title + ', ' + x!.company)),
  );
  body.append(h('section', { class: 'card' },
    h('h3', null, 'Match your CV to a job'),
    h('div', { class: 'field' }, h('span', null, 'From Shortlist'), select),
    h('p', { class: 'muted small or' }, 'or paste any job from anywhere'),
    h('div', { class: 'field' }, h('span', null, 'Job title'), titleIn),
    h('div', { class: 'field' }, h('span', null, 'Job description'), textIn),
    h('div', { class: 'row-end' }, h('button', { class: 'btn primary', onclick: () => {
      if (textIn.value.trim().length < 80) {
        toast('Paste the full job description first');
        return;
      }
      match = matchJob(r.profile, r.readability.score, { title: titleIn.value.trim() || 'This job', text: textIn.value });
      matchFor = 'pasted';
      const out = body.querySelector('.match-out');
      out?.replaceWith(matchOut(match, titleIn.value.trim() || 'This job'));
    } }, icon('bolt'), 'Check match')),
  ));
  body.append(h('div', { class: 'match-out' }));
  if (jobId) {
    const row = rowById(jobId);
    if (!row) return;
    if (match && matchFor === jobId) {
      body.querySelector('.match-out')?.replaceWith(matchOut(match, row.title));
      return;
    }
    detailOf(jobId).then((d) => {
      const text = [d?.r ? 'Requirements\n' + d.r : '', d?.d || ''].join('\n');
      if (text.trim().length < 40) {
        toast('This job has no description in the index yet. Paste it instead.');
        return;
      }
      match = matchJob(r.profile, r.readability.score, { title: row.title, text, mode: row.mode, country: row.countries[0] });
      matchFor = jobId;
      rerender();
    });
  }
}

function matchOut(m: MatchResult, title: string): HTMLElement {
  const chips = (ids: number[], have: boolean) => h('div', { class: 'skill-chips' }, ...ids.map((id) => h('span', { class: 'skill ' + (have ? 'have' : 'miss') }, icon(have ? 'check' : 'close', 'ico ico-xs'), skillName(id))));
  return h('div', { class: 'match-out' },
    h('section', { class: 'card match-head' },
      ring(m.score, 80, 'Job match'),
      h('div', null, h('h3', null, title), h('p', { class: 'score-label tone-' + (m.score >= 75 ? 'ok' : m.score >= 55 ? 'warn' : 'bad') }, m.label), m.capped ? h('p', { class: 'muted small' }, 'Held back by readability: before that cap it was ' + m.raw + '.') : null),
    ),
    m.knockouts.length ? h('div', { class: 'notice warn' }, icon('alert'), h('div', null, ...m.knockouts.map((k) => h('p', null, k)))) : null,
    h('section', { class: 'card' }, h('h3', null, 'Score breakdown'), h('div', { class: 'parts' }, ...m.parts.map((p) => h('div', { class: 'part' }, h('span', null, p.label), h('div', { class: 'bar' }, h('i', { style: { width: Math.round(p.score * 100) + '%' } })), h('b', null, Math.round(p.score * p.weight) + ' / ' + p.weight), h('small', { class: 'muted' }, p.detail))))),
    h('div', { class: 'grid-2' },
      h('section', { class: 'card' }, h('h3', null, 'Required skills'), m.req.have.length || m.req.missing.length ? [chips(m.req.have, true), chips(m.req.missing, false)] : h('p', { class: 'muted' }, 'No clear required skills in this job.')),
      h('section', { class: 'card' }, h('h3', null, 'Nice to have'), m.pref.have.length || m.pref.missing.length ? [chips(m.pref.have, true), chips(m.pref.missing, false)] : h('p', { class: 'muted' }, 'None listed.')),
    ),
    h('section', { class: 'card' },
      h('h3', null, 'Recruiter search test'),
      h('p', { class: 'muted small' }, 'Recruiters search ATS databases with phrases like these. Would yours come up?'),
      h('ul', { class: 'ticks' }, ...m.searches.map((s) => h('li', { class: s.found ? 'ok' : 'no' }, icon(s.found ? 'check' : 'close', 'ico ico-xs'), h('code', null, s.query), s.found ? ' found you' : ' would miss you'))),
      m.keywords.missing.length ? h('p', null, h('b', null, 'Job words missing from your CV: '), m.keywords.missing.join(', ')) : null,
    ),
    m.tips.length ? h('section', { class: 'card' }, h('h3', null, 'What to change for this job'), h('ul', { class: 'plain tips' }, ...m.tips.map((t) => h('li', null, t))), h('p', { class: 'muted small' }, 'Only add what is true. The CV studio tailors a copy for this job from your real experience, with a truth check.')) : null,
    h('div', { class: 'row-wrap' }, h('button', { class: 'btn primary', onclick: () => nav(matchFor && matchFor !== 'pasted' ? 'studio?job=' + matchFor : 'studio') }, icon('studio'), 'Tailor my CV for this job')),
  );
}

export function resetMatch(): void {
  match = null;
  matchFor = '';
}

void refreshJobs;
