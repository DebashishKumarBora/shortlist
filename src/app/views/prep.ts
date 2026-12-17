// Interview prep: for a job you are interviewing for, the questions it is likely to bring, your stories to answer
// them, questions to ask back, spoken practice with feedback, the interview in your calendar, and a thank-you email
// that goes out by itself afterwards.
import { h, icon, clear, toast, sheet, ring } from '../ui.ts';
import { S, nav, rerender, trackedOf } from '../main.ts';
import { store, raw, registerKeys, type SavedJob } from '../store.ts';
import { rowById, detailOf } from '../data.ts';
import { skillName, findSkills } from '../../core/kb.ts';
import { titleInfo } from '../../core/extract.ts';
import { studioStore } from '../studio-store.ts';
import { questionsFor, questionsToAsk, suggestStories, storiesFor, themesOf, storyText, GROUP_LABEL, THEME_LABEL, type PrepJob, type Question, type QGroup, type Story } from '../../prep/questions.ts';
import { feedback, type Feedback } from '../../prep/feedback.ts';
import { thankYou } from '../../outreach/compose.ts';
import { outreach } from '../outreach-store.ts';
import { approve, makeMail, mailerReady, jobRef } from '../mailer.ts';
import { companyMark } from './cards.ts';
import { normEmail, validEmail } from '../../outreach/contacts.ts';

registerKeys('stories', 'practice');

interface Try {
  at: number;
  score: number;
  secs: number;
}

const stories = (): Story[] => raw.get<Story[]>('stories', []);
const saveStories = (list: Story[]) => raw.set('stories', list.slice(0, 60));
const practice = (): Record<string, Try[]> => raw.get<Record<string, Try[]>>('practice', {});

function savePractice(id: string, t: Try): void {
  const all = practice();
  all[id] = [...(all[id] || []), t].slice(-5);
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete all[k];
  raw.set('practice', all);
}

/** The jobs worth preparing for, interviews first. */
function candidates(): SavedJob[] {
  const order: Record<string, number> = { interview: 0, offer: 1, applied: 2, saved: 3 };
  return S.saved.filter((t) => t.stage !== 'closed').sort((a, b) => (order[a.stage || 'saved'] ?? 4) - (order[b.stage || 'saved'] ?? 4) || (b.moved || b.at) - (a.moved || a.at));
}

export function renderPrep(view: HTMLElement): void {
  const list = candidates();
  const asked = S.params.get('job') || '';
  const t = (asked && (trackedOf(asked) || list.find((x) => x.id === asked))) || list[0];
  const row = asked && !t ? rowById(asked) : null;
  view.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', null, 'Interview prep'),
        h('p', { class: 'muted' }, 'The questions this job is likely to bring, your stories to answer them, and spoken practice with feedback.'),
      ),
    ),
  );
  if (!t && !row) {
    view.append(h('section', { class: 'card track-empty' },
      h('div', { class: 'cta-icon' }, icon('prep')),
      h('div', null, h('h2', null, 'No interview to prepare for yet'), h('p', { class: 'muted' }, 'Move a job to Interview on your tracker, or open prep from any job you saved. You can practise answers for any job.')),
      h('button', { class: 'btn primary', onclick: () => nav('tracker') }, icon('board'), 'Open my tracker'),
    ));
    return;
  }
  const job: SavedJob = t || { id: row!.id, title: row!.title, company: row!.company, loc: row!.loc, at: Math.floor(Date.now() / 1000), stage: 'saved' };
  if (list.length > 1 || (!t && row)) {
    const sel = h('select', { class: 'select prep-pick', 'aria-label': 'Job to prepare for', onchange: (e: Event) => nav('prep?job=' + encodeURIComponent((e.target as HTMLSelectElement).value)) },
      ...(t ? [] : [h('option', { value: job.id, selected: true }, job.title + ', ' + job.company)]),
      ...list.slice(0, 40).map((x) => h('option', { value: x.id, selected: x.id === job.id }, (x.stage === 'interview' ? 'Interview: ' : '') + x.title + (x.company ? ', ' + x.company : ''))),
    );
    view.append(h('label', { class: 'field prep-pick-row' }, h('span', null, 'Preparing for'), sel));
  }
  const body = h('div', { class: 'prep-grid' });
  view.append(body);
  body.append(h('p', { class: 'muted loading' }, 'Reading the job'));
  build(job).then((pj) => {
    clear(body);
    const mine = studioStore.facts()?.skills || S.cv?.summary.skills.map((id) => skillName(id)) || [];
    const qs = questionsFor(pj, mine);
    body.append(
      h('div', { class: 'prep-main' }, headCard(job), questionsCard(qs, pj, view), storiesCard(view)),
      h('div', { class: 'prep-side' }, interviewCard(job, view), askCard(pj)),
    );
  });
}

async function build(t: SavedJob): Promise<PrepJob> {
  const r = rowById(t.id);
  const d = await detailOf(t.id).catch(() => null);
  const v = studioStore.variantFor(t.id) || studioStore.variants().find((x) => x.id === t.id);
  const text = [d?.r || '', d?.d || v?.job.text || ''].join('\n');
  // A job from elsewhere (pasted in the CV studio) is read the same way the index reads one.
  const ids = r ? Array.from(new Set([...r.req, ...r.skills])) : Array.from(new Set(findSkills(text).map((x) => x.skill))).slice(0, 20);
  const info = r ? null : titleInfo(t.title || v?.job.title || '');
  return {
    title: t.title || r?.title || '',
    company: t.company || r?.company || '',
    family: r?.family || info?.family,
    seniority: r?.seniority || info?.seniority,
    skills: ids.map((id) => skillName(id).toLowerCase()).filter(Boolean),
    text,
  };
}

function headCard(t: SavedJob): HTMLElement {
  const when = t.interviewAt ? new Date(t.interviewAt).toLocaleString([], { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  const days = t.interviewAt ? Math.ceil((t.interviewAt - Date.now()) / 86400000) : null;
  return h('section', { class: 'card prep-head' },
    companyMark(t.company || t.title, 48),
    h('div', { class: 'grow' },
      h('h2', null, t.title),
      h('p', { class: 'muted' }, [t.company, t.loc].filter(Boolean).join(', ')),
      when ? h('p', { class: 'small prep-when' }, icon('calendar', 'ico ico-xs'), ' ' + when + (days !== null && days >= 0 ? (days === 0 ? ', today' : days === 1 ? ', tomorrow' : ', in ' + days + ' days') : '')) : null,
    ),
    h('button', { class: 'btn small ghost', onclick: () => {
      const r = rowById(t.id);
      if (r) nav('jobs?job=' + encodeURIComponent(t.id));
      else nav('tracker');
    } }, icon('jobs', 'ico ico-xs'), 'The job'),
  );
}

// ---------- questions ----------

function lastTry(id: string): Try | undefined {
  const list = practice()[id];
  return list?.[list.length - 1];
}

function questionsCard(qs: Question[], pj: PrepJob, view: HTMLElement): HTMLElement {
  const groups: QGroup[] = ['about', 'skills', 'work', 'field', 'closing'];
  const mine = stories();
  const done = qs.filter((q) => lastTry(q.id)).length;
  return h('section', { class: 'card prep-qs' },
    h('div', { class: 'card-head' }, h('h3', null, 'Likely questions'), h('span', { class: 'muted small' }, done ? done + ' of ' + qs.length + ' practised' : qs.length + ' questions')),
    ...groups.filter((g) => qs.some((q) => q.group === g)).map((g) => h('div', { class: 'prep-group' },
      h('h4', null, GROUP_LABEL[g]),
      ...qs.filter((q) => q.group === g).map((q) => {
        const last = lastTry(q.id);
        const fit = q.theme ? storiesFor(q.theme, mine) : [];
        return h('div', { class: 'prep-q' },
          h('div', { class: 'grow' },
            h('p', null, q.text),
            q.theme ? h('p', { class: 'muted small' }, THEME_LABEL[q.theme] || q.theme, fit.length ? h('span', null, '. Your story: ', h('b', null, fit[0].title)) : '. No story for this yet: add one below.') : null,
          ),
          last ? h('span', { class: 'prep-last' }, ring(last.score, 30, 'Last score')) : null,
          h('button', { class: 'btn small', onclick: () => practiceSheet(q, pj, view) }, icon('prep', 'ico ico-xs'), last ? 'Again' : 'Practise'),
        );
      }),
    )),
  );
}

// ---------- practice ----------

type Rec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function recognizer(): (new () => Rec) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function practiceSheet(q: Question, pj: PrepJob, view: HTMLElement): void {
  let cleanup = () => {};
  // Closing stops the microphone, and the page behind shows the new score.
  const s = sheet('Practise', { wide: true, onClose: () => {
    cleanup();
    rerenderIfPrep(view);
  } });
  const SR = recognizer();
  const answer = h('textarea', { class: 'input area', rows: '8', 'aria-label': 'Your answer', placeholder: SR ? 'Press Speak and answer out loud. Your words appear here, and you can fix them before getting feedback.' : 'Type your answer, or use your keyboard\'s microphone to speak it.' }) as HTMLTextAreaElement;
  const timer = h('span', { class: 'prep-timer', 'aria-live': 'off' }, '0:00');
  const out = h('div', { class: 'prep-out', 'aria-live': 'polite' });
  let start = 0;
  let secs = 0;
  let tickId = 0;
  let rec: Rec | null = null;
  let on = false;
  let finals = '';
  const fmt = (x: number) => Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0');
  const speak = h('button', { class: 'btn primary', onclick: () => (on ? stop() : go()) }, icon('prep'), 'Speak') as HTMLButtonElement;
  const go = () => {
    if (!SR) return;
    finals = answer.value ? answer.value.trim() + ' ' : '';
    rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || 'en-US';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals += r[0].transcript.trim() + ' ';
        else interim += r[0].transcript;
      }
      answer.value = (finals + interim).trim();
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        toast('Microphone access was blocked. Allow it for this site, or type your answer.');
        stop();
      }
    };
    // Browsers stop listening after a pause; keep going until you press Stop.
    rec.onend = () => {
      if (on) {
        try {
          rec?.start();
        } catch {
          stop();
        }
      }
    };
    try {
      rec.start();
    } catch {
      toast('The microphone could not start. Type your answer instead.');
      return;
    }
    on = true;
    start = Date.now() - secs * 1000;
    tickId = window.setInterval(() => {
      secs = (Date.now() - start) / 1000;
      timer.textContent = fmt(secs);
    }, 250);
    speak.classList.add('on');
    speak.lastChild!.textContent = 'Stop';
  };
  const stop = () => {
    on = false;
    window.clearInterval(tickId);
    try {
      rec?.stop();
    } catch {
      /* already stopped */
    }
    speak.classList.remove('on');
    speak.lastChild!.textContent = 'Speak again';
    if (answer.value.trim()) show();
  };
  cleanup = () => {
    if (on) {
      on = false;
      window.clearInterval(tickId);
      try {
        rec?.stop();
      } catch {
        /* already stopped */
      }
    }
  };
  const show = () => {
    const f = feedback(answer.value, Math.round(secs), { skills: pj.skills.slice(0, 12), behavioral: q.group === 'work' });
    savePractice(q.id, { at: Date.now(), score: f.score, secs: Math.round(secs) });
    paintFeedback(out, f);
  };
  s.body.append(h('div', { class: 'prep-practice' },
    h('p', { class: 'prep-question' }, q.text),
    q.theme ? storyHint(q.theme) : null,
    h('div', { class: 'row-wrap' }, SR ? speak : null, SR ? timer : null, h('button', { class: 'btn', onclick: () => {
      if (on) stop();
      else if (answer.value.trim()) show();
      else toast('Answer first, out loud or typed');
    } }, icon('check'), 'Get feedback')),
    answer,
    out,
    h('p', { class: 'muted small' }, SR ? 'Your voice is turned into text by your browser. Shortlist keeps only your score, never the recording or the words.' : 'Spoken practice needs Chrome or Edge. Typing works everywhere.'),
  ));
  answer.focus();
}

function rerenderIfPrep(view: HTMLElement): void {
  if (S.route === 'prep' && view.isConnected) rerender();
}

function storyHint(theme: string): HTMLElement | null {
  const fit = storiesFor(theme, stories());
  if (!fit.length) return h('p', { class: 'muted small' }, 'Tell it in four parts: the situation, what you had to do, what you did, and what changed, with a number if you can.');
  const st = fit[0];
  return h('details', { class: 'prep-hint' },
    h('summary', null, 'Your story: ' + st.title),
    ...(['situation', 'task', 'action', 'result'] as const).filter((k) => st[k]).map((k) => h('p', { class: 'small' }, h('b', null, k[0].toUpperCase() + k.slice(1) + ': '), st[k])),
  );
}

function paintFeedback(out: HTMLElement, f: Feedback): void {
  out.replaceChildren(h('div', { class: 'prep-fb' },
    h('div', { class: 'prep-score' },
      ring(f.score, 56, 'Score'),
      h('div', null,
        h('b', null, f.score >= 80 ? 'Strong answer' : f.score >= 60 ? 'Good, with a few fixes' : 'Worth another go'),
        h('p', { class: 'muted small' }, f.words + ' words' + (f.secs ? ' in ' + Math.floor(f.secs / 60) + ':' + String(f.secs % 60).padStart(2, '0') : '') + (f.wpm ? ', ' + f.wpm + ' a minute' : '')),
      ),
    ),
    f.good.length ? h('ul', { class: 'prep-good' }, ...f.good.map((g) => h('li', null, icon('check', 'ico ico-xs'), g))) : null,
    f.tips.length ? h('ul', { class: 'prep-tips' }, ...f.tips.map((t) => h('li', null, icon('info', 'ico ico-xs'), t))) : null,
  ));
}

// ---------- stories ----------

function storiesCard(view: HTMLElement): HTMLElement {
  const mine = stories();
  const f = studioStore.facts();
  const ideas = f ? suggestStories(f, mine, 4) : [];
  return h('section', { class: 'card prep-stories' },
    h('div', { class: 'card-head' }, h('h3', null, 'Your stories'), h('button', { class: 'btn small', onclick: () => storySheet(null, view) }, icon('plus', 'ico ico-xs'), 'Add a story')),
    h('p', { class: 'muted small' }, 'Five or six true stories answer most "tell me about a time" questions. Each has a situation, your task, what you did, and the result.'),
    ...mine.map((st) => h('button', { class: 'prep-story', onclick: () => storySheet(st, view) },
      h('b', null, st.title),
      h('span', { class: 'row-wrap' }, ...themesOf(storyText(st) + ' ' + st.title).slice(0, 4).map((t) => h('span', { class: 'tag' }, THEME_LABEL[t] || t)), !st.situation || !st.result ? h('span', { class: 'tag warn' }, 'Unfinished') : null),
    )),
    ideas.length ? h('div', { class: 'prep-ideas' },
      h('h4', null, 'Ideas from your facts'),
      ...ideas.map((st) => h('button', { class: 'prep-story idea', onclick: () => storySheet(st, view, true) }, h('b', null, st.title), h('span', { class: 'muted small' }, 'Start from this result. You add what was going on.'))),
    ) : null,
  );
}

function storySheet(st: Story | null, view: HTMLElement, fromIdea = false): void {
  const s = sheet(st && !fromIdea ? 'Edit your story' : 'A new story', { wide: true });
  const title = h('input', { class: 'input', 'aria-label': 'A short name for it', maxlength: '90', value: st?.title || '', placeholder: 'For example: Cut report time at Acme' }) as HTMLInputElement;
  const area = (label: string, value: string, hint: string) => {
    const ta = h('textarea', { class: 'input area', rows: '3', 'aria-label': label, maxlength: '800', placeholder: hint }) as HTMLTextAreaElement;
    ta.value = value;
    return { ta, el: h('label', { class: 'field' }, h('span', null, label), ta) };
  };
  const sit = area('Situation', st?.situation || '', 'What was going on, in a sentence or two.');
  const task = area('Your task', st?.task || '', 'What you had to do, or the goal.');
  const act = area('What you did', st?.action || '', 'The steps you took yourself. Say "I".');
  const res = area('The result', st?.result || '', 'What changed, with a number if you can.');
  s.body.append(
    h('label', { class: 'field' }, h('span', null, 'Name'), title),
    sit.el, task.el, act.el, res.el,
    h('p', { class: 'muted small' }, 'Only you see your stories. They sync to your other devices when accounts are on.'),
    h('div', { class: 'row-between' },
      st && !fromIdea ? h('button', { class: 'btn ghost danger', onclick: () => { saveStories(stories().filter((x) => x.id !== st.id)); s.close(); rerenderIfPrep(view); } }, icon('trash'), 'Delete') : h('span'),
      h('button', { class: 'btn primary', onclick: () => {
        if (!title.value.trim() || !act.ta.value.trim()) {
          toast('Give it a name and say what you did');
          return;
        }
        const next: Story = { id: st && !fromIdea ? st.id : 's' + Date.now().toString(36), title: title.value.trim(), situation: sit.ta.value.trim(), task: task.ta.value.trim(), action: act.ta.value.trim(), result: res.ta.value.trim(), from: st?.from, updatedAt: Date.now() };
        saveStories([next, ...stories().filter((x) => x.id !== next.id)]);
        s.close();
        toast('Story saved');
        rerenderIfPrep(view);
      } }, icon('check'), 'Save story'),
    ),
  );
  (fromIdea ? sit.ta : title).focus();
}

// ---------- the interview itself ----------

function localInput(ms?: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function icsStamp(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** A calendar file for the interview, with a reminder the evening before. */
export function icsFor(t: { id: string; title: string; company: string; interviewAt: number; interviewWith?: string }, link: string): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Shortlist//Interview//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + t.id.replace(/[^A-Za-z0-9-]/g, '') + '-' + t.interviewAt + '@shortlist',
    'DTSTAMP:' + icsStamp(Date.now()),
    'DTSTART:' + icsStamp(t.interviewAt),
    'DTEND:' + icsStamp(t.interviewAt + 3600000),
    'SUMMARY:' + icsEscape('Interview: ' + t.title + (t.company ? ' at ' + t.company : '')),
    'DESCRIPTION:' + icsEscape((t.interviewWith ? 'With ' + t.interviewWith + '. ' : '') + 'Prepare in Shortlist: ' + link),
    'BEGIN:VALARM', 'TRIGGER:-PT12H', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape('Interview tomorrow: ' + t.title), 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

function download(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = h('a', { href: url, download: name }) as HTMLAnchorElement;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function interviewCard(t: SavedJob, view: HTMLElement): HTMLElement {
  const tracked = !!trackedOf(t.id);
  const at = h('input', { class: 'input', type: 'datetime-local', 'aria-label': 'Interview date and time', value: localInput(t.interviewAt) }) as HTMLInputElement;
  const who = h('input', { class: 'input', 'aria-label': 'Who you meet', maxlength: '80', value: t.interviewWith || '', placeholder: 'Their name' }) as HTMLInputElement;
  const email = h('input', { class: 'input', type: 'email', 'aria-label': 'Their email', maxlength: '120', value: t.interviewEmail || '', placeholder: 'For the thank-you note (optional)' }) as HTMLInputElement;
  const topic = h('input', { class: 'input', 'aria-label': 'Something you talked about', maxlength: '140', value: t.interviewTopic || '', placeholder: 'After it: one thing you talked about' }) as HTMLInputElement;
  const thanks = outreach.mailsFor(t.id).find((m) => m.kind === 'thanks' && m.status !== 'cancelled');
  const save = () => {
    const tt = trackedOf(t.id);
    if (!tt) return null;
    const ms = at.value ? new Date(at.value).getTime() : 0;
    tt.interviewAt = ms || undefined;
    tt.interviewWith = who.value.trim() || undefined;
    tt.interviewEmail = normEmail(email.value) || undefined;
    tt.interviewTopic = topic.value.trim() || undefined;
    store.setSaved(S.saved);
    return tt;
  };
  return h('section', { class: 'card prep-interview' },
    h('h3', null, 'The interview'),
    !tracked ? h('p', { class: 'muted small' }, 'Save this job to your tracker to keep its interview details.') : null,
    h('label', { class: 'field' }, h('span', null, 'When'), at),
    h('label', { class: 'field' }, h('span', null, 'With'), who),
    h('label', { class: 'field' }, h('span', null, 'Their email'), email),
    h('label', { class: 'field' }, h('span', null, 'Talked about'), topic),
    h('div', { class: 'row-wrap' },
      h('button', { class: 'btn primary', disabled: !tracked, onclick: () => {
        if (save()) toast('Saved');
        rerenderIfPrep(view);
      } }, icon('check'), 'Save'),
      h('button', { class: 'btn', onclick: () => {
        const tt = save() || t;
        const ms = at.value ? new Date(at.value).getTime() : 0;
        if (!ms) {
          toast('Add the date and time first');
          at.focus();
          return;
        }
        const link = location.href.replace(/#.*$/, '') + '#/prep?job=' + encodeURIComponent(t.id);
        download(icsFor({ id: t.id, title: tt.title, company: tt.company, interviewAt: ms, interviewWith: who.value.trim() }, link), 'Interview-' + (tt.company || 'job').replace(/[^A-Za-z0-9]+/g, '-') + '.ics');
      } }, icon('calendar'), 'Add to my calendar'),
    ),
    h('div', { class: 'prep-thanks' },
      h('h4', null, 'Thank-you email'),
      thanks
        ? h('p', { class: 'small' }, icon('check', 'ico ico-xs'), ' ' + (thanks.status === 'sent' || thanks.status === 'replied' ? 'Sent to ' + thanks.to + '.' : 'Scheduled for after the interview, to ' + thanks.to + '. Cancel it in Outreach.'))
        : h('p', { class: 'muted small' }, 'A short thank-you, sent a few hours after the interview in their working hours. It mentions what you talked about.'),
      thanks ? null : h('button', { class: 'btn small', disabled: !tracked, onclick: async () => {
        const tt = save();
        const f = studioStore.facts();
        if (!tt?.interviewAt || !tt.interviewEmail || !validEmail(tt.interviewEmail)) {
          toast('Add when it is and their email first');
          return;
        }
        if (!f) {
          toast('Set up your facts in the CV studio first');
          return;
        }
        const d = thankYou(f, { title: tt.title, company: tt.company }, { name: tt.interviewWith }, tt.interviewTopic || '');
        const m = makeMail({ job: jobRef(tt.id, { title: tt.title, company: tt.company }), to: { email: tt.interviewEmail, name: tt.interviewWith, role: 'hiring', src: 'you' }, kind: 'thanks', subject: d.subject, body: d.body, follow: [], attach: false });
        m.sendAfter = Math.max(Date.now(), tt.interviewAt + 3 * 3600000);
        try {
          await approve(m);
          toast(mailerReady() ? 'Scheduled for after your interview' : 'Saved. It goes to your mailer from a connected device.');
        } catch (e) {
          toast((e as Error).message);
        }
        rerenderIfPrep(view);
      } }, icon('mail', 'ico ico-xs'), 'Schedule the thank-you'),
    ),
  );
}

function askCard(pj: PrepJob): HTMLElement {
  const qs = questionsToAsk(pj, 6);
  return h('section', { class: 'card prep-ask' },
    h('div', { class: 'card-head' }, h('h3', null, 'Questions to ask them'), h('button', { class: 'btn small ghost', onclick: async () => {
      try {
        await navigator.clipboard.writeText(qs.map((q) => '- ' + q).join('\n'));
        toast('Questions copied');
      } catch {
        toast('Copy did not work here');
      }
    } }, icon('copy', 'ico ico-xs'), 'Copy')),
    h('ul', { class: 'prep-asklist' }, ...qs.map((q) => h('li', null, q))),
    h('p', { class: 'muted small' }, 'Pick two or three. Asking about success in the role and next steps always lands well.'),
  );
}
