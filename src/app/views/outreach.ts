// Outreach: emails to recruiters and hiring managers from your own Gmail. Set up the mailer once, then see what is
// going out, what went, who replied, and choose how it all works: limits, follow-ups, Autopilot, the morning email.
import { h, icon, clear, toast, chip, sheet, timeAgo } from '../ui.ts';
import { S, nav, rerender, track, stageOf } from '../main.ts';
import { outreach, isOpen, DEFAULT_PREFS, type Mail, type OutreachPrefs } from '../outreach-store.ts';
import {
  mailerReady, mailerSetUp, connectMailer, disconnectHere, removeMailer, inviteCode, devices, forgetDevice, refreshStatus, pushSettings,
  pushBrief, setPaused, sendTest, checkNow, runOutreach, cancelMail, addDnc, removeDnc, onOutreach, setAutopilot, autopilotLog, jobRef,
  myTz, MailerError,
} from '../mailer.ts';
import { openCompose } from './compose.ts';
import { companyMark } from './cards.ts';
import { REPLY_LABEL } from '../../outreach/replies.ts';
import { shortWhen } from '../../outreach/schedule.ts';
import { KIND_LABEL } from '../../outreach/compose.ts';
import { normEntry } from '../../outreach/dnc.ts';

type Tab = 'going' | 'sent' | 'replies' | 'issues';
const TABS: { id: Tab; label: string }[] = [
  { id: 'going', label: 'Going out' },
  { id: 'sent', label: 'Sent' },
  { id: 'replies', label: 'Replies' },
  { id: 'issues', label: 'Needs a look' },
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

let unsub: (() => void) | null = null;

function inTab(m: Mail, t: Tab): boolean {
  if (t === 'going') return m.status === 'pending' || m.status === 'scheduled';
  if (t === 'sent') return m.status === 'sent';
  if (t === 'replies') return m.status === 'replied' || (!!m.reply && m.reply.kind !== 'auto');
  return m.status === 'bounced' || m.status === 'failed' || (m.status === 'cancelled' && !!m.error && m.error !== 'On your do-not-contact list');
}

export function outreachCounts(): { going: number; replies: number; issues: number } {
  const all = outreach.mails();
  return {
    going: all.filter((m) => inTab(m, 'going')).length,
    replies: all.filter((m) => inTab(m, 'replies') && m.reply && Date.now() - m.reply.at < 7 * 86400000).length,
    issues: all.filter((m) => inTab(m, 'issues') && Date.now() - m.updatedAt < 7 * 86400000).length,
  };
}

export function renderOutreach(view: HTMLElement): void {
  unsub?.();
  unsub = onOutreach(() => {
    // Repaint with news from the mailer, but never under someone typing.
    const a = document.activeElement as HTMLElement | null;
    const typing = !!a && view.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    if (S.route === 'outreach' && view.isConnected && !document.querySelector('.sheet-wrap') && !typing) paint(view);
  });
  paint(view);
  if (mailerReady()) runOutreach({ quiet: true });
}

function paint(view: HTMLElement): void {
  clear(view);
  const conf = outreach.conf();
  view.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', null, 'Outreach'),
        h('p', { class: 'muted' }, 'Emails to recruiters and hiring managers from your own Gmail, in their working hours, with polite follow-ups that stop when they reply.'),
      ),
      mailerReady() ? h('button', { class: 'btn', onclick: async (e: Event) => {
        const b = e.currentTarget as HTMLButtonElement;
        b.disabled = true;
        try {
          await checkNow();
          toast('Up to date');
        } catch (err) {
          toast((err as Error).message);
        }
        b.disabled = false;
        if (view.isConnected) paint(view);
      } }, icon('repeat'), 'Check now') : null,
    ),
  );
  if (!conf) {
    view.append(setupCard());
    view.append(howItWorks());
    return;
  }
  if (!mailerReady()) view.append(connectHereCard());
  view.append(statusRow());
  const notice = conf.notice || (conf.status?.paused ? 'Sending is paused. Nothing goes out until you resume it.' : '');
  if (notice && mailerReady()) {
    view.append(h('div', { class: 'notice warn' }, icon('pause'), h('div', { class: 'grow' }, h('p', null, notice)), h('button', { class: 'btn small', onclick: async () => {
      await setPaused(false).catch((e) => toast((e as Error).message));
      paint(view);
    } }, icon('play', 'ico ico-xs'), 'Resume')));
  }
  if (conf.status && !conf.status.triggers && mailerReady()) {
    view.append(h('div', { class: 'notice warn' }, icon('alert'), h('div', null, h('p', null, 'Your mailer\'s timer is off, so nothing goes out on its own. Save your settings below to turn it back on.'))));
  }
  view.append(mailList(view));
  view.append(h('div', { class: 'ox-grid' }, settingsCard(view), h('div', { class: 'ox-side' }, autopilotCard(view), dncCard(view), devicesCard(view))));
}

// ---------- setting up ----------

async function copyFile(name: string, btn: HTMLButtonElement): Promise<void> {
  try {
    const r = await fetch('mailer/' + name + '.txt', { cache: 'no-cache' });
    if (!r.ok) throw new Error('missing');
    const text = await r.text();
    await navigator.clipboard.writeText(text);
    btn.classList.add('on');
    btn.lastChild!.textContent = 'Copied ' + name;
    toast(name + ' copied. Paste it in the script editor.');
  } catch {
    toast('Could not copy ' + name + '. Open it from the link beside the button instead.');
  }
}

function fileBtn(name: string): HTMLElement {
  const b = h('button', { class: 'btn small', onclick: () => copyFile(name, b as HTMLButtonElement) }, icon('copy', 'ico ico-xs'), 'Copy ' + name);
  return h('span', { class: 'ox-file' }, b, h('a', { class: 'link small', href: 'mailer/' + name + '.txt', target: '_blank', rel: 'noopener' }, 'view'));
}

function setupCard(): HTMLElement {
  const url = h('input', { class: 'input', type: 'url', placeholder: 'https://script.google.com/macros/s/.../exec', 'aria-label': 'Web app URL', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const err = h('p', { class: 'form-error', role: 'alert' });
  const go = h('button', { class: 'btn primary', onclick: async () => {
    err.textContent = '';
    go.setAttribute('disabled', '');
    go.lastChild!.textContent = 'Connecting';
    try {
      const st = await connectMailer(url.value);
      toast('Connected. Emails now go from ' + st.account + '.');
      rerender();
    } catch (e) {
      err.textContent = (e as Error).message;
      go.removeAttribute('disabled');
      go.lastChild!.textContent = 'Connect';
    }
  } }, icon('key'), 'Connect');
  const step = (n: number, title: string, ...body: (HTMLElement | string | null)[]) => h('li', { class: 'ox-step' }, h('span', { class: 'step-n' }, String(n)), h('div', null, h('b', null, title), ...body));
  return h('section', { class: 'card ox-setup' },
    h('div', { class: 'ox-setup-head' },
      h('span', { class: 'apply-strip-ico' }, icon('outreach')),
      h('div', null,
        h('h2', null, 'Send from your own Gmail'),
        h('p', { class: 'muted' }, 'A small script runs in your Google account and sends the emails you approve. Shortlist\'s server never sees your Gmail. Setting it up takes about five minutes, once.'),
      ),
    ),
    h('ol', { class: 'ox-steps' },
      step(1, 'Open Apps Script and start a new project.', h('p', { class: 'muted small' }, 'Use the Google account you want to send from.'), h('a', { class: 'btn small', href: 'https://script.google.com/home/projects/create', target: '_blank', rel: 'noopener' }, icon('link', 'ico ico-xs'), 'New Apps Script project')),
      step(2, 'Replace everything in Code.gs with Shortlist\'s.', fileBtn('Code.gs')),
      step(3, 'Add a second script file named Engine and paste the engine into it.', h('p', { class: 'muted small' }, 'Press + beside Files, choose Script, type Engine.'), fileBtn('Engine.gs')),
      step(4, 'Show the manifest and replace it.', h('p', { class: 'muted small' }, 'Project Settings (the gear), tick "Show appsscript.json manifest file in editor". Open appsscript.json and replace it.'), fileBtn('appsscript.json')),
      step(5, 'Deploy it as a web app.', h('p', { class: 'muted small' }, 'Deploy, New deployment, type Web app. Execute as: Me. Who has access: Anyone. Then Authorize access. Google says the app is not verified because it is your own script: choose Advanced, then Go to the project, then Allow.')),
      step(6, 'Paste the Web app URL here.', h('div', { class: 'ox-connect' }, url, go), err),
    ),
    h('p', { class: 'muted small' }, icon('lock', 'ico ico-xs'), ' Only devices you connect can use it. Each one holds its own key, which never leaves that device. Remove the script any time from script.google.com.'),
  );
}

function howItWorks(): HTMLElement {
  const item = (ico: string, title: string, text: string) => h('div', { class: 'ox-how' }, h('span', { class: 'apply-strip-ico' }, icon(ico)), h('div', null, h('b', null, title), h('span', { class: 'muted small' }, text)));
  return h('section', { class: 'card' },
    h('h3', null, 'What it does'),
    h('div', { class: 'ox-hows' },
      item('clock', 'In their working hours', 'Each email waits for 9 to 5 on a working day where the job is, one every few minutes, within a daily limit you set.'),
      item('repeat', 'Follow-ups that know when to stop', 'Up to two short follow-ups in the same thread. A reply, a bounce or "please remove me" stops them.'),
      item('reply', 'Replies sorted for you', 'Interview requests move the job to Interview on your tracker. Out-of-office replies are ignored.'),
      item('mail', 'A morning email', 'New strong matches, replies, follow-ups going out today and this week\'s interviews, if you want it.'),
    ),
  );
}

function connectHereCard(): HTMLElement {
  const code = h('input', { class: 'input ox-code', placeholder: 'ABCD-EFGH', 'aria-label': 'Code from a connected device', maxlength: '9', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const err = h('p', { class: 'form-error', role: 'alert' });
  const go = h('button', { class: 'btn primary', onclick: async () => {
    err.textContent = '';
    go.setAttribute('disabled', '');
    try {
      await connectMailer(outreach.conf()!.url, code.value);
      toast('This device is connected');
      rerender();
    } catch (e) {
      err.textContent = (e as Error).message;
      go.removeAttribute('disabled');
    }
  } }, icon('key'), 'Connect this device');
  return h('section', { class: 'card ox-here' },
    h('h2', null, 'Connect this device'),
    h('p', { class: 'muted' }, 'Your mailer sends from ' + (outreach.conf()!.account || 'your Gmail') + '. To send from here too, open Outreach on a device that is already connected, choose "Connect another device", and type the code here.'),
    h('div', { class: 'ox-connect' }, code, go),
    err,
    h('p', { class: 'muted small' }, 'Until then you can still write and approve emails here. A connected device sends them when it is next open.'),
    h('button', { class: 'btn ghost small', onclick: () => {
      if (!confirmSheet('Set up a different mailer?', 'Your devices stop using the current one. Your emails and their history stay here.', 'Set up a new one', () => {
        removeMailer();
        rerender();
      })) return;
    } }, 'Set up a different mailer instead'),
  );
}

function confirmSheet(title: string, text: string, action: string, go: () => void): boolean {
  const s = sheet(title);
  s.body.append(h('p', null, text), h('div', { class: 'row-end' }, h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Keep it'), h('button', { class: 'btn danger', onclick: () => { s.close(); go(); } }, action)));
  return true;
}

// ---------- status and lists ----------

function statusRow(): HTMLElement {
  const st = outreach.conf()?.status;
  const all = outreach.mails();
  const sentTotal = all.filter((m) => m.sentAt).length;
  const replied = all.filter((m) => m.reply && m.reply.kind !== 'auto').length;
  const rate = sentTotal >= 5 ? Math.round((replied / sentTotal) * 100) + '%' : '';
  const tile = (ico: string, value: string, label: string) => h('div', { class: 'tile' }, icon(ico), h('b', null, value), h('span', null, label));
  return h('div', { class: 'tiles ox-tiles' },
    tile('send', st ? st.sentToday + ' of ' + st.cap : '0', 'Sent today'),
    tile('clock', String(all.filter((m) => inTab(m, 'going')).length), 'Going out'),
    tile('repeat', String(all.filter((m) => m.status === 'sent' && m.nextAt).length), 'Waiting on a reply'),
    tile('reply', String(replied) + (rate ? ' (' + rate + ')' : ''), (replied === 1 ? 'Reply' : 'Replies') + (rate ? ', reply rate' : '')),
  );
}

let tab: Tab = 'going';

function mailList(view: HTMLElement): HTMLElement {
  const all = outreach.mails();
  const counts = Object.fromEntries(TABS.map((t) => [t.id, all.filter((m) => inTab(m, t.id)).length])) as Record<Tab, number>;
  if (!counts[tab] && tab !== 'going') tab = 'going';
  const list = all.filter((m) => inTab(m, tab)).sort((a, b) => sortKey(b) - sortKey(a));
  const body = h('div', { class: 'ox-list' });
  if (!list.length) {
    body.append(h('div', { class: 'ox-empty' },
      icon(tab === 'going' ? 'send' : 'mail'),
      h('p', { class: 'muted' }, tab === 'going' ? 'Nothing going out. Open a job and choose "Write to them", or turn on Autopilot to write after each application.' : tab === 'sent' ? 'No emails waiting on a reply.' : tab === 'replies' ? 'No replies yet. Most come within three working days of the first follow-up.' : 'Nothing needs a look.'),
      tab === 'going' ? h('button', { class: 'btn small', onclick: () => nav('tracker') }, icon('board', 'ico ico-xs'), 'Pick from my tracker') : null,
    ));
  } else for (const m of list.slice(0, 60)) body.append(mailRow(m, view));
  return h('section', { class: 'card ox-mails' },
    h('div', { class: 'chip-row', role: 'tablist', 'aria-label': 'Emails' },
      ...TABS.map((t) => {
        const c = chip(t.label + (counts[t.id] ? ' ' + counts[t.id] : ''), tab === t.id, () => {
          tab = t.id;
          paint(view);
        });
        c.setAttribute('role', 'tab');
        c.setAttribute('aria-selected', tab === t.id ? 'true' : 'false');
        return c;
      }),
    ),
    body,
  );
}

function sortKey(m: Mail): number {
  if (m.status === 'scheduled' || m.status === 'pending') return -(m.plannedAt || m.sendAfter || m.createdAt);
  return m.reply?.at || m.sentAt || m.updatedAt;
}

function whenText(m: Mail): string {
  const tz = m.tz || myTz();
  if (m.status === 'pending') return m.sendAfter && m.sendAfter > Date.now() ? 'Waits until ' + shortWhen(m.sendAfter, myTz()) + ' so you can check it' : mailerReady() ? 'Handing it to your mailer' : 'Goes to your mailer when a connected device is open';
  if (m.status === 'scheduled') {
    const at = Math.max(m.plannedAt || 0, m.sendAfter || 0);
    const why = m.kind === 'thanks' ? ', after your interview' : m.auto && m.sendAfter && m.sendAfter > Date.now() ? ', after your check window' : '';
    return 'Goes out ' + (at ? shortWhen(at, tz) + ' their time' : 'soon') + why;
  }
  if (m.status === 'sent') {
    const steps = m.steps || 0;
    const base = 'Sent ' + timeAgo(Math.floor((m.sentAt || m.updatedAt) / 1000)) + (steps ? ', ' + steps + (steps === 1 ? ' follow-up' : ' follow-ups') + ' since' : '');
    return base + (m.nextAt ? '. Next follow-up ' + shortWhen(m.nextAt, tz) : '. No more follow-ups');
  }
  if (m.status === 'replied' || m.reply) return m.reply ? REPLY_LABEL[m.reply.kind] + ', ' + timeAgo(Math.floor(m.reply.at / 1000)) : 'Replied';
  if (m.status === 'bounced') return 'Bounced. The address does not exist.';
  if (m.status === 'failed') return 'Did not go out';
  return 'Cancelled';
}

function mailRow(m: Mail, view: HTMLElement): HTMLElement {
  const tone = m.status === 'replied' ? (m.reply?.kind === 'interview' ? 'good' : m.reply?.kind === 'negative' || m.reply?.kind === 'optout' ? 'bad' : '') : m.status === 'bounced' || m.status === 'failed' ? 'bad' : '';
  const actions: HTMLElement[] = [];
  if (m.status === 'pending' || m.status === 'scheduled') actions.push(h('button', { class: 'btn small', onclick: async () => {
    try {
      await cancelMail(m.id);
      toast('Cancelled. Nothing was sent.');
    } catch (e) {
      toast((e as Error).message);
    }
    paint(view);
  } }, icon('close', 'ico ico-xs'), 'Cancel'));
  if (m.status === 'sent' && m.nextAt) actions.push(h('button', { class: 'btn small ghost', onclick: async () => {
    try {
      await cancelMail(m.id);
      toast('Follow-ups stopped');
    } catch (e) {
      toast((e as Error).message);
    }
    paint(view);
  } }, icon('pause', 'ico ico-xs'), 'Stop follow-ups'));
  if (m.reply?.kind === 'interview') {
    const st = stageOf(m.jobId);
    if (st !== 'interview' && st !== 'offer') actions.push(h('button', { class: 'btn small primary', onclick: () => { track({ id: m.jobId, title: m.title, company: m.company }, 'interview'); toast('Moved to Interview'); paint(view); } }, icon('check', 'ico ico-xs'), 'Move to Interview'));
    actions.push(h('button', { class: 'btn small', onclick: () => nav('prep?job=' + encodeURIComponent(m.jobId)) }, icon('prep', 'ico ico-xs'), 'Prepare'));
  }
  if (m.thread) actions.push(h('a', { class: 'btn small ghost', href: 'https://mail.google.com/mail/u/0/#all/' + encodeURIComponent(m.thread), target: '_blank', rel: 'noopener' }, icon('link', 'ico ico-xs'), 'Open in Gmail'));
  if (m.status === 'bounced' || m.status === 'failed' || m.status === 'cancelled') actions.push(h('button', { class: 'btn small ghost', onclick: () => openCompose(jobRef(m.jobId, { title: m.title, company: m.company, country: m.country })) }, icon('pen', 'ico ico-xs'), 'Write to someone else'));
  const details = h('details', { class: 'ox-mail-more' },
    h('summary', null, 'The email'),
    h('p', { class: 'small' }, h('span', { class: 'muted' }, 'Subject: '), m.subject),
    h('pre', { class: 'email-body' }, m.body),
    ...m.follow.map((f, i) => h('div', { class: 'ox-fu' }, h('p', { class: 'muted small' }, (i ? 'Second' : 'First') + ' follow-up, ' + f.days + ' working days later' + (f.sentAt ? ', sent ' + timeAgo(Math.floor(f.sentAt / 1000)) : '')), h('pre', { class: 'email-body' }, f.body))),
  );
  return h('article', { class: 'ox-mail' + (tone ? ' tone-' + tone : '') },
    companyMark(m.company || m.title, 36),
    h('div', { class: 'ox-mail-main' },
      h('div', { class: 'ox-mail-top' },
        h('b', null, m.title),
        h('span', { class: 'muted small' }, m.company),
        m.auto ? h('span', { class: 'tag' }, icon('bolt', 'ico ico-xs'), 'Autopilot') : null,
        h('span', { class: 'tag' }, KIND_LABEL[m.kind]),
      ),
      h('p', { class: 'small' }, 'To ', h('b', null, m.name ? m.name + ' ' : ''), h('span', { class: 'muted' }, m.to)),
      h('p', { class: 'small ox-when' + (tone ? ' ' + tone : '') }, whenText(m)),
      m.reply && m.reply.snippet ? h('blockquote', { class: 'ox-reply' }, m.reply.snippet) : null,
      m.error && m.status !== 'sent' ? h('p', { class: 'small ox-err' }, m.error) : m.error ? h('p', { class: 'muted small' }, m.error) : null,
      details,
      actions.length ? h('div', { class: 'row-wrap' }, ...actions) : null,
    ),
  );
}

// ---------- settings ----------

function settingsCard(view: HTMLElement): HTMLElement {
  const p = outreach.prefs();
  const num = (value: number, min: number, max: number, label: string) => h('input', { class: 'input ox-num', type: 'number', min: String(min), max: String(max), value: String(value), 'aria-label': label }) as HTMLInputElement;
  const sel = (value: number, options: [number, string][], label: string) => h('select', { class: 'select', 'aria-label': label }, ...options.map(([v, t]) => h('option', { value: String(v), selected: v === value }, t))) as HTMLSelectElement;
  const toggle = (on: boolean, title: string, sub: string) => {
    const input = h('input', { type: 'checkbox', checked: on }) as HTMLInputElement;
    return { input, el: h('label', { class: 'toggle' }, h('span', null, title, h('small', null, sub)), input) };
  };
  const hours = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, String(from + i).padStart(2, '0') + ':00'] as [number, string]);
  const cap = num(p.cap, 1, 60, 'Emails a day at most');
  const gap = sel(p.gapMin, [[5, '5 minutes'], [7, '7 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes']], 'Time between emails');
  const start = sel(p.window.start, hours(6, 12), 'Working day starts');
  const end = sel(p.window.end, hours(13, 21), 'Working day ends');
  let days = p.window.days.slice();
  const dayRow = h('div', { class: 'chip-row' });
  const paintDays = () => dayRow.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map((d) => chip(DAYS[d], days.includes(d), () => {
    days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
    if (!days.length) days = [d];
    paintDays();
  })));
  paintDays();
  const theirs = toggle(p.theirHours, 'Their working hours', 'Use the time zone where the job is. Off: your own.');
  const fu = sel(p.follow.length, [[0, 'No follow-ups'], [1, 'One follow-up'], [2, 'Two follow-ups']], 'Follow-ups');
  const fu1 = sel(p.follow[0] || 4, [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [7, '7']], 'Working days before the first follow-up');
  const fu2 = sel(p.follow[1] || 9, [[6, '6'], [7, '7'], [9, '9'], [10, '10'], [14, '14']], 'Working days before the second');
  const attach = toggle(p.attach, 'Attach my tailored CV', 'The PDF from the job\'s apply kit.');
  const move = toggle(p.autoMove, 'Move interview replies', 'A reply that asks to talk moves the job to Interview.');
  const brief = toggle(p.brief.on, 'Morning email', 'New matches, replies, follow-ups and interviews, from your mailer.');
  const briefHour = sel(p.brief.hour, hours(5, 11), 'Morning email time');
  const briefMin = sel(p.brief.min, [[65, 'Good matches (65+)'], [75, 'Strong and good (75+)'], [80, 'Strong only (80+)']], 'Which matches');
  const save = h('button', { class: 'btn primary', onclick: async () => {
    const next: OutreachPrefs = {
      ...p,
      cap: Math.max(1, Math.min(60, Math.round(Number(cap.value) || DEFAULT_PREFS.cap))),
      gapMin: Number(gap.value),
      window: { start: Number(start.value), end: Number(end.value), days: days.sort() },
      theirHours: theirs.input.checked,
      follow: [Number(fu1.value), Number(fu2.value)].slice(0, Number(fu.value)),
      attach: attach.input.checked,
      autoMove: move.input.checked,
      brief: { on: brief.input.checked, hour: Number(briefHour.value), min: Number(briefMin.value) },
    };
    outreach.setPrefs(next);
    save.setAttribute('disabled', '');
    try {
      if (mailerReady()) {
        await pushSettings(next);
        await pushBrief();
      }
      toast(mailerReady() ? 'Saved, and your mailer has it' : 'Saved. Your mailer gets it when this device connects.');
    } catch (e) {
      toast(e instanceof MailerError ? e.message : 'Saved here. Your mailer could not be reached.');
    }
    save.removeAttribute('disabled');
    paint(view);
  } }, icon('check'), 'Save settings');
  return h('section', { class: 'card ox-settings' },
    h('h3', null, 'How it sends'),
    h('div', { class: 'ox-fields' },
      h('label', { class: 'field' }, h('span', null, 'Emails a day, at most'), cap),
      h('label', { class: 'field' }, h('span', null, 'Time between emails'), gap),
    ),
    h('div', { class: 'field' }, h('span', null, 'Working hours'), h('div', { class: 'ox-hours' }, start, h('span', { class: 'muted' }, 'to'), end)),
    h('div', { class: 'field' }, h('span', null, 'Working days'), dayRow),
    h('div', { class: 'ox-fields' },
      h('label', { class: 'field' }, h('span', null, 'Follow-ups'), fu),
      h('label', { class: 'field' }, h('span', null, 'First after (working days)'), fu1),
      h('label', { class: 'field' }, h('span', null, 'Second after'), fu2),
    ),
    h('div', { class: 'toggles' }, theirs.el, attach.el, move.el, brief.el),
    h('div', { class: 'ox-fields' },
      h('label', { class: 'field' }, h('span', null, 'Morning email at'), briefHour),
      h('label', { class: 'field' }, h('span', null, 'Matches to include'), briefMin),
    ),
    h('p', { class: 'muted small' }, 'Gmail lets a personal account send about 500 emails a day, but a few careful emails get far more replies than many. Fifteen a day is a good start.'),
    h('div', { class: 'row-wrap' }, save,
      mailerReady() ? h('button', { class: 'btn ghost', onclick: async (e: Event) => {
        const b = e.currentTarget as HTMLButtonElement;
        b.setAttribute('disabled', '');
        try {
          const r = await sendTest();
          toast(r.sameThread ? 'Test sent to your inbox: two emails in one conversation, as follow-ups will be.' : 'Test sent. The follow-up started a new conversation: turn on the Gmail service in the script (Services, Gmail API) to keep threads together.');
        } catch (err) {
          toast((err as Error).message);
        }
        b.removeAttribute('disabled');
      } }, icon('mail'), 'Send me a test') : null,
    ),
  );
}

function autopilotCard(view: HTMLElement): HTMLElement {
  const p = outreach.prefs();
  const on = h('input', { type: 'checkbox', checked: p.auto }) as HTMLInputElement;
  const delay = h('select', { class: 'select', 'aria-label': 'Time to check each email' }, ...[[60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [720, '12 hours']].map(([v, t]) => h('option', { value: String(v), selected: v === p.delayMin }, t as string))) as HTMLSelectElement;
  on.addEventListener('change', () => {
    setAutopilot(on.checked);
    toast(on.checked ? 'Autopilot is on for jobs you apply to from now' : 'Autopilot is off');
    paint(view);
  });
  delay.addEventListener('change', () => {
    outreach.setPrefs({ ...outreach.prefs(), delayMin: Number(delay.value) });
    toast('Saved');
  });
  const log = autopilotLog.slice(0, 4);
  return h('section', { class: 'card ox-auto' + (p.auto ? ' on' : '') },
    h('label', { class: 'toggle' }, h('span', null, 'Autopilot', h('small', null, 'After each application, email the recruiter with your tailored CV.')), on),
    h('ul', { class: 'ox-rules muted small' },
      h('li', null, 'Only addresses from the posting or the company\'s own site, never guesses.'),
      h('li', null, 'Every email passes the truth check, or it is not written.'),
      h('li', null, 'Each one waits before it goes, so you can read it and cancel.'),
    ),
    h('label', { class: 'field inline' }, h('span', null, 'Time to check each email'), delay),
    !mailerReady() && p.auto ? h('p', { class: 'small ox-err' }, 'Autopilot runs on devices connected to your mailer.') : null,
    log.length ? h('div', { class: 'ox-log' }, ...log.map((l) => h('p', { class: 'muted small' }, h('b', null, jobRef(l.jobId).company || jobRef(l.jobId).title), ': ', l.why))) : null,
  );
}

function dncCard(view: HTMLElement): HTMLElement {
  const list = outreach.dnc();
  const input = h('input', { class: 'input', placeholder: 'name@company.com or @company.com', 'aria-label': 'Address or domain to never email', maxlength: '120' }) as HTMLInputElement;
  const add = async () => {
    const e = normEntry(input.value);
    if (!e) {
      toast('Type an address, or @ and a domain');
      return;
    }
    await addDnc([e]);
    input.value = '';
    paint(view);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') add();
  });
  return h('section', { class: 'card' },
    h('h3', null, 'Do not contact'),
    h('p', { class: 'muted small' }, 'Shortlist never emails these. Replies that ask you to stop are added by themselves.'),
    h('div', { class: 'ox-connect' }, input, h('button', { class: 'btn', onclick: add }, icon('plus'), 'Add')),
    list.length ? h('div', { class: 'ox-dnc' }, ...list.slice(-40).reverse().map((e) => h('span', { class: 'token' }, e, h('button', { class: 'icon-btn', 'aria-label': 'Remove ' + e, onclick: async () => { await removeDnc(e); paint(view); } }, icon('close', 'ico ico-xs'))))) : null,
    list.length > 40 ? h('p', { class: 'muted small' }, 'And ' + (list.length - 40) + ' more.') : null,
  );
}

function devicesCard(view: HTMLElement): HTMLElement {
  const conf = outreach.conf()!;
  const box = h('div', { class: 'ox-devices' });
  const code = h('div', { class: 'ox-invite' });
  if (mailerReady()) {
    devices()
      .then((list) => box.replaceChildren(...list.map((d) => h('div', { class: 'ox-device' },
        icon(/Android|iPhone/.test(d.name) ? 'phone' : 'layers', 'ico ico-sm'),
        h('span', { class: 'grow' }, h('b', null, d.name + (d.you ? ' (this one)' : '')), h('span', { class: 'muted small' }, 'Used ' + timeAgo(Math.floor(d.seen / 1000)))),
        d.you ? null : h('button', { class: 'btn small ghost', onclick: async () => { await forgetDevice(d.id).catch((e) => toast((e as Error).message)); paint(view); } }, 'Disconnect'),
      ))))
      .catch(() => box.replaceChildren(h('p', { class: 'muted small' }, 'Could not list devices right now.')));
  }
  return h('section', { class: 'card' },
    h('h3', null, 'Your mailer'),
    h('p', { class: 'small' }, 'Sends from ', h('b', null, conf.account || 'your Gmail'), conf.status ? h('span', { class: 'muted' }, '. Version ' + conf.status.version + (conf.status.lastTick ? ', last ran ' + timeAgo(Math.floor(conf.status.lastTick / 1000)) : '')) : null),
    box,
    code,
    h('div', { class: 'row-wrap' },
      mailerReady() ? h('button', { class: 'btn small', onclick: async () => {
        try {
          const r = await inviteCode();
          code.replaceChildren(h('p', { class: 'small' }, 'On your other device, open Outreach and type this code. It works once, for 15 minutes.'), h('b', { class: 'ox-code-big' }, r.code));
        } catch (e) {
          toast((e as Error).message);
        }
      } }, icon('plus', 'ico ico-xs'), 'Connect another device') : null,
      mailerReady() ? h('button', { class: 'btn small ghost', onclick: () => confirmSheet('Disconnect this device?', 'This device stops sending. Your other devices and the mailer carry on.', 'Disconnect', async () => { await disconnectHere(); rerender(); }) }, 'Disconnect this device') : null,
      h('button', { class: 'btn small ghost', onclick: () => refreshStatus().then(() => paint(view)).catch((e) => toast((e as Error).message)) }, icon('repeat', 'ico ico-xs'), 'Refresh'),
    ),
  );
}

/** For the tracker: a strip to Outreach when something is going out or someone replied. */
export function outreachStrip(): HTMLElement | null {
  const c = outreachCounts();
  if (!c.going && !c.replies && !c.issues && !outreach.prefs().auto) return null;
  const parts = [
    c.replies ? c.replies + (c.replies === 1 ? ' new reply' : ' new replies') : '',
    c.going ? c.going + (c.going === 1 ? ' email going out' : ' emails going out') : '',
    c.issues ? c.issues + (c.issues === 1 ? ' needs a look' : ' need a look') : '',
  ].filter(Boolean);
  return h('button', { class: 'card apply-strip', onclick: () => nav('outreach') },
    h('span', { class: 'apply-strip-ico' }, icon('outreach')),
    h('span', { class: 'grow' }, h('b', null, 'Outreach'), h('span', { class: 'muted small' }, (parts.join('. ') || 'Autopilot is on') + '.')),
    icon('chevron', 'ico ico-sm'),
  );
}

/** For job details and the tracker: what happened with the emails about one job, in a line. */
export function mailLine(jobId: string): HTMLElement | null {
  const list = outreach.mailsFor(jobId).filter((m) => m.status !== 'cancelled');
  if (!list.length) return null;
  const m = list.sort((a, b) => sortKey(b) - sortKey(a))[0];
  const text = m.status === 'replied' || m.reply ? REPLY_LABEL[m.reply?.kind || 'other'] : m.status === 'sent' ? 'Emailed ' + (m.name || m.to) : m.status === 'bounced' ? 'Email bounced' : m.status === 'failed' ? 'Email did not go' : 'Email going out';
  const tone = m.reply?.kind === 'interview' ? 'good' : m.status === 'bounced' || m.status === 'failed' || m.reply?.kind === 'negative' ? 'bad' : '';
  return h('span', { class: 'tag ox-tag' + (tone ? ' ' + tone : '') }, icon(m.reply ? 'reply' : 'mail', 'ico ico-xs'), text);
}

export { isOpen };
