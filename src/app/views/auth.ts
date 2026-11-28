// The way in: sign in, create an account (with an invite link, or as a request the admin approves), set a new
// password from a reset link, and the screens for an account that waits for approval or is paused.
import { h, icon, clear } from '../ui.ts';
import { CloudError, setSession, session } from '../cloud/api.ts';
import { signIn, signUp, resetPassword, inviteInfo, serverHealth, checkPassword, refreshMe, endSession } from '../cloud/auth.ts';
import { wipePersonal } from '../cloud/sync.ts';

type Mode = 'signin' | 'signup' | 'reset' | 'setup';

function hashParams(): { path: string; params: URLSearchParams } {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query] = raw.split('?');
  return { path, params: new URLSearchParams(query || '') };
}

/** Into the app: a clean reload, so everything starts with your account. */
function enter(): void {
  history.replaceState(null, '', location.pathname + location.search + '#/home');
  location.reload();
}

function shell(root: HTMLElement, ...content: (HTMLElement | null)[]): void {
  clear(root);
  root.append(h('div', { class: 'auth' },
    h('div', { class: 'auth-card card' },
      h('div', { class: 'auth-brand' }, h('img', { src: 'icons/mark.svg', alt: '' }), h('div', null, h('b', null, 'Shortlist'), h('span', null, 'Your job agent'))),
      ...content.filter((x): x is HTMLElement => !!x),
    ),
    h('p', { class: 'auth-foot' }, icon('lock', 'ico ico-xs'), 'Your password never leaves this device. Only a key made from it does.'),
  ));
}

function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  return h('label', { class: 'field' }, h('span', null, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
}

function passwordInput(id: string, autocomplete: string): { wrap: HTMLElement; input: HTMLInputElement } {
  const input = h('input', { class: 'input', type: 'password', id, autocomplete, required: true, minlength: '8', maxlength: '200', 'aria-label': 'Password' }) as HTMLInputElement;
  const toggle = h('button', { type: 'button', class: 'icon-btn pw-eye', 'aria-label': 'Show password', 'aria-pressed': 'false', onclick: () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', show ? 'true' : 'false');
    toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  } }, icon('eye'));
  return { wrap: h('div', { class: 'pw-wrap' }, input, toggle), input };
}

/** Shows the right form for the link that brought you here. */
export async function renderAuth(root: HTMLElement): Promise<void> {
  const { path, params } = hashParams();
  if (path === 'reset' && params.get('t')) return resetForm(root, params.get('e') || '', params.get('t') || '');
  if (path === 'join') return signupForm(root, (params.get('code') || '').trim().toUpperCase());
  shell(root, h('p', { class: 'muted auth-wait' }, h('span', { class: 'spinner sm' }), 'Connecting to Shortlist'));
  const health = await serverHealth();
  if (!health) {
    shell(root,
      h('h1', null, 'Shortlist is not reachable'),
      h('p', { class: 'muted' }, 'The accounts server did not answer. Check your internet connection, then try again.'),
      h('button', { class: 'btn primary', onclick: () => location.reload() }, 'Try again'),
    );
    return;
  }
  if (health.firstAccount) return signupForm(root, '', true);
  return signinForm(root);
}

function errorBox(): { el: HTMLElement; show: (msg: string) => void; clear: () => void } {
  const el = h('div', { class: 'notice warn slim auth-error', role: 'alert', hidden: true });
  return {
    el,
    show: (msg) => {
      el.hidden = false;
      el.replaceChildren(icon('alert'), h('div', null, msg));
    },
    clear: () => {
      el.hidden = true;
    },
  };
}

function busy(btn: HTMLButtonElement, label: string): () => void {
  const was = Array.from(btn.childNodes);
  btn.disabled = true;
  btn.replaceChildren(h('span', { class: 'spinner sm' }), label);
  return () => {
    btn.disabled = false;
    btn.replaceChildren(...was);
  };
}

function message(e: unknown): string {
  return e instanceof CloudError ? e.message : 'Something went wrong. Try again.';
}

function signinForm(root: HTMLElement): void {
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'username', required: true, maxlength: '120', 'aria-label': 'Email', inputmode: 'email' }) as HTMLInputElement;
  const pw = passwordInput('pw', 'current-password');
  const err = errorBox();
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in') as HTMLButtonElement;
  const form = h('form', { class: 'auth-form', novalidate: true, onsubmit: async (e: Event) => {
    e.preventDefault();
    err.clear();
    if (!email.value.trim() || !pw.input.value) return err.show('Enter your email and password.');
    const done = busy(btn, 'Signing in');
    try {
      await signIn(email.value.trim(), pw.input.value);
      enter();
    } catch (x) {
      done();
      err.show(message(x));
    }
  } }, field('Email', email), field('Password', pw.wrap), err.el, btn);
  shell(root,
    h('h1', null, 'Sign in'),
    h('p', { class: 'muted' }, 'Your CV, tracker and tailored CVs, the same on your phone and your computer.'),
    form,
    h('div', { class: 'auth-alt' },
      h('p', null, 'New here? ', h('button', { class: 'link', type: 'button', onclick: () => signupForm(root, '') }, 'Create an account')),
      h('p', { class: 'muted small' }, 'Forgot your password? Ask the person who invited you for a reset link.'),
    ),
  );
  email.focus();
}

async function signupForm(root: HTMLElement, code: string, first = false): Promise<void> {
  let locked = '';
  let inviteOk = false;
  if (code) {
    shell(root, h('p', { class: 'muted auth-wait' }, h('span', { class: 'spinner sm' }), 'Checking your invite'));
    try {
      const info = await inviteInfo(code);
      inviteOk = info.valid;
      locked = info.email || '';
    } catch {
      inviteOk = false;
    }
  }
  const name = h('input', { class: 'input', autocomplete: 'name', required: true, maxlength: '60', 'aria-label': 'Your name' }) as HTMLInputElement;
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'username', required: true, maxlength: '120', 'aria-label': 'Email', inputmode: 'email', value: locked, readonly: !!locked }) as HTMLInputElement;
  const pw = passwordInput('pw', 'new-password');
  const pw2 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', required: true, maxlength: '200', 'aria-label': 'Password again' }) as HTMLInputElement;
  const codeIn = h('input', { class: 'input', autocomplete: 'off', maxlength: '20', 'aria-label': 'Invite code', placeholder: 'Optional', value: inviteOk ? code : '' }) as HTMLInputElement;
  const err = errorBox();
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, first ? 'Create the admin account' : 'Create account') as HTMLButtonElement;
  const form = h('form', { class: 'auth-form', novalidate: true, onsubmit: async (e: Event) => {
    e.preventDefault();
    err.clear();
    if (!name.value.trim()) return err.show('Enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) return err.show('Enter a valid email address.');
    const bad = checkPassword(pw.input.value);
    if (bad) return err.show(bad);
    if (pw.input.value !== pw2.value) return err.show('The two passwords are not the same.');
    const done = busy(btn, 'Creating your account');
    try {
      await signUp(name.value.trim(), email.value.trim(), pw.input.value, first ? '' : codeIn.value.trim());
      enter();
    } catch (x) {
      done();
      err.show(message(x));
    }
  } },
    field('Your name', name),
    field('Email', email, locked ? 'This invite is for this email.' : ''),
    field('Password', pw.wrap, 'At least 8 characters.'),
    field('Password again', pw2),
    first || inviteOk ? null : field('Invite code', codeIn, 'No code? Your account waits until the admin approves it.'),
    err.el,
    btn,
  );
  shell(root,
    h('h1', null, first ? 'Set up Shortlist' : 'Create your account'),
    first
      ? h('p', { class: 'muted' }, 'The admin account comes first. Use the admin email you saved during setup: as the admin, you invite everyone else.')
      : inviteOk
        ? h('div', { class: 'notice ok slim' }, icon('check'), h('div', null, 'Your invite is ready. Create your account to start.'))
        : code
          ? h('div', { class: 'notice warn slim' }, icon('alert'), h('div', null, 'This invite link has expired or was already used. You can still ask for access below, or ask for a new link.'))
          : h('p', { class: 'muted' }, 'Shortlist is invite only. With an invite code you are in straight away; without one, the admin approves your account first.'),
    form,
    first ? null : h('div', { class: 'auth-alt' }, h('p', null, 'Have an account? ', h('button', { class: 'link', type: 'button', onclick: () => { history.replaceState(null, '', location.pathname + '#/home'); signinForm(root); } }, 'Sign in'))),
  );
  name.focus();
}

function resetForm(root: HTMLElement, emailValue: string, token: string): void {
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'username', required: true, maxlength: '120', 'aria-label': 'Email', value: emailValue, readonly: !!emailValue }) as HTMLInputElement;
  const pw = passwordInput('pw', 'new-password');
  const pw2 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', required: true, maxlength: '200', 'aria-label': 'New password again' }) as HTMLInputElement;
  const err = errorBox();
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Save new password') as HTMLButtonElement;
  const form = h('form', { class: 'auth-form', novalidate: true, onsubmit: async (e: Event) => {
    e.preventDefault();
    err.clear();
    const bad = checkPassword(pw.input.value);
    if (bad) return err.show(bad);
    if (pw.input.value !== pw2.value) return err.show('The two passwords are not the same.');
    const done = busy(btn, 'Saving');
    try {
      if (session()) await endSession();
      await resetPassword(email.value.trim(), token, pw.input.value);
      enter();
    } catch (x) {
      done();
      err.show(message(x));
    }
  } }, field('Email', email), field('New password', pw.wrap, 'At least 8 characters.'), field('New password again', pw2), err.el, btn);
  shell(root,
    h('h1', null, 'Set a new password'),
    h('p', { class: 'muted' }, 'This link works once. After this, you sign in with the new password on every device.'),
    form,
  );
  pw.input.focus();
}

/** For an account that is waiting for approval, or paused. */
export function renderWaiting(root: HTMLElement, status: 'pending' | 'blocked'): void {
  const user = session()?.user;
  const err = errorBox();
  const check = h('button', { class: 'btn primary', onclick: async () => {
    err.clear();
    const done = busy(check as HTMLButtonElement, 'Checking');
    try {
      const u = await refreshMe();
      if (u && u.status === 'active') return enter();
      done();
      if (!u) return signOut();
      err.show(u.status === 'pending' ? 'Not approved yet. Check again later.' : 'This account is still paused.');
    } catch (x) {
      done();
      err.show(message(x));
    }
  } }, icon('repeat'), 'Check again');
  shell(root,
    h('div', { class: 'cta-icon' }, icon(status === 'pending' ? 'clock' : 'lock')),
    h('h1', null, status === 'pending' ? 'Waiting for approval' : 'This account is paused'),
    h('p', { class: 'muted' }, status === 'pending'
      ? 'Your request reached the admin' + (user ? ' as ' + user.email : '') + '. You can use Shortlist as soon as they approve it.'
      : 'The admin paused this account. Ask them if you think this is a mistake.'),
    err.el,
    h('div', { class: 'row-wrap' }, status === 'pending' ? check : null, h('button', { class: 'btn ghost', onclick: signOut }, icon('logout'), 'Sign out')),
  );
}

/** The first time an account opens on a device, its data comes down before the app shows. */
export function renderLoading(root: HTMLElement, text: string): void {
  shell(root, h('p', { class: 'muted auth-wait' }, h('span', { class: 'spinner sm' }), text));
}

export async function signOut(): Promise<void> {
  await endSession();
  wipePersonal();
  setSession(null);
  history.replaceState(null, '', location.pathname + '#/home');
  location.reload();
}
