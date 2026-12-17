// One job in full: what it pays and asks, why it fits you, who can apply, the description, and the one-tap apply kit.
import { h, icon, ring, sheet, timeAgo, payRange, yearsLabel, toast, matchWord, fmtInt } from '../ui.ts';
import { S, infoOf, stageOf, toggleSaved, track, untrack, hideJob, hideCompany, nav, home, fitRow, refreshJobs, rerender } from '../main.ts';
import { detailOf, allLoadedRows } from '../data.ts';
import { skillName, kb } from '../../core/kb.ts';
import { companyMark, reasonText, STAGE_WORD } from './cards.ts';
import { ensureFacts } from './studio.ts';
import { SENIORITY_LABEL, FAMILY_LABEL, MODE_LABEL, TYPE_LABEL, SOURCE_LABEL, JOB_BOARDS, BOARD_HOME } from '../labels.ts';
import { DEGREE_NAMES } from '../../core/types.ts';
import { openCompose } from './compose.ts';
import { mailLine } from './outreach.ts';
import { contactsFor, jobRef } from '../mailer.ts';
import { personas } from '../../outreach/contacts.ts';
import type { JobRow } from '../../core/row.ts';
import type { JobType, SourceId, WorkMode } from '../../core/types.ts';

let paneEl: HTMLElement | null = null;
let paneShow: ((r: JobRow) => void) | null = null;

/** The Jobs screen shows a job beside the list on wide screens; everywhere else a job opens as a sheet. */
export function setPane(el: HTMLElement | null, show: ((r: JobRow) => void) | null): void {
  paneEl = el;
  paneShow = show;
}

export const WIDE = '(min-width: 1200px)';

export function openJob(r: JobRow): void {
  if (paneEl?.isConnected && paneShow && window.matchMedia(WIDE).matches) {
    paneShow(r);
    return;
  }
  const s = sheet(r.title, { wide: true });
  s.root.classList.add('job-sheet');
  s.body.append(jobDetail(r, s.close));
}

/** One tap from a job to a tailored CV, cover letter and email. Facts come from your CV the first time. */
export function openKit(r: JobRow, close?: () => void): void {
  if (!S.cv) {
    close?.();
    toast('Add your CV first. It takes a few seconds.');
    nav('home');
    return;
  }
  ensureFacts();
  close?.();
  nav('studio?job=' + r.id);
}

function whoCanApply(r: JobRow): HTMLElement | null {
  if (!home().length) return null;
  const f = fitRow(r);
  const tone = f.fit === 'yes' ? 'ok' : f.fit === 'maybe' ? 'warn' : 'bad';
  const head = f.fit === 'yes' ? 'You can apply' : f.fit === 'maybe' ? 'Check before you apply' : 'Not open to you';
  const how = f.basis === 'remote-stated' ? 'From the job location.' : f.basis === 'remote-read' ? 'From the job description.' : f.basis === 'remote-guess' ? 'A guess from clues in the description.' : f.basis === 'remote-hours' ? 'The posting asks only for working hours, and yours fit.' : '';
  return h('div', { class: 'why-row fit-box tone-' + tone },
    icon(f.fit === 'yes' ? 'check' : f.fit === 'maybe' ? 'info' : 'close', 'ico ico-sm'),
    h('div', null, h('b', null, head), h('span', null, f.why + '. ' + how), h('small', { class: 'fit-ev muted' })),
  );
}

/** The detail itself, for a sheet or the panel beside the list. */
export function jobDetail(r: JobRow, close?: () => void): HTMLElement {
  const m = infoOf(r);
  const st = stageOf(r.id);
  const wrap = h('div', { class: 'jdetail' });
  const det = h('div', { class: 'detail-text' }, h('p', { class: 'muted loading' }, 'Loading the job description'));
  const postLink = h('a', { class: 'btn', href: '#', target: '_blank', rel: 'noopener' }, icon('link'), 'Open posting');
  const mine = new Set(S.cv?.summary.skills || []);
  const req = r.req.length ? r.req : [];
  const others = r.skills.filter((id) => !req.includes(id) && kb().skills[id]?.cat !== 'soft').slice(0, 14);
  const chips = (ids: number[]) => h('div', { class: 'skill-chips' }, ...ids.map((id) => h('span', { class: 'skill' + (S.cv ? (mine.has(id) ? ' have' : ' miss') : '') }, S.cv ? icon(mine.has(id) ? 'check' : 'plus', 'ico ico-xs') : null, skillName(id))));
  const saveBtn = h('button', { class: 'btn' + (st ? ' on' : ''), 'aria-pressed': st ? 'true' : 'false', onclick: () => {
    const on = toggleSaved(r);
    saveBtn.classList.toggle('on', on);
    saveBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    saveBtn.lastChild!.textContent = on ? 'Saved' : 'Save';
    toast(on ? 'Saved to your tracker' : 'Removed from saved');
  } }, icon('bookmark'), st ? 'Saved' : 'Save');
  const appliedBtn = h('button', { class: 'btn ghost' + (st && st !== 'saved' ? ' on' : ''), onclick: () => {
    const now = stageOf(r.id);
    if (now && now !== 'saved') {
      nav('tracker');
      close?.();
      return;
    }
    track(r, 'applied');
    appliedBtn.classList.add('on');
    appliedBtn.lastChild!.textContent = 'Applied';
    toast('Marked applied. Follow it on your tracker.');
  } }, icon('send'), st && st !== 'saved' ? STAGE_WORD[st] : 'Mark applied');
  const n = allLoadedRows().filter((x) => x.company === r.company && x.id !== r.id).length;

  wrap.append(
    h('header', { class: 'dh' },
      companyMark(r.company, 58),
      h('div', { class: 'dh-main' },
        h('h2', { class: 'dh-title' }, r.title),
        h('p', { class: 'dh-co' },
          h('button', { class: 'link', onclick: () => { close?.(); nav('company?name=' + encodeURIComponent(r.company)); } }, r.company),
          h('span', null, r.loc),
        ),
        h('div', { class: 'jc-meta dh-meta' },
          r.sal ? h('span', { class: 'jc-pay' }, icon('money', 'ico ico-xs'), payRange(r.sal)) : null,
          r.years >= 0 ? h('span', null, icon('case', 'ico ico-xs'), r.years === 0 ? 'No minimum experience' : r.years + '+ years') : null,
          h('span', null, icon('clock', 'ico ico-xs'), 'Posted ' + timeAgo(r.posted)),
          r.mode ? h('span', null, icon('pin', 'ico ico-xs'), MODE_LABEL[r.mode as Exclude<WorkMode, ''>]) : null,
        ),
      ),
    ),
    h('div', { class: 'dh-actions' },
      h('button', { class: 'btn primary', onclick: () => openKit(r, close) }, icon('bolt'), 'Apply kit'),
      postLink,
      saveBtn,
      appliedBtn,
    ),
    h('p', { class: 'dh-kit-note muted small' }, 'Apply kit: a CV tailored to this job, a cover letter and an email to the recruiter, written only from your own facts.'),
    m
      ? h('section', { class: 'why card' },
          h('div', { class: 'why-head' },
            ring(m.score, 64, matchWord(m.score), 'match'),
            h('div', null, h('h3', null, matchWord(m.score)), h('p', { class: 'muted' }, reasonText(m))),
          ),
          req.length || m.have.length || m.missing.length ? h('div', { class: 'why-row' },
            icon(m.missing.length ? 'target' : 'check', 'ico ico-sm'),
            h('div', null,
              h('b', null, (m.have.length + m.missing.length) ? m.have.length + ' of ' + (m.have.length + m.missing.length) + ' key skills on your CV' : 'Skills'),
              chips([...m.have, ...m.missing]),
              m.missing.length ? h('small', { class: 'muted' }, 'Have one of these? Add it to ', h('button', { class: 'link', onclick: () => { close?.(); nav('studio?tab=facts'); } }, 'My facts'), ' with where you used it, and the apply kit can use it.') : null,
            ),
          ) : null,
          m.need > 0 || m.level === 'over' ? h('div', { class: 'why-row' + (m.level === 'under' ? ' tone-warn' : '') },
            icon(m.level === 'ok' ? 'check' : 'info', 'ico ico-sm'),
            h('div', null,
              h('b', null, 'Experience'),
              h('span', null, m.level === 'over'
                ? 'This is ' + (r.seniority === 'intern' ? 'an internship' : 'an entry-level role') + '. You have about ' + Math.round(S.cv!.summary.years) + ' years.'
                : (m.needStated ? 'Asks for ' + m.need + '+ years.' : 'A ' + SENIORITY_LABEL[r.seniority].toLowerCase() + ' role usually asks for ' + m.need + '+ years.') + ' You have about ' + Math.round(S.cv!.summary.years * 10) / 10 + '.'),
            ),
          ) : null,
          whoCanApply(r),
        )
      : h('section', { class: 'why card why-cta' },
          icon('target'),
          h('div', null, h('h3', null, 'See how well you fit'), h('p', { class: 'muted' }, 'Add your CV once. Every job then shows your match, the skills you have and the ones you are missing.')),
          h('button', { class: 'btn primary small', onclick: () => { close?.(); nav('home'); } }, icon('upload', 'ico ico-xs'), 'Add my CV'),
          whoCanApply(r),
        ),
    contactSec(r, close),
    h('section', { class: 'detail-sec' },
      h('h3', null, 'The role'),
      h('ul', { class: 'facts' },
        h('li', null, h('span', null, 'Level'), h('b', null, SENIORITY_LABEL[r.seniority])),
        h('li', null, h('span', null, 'Field'), h('b', null, FAMILY_LABEL[r.family])),
        h('li', null, h('span', null, 'Experience'), h('b', null, r.years >= 0 ? (r.years === 0 ? 'No minimum' : yearsLabel(r.years).replace('yrs', 'years')) : 'Not stated')),
        h('li', null, h('span', null, 'Education'), h('b', null, r.degree >= 0 ? DEGREE_NAMES[r.degree] : 'Not stated')),
        r.type ? h('li', null, h('span', null, 'Job type'), h('b', null, TYPE_LABEL[r.type as Exclude<JobType, ''>])) : null,
        h('li', null, h('span', null, 'Visa sponsorship'), h('b', null, r.visa === 'yes' ? 'Offered' : r.visa === 'no' ? 'Not offered' : 'Not stated')),
        h('li', null, h('span', null, 'Found on'), h('b', null, SOURCE_LABEL[r.src])),
      ),
      req.length && !S.cv ? [h('h4', null, 'Required skills'), chips(req)] : null,
      others.length ? [h('h4', null, req.length ? 'Also mentioned' : 'Skills mentioned'), chips(others)] : null,
    ),
    h('section', { class: 'detail-sec' }, h('h3', null, 'About the job'), det),
    h('section', { class: 'detail-sec dh-company' },
      companyMark(r.company, 40),
      h('div', null, h('b', null, r.company), h('span', { class: 'muted small' }, n ? fmtInt(n) + ' more open ' + (n === 1 ? 'job' : 'jobs') + ' here' : 'Company page')),
      h('button', { class: 'btn small', onclick: () => { close?.(); nav('company?name=' + encodeURIComponent(r.company)); } }, 'View company', icon('chevron', 'ico ico-xs')),
    ),
    h('div', { class: 'row-wrap subtle' },
      st ? h('button', { class: 'btn ghost', onclick: () => { untrack(r.id); toast('Removed from your tracker'); close?.(); rerender(); } }, icon('trash'), 'Remove from tracker') : null,
      h('button', { class: 'btn ghost', onclick: () => { hideJob(r.id); close?.(); refreshJobs(rerender); toast('Job hidden'); } }, icon('hide'), 'Hide this job'),
      h('button', { class: 'btn ghost', onclick: () => { hideCompany(r.company); close?.(); refreshJobs(rerender); toast('Hiding all jobs from ' + r.company); } }, icon('building'), 'Hide ' + r.company),
    ),
  );
  fill(r, wrap, det, postLink);
  return wrap;
}

/** Who to write to about this job: addresses in the posting or on the company site, and people to find on LinkedIn. */
function contactSec(r: JobRow, close?: () => void): HTMLElement {
  const list = h('div', { class: 'dh-contacts' }, h('p', { class: 'muted small loading' }, 'Looking for who to contact'));
  const status = mailLine(r.id);
  const st = stageOf(r.id);
  const sec = h('section', { class: 'detail-sec dh-reach' },
    h('div', { class: 'card-head' }, h('h3', null, 'Who to contact'), status),
    list,
    h('div', { class: 'row-wrap' },
      h('button', { class: 'btn', onclick: () => openCompose(jobRef(r.id, { title: r.title, company: r.company, country: r.countries[0], loc: r.loc })) }, icon('mail'), 'Write to them'),
      st === 'interview' ? h('button', { class: 'btn ghost', onclick: () => { close?.(); nav('prep?job=' + encodeURIComponent(r.id)); } }, icon('prep'), 'Prepare for the interview') : null,
    ),
  );
  contactsFor(r.id, r.company).then((cs) => {
    const people = personas({ title: r.title, company: r.company, family: r.family });
    list.replaceChildren(
      cs.length
        ? h('ul', { class: 'dh-emails' }, ...cs.slice(0, 4).map((c) => h('li', null, icon('mail', 'ico ico-xs'), h('span', null, c.email), h('span', { class: 'tag' + (c.apply ? ' good' : '') }, c.apply ? 'Takes applications' : c.src === 'site' ? 'Company site' : c.src === 'you' ? 'Added by you' : 'In the posting'))))
        : h('p', { class: 'muted small' }, 'No email address in the posting. Find the recruiter or hiring manager by name:'),
      h('div', { class: 'row-wrap' }, ...people.slice(0, 2).map((p) => h('a', { class: 'btn small ghost', href: p.linkedin, target: '_blank', rel: 'noopener' }, icon('users', 'ico ico-xs'), p.role === 'recruiter' ? 'Recruiters at ' + r.company : 'The hiring manager'))),
    );
  });
  return sec;
}

async function fill(r: JobRow, wrap: HTMLElement, det: HTMLElement, postLink: HTMLElement): Promise<void> {
  const d = await detailOf(r.id);
  det.innerHTML = '';
  const evBox = wrap.querySelector('.fit-ev');
  if (d?.ev && evBox) evBox.textContent = 'The posting says: "' + d.ev + '"';
  if (d) {
    postLink.setAttribute('href', d.a || d.u);
    if (d.d) for (const block of d.d.split(/\n{2,}/)) det.append(h('p', null, ...block.split('\n').flatMap((l, i) => (i ? [h('br'), l] : [l]))));
    else det.append(h('p', { class: 'muted' }, 'The full description is on the company site.'));
    if (d.p?.length) det.append(h('h4', null, 'Nice to have'), h('div', { class: 'skill-chips' }, ...d.p.map((x) => h('span', { class: 'skill' }, x))));
    if (JOB_BOARDS.includes(d.src as SourceId)) det.append(h('p', { class: 'muted small credit-line' }, 'Listing from ', h('a', { href: BOARD_HOME[d.src as SourceId] || d.u, target: '_blank', rel: 'noopener' }, SOURCE_LABEL[d.src as SourceId]), '. ', h('a', { href: d.u, target: '_blank', rel: 'noopener' }, 'View it on ' + SOURCE_LABEL[d.src as SourceId])));
  } else {
    postLink.setAttribute('href', '#');
    postLink.setAttribute('aria-disabled', 'true');
    det.append(h('p', { class: 'muted' }, 'Details for this job are not in the index yet.'));
  }
}
