// What every job list shares: the company mark, the match ring and the line that says why a job fits you.
import { h, icon, ring, mark, matchWord, timeAgo, payRange, yearsLabel, toast } from '../ui.ts';
import { S, infoOf, stageOf, toggleSaved, hideJob, nav } from '../main.ts';
import { logoOf, getMeta } from '../data.ts';
import { skillName } from '../../core/kb.ts';
import { fitTag } from './work.ts';
import { MODE_LABEL, TYPE_LABEL } from '../labels.ts';
import type { JobRow } from '../../core/row.ts';
import type { JobType, WorkMode } from '../../core/types.ts';
import type { QuickMatch } from '../../ats/index.ts';

/** A company's mark with its logo when the index knows its site. Sample data and the logo switch keep it to initials. */
export function companyMark(company: string, size = 44): HTMLElement {
  const meta = getMeta();
  let url = '';
  let min = 48;
  if (S.logos && meta && !meta.sample) {
    const l = logoOf(company);
    if (/^https:\/\//.test(l)) {
      url = l;
      min = 24;
    } else if (l) url = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(l) + '&sz=128';
  }
  return mark(company, size, url, min);
}

const names = (ids: number[], n = 2) => ids.slice(0, n).map(skillName).join(', ') + (ids.length > n ? ' and ' + (ids.length - n) + ' more' : '');

/** Why a job fits, in one short line: skills first, then level. */
export function reasonText(m: QuickMatch): string {
  const total = m.have.length + m.missing.length;
  let s = '';
  if (!total) s = m.title >= 0.6 ? 'Your titles match this role.' : 'This job lists no clear key skills.';
  else if (!m.missing.length) s = total === 1 ? 'You have the key skill they ask for.' : 'You have all ' + total + ' key skills they ask for.';
  else if (m.have.length) s = m.have.length + ' of ' + total + ' key skills on your CV. Missing ' + names(m.missing) + '.';
  else s = 'None of their key skills are on your CV: ' + names(m.missing, 3) + '.';
  if (m.level === 'over') s += ' Below your experience.';
  else if (m.level === 'under' && m.need > 0) s += ' Asks ' + m.need + '+ years' + (m.needStated ? '' : ' for this level') + '.';
  return s;
}

export function reasonLine(m: QuickMatch): HTMLElement {
  const total = m.have.length + m.missing.length;
  const good = total > 0 && m.have.length / total >= 0.6 && m.level !== 'under';
  return h('p', { class: 'jc-why' + (good ? ' good' : '') }, icon(good ? 'check' : 'target', 'ico ico-xs'), h('span', null, reasonText(m)));
}

export function matchBlock(score: number, size = 48): HTMLElement {
  const word = matchWord(score);
  return h('div', { class: 'jc-match' }, ring(score, size, word, 'match'), h('span', { class: 'jc-mword m-' + word.split(' ')[0].toLowerCase() }, word.replace(' match', '')));
}

export interface CardOpts {
  onOpen: (r: JobRow) => void;
  selected?: boolean;
  /** Other places the same job is posted, folded into this card. */
  more?: number;
  /** Hide the job from the list when hidden. */
  onHide?: (r: JobRow, el: HTMLElement) => void;
  compact?: boolean;
}

/** One job in a list: company mark, title, pay, years, place and why it fits you. */
export function jobCard(r: JobRow, o: CardOpts): HTMLElement {
  const m = infoOf(r);
  const st = stageOf(r.id);
  const now = Date.now() / 1000;
  const fresh = now - r.posted < 86400 && !(r.flags & 2);
  const ft = fitTag(r);
  const el = h('article', { class: 'jcard' + (o.selected ? ' on' : '') + (o.compact ? ' compact' : ''), 'data-id': r.id, tabindex: '0', role: 'button', 'aria-label': r.title + ' at ' + r.company, onclick: () => o.onOpen(r), onkeydown: (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); o.onOpen(r); } } },
    companyMark(r.company, o.compact ? 40 : 46),
    h('div', { class: 'jc-body' },
      h('h3', { class: 'jc-title' }, r.title),
      h('p', { class: 'jc-co' },
        h('button', { class: 'jc-coname', onclick: (e: Event) => { e.stopPropagation(); nav('company?name=' + encodeURIComponent(r.company)); } }, r.company),
        h('span', { class: 'jc-loc' }, r.loc + (o.more ? ' +' + o.more + ' more' : '')),
      ),
      h('div', { class: 'jc-meta' },
        r.sal ? h('span', { class: 'jc-pay' }, icon('money', 'ico ico-xs'), payRange(r.sal)) : null,
        r.years >= 0 ? h('span', null, icon('case', 'ico ico-xs'), yearsLabel(r.years)) : null,
        h('span', null, icon('clock', 'ico ico-xs'), timeAgo(r.posted)),
      ),
      m ? reasonLine(m) : null,
      h('div', { class: 'jc-tags' },
        st && st !== 'saved' ? h('span', { class: 'tag stage' }, STAGE_WORD[st]) : null,
        fresh ? h('span', { class: 'tag new' }, 'New') : null,
        ft,
        r.mode && !(r.mode === 'remote' && ft) ? h('span', { class: 'tag' }, MODE_LABEL[r.mode as Exclude<WorkMode, ''>]) : null,
        r.visa === 'yes' ? h('span', { class: 'tag good' }, 'Visa sponsor') : null,
        r.type && r.type !== 'full-time' ? h('span', { class: 'tag' }, TYPE_LABEL[r.type as Exclude<JobType, ''>]) : null,
        r.flags & 1 ? h('span', { class: 'tag warn', title: 'This company closed and reopened the same job recently' }, 'Reposted') : null,
      ),
    ),
    h('div', { class: 'jc-side' },
      m ? matchBlock(m.score, o.compact ? 42 : 48) : null,
      h('div', { class: 'jc-actions' },
        h('button', { class: 'icon-btn' + (st ? ' on' : ''), 'aria-label': st ? 'Saved' : 'Save job', 'aria-pressed': st ? 'true' : 'false', onclick: (e: Event) => {
          e.stopPropagation();
          const on = toggleSaved(r);
          toast(on ? (st && st !== 'saved' ? 'On your tracker as ' + STAGE_WORD[st].toLowerCase() : 'Saved to your tracker') : 'Removed from saved');
          (e.currentTarget as HTMLElement).classList.toggle('on', on);
        } }, icon('bookmark')),
        o.onHide ? h('button', { class: 'icon-btn', 'aria-label': 'Hide this job', onclick: (e: Event) => {
          e.stopPropagation();
          hideJob(r.id);
          o.onHide!(r, el);
          toast('Hidden. Undo it in Settings.');
        } }, icon('hide')) : null,
      ),
    ),
  );
  return el;
}

export const STAGE_WORD: Record<string, string> = { saved: 'Saved', applied: 'Applied', interview: 'Interview', offer: 'Offer', closed: 'Closed' };
