// Admin: invite people, approve requests, pause or remove accounts and make password reset links. Only the admin
// sees this page, and it never shows anyone's CV, facts or applications: only names, emails and counts.
import { h, icon, sheet, toast, timeAgo, fmtInt, empty } from '../ui.ts';
import { S, rerender } from '../main.ts';
import { call, isAdmin, cloudUrl, CloudError } from '../cloud/api.ts';

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  status: 'active' | 'pending' | 'blocked';
  created: number;
  lastSeen: number;
  invited: boolean;
  kits: number;
  jobs: number;
  proofs: number;
  mails?: number;
  bytes: number;
  devices: number;
  you: boolean;
}

interface Invite {
  code: string;
  email: string;
  note: string;
  created: number;
  expires: number;
  usedAt: number;
  usedBy: string;
}

const A: { users: AdminUser[] | null; invites: Invite[] | null; loading: boolean; error: string; fresh: Invite | null } = { users: null, invites: null, loading: false, error: '', fresh: null };

const base = () => location.origin + location.pathname;
export const inviteLink = (code: string) => base() + '#/join?code=' + code;
const resetLink = (email: string, token: string) => base() + '#/reset?e=' + encodeURIComponent(email) + '&t=' + token;
const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const ago = (ms: number) => timeAgo(Math.floor(ms / 1000));
const size = (b: number) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toFixed(1) + ' MB');
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

async function load(): Promise<void> {
  A.loading = true;
  try {
    const [u, i] = await Promise.all([call<{ users: AdminUser[] }>('GET', '/admin/users'), call<{ invites: Invite[] }>('GET', '/admin/invites')]);
    A.users = u.users;
    A.invites = i.invites;
    A.error = '';
  } catch (e) {
    A.error = e instanceof CloudError ? e.message : 'The admin list could not load.';
  }
  A.loading = false;
  if (S.route === 'admin') rerender();
}

async function act(fn: () => Promise<unknown>, done: string): Promise<void> {
  try {
    await fn();
    toast(done);
    await load();
  } catch (e) {
    toast(e instanceof CloudError ? e.message : 'That did not work. Try again.');
  }
}

async function copy(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(what + ' copied');
  } catch {
    toast('Copy is blocked here. Select the link and copy it.');
  }
}

async function share(title: string, text: string, url: string): Promise<void> {
  const nav = navigator as Navigator & { share?: (d: { title: string; text: string; url: string }) => Promise<void> };
  if (nav.share) {
    try {
      await nav.share({ title, text, url });
      return;
    } catch {
      /* closed, or not allowed: copy instead */
    }
  }
  copy(text + ' ' + url, 'Invite message');
}

function inviteMessage(inv: Invite): string {
  return 'Here is your invite to Shortlist, the job app I use. Open the link to create your account. It works once, until ' + day(inv.expires) + '.';
}

export function renderAdmin(view: HTMLElement): void {
  if (!isAdmin()) {
    view.append(empty('Only the admin sees this page', 'Ask the admin if you need help with your account.'));
    return;
  }
  if (!A.users && !A.loading && !A.error) load();
  view.append(h('div', { class: 'page-head' },
    h('div', null,
      h('h1', null, 'Admin'),
      h('p', { class: 'muted' }, 'Invite people, approve requests and keep accounts safe. You see names, emails and counts, never anyone\'s CV, facts or applications.'),
    ),
    h('button', { class: 'btn', onclick: () => { A.error = ''; load(); } }, icon('repeat'), 'Refresh'),
  ));
  if (A.error) view.append(h('div', { class: 'notice warn slim', role: 'alert' }, icon('alert'), h('div', null, A.error)));
  if (!A.users) {
    view.append(h('div', { class: 'card skeleton', 'aria-busy': 'true' }, h('p', { class: 'muted' }, 'Loading people and invites')));
    return;
  }
  const users = A.users;
  const pending = users.filter((u) => u.status === 'pending');
  if (pending.length) {
    view.append(h('section', { class: 'card admin-pending' },
      h('div', { class: 'card-head' }, h('h2', null, 'Waiting for approval'), h('span', { class: 'pill new' }, String(pending.length))),
      h('div', { class: 'admin-list' }, ...pending.map((u) => h('div', { class: 'admin-row' },
        h('span', { class: 'admin-av' }, initials(u.name)),
        h('div', { class: 'grow' }, h('b', null, u.name), h('span', { class: 'muted small' }, u.email + ', asked ' + ago(u.created))),
        h('div', { class: 'row-wrap' },
          h('button', { class: 'btn small primary', onclick: () => act(() => call('PATCH', '/admin/users/' + u.id, { status: 'active' }), u.name + ' can use Shortlist now') }, icon('check', 'ico ico-xs'), 'Approve'),
          h('button', { class: 'btn small ghost', onclick: () => removeSheet(u) }, 'Decline'),
        ),
      ))),
    ));
  }
  view.append(inviteCard());
  view.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'People'), h('span', { class: 'muted small' }, users.length + (users.length === 1 ? ' account' : ' accounts'))),
    h('div', { class: 'admin-list' }, ...users.map(personRow)),
  ));
  view.append(invitesCard());
  view.append(h('section', { class: 'card' },
    h('h2', null, 'Server'),
    h('ul', { class: 'facts' },
      h('li', null, h('span', null, 'Address'), h('b', { class: 'break' }, cloudUrl())),
      h('li', null, h('span', null, 'Storage used'), h('b', null, size(users.reduce((n, u) => n + u.bytes, 0)))),
      h('li', null, h('span', null, 'Runs on'), h('b', null, 'Cloudflare free plan')),
    ),
  ));
}

function personRow(u: AdminUser): HTMLElement {
  const tags = h('div', { class: 'jc-tags' },
    u.role === 'admin' ? h('span', { class: 'tag good' }, 'Admin') : null,
    u.status === 'blocked' ? h('span', { class: 'tag warn' }, 'Paused') : u.status === 'pending' ? h('span', { class: 'tag' }, 'Waiting') : null,
    u.you ? h('span', { class: 'tag' }, 'You') : null,
  );
  const stats = [fmtInt(u.kits) + (u.kits === 1 ? ' tailored CV' : ' tailored CVs'), fmtInt(u.jobs) + ' tracked', fmtInt(u.proofs) + ' applied with the helper', ...(u.mails ? [fmtInt(u.mails) + (u.mails === 1 ? ' email' : ' emails')] : [])].join(', ');
  return h('div', { class: 'admin-row person' + (u.status === 'blocked' ? ' off' : '') },
    h('span', { class: 'admin-av' }, initials(u.name)),
    h('div', { class: 'grow' },
      h('b', null, u.name),
      h('span', { class: 'muted small break' }, u.email),
      tags,
      h('span', { class: 'muted small' }, 'Joined ' + day(u.created) + '. Last seen ' + ago(u.lastSeen) + '. ' + stats + '. ' + u.devices + (u.devices === 1 ? ' device' : ' devices') + ', ' + size(u.bytes) + '.'),
    ),
    h('div', { class: 'admin-actions' },
      h('button', { class: 'btn small', onclick: () => resetSheet(u) }, icon('key', 'ico ico-xs'), 'Reset link'),
      u.you ? null : u.status === 'blocked'
        ? h('button', { class: 'btn small', onclick: () => act(() => call('PATCH', '/admin/users/' + u.id, { status: 'active' }), u.name + ' can sign in again') }, 'Unpause')
        : u.status === 'active' ? h('button', { class: 'btn small ghost', onclick: () => pauseSheet(u) }, 'Pause') : null,
      u.you ? null : h('button', { class: 'icon-btn', 'aria-label': 'Remove ' + u.name, onclick: () => removeSheet(u) }, icon('trash')),
    ),
  );
}

function inviteCard(): HTMLElement {
  const email = h('input', { class: 'input', type: 'email', placeholder: 'Optional: only this email can use it', maxlength: '120', 'aria-label': 'Their email (optional)' }) as HTMLInputElement;
  const note = h('input', { class: 'input', placeholder: 'Optional: who it is for, like Ravi from college', maxlength: '80', 'aria-label': 'Note (optional)' }) as HTMLInputElement;
  const days = h('select', { class: 'select', 'aria-label': 'Valid for' }, ...[[1, '1 day'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']].map(([v, l]) => h('option', { value: String(v), selected: v === 7 }, String(l)))) as HTMLSelectElement;
  const fresh = A.fresh;
  return h('section', { class: 'card invite-card' },
    h('h2', null, 'Invite someone'),
    h('p', { class: 'muted' }, 'Each link creates one account and works once. Send it on WhatsApp, email or anywhere.'),
    h('div', { class: 'invite-form' },
      h('label', { class: 'field' }, h('span', null, 'Their email'), email),
      h('label', { class: 'field' }, h('span', null, 'Note'), note),
      h('label', { class: 'field' }, h('span', null, 'Valid for'), days),
    ),
    h('div', { class: 'row-wrap' }, h('button', { class: 'btn primary', onclick: async () => {
      try {
        const r = await call<{ invite: Invite }>('POST', '/admin/invites', { email: email.value.trim() || undefined, note: note.value.trim() || undefined, days: Number(days.value) });
        A.fresh = r.invite;
        await load();
        document.querySelector('.invite-ready')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (e) {
        toast(e instanceof CloudError ? e.message : 'The invite could not be made.');
      }
    } }, icon('plus'), 'Create invite link')),
    fresh ? h('div', { class: 'invite-ready' },
      h('b', null, 'Invite ready' + (fresh.email ? ' for ' + fresh.email : '')),
      h('p', { class: 'muted small' }, inviteMessage(fresh)),
      h('code', { class: 'link-box' }, inviteLink(fresh.code)),
      h('div', { class: 'row-wrap' },
        h('button', { class: 'btn', onclick: () => copy(inviteLink(fresh.code), 'Invite link') }, icon('copy'), 'Copy link'),
        h('button', { class: 'btn', onclick: () => share('Shortlist invite', inviteMessage(fresh), inviteLink(fresh.code)) }, icon('share'), 'Share'),
      ),
    ) : null,
  );
}

function invitesCard(): HTMLElement {
  const list = A.invites || [];
  const now = Date.now();
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Invite links'), h('span', { class: 'muted small' }, list.filter((i) => !i.usedAt && i.expires > now).length + ' open')),
    list.length
      ? h('div', { class: 'admin-list' }, ...list.slice(0, 40).map((i) => {
          const state = i.usedAt ? 'Used by ' + (i.usedBy || 'a removed account') + ' on ' + day(i.usedAt) : i.expires < now ? 'Expired ' + day(i.expires) : 'Open until ' + day(i.expires);
          const open = !i.usedAt && i.expires > now;
          return h('div', { class: 'admin-row' + (open ? '' : ' off') },
            h('span', { class: 'admin-av' }, icon('send', 'ico ico-sm')),
            h('div', { class: 'grow' }, h('b', null, i.email || 'Anyone with the link'), h('span', { class: 'muted small' }, (i.note ? i.note + '. ' : '') + state + '.')),
            h('div', { class: 'admin-actions' },
              open ? h('button', { class: 'btn small', onclick: () => copy(inviteLink(i.code), 'Invite link') }, icon('copy', 'ico ico-xs'), 'Copy') : null,
              open ? h('button', { class: 'btn small ghost', onclick: () => act(() => call('DELETE', '/admin/invites/' + i.code, {}), 'Invite revoked') }, 'Revoke') : null,
            ),
          );
        }))
      : h('p', { class: 'muted' }, 'No invites yet.'),
  );
}

async function resetSheet(u: AdminUser): Promise<void> {
  let r: { token: string; email: string; expires: number };
  try {
    r = await call('POST', '/admin/users/' + u.id + '/reset', {});
  } catch (e) {
    toast(e instanceof CloudError ? e.message : 'The reset link could not be made.');
    return;
  }
  const link = resetLink(r.email, r.token);
  const s = sheet('Reset link for ' + u.name);
  s.body.append(
    h('p', null, 'Send this to ' + u.name + '. It works once, until ' + day(r.expires) + '. When they use it, their old password stops working and every device signs in again.'),
    h('code', { class: 'link-box' }, link),
    h('div', { class: 'row-wrap' },
      h('button', { class: 'btn primary', onclick: () => copy(link, 'Reset link') }, icon('copy'), 'Copy link'),
      h('button', { class: 'btn', onclick: () => share('Shortlist password reset', 'Open this link to set a new Shortlist password. It works once, until ' + day(r.expires) + '.', link) }, icon('share'), 'Share'),
    ),
    h('p', { class: 'muted small' }, 'Treat it like a password: anyone with this link can set ' + u.name + '\'s password.'),
  );
}

function pauseSheet(u: AdminUser): void {
  const s = sheet('Pause ' + u.name + '?');
  s.body.append(
    h('p', null, u.name + ' is signed out on every device and cannot sign in until you unpause them. Their data stays.'),
    h('div', { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => { s.close(); act(() => call('PATCH', '/admin/users/' + u.id, { status: 'blocked' }), u.name + ' is paused'); } }, 'Pause account'),
    ),
  );
}

function removeSheet(u: AdminUser): void {
  const s = sheet((u.status === 'pending' ? 'Decline ' : 'Remove ') + u.name + '?');
  s.body.append(
    h('p', null, u.status === 'pending'
      ? 'Their request is deleted. They can ask again, or you can send them an invite later.'
      : 'This deletes ' + u.name + '\'s account and everything they saved: CV results, facts, tailored CVs and tracker. It cannot be undone.'),
    h('div', { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Keep'),
      h('button', { class: 'btn danger', onclick: () => { s.close(); act(() => call('DELETE', '/admin/users/' + u.id, {}), u.status === 'pending' ? 'Request declined' : u.name + '\'s account is removed'); } }, icon('trash'), u.status === 'pending' ? 'Decline' : 'Remove account'),
    ),
  );
}
