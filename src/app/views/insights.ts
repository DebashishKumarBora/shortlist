// Insights: your search in numbers. How applications turn into interviews, how your emails do, your last eight
// weeks, and what has worked for you so far, once there is enough behind it to say.
import { h, icon } from '../ui.ts';
import { S, nav, matchOf } from '../main.ts';
import { rowById } from '../data.ts';
import { studioStore } from '../studio-store.ts';
import { outreach } from '../outreach-store.ts';
import { isRoleAddress } from '../../outreach/contacts.ts';
import { insights, type JobFact, type MailFact, type Finding, type StageId } from '../../insights/stats.ts';

const pct = (x: number | null) => (x === null ? 'Not enough yet' : Math.round(x * 100) + '%');

export function collect(): { jobs: JobFact[]; mails: MailFact[] } {
  const mails = outreach.mails();
  const emailed = new Set(mails.filter((m) => m.sentAt).map((m) => m.jobId));
  const jobs: JobFact[] = S.saved.map((t) => {
    const stage = (t.stage || 'saved') as StageId;
    const appliedSec = t.appliedAt || (stage !== 'saved' && stage !== 'closed' ? t.moved || t.at : 0);
    const reached = (t.reached || (stage === 'closed' ? (appliedSec ? 'applied' : 'saved') : stage)) as StageId;
    const row = rowById(t.id);
    return {
      id: t.id,
      stage,
      reached,
      appliedAt: appliedSec ? appliedSec * 1000 : undefined,
      postedAt: row ? row.posted * 1000 : undefined,
      match: (row ? matchOf(row) : null) ?? t.match,
      tailored: !!studioStore.variantFor(t.id),
      emailed: emailed.has(t.id),
    };
  });
  const facts: MailFact[] = mails.filter((m) => m.kind !== 'thanks' && m.kind !== 'test').map((m) => ({
    jobId: m.jobId,
    role: m.role,
    named: !!m.name || (m.role !== 'careers' && !isRoleAddress(m.to)),
    status: m.status,
    sentAt: m.sentAt,
    replyAt: m.reply?.at,
    replyKind: m.reply?.kind,
    followAt: m.follow[0]?.sentAt,
  }));
  return { jobs, mails: facts };
}

export function renderInsights(view: HTMLElement): void {
  const { jobs, mails } = collect();
  const r = insights(jobs, mails);
  view.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', null, 'Insights'),
        h('p', { class: 'muted' }, 'What your own search says works, from your tracker and your emails. Only you see this.'),
      ),
    ),
  );
  const tile = (ico: string, value: string, label: string, sub = '') => h('div', { class: 'tile' }, icon(ico), h('b', null, value), h('span', null, label), sub ? h('small', { class: 'muted' }, sub) : null);
  view.append(
    h('section', { class: 'card' },
      h('h3', null, 'From saved to offer'),
      h('div', { class: 'tiles ins-tiles' },
        tile('bookmark', String(r.funnel.tracked), 'On your tracker'),
        tile('send', String(r.funnel.applied), 'Applied'),
        tile('users', String(r.funnel.interview), 'Interviews', r.interviewRate !== null ? pct(r.interviewRate) + ' of applications' : ''),
        tile('star', String(r.funnel.offer), 'Offers', r.offerRate !== null ? pct(r.offerRate) + ' of interviews' : ''),
      ),
      r.funnel.tracked ? funnelBar(r.funnel) : h('p', { class: 'muted small' }, 'Save jobs and mark them applied as you go. Your numbers fill in from your tracker.'),
    ),
  );
  if (r.email.sent || outreach.conf()) {
    view.append(h('section', { class: 'card' },
      h('h3', null, 'Your emails'),
      h('div', { class: 'tiles ins-tiles' },
        tile('mail', String(r.email.sent), 'Sent'),
        tile('reply', String(r.email.replied), 'Replies', r.email.replyRate !== null ? pct(r.email.replyRate) + ' reply rate' : ''),
        tile('users', String(r.email.interviews), 'Asked to talk'),
        tile('alert', String(r.email.bounced), 'Bounced'),
      ),
      h('p', { class: 'muted small' },
        r.email.medianHours !== null ? (r.email.replied === 1 ? 'Your reply came within ' : 'Half your replies came within ') + span(r.email.medianHours) + '. ' : '',
        r.email.replied ? r.email.afterFollowUp + ' of ' + r.email.replied + (r.email.replied === 1 ? ' reply' : ' replies') + ' came after a follow-up.' : 'Replies show here as they come in.',
      ),
    ));
  }
  const active = r.weeks.some((w) => w.applied || w.emails);
  view.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h3', null, 'The last eight weeks'), active ? legend() : null),
    active ? weekChart(r.weeks) : h('p', { class: 'muted small' }, 'Applications and emails per week show here once you start. Mark jobs applied on your tracker, or apply with the helper.'),
  ));
  const findings = r.findings;
  view.append(h('section', { class: 'card ins-findings' },
    h('h3', null, 'What works for you'),
    findings.length
      ? h('div', { class: 'ins-list' }, ...findings.map(findingRow))
      : h('div', { class: 'ox-empty' }, icon('chart'), h('p', { class: 'muted' }, 'Comparisons appear once each side has at least ' + r.minEach + ' applications, so they mean something. Keep your tracker up to date: move jobs to Interview, Offer or Closed as you hear back.'), h('button', { class: 'btn small', onclick: () => nav('tracker') }, icon('board', 'ico ico-xs'), 'Open my tracker')),
  ));
}

function span(hours: number): string {
  if (hours < 36) {
    const h = Math.max(1, Math.round(hours));
    return h + (h === 1 ? ' hour' : ' hours');
  }
  const d = Math.round(hours / 24);
  return d + (d === 1 ? ' day' : ' days');
}

function funnelBar(f: { tracked: number; applied: number; interview: number; offer: number }): HTMLElement {
  const max = Math.max(1, f.tracked);
  const rows: [string, number][] = [['Tracked', f.tracked], ['Applied', f.applied], ['Interview', f.interview], ['Offer', f.offer]];
  return h('div', { class: 'ins-funnel', role: 'img', 'aria-label': rows.map(([l, n]) => l + ' ' + n).join(', ') },
    ...rows.map(([label, n]) => h('div', { class: 'ins-frow' },
      h('span', { class: 'small' }, label),
      h('span', { class: 'ins-ftrack' }, h('span', { class: 'ins-fill', style: { width: Math.max(n ? 2 : 0, (n / max) * 100) + '%' } })),
      h('b', { class: 'small' }, String(n)),
    )),
  );
}

function legend(): HTMLElement {
  return h('span', { class: 'ins-legend small' }, h('span', { class: 'ins-key a' }), 'Applications', h('span', { class: 'ins-key b' }), 'Emails');
}

/** Two series side by side per week, with the value on hover and in the label for screen readers. */
function weekChart(weeks: { start: number; applied: number; emails: number }[]): HTMLElement {
  // A drawing close to the screen's width keeps the labels a readable size, with the newest week in view.
  const narrow = window.innerWidth < 600;
  const W = narrow ? 340 : 760;
  const H = 190;
  const pad = { l: 28, r: 8, t: 10, b: 26 };
  const max = Math.max(4, ...weeks.map((w) => Math.max(w.applied, w.emails)));
  const step = (W - pad.l - pad.r) / weeks.length;
  const bw = Math.min(16, step / 3);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('class', 'ins-chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Applications and emails per week: ' + weeks.map((w) => new Date(w.start).toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + w.applied + ' and ' + w.emails).join('; '));
  const el = (tag: string, attrs: Record<string, string | number>, text?: string) => {
    const e = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text !== undefined) e.textContent = text;
    svg.appendChild(e);
    return e;
  };
  for (const v of [0, Math.round(max / 2), max]) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'ins-grid' });
    el('text', { x: pad.l - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'ins-axis' }, String(v));
  }
  weeks.forEach((w, i) => {
    const cx = pad.l + step * i + step / 2;
    const bar = (v: number, x: number, cls: string, what: string) => {
      const top = y(v);
      const r = el('rect', { x, y: v ? top : y(0) - 1, width: bw, height: v ? y(0) - top : 1, rx: 3, class: cls });
      const t = document.createElementNS(ns, 'title');
      t.textContent = what + ': ' + v;
      r.appendChild(t);
    };
    bar(w.applied, cx - bw - 1, 'ins-a', 'Applications');
    bar(w.emails, cx + 1, 'ins-b', 'Emails');
    if (!narrow || i % 2 === 1) el('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'ins-axis' }, new Date(w.start).toLocaleDateString([], { day: 'numeric', month: 'short' }));
  });
  const wrap = h('div', { class: 'ins-chart-wrap' });
  wrap.appendChild(svg);
  return wrap;
}

function findingRow(f: Finding): HTMLElement {
  const side = (s: Finding['a'], cls: string) => h('div', { class: 'ins-side' },
    h('span', { class: 'small' }, s.label),
    h('span', { class: 'ins-ftrack' }, h('span', { class: 'ins-fill ' + cls, style: { width: Math.max(2, s.rate * 100) + '%' } })),
    h('b', { class: 'small' }, Math.round(s.rate * 100) + '%'),
    h('span', { class: 'muted small' }, s.hits + ' of ' + s.n),
  );
  return h('article', { class: 'ins-finding' },
    h('b', null, f.title),
    side(f.a, 'a'),
    side(f.b, 'b'),
    h('p', { class: 'small' }, f.text),
  );
}
