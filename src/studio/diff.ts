// The visible diff: exactly what the studio changed from your own CV, and why.
import type { Facts } from './facts.ts';
import type { Tailored } from './tailor.ts';

export interface Op {
  t: 'eq' | 'add' | 'del';
  s: string;
}

/** Word-level difference between your wording and the tailored wording. */
export function wordDiff(a: string, b: string): Op[] {
  const A = a.split(/(\s+)/).filter((x) => x !== '');
  const B = b.split(/(\s+)/).filter((x) => x !== '');
  const n = A.length;
  const m = B.length;
  if (n * m > 250000) return [{ t: 'del', s: a }, { t: 'add', s: b }];
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops: Op[] = [];
  const push = (t: Op['t'], s: string) => {
    const last = ops[ops.length - 1];
    if (last && last.t === t) last.s += s;
    else ops.push({ t, s });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      push('eq', A[i]);
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) push('del', A[i++]);
    else push('add', B[j++]);
  }
  while (i < n) push('del', A[i++]);
  while (j < m) push('add', B[j++]);
  return phrases(ops);
}

/** Joins a change split by a shared space ("Google" + " " + "Ads") into one removed and one added phrase. */
function phrases(ops: Op[]): Op[] {
  const out: Op[] = [];
  let k = 0;
  while (k < ops.length) {
    if (ops[k].t === 'eq') {
      out.push({ ...ops[k] });
      k++;
      continue;
    }
    let del = '';
    let add = '';
    while (k < ops.length) {
      const o = ops[k];
      if (o.t === 'del') del += o.s;
      else if (o.t === 'add') add += o.s;
      else if (/^\s+$/.test(o.s) && ops[k + 1] && ops[k + 1].t !== 'eq') {
        del += o.s;
        add += o.s;
      } else break;
      k++;
    }
    if (del) out.push({ t: 'del', s: del });
    if (add) out.push({ t: 'add', s: add });
  }
  return out;
}

export interface Change {
  kind: 'headline' | 'summary' | 'skills' | 'reworded' | 'moved' | 'dropped' | 'added' | 'order';
  /** The role or section it belongs to. */
  where: string;
  label: string;
  ops?: Op[];
  id?: string;
  why?: string[];
}

/** Everything that differs from your CV, in reading order. */
export function changesOf(t: Tailored, f: Facts): Change[] {
  const out: Change[] = [];
  const mineHead = f.headline || f.roles[0]?.title || '';
  if (t.headline.text && t.headline.text !== mineHead) {
    out.push({ kind: 'headline', where: 'Headline', label: t.headline.options.find((o) => o.mode === t.headline.mode)?.note || 'Headline for this job', ops: wordDiff(mineHead, t.headline.text) });
  }
  if (t.summary.text !== (f.summary || '').trim()) {
    out.push({ kind: 'summary', where: 'Summary', label: t.summary.mode === 'new' ? 'A summary written for this job from your facts' : 'Your summary, with the skills this job asks for', ops: wordDiff((f.summary || '').trim(), t.summary.text) });
  }
  const shown = t.skills.groups.flatMap((g) => g.items);
  const firstFive = shown.slice(0, 5);
  const theirs = f.skills.slice(0, 5);
  if (t.skills.matched.length && firstFive.join('|') !== theirs.join('|')) {
    out.push({ kind: 'skills', where: 'Skills', label: 'Skills the job asks for come first: ' + t.skills.matched.slice(0, 6).join(', ') });
  }
  const hidden = f.skills.filter((s) => !shown.some((x) => x.toLowerCase() === s.toLowerCase()));
  if (hidden.length) out.push({ kind: 'skills', where: 'Skills', label: 'Not shown for this job: ' + hidden.slice(0, 8).join(', ') + (hidden.length > 8 ? ' and ' + (hidden.length - 8) + ' more' : '') });
  for (const r of t.roles) {
    const where = [r.title, r.company].filter(Boolean).join(', ');
    r.bullets.forEach((b, i) => {
      if (b.mine) out.push({ kind: 'added', where, label: 'Added by you in My facts', id: b.id, ops: [{ t: 'add', s: b.text }] });
      if (b.was) out.push({ kind: 'reworded', where, label: b.why.find((w) => /verb|tense|word|edit/i.test(w)) || 'Reworded', ops: wordDiff(b.was, b.text), id: b.id });
      if (b.pos !== i) out.push({ kind: 'moved', where, label: 'Moved from point ' + (b.pos + 1) + ' to point ' + (i + 1), id: b.id, why: b.why, ops: [{ t: 'eq', s: b.text }] });
    });
    for (const d of r.dropped) out.push({ kind: 'dropped', where, label: d.why[0] || 'Left out for this job', id: d.id, ops: [{ t: 'del', s: d.was || d.text }] });
  }
  return out;
}

/** Counts for the summary line: "4 reordered, 2 reworded, 1 left out". */
export function changeCounts(cs: Change[]): Record<Change['kind'], number> {
  const out: Record<Change['kind'], number> = { headline: 0, summary: 0, skills: 0, reworded: 0, moved: 0, dropped: 0, added: 0, order: 0 };
  for (const c of cs) out[c.kind]++;
  return out;
}
