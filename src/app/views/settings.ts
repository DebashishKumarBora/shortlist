// Profile: your CV, where you work, how the app looks, your data and what is coming next.
import { h, icon, toast, sheet, ring, timeAgo } from '../ui.ts';
import { S, rerender, refreshJobs, nav, setCv, cloudMode, paintAccount } from '../main.ts';
import { me, setSession, CloudError } from '../cloud/api.ts';
import { changePassword, deleteAccount, renameMe, checkPassword } from '../cloud/auth.ts';
import { syncState, flush, wipePersonal } from '../cloud/sync.ts';
import { signOut } from './auth.ts';
import { store } from '../store.ts';
import { openWorkSheet, countryName } from './work.ts';
import { cvJob, importCv } from '../cv.ts';
import { uploadZone, progressCard } from './upload.ts';
import { installCard } from '../install.ts';
import { helperVersion } from '../helper.ts';

export function applyTheme(t: string): void {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0f14' : '#f4f6f8');
}

function cvSection(): HTMLElement {
  if (cvJob.active) return progressCard();
  if (!S.cv) {
    return h('section', { class: 'card' },
      h('h2', null, 'Your CV'),
      h('p', { class: 'muted' }, 'Add it once to see your match on every job, today’s top picks and one-tap apply kits.'),
      uploadZone({ compact: true }),
    );
  }
  const r = S.cv.report;
  return h('section', { class: 'card profile-cv' },
    h('div', { class: 'card-head' }, h('h2', null, 'Your CV'), h('span', { class: 'muted small' }, 'Checked ' + timeAgo(S.cv.at))),
    h('div', { class: 'pcv-row' },
      h('div', { class: 'pcv-file' }, icon('doc'), h('div', null, h('b', null, r.file.name), h('span', { class: 'muted small' }, r.file.pages + (r.file.pages === 1 ? ' page, ' : ' pages, ') + r.file.words + ' words'))),
      h('div', { class: 'score-pair' },
        h('div', null, ring(r.readability.score, 48, 'ATS readability'), h('span', null, 'ATS readability')),
        h('div', null, ring(r.appeal.score, 48, 'Recruiter appeal'), h('span', null, 'Recruiter appeal')),
      ),
    ),
    h('div', { class: 'row-wrap' },
      h('button', { class: 'btn', onclick: () => nav('ats') }, icon('ats'), 'ATS check'),
      h('button', { class: 'btn', onclick: () => nav('studio?tab=facts') }, icon('studio'), 'My facts'),
      h('label', { class: 'btn' }, icon('upload'), 'Replace', h('input', { type: 'file', accept: '.pdf,.docx,.txt,.doc', class: 'sr', 'aria-label': 'Replace your CV', onchange: (e: Event) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importCv(f, f.name); } })),
      h('button', { class: 'btn ghost', onclick: () => { setCv(null); rerender(); refreshJobs(); toast('CV removed from this device'); } }, icon('trash'), 'Remove'),
    ),
  );
}

function accountCard(): HTMLElement | null {
  const u = me();
  if (!cloudMode() || !u) return null;
  const st = syncState();
  const syncText = st.status === 'offline'
    ? 'Offline. ' + (st.waiting ? st.waiting + (st.waiting === 1 ? ' change waits' : ' changes wait') + ' to sync.' : 'Changes sync when you are back online.')
    : st.status === 'error' ? st.message || 'Sync paused for a moment.'
      : st.waiting ? st.waiting + (st.waiting === 1 ? ' change' : ' changes') + ' syncing now.'
        : st.lastSync ? 'Everything synced ' + timeAgo(Math.floor(st.lastSync / 1000)) + '.' : 'Connecting to your account.';
  const nameIn = h('input', { class: 'input', value: u.name, maxlength: '60', 'aria-label': 'Your name', onchange: async () => {
    const v = nameIn.value.trim();
    if (!v || v === u.name) return;
    try {
      await renameMe(v);
      paintAccount();
      toast('Name saved');
    } catch (e) {
      toast(e instanceof CloudError ? e.message : 'The name could not be saved.');
    }
  } }) as HTMLInputElement;
  return h('section', { class: 'card account-card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Account'), u.role === 'admin' ? h('span', { class: 'tag good' }, 'Admin') : null),
    h('div', { class: 'acct-row' },
      h('span', { class: 'admin-av lg' }, u.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('')),
      h('div', { class: 'grow' }, h('b', null, u.name), h('span', { class: 'muted small break' }, u.email)),
    ),
    h('p', { class: 'sync-line' + (st.status === 'offline' || st.status === 'error' ? ' warn' : '') }, icon(st.status === 'offline' || st.status === 'error' ? 'alert' : 'cloud', 'ico ico-sm'), h('span', null, syncText + ' Your data is the same on every device you sign in on.')),
    h('label', { class: 'field' }, h('span', null, 'Your name'), nameIn),
    h('div', { class: 'row-wrap' },
      u.role === 'admin' ? h('button', { class: 'btn primary', onclick: () => nav('admin') }, icon('users'), 'Admin') : null,
      h('button', { class: 'btn', onclick: passwordSheet }, icon('key'), 'Change password'),
      h('button', { class: 'btn', onclick: signOutFlow }, icon('logout'), 'Sign out'),
      u.role === 'admin' ? null : h('button', { class: 'btn ghost', onclick: deleteSheet }, icon('trash'), 'Delete account'),
    ),
  );
}

async function signOutFlow(): Promise<void> {
  toast('Saving your last changes');
  if (await flush()) return signOut();
  const n = syncState().waiting;
  const s = sheet('Sign out with changes unsynced?');
  s.body.append(
    h('p', null, n + (n === 1 ? ' change has' : ' changes have') + ' not reached your account yet, probably because you are offline. If you sign out now, ' + (n === 1 ? 'it is' : 'they are') + ' lost.'),
    h('div', { class: 'row-end' },
      h('button', { class: 'btn primary', onclick: () => s.close() }, 'Stay signed in'),
      h('button', { class: 'btn ghost', onclick: () => signOut() }, 'Sign out anyway'),
    ),
  );
}

function passwordSheet(): void {
  const s = sheet('Change password');
  const cur = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', 'aria-label': 'Current password' }) as HTMLInputElement;
  const next = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'aria-label': 'New password' }) as HTMLInputElement;
  const again = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'aria-label': 'New password again' }) as HTMLInputElement;
  const err = h('p', { class: 'form-error', role: 'alert' });
  const btn = h('button', { class: 'btn primary', onclick: async () => {
    err.textContent = '';
    const bad = checkPassword(next.value);
    if (bad) return void (err.textContent = bad);
    if (next.value !== again.value) return void (err.textContent = 'The two new passwords are not the same.');
    (btn as HTMLButtonElement).disabled = true;
    btn.textContent = 'Saving';
    try {
      await changePassword(cur.value, next.value);
      s.close();
      toast('Password changed. Your other devices sign in again.');
    } catch (e) {
      err.textContent = e instanceof CloudError ? e.message : 'The password could not be changed.';
      (btn as HTMLButtonElement).disabled = false;
      btn.textContent = 'Save new password';
    }
  } }, 'Save new password');
  s.body.append(
    h('label', { class: 'field' }, h('span', null, 'Current password'), cur),
    h('label', { class: 'field' }, h('span', null, 'New password'), next, h('small', { class: 'muted' }, 'At least 8 characters.')),
    h('label', { class: 'field' }, h('span', null, 'New password again'), again),
    err,
    h('div', { class: 'row-end' }, h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Cancel'), btn),
  );
  cur.focus();
}

function deleteSheet(): void {
  const s = sheet('Delete your account?');
  const pw = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', 'aria-label': 'Your password' }) as HTMLInputElement;
  const err = h('p', { class: 'form-error', role: 'alert' });
  s.body.append(
    h('p', null, 'This deletes your account and everything in it, on every device: CV results, facts, tailored CVs and tracker. It cannot be undone. Download your data first if you want a copy.'),
    h('label', { class: 'field' }, h('span', null, 'Your password'), pw),
    err,
    h('div', { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Keep my account'),
      h('button', { class: 'btn danger', onclick: async () => {
        err.textContent = '';
        try {
          await deleteAccount(pw.value);
          wipePersonal();
          setSession(null);
          location.reload();
        } catch (e) {
          err.textContent = e instanceof CloudError ? e.message : 'The account could not be deleted.';
        }
      } }, icon('trash'), 'Delete account'),
    ),
  );
  pw.focus();
}

export function renderSettings(view: HTMLElement): void {
  const theme = store.theme();
  const seg = (v: string, label: string, ico: string) => h('button', { class: 'seg' + (theme === v ? ' on' : ''), 'aria-pressed': theme === v ? 'true' : 'false', onclick: () => { store.setTheme(v); applyTheme(v); rerender(); } }, icon(ico, 'ico ico-xs'), label);
  view.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Profile'), h('p', { class: 'muted' }, cloudMode() ? 'Your account, your CV, where you work and how Shortlist looks.' : 'Your CV, where you work and how Shortlist looks. Everything stays in this browser.'))),
    accountCard() || h('span', { hidden: true }),
    h('button', { class: 'card apply-strip guide-strip', onclick: () => nav('guide') },
      h('span', { class: 'apply-strip-ico' }, icon('book')),
      h('span', { class: 'grow' }, h('b', null, 'How to use Shortlist'), h('span', { class: 'muted small' }, 'The handbook: every page explained with pictures, from your first CV to your offer.')),
      icon('chevron', 'ico ico-sm'),
    ),
    installCard() || h('span', { hidden: true }),
    cvSection(),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Apply with the helper'), helperVersion() ? h('span', { class: 'tag good' }, 'Connected') : null),
      h('p', { class: 'muted' }, helperVersion()
        ? 'The Shortlist helper is in this browser. It fills application forms from your approved kits, and you press Submit.'
        : 'Approve kits on any device. The free Shortlist helper for Chrome or Edge on your computer fills each application form from your kit, and you press Submit.'),
      h('div', { class: 'row-wrap' }, h('button', { class: 'btn', onclick: () => nav('apply') }, icon('send'), 'Open Apply')),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Where you can work'),
      h('p', { class: 'muted' }, S.work?.countries.length
        ? 'Showing jobs in ' + S.work.countries.map(countryName).join(', ') + ', plus remote jobs that hire there. Remote jobs limited to other countries are left out.'
        : S.work ? 'Showing every job worldwide.' : 'Not set yet. Pick where you can work to see only jobs you can apply to.'),
      h('button', { class: 'btn', onclick: openWorkSheet }, icon('pin'), S.work?.countries.length ? 'Change countries' : 'Pick countries'),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Company logos'),
      h('label', { class: 'toggle' },
        h('span', null, 'Show company logos', h('small', null, 'Loaded from Google’s free site icon service using each company’s website. Off shows initials only, and no page asks another site for anything.')),
        h('input', { type: 'checkbox', role: 'switch', checked: S.logos, 'aria-label': 'Show company logos', onchange: (e: Event) => { S.logos = (e.target as HTMLInputElement).checked; store.setLogos(S.logos); toast(S.logos ? 'Company logos on' : 'Initials only'); } }),
      ),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Job sources'),
      h('p', { class: 'muted' }, 'The career sites and job boards the radar reads every hour, and where you add a company.'),
      h('button', { class: 'btn', onclick: () => nav('sources') }, icon('sources'), 'Open sources'),
    ),
    h('section', { class: 'card' }, h('h2', null, 'Appearance'), h('div', { class: 'segs' }, seg('system', 'Match device', 'settings'), seg('light', 'Light', 'sun'), seg('dark', 'Dark', 'moon'))),
    h('section', { class: 'card' },
      h('h2', null, 'Hidden jobs and companies'),
      h('p', { class: 'muted' }, S.hidden.size + ' jobs hidden. ' + S.hiddenCo.size + ' companies hidden.'),
      S.hiddenCo.size ? h('div', { class: 'tokens' }, ...Array.from(S.hiddenCo).map((c) => h('span', { class: 'token' }, c, h('button', { 'aria-label': 'Show ' + c + ' again', onclick: () => { S.hiddenCo.delete(c); store.setHiddenCompanies(Array.from(S.hiddenCo)); refreshJobs(); rerender(); } }, icon('close', 'ico ico-xs'))))) : null,
      S.hidden.size ? h('button', { class: 'btn', onclick: () => { S.hidden.clear(); store.setHidden([]); refreshJobs(); rerender(); toast('Hidden jobs are back'); } }, 'Show hidden jobs again') : null,
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Your data'),
      h('p', { class: 'muted' }, cloudMode()
        ? 'Your CV results, facts, tailored CVs, tracker, searches and hidden jobs are saved to your account and sync to every device you sign in on. The admin sees your name, email and how many items you saved, never what is in them. Download a copy any time.'
        : 'Your CV results, facts, tailored CVs, tracker, searches and hidden jobs live only in this browser. There is no account and no server copy. To move them to another phone or computer, download your data here and import it there. Your CV file itself is not in the backup: add it again on the new device.'),
      h('div', { class: 'row-wrap' },
        h('button', { class: 'btn', onclick: () => {
          const blob = new Blob([JSON.stringify(store.exportAll(), null, 2)], { type: 'application/json' });
          const a = h('a', { href: URL.createObjectURL(blob), download: 'shortlist-data.json' }) as HTMLAnchorElement;
          document.body.appendChild(a);
          a.click();
          a.remove();
        } }, icon('download'), 'Download my data'),
        h('label', { class: 'btn' }, icon('upload'), 'Import a backup', h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', onchange: async (e: Event) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (!file) return;
          try {
            const done = store.importAll(JSON.parse(await file.text()));
            toast(done.length ? 'Restored: ' + done.join(', ') + '. Reloading.' : 'Nothing to restore in that file.');
            if (done.length) window.setTimeout(() => location.reload(), 1200);
          } catch (err) {
            toast((err as Error).message || 'That file could not be read.');
          }
        } })),
        cloudMode() ? null : h('button', { class: 'btn danger', onclick: () => {
          const s = sheet('Delete everything?');
          s.body.append(
            h('p', null, 'This removes your CV results, facts, tailored CVs, tracker, saved searches and hidden jobs from this browser. It cannot be undone.'),
            h('div', { class: 'row-end' },
              h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Keep my data'),
              h('button', { class: 'btn danger', onclick: () => { store.wipe(); location.reload(); } }, icon('trash'), 'Delete everything'),
            ),
          );
        } }, icon('trash'), 'Delete everything'),
      ),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'What is coming'),
      h('ol', { class: 'roadmap' },
        step(true, 'Phase 1: Job Radar and ATS check', 'Hourly search across company career sites, filters, saved searches, and a CV check that reads like strict, standard and smart parsers.'),
        step(true, 'Phase 2: CV studio', 'A tailored CV and cover letter for each job, written only from facts you confirm, with a truth check, a visible diff and files proven to read cleanly.'),
        step(true, 'For you', 'Your match on every job with the reason, today’s top 10, company pages, a tracker for every application and a one-tap apply kit.'),
        step(true, 'Phase 3: Apply with approval', 'You approve each kit on any device. The Shortlist helper fills the form on Greenhouse, Lever, Ashby, Workable, Workday and most company career sites, you press Submit, and the site’s confirmation is kept as proof. LinkedIn and Naukri jobs stay manual: those sites ban automated applying.'),
        step(true, 'Accounts and sync', 'Your own sign-in, the same data on your phone and computer, invite-only for friends, and a Home Screen app on iPhone.'),
        step(true, 'Phase 4: Recruiter outreach', 'Emails from your own Gmail in the recipient\u2019s working hours, follow-ups that stop when they reply, replies sorted, Autopilot, a morning email and a shared do-not-contact list.'),
        step(true, 'Phase 5: Interviews and insights', 'Likely questions for each job, your stories, spoken practice with feedback, a thank-you that sends itself, and insights on what wins you interviews.'),
        step(false, 'Next: save jobs from any site', 'A Save to Shortlist button in the helper for LinkedIn, Indeed, Naukri, Glassdoor, Foundit and Wellfound job pages you open yourself.'),
      ),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'About'),
      h('p', null, 'Shortlist reads public job feeds that companies publish for their own career pages, and links back to the original posting. Listings from job boards are credited with a link to each original.'),
      h('p', { class: 'muted' }, 'Version 0.5. ', h('a', { href: 'https://debashishkumarbora.github.io/', target: '_blank', rel: 'noopener' }, 'Made by Debashish Kumar Bora'), '.'),
    ),
  );
}

function step(done: boolean, title: string, text: string): HTMLElement {
  return h('li', { class: done ? 'done' : '' }, h('span', { class: 'rm-dot' }, done ? icon('check', 'ico ico-xs') : null), h('div', null, h('b', null, title), h('p', { class: 'muted' }, text)));
}
