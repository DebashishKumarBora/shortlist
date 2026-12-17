// Write to someone about a job: who to contact, a short truthful email from your facts, two polite follow-ups, and
// "Send from my Gmail", which hands it to your mailer to go out in their working hours.
import { h, icon, sheet, toast } from '../ui.ts';
import { nav, track, stageOf } from '../main.ts';
import { outreach } from '../outreach-store.ts';
import {
  approve, contactsFor, kitForJob, makeMail, mailerReady, mailerSetUp, recipientTz, blockedLocally, sharedCheck, companyDomain,
  domainTakesMail, MailerError, type JobRef,
} from '../mailer.ts';
import { firstEmail, followUps, kindFor, linkedInNote, KIND_LABEL, type MailKind } from '../../outreach/compose.ts';
import { personas, guesses, normEmail, validEmail, siteDomain, domainOf, bestContact, nameFromAddress, type Contact, type ContactRole } from '../../outreach/contacts.ts';
import { nextSlot, shortWhen } from '../../outreach/schedule.ts';
import { checkText } from '../../studio/truth.ts';
import { rowById } from '../data.ts';

const ROLE_LABEL: Record<ContactRole, string> = { recruiter: 'Recruiter', hiring: 'Hiring manager', peer: 'On the team', careers: 'Careers inbox', other: 'Contact' };
const SRC_LABEL: Record<Contact['src'], string> = { post: 'From the posting', site: 'On the company site', you: 'Added by you', guess: 'A guess', hunter: 'Found by lookup' };

async function copyText(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(what + ' copied');
  } catch {
    toast('Copy did not work here. Select the text and copy it yourself.');
  }
}

export interface ComposeOptions {
  /** Start from this address. */
  to?: string;
  kind?: MailKind;
}

/** Opens the email sheet for a job. Everything it needs (contacts, the tailored kit) loads inside it. */
export async function openCompose(job: JobRef, o: ComposeOptions = {}): Promise<void> {
  const foot = h('div', { class: 'row-wrap cx-actions' });
  const s = sheet('Email about ' + job.title, { wide: true, footer: foot });
  s.root.classList.add('compose-sheet');
  const wait = h('p', { class: 'muted loading' }, 'Finding who to write to');
  s.body.append(wait);
  const [contacts, k] = await Promise.all([contactsFor(job.id, job.company), kitForJob(job)]);
  wait.remove();
  if (!k) {
    foot.remove();
    s.body.append(
      h('div', { class: 'notice warn' }, icon('alert'),
        h('div', null,
          h('p', null, h('b', null, 'Shortlist needs two things to write this email. ')),
          h('p', null, 'Your facts (from your CV) and this job\'s description. Open the CV studio to add your facts, or paste the description there for a job from elsewhere.'),
        ),
      ),
      h('div', { class: 'row-end' }, h('button', { class: 'btn primary', onclick: () => { s.close(); nav('studio?tab=facts'); } }, icon('studio'), 'Open the CV studio')),
    );
    return;
  }
  const { f, v, kit } = k;
  const applied = (() => {
    const st = stageOf(job.id);
    return !!st && st !== 'saved';
  })();
  const list: Contact[] = contacts.slice();
  let pick: Contact | null = (o.to && list.find((c) => c.email === normEmail(o.to!))) || bestContact(list);
  let kind: MailKind = o.kind || (pick ? kindFor(pick.role, !!pick.apply, applied) : applied ? 'after-apply' : 'hiring');
  let edited = false;
  const ctx = { jobTitle: job.title, company: job.company, allowJobTitle: true };

  // ---------- who ----------
  const toList = h('div', { class: 'cx-to', role: 'radiogroup', 'aria-label': 'Who to email' });
  const shared = h('p', { class: 'muted small cx-shared' });
  const paintTo = () => {
    toList.replaceChildren(
      ...(list.length
        ? list.map((c) => {
            const blocked = blockedLocally(c.email);
            const input = h('input', { type: 'radio', name: 'cx-to', value: c.email, checked: pick?.email === c.email, disabled: blocked, onchange: () => choose(c) });
            return h('label', { class: 'cx-who' + (pick?.email === c.email ? ' on' : '') + (blocked ? ' off' : '') },
              input,
              h('span', { class: 'cx-who-main' },
                h('b', null, c.name ? c.name + ' ' : '', h('span', { class: c.name ? 'muted' : '' }, c.email)),
                h('span', { class: 'cx-who-tags' },
                  h('span', { class: 'tag' }, ROLE_LABEL[c.role]),
                  h('span', { class: 'tag' + (c.guess ? ' warn' : '') }, SRC_LABEL[c.src]),
                  c.apply ? h('span', { class: 'tag good' }, 'Takes applications') : null,
                  c.checked === 'no-mx' ? h('span', { class: 'tag bad' }, 'Domain takes no email') : null,
                  blocked ? h('span', { class: 'tag bad' }, 'On your do-not-contact list') : null,
                ),
                c.from ? h('small', { class: 'muted cx-from' }, '"' + c.from + '"') : null,
              ),
            );
          })
        : [h('p', { class: 'muted' }, 'No email address in this posting or on the company site. Add one you know, find a person below, or reach them on LinkedIn.')]),
    );
  };
  const choose = (c: Contact) => {
    pick = c;
    kind = o.kind || kindFor(c.role, !!c.apply, applied);
    paintTo();
    if (!edited) write();
    else check();
    paintWhen();
    shared.textContent = '';
    sharedCheck(c.email).then((r) => {
      if (pick?.email !== c.email) return;
      shared.textContent = r.blocked === 'optout' ? 'This person asked Shortlist users not to contact them. Pick someone else.' : r.blocked === 'bounce' ? 'This address bounced for another Shortlist user.' : r.others ? r.others + (r.others === 1 ? ' other Shortlist user' : ' other Shortlist users') + ' wrote to this address this week.' : '';
      shared.classList.toggle('bad', !!r.blocked);
    });
  };

  // Add an address you know.
  const addName = h('input', { class: 'input', placeholder: 'Name (optional)', 'aria-label': 'Their name', maxlength: '80' }) as HTMLInputElement;
  const addEmail = h('input', { class: 'input', type: 'email', placeholder: 'name@company.com', 'aria-label': 'Their email', maxlength: '120' }) as HTMLInputElement;
  const addRole = h('select', { class: 'select', 'aria-label': 'Who they are' }, ...(['recruiter', 'hiring', 'peer', 'careers'] as ContactRole[]).map((r) => h('option', { value: r }, ROLE_LABEL[r]))) as HTMLSelectElement;
  const addBtn = h('button', { class: 'btn', onclick: () => {
    const email = normEmail(addEmail.value);
    if (!email || !validEmail(email)) {
      toast('That email address does not look right');
      addEmail.focus();
      return;
    }
    const c: Contact = { email, name: addName.value.trim() || undefined, role: addRole.value as ContactRole, src: 'you' };
    outreach.setContacts(job.id, [c, ...outreach.contacts(job.id).filter((x) => x.email !== email)]);
    const i = list.findIndex((x) => x.email === email);
    if (i >= 0) list.splice(i, 1);
    list.unshift(c);
    addName.value = '';
    addEmail.value = '';
    choose(c);
  } }, icon('plus'), 'Add');

  // Find a work address from a name.
  const findName = h('input', { class: 'input', placeholder: 'Their full name, from LinkedIn', 'aria-label': 'Full name', maxlength: '80' }) as HTMLInputElement;
  const known = list.find((c) => c.src !== 'guess' && !/gmail|yahoo|outlook|hotmail/.test(domainOf(c.email)));
  const findDomain = h('input', { class: 'input', placeholder: 'company.com', 'aria-label': 'Company email domain', maxlength: '80', value: companyDomain(job.company) || (known ? domainOf(known.email) : '') }) as HTMLInputElement;
  const found = h('div', { class: 'cx-guesses' });
  const findBtn = h('button', { class: 'btn', onclick: async () => {
    const d = siteDomain(findDomain.value);
    const g = guesses(findName.value, d);
    if (!g.length) {
      toast(d ? 'Add their first and last name' : 'Add the company\'s email domain, like acme.com');
      return;
    }
    found.replaceChildren(h('p', { class: 'muted small loading' }, 'Checking ' + d + ' takes email'));
    const mx = await domainTakesMail(d);
    found.replaceChildren(
      h('p', { class: 'muted small' }, mx === false ? d + ' does not take email. Check the domain.' : 'The usual shapes of an address at ' + d + '. Each one is a guess and may bounce, so Autopilot never uses guesses. Pick the one you trust most.'),
      ...(mx === false ? [] : g.slice(0, 6).map((c) => h('button', { class: 'chip', onclick: () => {
        const cc: Contact = { ...c, checked: mx ? 'mx' : undefined };
        if (!list.some((x) => x.email === cc.email)) list.push(cc);
        choose(cc);
      } }, c.email))),
    );
  } }, icon('search'), 'Find');

  // ---------- the email ----------
  const subject = h('input', { class: 'input', 'aria-label': 'Subject', maxlength: '200' }) as HTMLInputElement;
  const body = h('textarea', { class: 'input area cx-body', rows: '11', 'aria-label': 'Email' }) as HTMLTextAreaElement;
  const truth = h('div', { class: 'st-check' });
  const kindLine = h('p', { class: 'muted small' });
  const ups = [0, 1].map((i) => ({
    on: h('input', { type: 'checkbox', checked: outreach.prefs().follow.length > i }) as HTMLInputElement,
    days: h('select', { class: 'select', 'aria-label': 'Working days to wait' }, ...[2, 3, 4, 5, 6, 7, 9, 10, 14].map((d) => h('option', { value: String(d), selected: d === (outreach.prefs().follow[i] || (i ? 9 : 4)) }, d + ' working days'))) as HTMLSelectElement,
    text: h('textarea', { class: 'input area', rows: '5', 'aria-label': 'Follow-up ' + (i + 1) }) as HTMLTextAreaElement,
  }));
  const attach = h('input', { type: 'checkbox', checked: outreach.prefs().attach && kit.truth.ok, disabled: !kit.truth.ok }) as HTMLInputElement;
  const when = h('p', { class: 'muted small cx-when' });

  const write = () => {
    const who = { name: pick?.name || (pick ? nameFromAddress(pick.email) : ''), role: pick?.role || 'recruiter' };
    const d = firstEmail(f, kit.t, kind, who);
    subject.value = d.subject;
    body.value = d.body;
    const f2 = followUps(f, kit.t, who);
    ups.forEach((u, i) => (u.text.value = f2[i].body));
    edited = false;
    kindLine.textContent = KIND_LABEL[kind] + '. Written only from your facts.';
    check();
  };
  const check = (): boolean => {
    const texts = [body.value, ...ups.filter((u) => u.on.checked).map((u) => u.text.value)];
    const issues = texts.flatMap((t) => checkText(t, f, ctx).issues);
    const blocked = issues.filter((i) => i.level === 'blocked');
    truth.replaceChildren(
      blocked.length
        ? h('div', { class: 'notice warn slim' }, icon('alert'), h('div', null, h('p', null, h('b', null, 'The truth check stops this email.')), ...blocked.slice(0, 4).map((i) => h('p', null, h('b', null, i.claim + ': '), i.fix))))
        : h('p', { class: 'muted small' }, icon('shield', 'ico ico-xs'), ' Truth check passes: every claim is in your facts.'),
    );
    return !blocked.length;
  };
  const paintWhen = () => {
    const tz = recipientTz(job);
    const at = nextSlot(Date.now(), tz, outreach.prefs().window);
    const theirs = tz.split('/').pop()!.replace(/_/g, ' ');
    when.replaceChildren(icon('clock', 'ico ico-xs'), ' ' + (mailerReady() ? 'Goes out ' + (at - Date.now() < 15 * 60000 ? 'in the next few minutes' : shortWhen(at, tz)) + ' (' + theirs + ' time), inside their working hours. Follow-ups wait the working days you chose, and stop when they reply.' : 'With your mailer connected, it goes out in their working hours (' + theirs + ' time) and follows up by itself.'));
  };
  body.addEventListener('input', () => {
    edited = true;
    check();
  });
  for (const u of ups) {
    u.text.addEventListener('input', check);
    u.on.addEventListener('change', check);
  }

  const posting = rowById(job.id);
  const people = personas({ title: job.title, company: job.company, family: posting?.family });

  // ---------- send ----------
  const sendBtn = h('button', { class: 'btn primary', onclick: () => send() }, icon('send'), mailerReady() ? 'Send from my Gmail' : 'Set up sending from Gmail') as HTMLButtonElement;
  const send = async () => {
    if (!mailerReady()) {
      s.close();
      nav('outreach');
      if (mailerSetUp()) toast('Connect this device to your mailer first. It takes one code.');
      return;
    }
    if (!pick) {
      toast('Pick who to email first');
      return;
    }
    if (!check()) {
      toast('Fix what the truth check found first');
      return;
    }
    if (!subject.value.trim() || !body.value.trim()) {
      toast('Add a subject and some text');
      return;
    }
    const m = makeMail({
      job,
      to: pick,
      kind,
      subject: subject.value,
      body: body.value,
      follow: ups.filter((u) => u.on.checked).map((u) => ({ days: Number(u.days.value), body: u.text.value })),
      attach: attach.checked,
      kitId: v.id,
    });
    sendBtn.disabled = true;
    sendBtn.lastChild!.textContent = 'Scheduling';
    try {
      const saved = await approve(m);
      if (kind === 'apply-by-email' && !applied) track({ id: job.id, title: job.title, company: job.company, loc: job.loc }, 'applied');
      s.close();
      if (saved.status === 'scheduled') toast('Scheduled for ' + shortWhen(saved.plannedAt || Date.now(), saved.tz) + ' their time. Cancel it any time in Outreach.');
      else if (saved.status === 'pending') toast('Saved. It goes to your mailer when a connected device is online.');
      else toast(saved.error || 'Your mailer could not take it. See Outreach.');
    } catch (e) {
      toast(e instanceof MailerError ? e.message : 'Could not reach your mailer. It is saved and will go when it can.');
      sendBtn.disabled = false;
      sendBtn.lastChild!.textContent = 'Send from my Gmail';
    }
  };
  const mailto = () => 'mailto:' + encodeURIComponent(pick?.email || '') + '?subject=' + encodeURIComponent(subject.value) + '&body=' + encodeURIComponent(body.value);
  const mailBtn = h('a', { class: 'btn', href: '#', onclick: (e: Event) => { (e.currentTarget as HTMLAnchorElement).href = mailto(); } }, icon('mail'), 'Open in my email app');

  s.body.append(
    h('section', { class: 'cx-sec' },
      h('h3', null, 'Who to email'),
      toList,
      shared,
      h('details', { class: 'cx-more' },
        h('summary', null, icon('plus', 'ico ico-xs'), 'Add an address you know'),
        h('div', { class: 'cx-add' }, addName, addEmail, addRole, addBtn),
      ),
      h('details', { class: 'cx-more' },
        h('summary', null, icon('search', 'ico ico-xs'), 'Find a work address from a name'),
        h('div', { class: 'cx-add' }, findName, findDomain, findBtn),
        found,
      ),
      h('details', { class: 'cx-more' },
        h('summary', null, icon('users', 'ico ico-xs'), 'People to find on LinkedIn'),
        h('p', { class: 'muted small' }, 'Searches you open yourself. Shortlist never logs in to LinkedIn or reads it for you.'),
        h('div', { class: 'cx-people' },
          ...people.map((p) => h('div', { class: 'cx-person' },
            h('b', null, p.title),
            h('span', { class: 'muted small' }, p.why),
            h('div', { class: 'row-wrap' },
              h('a', { class: 'btn small', href: p.linkedin, target: '_blank', rel: 'noopener' }, icon('link', 'ico ico-xs'), 'Search LinkedIn'),
              h('a', { class: 'btn small ghost', href: p.web, target: '_blank', rel: 'noopener' }, 'Search the web'),
              h('button', { class: 'btn small ghost', onclick: () => copyText(linkedInNote(f, kit.t, p.role), 'Connection note') }, icon('copy', 'ico ico-xs'), 'Copy a note'),
            ),
          )),
        ),
      ),
    ),
    h('section', { class: 'cx-sec' },
      h('div', { class: 'card-head' }, h('h3', null, 'Your email'), h('button', { class: 'btn small ghost', onclick: () => write() }, icon('undo', 'ico ico-xs'), 'Write it again')),
      kindLine,
      h('label', { class: 'field' }, h('span', null, 'Subject'), subject),
      body,
      truth,
      h('details', { class: 'cx-more', open: true },
        h('summary', null, icon('repeat', 'ico ico-xs'), 'Follow-ups if they do not reply'),
        ...ups.map((u, i) => h('div', { class: 'cx-up' },
          h('label', { class: 'switch' }, u.on, h('span', null, i ? 'Second follow-up, after' : 'First follow-up, after'), u.days),
          u.text,
        )),
        h('p', { class: 'muted small' }, 'They go as replies in the same thread, and stop the moment anyone replies.'),
      ),
      h('label', { class: 'switch' }, attach, h('span', null, kit.truth.ok ? 'Attach my tailored CV (PDF)' : 'Attach my tailored CV: fix the truth check in the CV studio first')),
      when,
    ),
  );
  foot.append(
    sendBtn,
    mailBtn,
    h('button', { class: 'btn ghost', onclick: () => copyText((pick ? 'To: ' + pick.email + '\n' : '') + 'Subject: ' + subject.value + '\n\n' + body.value, 'Email') }, icon('copy'), 'Copy'),
  );
  paintTo();
  write();
  paintWhen();
  if (pick) choose(pick);
}
