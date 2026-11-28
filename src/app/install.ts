// Shortlist as an app on your phone: Add to Home Screen on iPhone and iPad, the browser's own install on Android
// and computers. Once added, it opens full screen from its icon like any other app.
import { h, icon, sheet, toast } from './ui.ts';
import { cloudMode, softRender } from './main.ts';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const I: { prompt: InstallPrompt | null; installed: boolean } = { prompt: null, installed: false };
const TIP_KEY = 'shortlist.installTip';

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    I.prompt = e as InstallPrompt;
    softRender();
  });
  window.addEventListener('appinstalled', () => {
    I.prompt = null;
    I.installed = true;
  });
}

/** True when Shortlist is running from its Home Screen icon or as an installed app. */
export function isStandalone(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

export type Platform = 'ios' | 'android' | 'desktop';

export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

function iosSafari(): boolean {
  return platform() === 'ios' && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(navigator.userAgent);
}

async function promptInstall(): Promise<void> {
  const p = I.prompt;
  if (!p) return;
  I.prompt = null;
  try {
    await p.prompt();
    const r = await p.userChoice;
    if (r.outcome === 'accepted') toast('Shortlist is installed. Open it from its icon.');
  } catch {
    /* the browser said no */
  }
  softRender();
}

/** What happens to your data in the app on your Home Screen. */
function dataLine(): string {
  return cloudMode()
    ? 'Open Shortlist from its new icon and sign in once. It opens full screen like an app, and everything stays in sync with your other devices.'
    : 'The Home Screen app keeps its own copy of your data. To bring your CV results and tracker across, use Download my data here and Import a backup there, both in Profile.';
}

function steps(): HTMLElement {
  const p = platform();
  if (p === 'ios') {
    if (!iosSafari()) {
      return h('div', { class: 'install-steps' },
        h('p', null, 'On iPhone and iPad, Safari makes the best Home Screen app. Open this page in Safari, then come back here for three quick steps.'),
        h('p', { class: 'muted small' }, dataLine()),
      );
    }
    return h('div', { class: 'install-steps' },
      h('ol', { class: 'steps-list' },
        h('li', null, 'Tap the ', h('b', null, 'More'), ' button (three dots) beside the address bar, then tap ', h('b', null, 'Share'), '. On older iPhones, tap the ', h('b', null, 'Share'), ' button at the bottom of the screen.'),
        h('li', null, 'Scroll down and tap ', h('b', null, 'Add to Home Screen'), '.'),
        h('li', null, 'Keep ', h('b', null, 'Open as Web App'), ' turned on, then tap ', h('b', null, 'Add'), '.'),
      ),
      h('p', { class: 'muted small' }, dataLine()),
    );
  }
  if (I.prompt) {
    return h('div', { class: 'install-steps' },
      h('p', null, p === 'desktop' ? 'Install Shortlist as an app on this computer. It gets its own window and icon.' : 'Install Shortlist on this phone. It opens full screen from its icon.'),
      h('div', { class: 'row-wrap' }, h('button', { class: 'btn primary', onclick: promptInstall }, icon('download'), 'Install Shortlist')),
      h('p', { class: 'muted small' }, dataLine()),
    );
  }
  if (p === 'android') {
    return h('div', { class: 'install-steps' },
      h('ol', { class: 'steps-list' },
        h('li', null, 'In Chrome, tap the ', h('b', null, 'three dots'), ' menu at the top right.'),
        h('li', null, 'Tap ', h('b', null, 'Add to Home screen'), ', then ', h('b', null, 'Install'), '.'),
      ),
      h('p', { class: 'muted small' }, dataLine()),
    );
  }
  return h('div', { class: 'install-steps' },
    h('p', null, 'On your iPhone, open this same address in Safari. On a computer, Chrome and Edge show an install button at the right end of the address bar.'),
    h('p', { class: 'muted small' }, dataLine()),
  );
}

/** The Profile card: how to put Shortlist on your Home Screen. Hidden when it already runs from there. */
export function installCard(): HTMLElement | null {
  if (isStandalone()) return null;
  return h('section', { class: 'card install-card' },
    h('div', { class: 'card-head' }, h('h2', null, platform() === 'desktop' ? 'Shortlist on your phone' : 'Add Shortlist to your Home Screen'), icon('phone', 'ico muted')),
    steps(),
  );
}

function dismissed(): boolean {
  try {
    return localStorage.getItem(TIP_KEY) === '1';
  } catch {
    return false;
  }
}

/** A small card on For you, on phones only, until you add Shortlist or close the card. */
export function installTip(): HTMLElement | null {
  if (isStandalone() || I.installed || platform() === 'desktop' || dismissed()) return null;
  const el = h('section', { class: 'card install-tip' },
    h('span', { class: 'install-tip-ico' }, icon('phone')),
    h('div', { class: 'grow' },
      h('b', null, 'Use Shortlist like an app'),
      h('span', { class: 'muted small' }, 'Add it to your Home Screen. It opens full screen from its own icon.'),
    ),
    h('button', { class: 'btn small', onclick: () => {
      const s = sheet('Add Shortlist to your Home Screen');
      s.body.append(steps(), h('div', { class: 'row-end' }, h('button', { class: 'btn primary', onclick: () => s.close() }, 'Done')));
    } }, 'Show me how'),
    h('button', { class: 'icon-btn', 'aria-label': 'Close this tip', title: 'Close', onclick: () => {
      try {
        localStorage.setItem(TIP_KEY, '1');
      } catch {
        /* private mode */
      }
      el.remove();
    } }, icon('close')),
  );
  return el;
}
