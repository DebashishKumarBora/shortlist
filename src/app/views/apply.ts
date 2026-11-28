// Apply: approve jobs on any device, send them from a computer with the Shortlist helper. The helper fills each
// form with your tailored CV, cover letter and answers; you check it and press Submit. When the site confirms,
// the job moves to Applied on your tracker with the time and the site's own words as proof.
import { h, icon, sheet, toast, timeAgo, fmtInt } from '../ui.ts';
import { S, nav, rerender, home } from '../main.ts';
import { studioStore, type Variant } from '../studio-store.ts';
import { companyMark } from './cards.ts';
import { countryName } from './work.ts';
import { buildKit } from '../../studio/kit.ts';
import { newId } from '../../studio/facts.ts';
import { detailOf, rowById } from '../data.ts';
import { buildFeed, digest, feedReady, loadFeed } from '../feed.ts';
import { helperVersion, sendToHelper, shareProfile } from '../helper.ts';
import { applyProfile, profileFromFacts, saveProfileOverrides, answers, saveAnswers, missingDetails, proofs, buildPacket, type ApplyProfile, type Answers } from '../apply.ts';
import { ensureFacts } from './studio.ts';

const BUSY: { batch: string } = { batch: '' };

/** Chrome, Edge and other Chromium browsers on a computer can run the helper. */
export function helperCapable(): boolean {
  const ua = navigator.userAgent;
  return /Chrome\/|Chromium\//.test(ua) && !/Mobile|Android|iPhone|iPad|CriOS|EdgiOS/.test(ua);
}

export function renderApply(view: HTMLElement): void {
  const all = studioStore.variants();
  const ready = all.filter((v) => v.status === 'ready');
  const drafts = all.filter((v) => v.status === 'draft');
  const sent = proofs();
  view.append(h('div', { class: 'page-head' },
    h('div', null,
      h('h1', null, 'Apply'),
      h('p', { class: 'muted' }, 'Approve jobs on any device. Send them from your computer with the Shortlist helper: it fills each form with your tailored CV and answers, then you check it and press Submit.'),
    ),
  ));
  view.append(helperCard());
  view.append(detailsCard());
  view.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Approved, ready to send'), h('span', { class: 'pill' + (ready.length ? ' new' : '') }, String(ready.length))),
    ready.length
      ? h('div', { class: 'apply-list' }, ...ready.map((v) => kitRow(v, 'ready')))
      : h('p', { class: 'muted' }, 'Nothing approved yet. Open a job, tap Apply kit, check it and tap Approved. Or make kits for your top picks below.'),
    ready.filter((v) => v.job.url).length > 1 && helperVersion() ? h('div', { class: 'row-wrap' }, h('button', { class: 'btn primary', onclick: () => applyNow(ready.filter((v) => v.job.url)[0]) }, icon('send'), 'Apply to the next one')) : null,
  ));
  if (drafts.length) {
    view.append(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Kits to approve'), drafts.length > 1 ? h('button', { class: 'link', onclick: () => approveAll(drafts) }, 'Approve all ' + drafts.length) : null),
      h('div', { class: 'apply-list' }, ...drafts.slice(0, 30).map((v) => kitRow(v, 'draft'))),
    ));
  }
  view.append(batchCard());
  view.append(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Sent with the helper'), h('span', { class: 'muted small' }, fmtInt(sent.length))),
    sent.length
      ? h('div', { class: 'apply-list' }, ...sent.slice(0, 40).map((p) => h('div', { class: 'apply-row' },
          companyMark(p.company || p.title, 40),
          h('div', { class: 'grow' },
            h('b', null, p.title),
            h('span', { class: 'muted small' }, (p.company ? p.company + ', ' : '') + 'confirmed ' + timeAgo(Math.floor(p.at / 1000))),
            p.text ? h('span', { class: 'proof-text small' }, icon('check', 'ico ico-xs'), h('span', null, 'The site said: "' + p.text + '"')) : null,
            p.shot ? h('span', { class: 'muted small' }, 'A screenshot is saved in the helper on the computer you used.') : null,
          ),
          p.url ? h('a', { class: 'btn small', href: p.url, target: '_blank', rel: 'noopener' }, icon('link', 'ico ico-xs'), 'Open') : null,
        )))
      : h('p', { class: 'muted' }, 'When a site confirms an application the helper filled, it shows here with the time and the site\'s own words, and the job moves to Applied on your tracker.'),
  ));
}

/** The way to the Apply page from the tracker, when kits are waiting. On phones this is how you get there. */
export function applyStrip(): HTMLElement | null {
  const all = studioStore.variants();
  const ready = all.filter((v) => v.status === 'ready').length;
  const drafts = all.filter((v) => v.status === 'draft').length;
  if (!ready && !drafts) return null;
  const parts = [
    ready ? ready + (ready === 1 ? ' approved kit ready to send' : ' approved kits ready to send') : '',
    drafts ? drafts + (drafts === 1 ? ' kit to approve' : ' kits to approve') : '',
  ].filter(Boolean);
  return h('button', { class: 'card apply-strip', onclick: () => nav('apply') },
    h('span', { class: 'apply-strip-ico' }, icon('send')),
    h('span', { class: 'grow' }, h('b', null, 'Apply queue'), h('span', { class: 'muted small' }, parts.join('. ') + '.')),
    icon('chevron', 'ico ico-sm'),
  );
}

function helperCard(): HTMLElement {
  const ver = helperVersion();
  if (ver) {
    return h('section', { class: 'card helper-card on' },
      h('div', { class: 'helper-head' }, h('span', { class: 'helper-dot' }), h('h2', null, 'Helper connected'), h('span', { class: 'muted small' }, 'Version ' + ver)),
      h('p', { class: 'muted' }, 'It fills Greenhouse, Lever, Ashby, Workable, SmartRecruiters and Recruitee forms, and most company career sites. On Workday it fills each step after you sign in there. It never presses Submit for you.'),
    );
  }
  if (!helperCapable()) {
    return h('section', { class: 'card helper-card' },
      h('div', { class: 'helper-head' }, icon('phone', 'ico'), h('h2', null, 'Approve here, send from your computer')),
      h('p', { class: 'muted' }, 'Phones cannot run browser extensions. Approve kits here, then open Shortlist in Chrome or Edge on your computer, where the helper sends them.'),
    );
  }
  return h('section', { class: 'card helper-card' },
    h('div', { class: 'helper-head' }, icon('puzzle', 'ico'), h('h2', null, 'Add the Shortlist helper')),
    h('p', { class: 'muted' }, 'A free extension for Chrome or Edge. It fills application forms from your kit, flags anything it is not sure about, and saves proof when the site confirms. About two minutes to add.'),
    h('ol', { class: 'steps-list' },
      h('li', null, 'Download the helper and unzip it.'),
      h('li', null, 'Open ', h('b', null, 'chrome://extensions'), ' (in Edge: ', h('b', null, 'edge://extensions'), ') and turn on ', h('b', null, 'Developer mode'), '.'),
      h('li', null, 'Click ', h('b', null, 'Load unpacked'), ' and choose the unzipped ', h('b', null, 'shortlist-helper'), ' folder.'),
      h('li', null, 'Come back here and refresh the page.'),
    ),
    h('div', { class: 'row-wrap' }, h('a', { class: 'btn primary', href: 'shortlist-helper.zip', download: 'shortlist-helper.zip' }, icon('download'), 'Download the helper')),
  );
}

function detailsCard(): HTMLElement {
  const p = applyProfile();
  const a = answers();
  const miss = missingDetails(p, a);
  const line = [p.fullName, p.email, p.phone, [p.city, p.country].filter(Boolean).join(', ')].filter(Boolean).join('. ');
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Your details for forms'), h('button', { class: 'link', onclick: detailsSheet }, 'Edit')),
    h('p', { class: 'small' }, line || 'Not set yet.'),
    h('p', { class: 'muted small' }, [
      a.noticePeriod ? 'Notice period: ' + a.noticePeriod : '',
      a.expectedSalary ? 'Expected pay: ' + a.expectedSalary : '',
      a.workAuth ? (a.workAuth === 'yes' ? 'Can work in ' : 'Cannot work in ') + (home().map(countryName).join(' or ') || 'your country') : '',
      a.custom.length ? a.custom.length + (a.custom.length === 1 ? ' saved answer' : ' saved answers') : '',
    ].filter(Boolean).join('. ') || 'Add your notice period, expected pay and work rights once. Forms ask for them all the time.'),
    miss.length ? h('div', { class: 'notice warn slim' }, icon('alert'), h('div', null, 'Missing: ' + miss.join(', ') + '. ', h('button', { class: 'link', onclick: detailsSheet }, 'Add them'))) : null,
  );
}

function kitRow(v: Variant, mode: 'ready' | 'draft'): HTMLElement {
  return h('div', { class: 'apply-row' },
    companyMark(v.job.company || v.job.title, 40),
    h('div', { class: 'grow' },
      h('b', null, v.job.title),
      h('span', { class: 'muted small' }, [v.job.company, v.job.location].filter(Boolean).join(', ') || 'Pasted job'),
      v.score ? h('span', { class: 'small' }, 'ATS match ' + v.score.after + (v.score.after > v.score.before ? ', up ' + (v.score.after - v.score.before) : '')) : null,
    ),
    h('div', { class: 'apply-actions' },
      mode === 'ready' && helperVersion() && v.job.url ? h('button', { class: 'btn small primary', onclick: () => applyNow(v) }, icon('send', 'ico ico-xs'), 'Apply') : null,
      mode === 'ready' && !v.job.url ? h('button', { class: 'btn small', onclick: () => nav('studio?v=' + v.id) }, icon('link', 'ico ico-xs'), 'Add the job link') : null,
      mode === 'draft' ? h('button', { class: 'btn small primary', onclick: () => approve(v) }, icon('check', 'ico ico-xs'), 'Approve') : null,
      h('button', { class: 'btn small', onclick: () => nav('studio?v=' + v.id) }, 'Open kit'),
      mode === 'ready' ? h('button', { class: 'icon-btn', 'aria-label': 'Back to kits to approve', title: 'Back to kits to approve', onclick: () => { v.status = 'draft'; studioStore.saveVariant(v); rerender(); } }, icon('undo')) : null,
    ),
  );
}

/** Approves a kit after its truth check passes. */
function approve(v: Variant, quiet = false): boolean {
  const f = studioStore.facts();
  if (!f) return false;
  const kit = buildKit(f, v);
  if (!kit.truth.ok || !kit.letterTruth.ok) {
    if (!quiet) {
      toast('The truth check blocked a line in this kit. Fix it in the kit first.');
      nav('studio?v=' + v.id);
    }
    return false;
  }
  v.status = 'ready';
  studioStore.saveVariant(v);
  if (!quiet) {
    toast('Approved. It is in your apply queue.');
    rerender();
  }
  return true;
}

function approveAll(list: Variant[]): void {
  let ok = 0;
  for (const v of list) if (approve(v, true)) ok++;
  toast(ok + (ok === 1 ? ' kit approved' : ' kits approved') + (ok < list.length ? '. ' + (list.length - ok) + ' need a fix first: open them to see why.' : '.'));
  rerender();
}

/** Hands an approved kit to the helper, which opens the job's form in a new tab and fills it. */
export async function applyNow(v: Variant): Promise<void> {
  const missing = missingDetails();
  if (missing.length) toast('Tip: add ' + missing.slice(0, 2).join(' and ') + ' in your details, so the helper can fill them.');
  const built = buildPacket(v);
  if (!built.ok) {
    toast(built.why);
    return;
  }
  const r = await sendToHelper(built.packet);
  if (!r.ok) {
    toast(r.why || 'The helper could not open the job.');
    return;
  }
  toast('Opened ' + (v.job.company || 'the job') + ' in a new tab. Check every answer there, then press Submit.');
}

function batchCard(): HTMLElement | Text {
  if (!S.cv) return document.createTextNode('');
  if (!feedReady()) {
    loadFeed().then(() => S.route === 'apply' && rerender());
    return document.createTextNode('');
  }
  const picks = digest(buildFeed(), 10).list.filter((x) => !studioStore.variantFor(x.r.id)).slice(0, 5);
  if (!picks.length) return document.createTextNode('');
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Kits for your top picks'), h('span', { class: 'muted small' }, picks.length + ' without a kit')),
    h('div', { class: 'apply-list compact' }, ...picks.map((x) => h('div', { class: 'apply-row' }, companyMark(x.r.company, 32), h('div', { class: 'grow' }, h('b', null, x.r.title), h('span', { class: 'muted small' }, x.r.company + (x.m ? ', ' + x.m.score + ' match' : '')))))),
    h('div', { class: 'row-wrap' },
      h('button', { class: 'btn primary', disabled: !!BUSY.batch, onclick: () => makeKits(picks.map((x) => x.r.id)) }, BUSY.batch ? h('span', { class: 'spinner sm' }) : icon('studio'), BUSY.batch || 'Make ' + (picks.length === 1 ? 'a kit' : picks.length + ' kits')),
      h('span', { class: 'muted small' }, 'Each one is tailored from your facts and truth checked. You approve them next.'),
    ),
  );
}

async function makeKits(ids: string[]): Promise<void> {
  if (BUSY.batch) return;
  if (!ensureFacts()) {
    toast('Add your CV first.');
    return;
  }
  let made = 0;
  let skipped = 0;
  for (let i = 0; i < ids.length; i++) {
    BUSY.batch = 'Making kit ' + (i + 1) + ' of ' + ids.length;
    rerender();
    const r = rowById(ids[i]);
    if (!r || studioStore.variantFor(ids[i])) continue;
    const d = await detailOf(r.id);
    const text = [d?.r ? 'Requirements\n' + d.r : '', d?.d || ''].join('\n').trim();
    if (text.length < 60) {
      skipped++;
      continue;
    }
    const now = Math.floor(Date.now() / 1000);
    studioStore.saveVariant({ id: newId('v'), jobId: r.id, job: { id: r.id, title: r.title, company: r.company, text, url: d?.a || d?.u, location: r.loc }, createdAt: now, updatedAt: now, status: 'draft', opts: {}, tone: studioStore.prefs().tone });
    made++;
  }
  BUSY.batch = '';
  toast(made + (made === 1 ? ' kit ready to approve' : ' kits ready to approve') + (skipped ? '. ' + skipped + ' had no description yet.' : '.'));
  rerender();
}

function detailsSheet(): void {
  const base = profileFromFacts();
  const p = applyProfile();
  const a = answers();
  const s = sheet('Your details for forms', { wide: true });
  const inputs = new Map<keyof ApplyProfile, HTMLInputElement>();
  const text = (k: keyof ApplyProfile, label: string, type = 'text', auto = '') => {
    const el = h('input', { class: 'input', type, value: p[k], autocomplete: auto || 'off', 'aria-label': label, maxlength: '200', placeholder: base[k] || '' }) as HTMLInputElement;
    inputs.set(k, el);
    return h('label', { class: 'field' }, h('span', null, label), el);
  };
  const pick = (value: string, label: string, opts: [string, string][]) => {
    const el = h('select', { class: 'select', 'aria-label': label }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === value }, l))) as HTMLSelectElement;
    return { el, field: h('label', { class: 'field' }, h('span', null, label), el) };
  };
  const where = home().map(countryName).join(' or ') || 'your country';
  const auth = pick(a.workAuth, 'Can you work in ' + where + ' without a visa?', [['', 'Not set'], ['yes', 'Yes'], ['no', 'No']]);
  const spons = pick(a.sponsorship, 'Do you need visa sponsorship?', [['', 'Not set'], ['no', 'No'], ['yes', 'Yes']]);
  const reloc = pick(a.relocate, 'Open to relocating?', [['', 'Not set'], ['yes', 'Yes'], ['no', 'No']]);
  const free = (value: string, label: string, ph: string) => {
    const el = h('input', { class: 'input', value, 'aria-label': label, placeholder: ph, maxlength: '120' }) as HTMLInputElement;
    return { el, field: h('label', { class: 'field' }, h('span', null, label), el) };
  };
  const notice = free(a.noticePeriod, 'Notice period', 'For example: 30 days');
  const cur = free(a.currentSalary, 'Current pay', 'For example: 12 LPA');
  const exp = free(a.expectedSalary, 'Expected pay', 'For example: 16 LPA');
  const heard = free(a.heardFrom, 'How you heard about the job', 'Company website');
  const start = free(a.startDate, 'Earliest start date', 'For example: 1 March');
  const learned = h('div', { class: 'learned' });
  const custom = a.custom.slice();
  const paintLearned = () => {
    learned.replaceChildren(...(custom.length
      ? custom.map((c, i) => h('div', { class: 'learned-row' }, h('div', { class: 'grow' }, h('span', { class: 'muted small' }, c.label), h('b', null, c.a)), h('button', { class: 'icon-btn', 'aria-label': 'Forget this answer', onclick: () => { custom.splice(i, 1); paintLearned(); } }, icon('trash'))))
      : [h('p', { class: 'muted small' }, 'None yet. When you answer a question the helper did not know, it remembers your answer for the next form that asks.')]));
  };
  paintLearned();
  s.body.append(
    h('p', { class: 'muted' }, 'Filled from your facts. Change anything here and the helper uses your version. Grey text shows what your facts say.'),
    h('h3', null, 'About you'),
    h('div', { class: 'form-grid' },
      text('firstName', 'First name', 'text', 'given-name'), text('lastName', 'Last name', 'text', 'family-name'),
      text('email', 'Email', 'email', 'email'), text('phone', 'Phone', 'tel', 'tel'),
      text('city', 'City'), text('country', 'Country'),
      text('linkedin', 'LinkedIn', 'url'), text('portfolio', 'Website or portfolio', 'url'),
      text('github', 'GitHub', 'url'), text('years', 'Years of experience'),
      text('currentTitle', 'Current job title'), text('currentCompany', 'Current company'),
      text('school', 'School or university'), text('degree', 'Degree'),
    ),
    h('h3', null, 'Questions forms ask'),
    h('div', { class: 'form-grid' }, auth.field, spons.field, reloc.field, notice.field, cur.field, exp.field, heard.field, start.field),
    h('p', { class: 'muted small' }, 'Questions about gender, race, disability or veteran status are always left for you to answer, or skip.'),
    h('h3', null, 'Answers the helper learned'),
    learned,
    h('div', { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: () => s.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => {
        const o: Partial<ApplyProfile> = {};
        for (const [k, el] of inputs) o[k] = el.value;
        saveProfileOverrides(o, base);
        const next: Answers = { workAuth: auth.el.value as Answers['workAuth'], sponsorship: spons.el.value as Answers['sponsorship'], relocate: reloc.el.value as Answers['relocate'], noticePeriod: notice.el.value.trim(), currentSalary: cur.el.value.trim(), expectedSalary: exp.el.value.trim(), heardFrom: heard.el.value.trim(), startDate: start.el.value.trim(), custom };
        saveAnswers(next);
        shareProfile();
        s.close();
        toast('Details saved');
        rerender();
      } }, 'Save details'),
    ),
  );
}
