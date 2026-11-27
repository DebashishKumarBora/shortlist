// Settings: look and feel, your data, hidden items, and what is coming next.
import { h, icon, toast, sheet } from '../ui.ts';
import { S, rerender, refreshJobs, nav } from '../main.ts';
import { store } from '../store.ts';
import { openWorkSheet, countryName } from './work.ts';

export function applyTheme(t: string): void {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0f14' : '#f4f6f8');
}

export function renderSettings(view: HTMLElement): void {
  const theme = store.theme();
  const seg = (v: string, label: string, ico: string) => h('button', { class: 'seg' + (theme === v ? ' on' : ''), 'aria-pressed': theme === v ? 'true' : 'false', onclick: () => { store.setTheme(v); applyTheme(v); rerender(); } }, icon(ico, 'ico ico-xs'), label);
  view.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Settings'))),
    h('section', { class: 'card' },
      h('h2', null, 'Where you can work'),
      h('p', { class: 'muted' }, S.work?.countries.length
        ? 'Showing jobs in ' + S.work.countries.map(countryName).join(', ') + ', plus remote jobs that hire there. Remote jobs limited to other countries are left out.'
        : S.work ? 'Showing every job worldwide.' : 'Not set yet. Pick where you can work to see only jobs you can apply to.'),
      h('button', { class: 'btn', onclick: openWorkSheet }, icon('pin'), S.work?.countries.length ? 'Change countries' : 'Pick countries'),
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
      h('p', { class: 'muted' }, 'Your CV results, facts, tailored CVs, searches, saved and hidden jobs live only in this browser. There is no account and no server copy. To move them to another phone or computer, download your data there and import it here. Your CV file itself is not in the backup: add it again in the ATS check.'),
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
        h('button', { class: 'btn danger', onclick: () => {
          const s = sheet('Delete everything?');
          s.body.append(
            h('p', null, 'This removes your CV results, facts, tailored CVs, saved searches, saved jobs and hidden jobs from this browser. It cannot be undone.'),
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
        step(false, 'Phase 3: Apply with approval', 'A browser extension fills applications. You approve each batch on your phone with a passkey. Every application keeps a screenshot as proof. LinkedIn, Indeed and Naukri jobs come in here, from your own browser.'),
        step(false, 'Phase 4: Recruiter outreach', 'A few personal emails from your own Gmail, approved one by one, with a shared do-not-contact list.'),
        step(false, 'Phase 5: Interviews and insights', 'Interview prep packs, and which CV versions and sites actually win interviews.'),
      ),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'About'),
      h('p', null, 'Shortlist reads public job feeds that companies publish for their own career pages, and links back to the original posting. Listings from Remotive and Arbeitnow are credited with a link to each original.'),
      h('p', { class: 'muted' }, 'Version 0.2, Phase 2. ', h('a', { href: 'https://debashishkumarbora.github.io/', target: '_blank', rel: 'noopener' }, 'Made by Debashish Kumar Bora'), '.'),
    ),
  );
}

function step(done: boolean, title: string, text: string): HTMLElement {
  return h('li', { class: done ? 'done' : '' }, h('span', { class: 'rm-dot' }, done ? icon('check', 'ico ico-xs') : null), h('div', null, h('b', null, title), h('p', { class: 'muted' }, text)));
}
