// Adding a CV: the drop zone, the sample CVs and the progress of each step while it is read and matched.
import { h, icon } from '../ui.ts';
import { cvJob, importCv, importSample } from '../cv.ts';

let zones = 0;

/** A drop zone that reads a CV file in this browser. */
export function uploadZone(opts: { title?: string; compact?: boolean } = {}): HTMLElement {
  const id = 'cv-file-' + ++zones;
  const pick = (f: File | undefined | null) => {
    if (f) importCv(f, f.name);
  };
  const input = h('input', { type: 'file', accept: '.pdf,.docx,.txt,.doc', class: 'sr', id, 'aria-label': 'Choose your CV file', onchange: (e: Event) => pick((e.target as HTMLInputElement).files?.[0]) });
  const zone = h('label', { class: 'dropzone' + (opts.compact ? ' compact' : ''), for: id },
    h('div', { class: 'drop-icon' }, icon('upload')),
    h('b', null, opts.title || 'Drop your CV here, or choose a file'),
    h('span', { class: 'muted' }, 'PDF, Word (.docx) or text. Read inside your browser, never uploaded.'),
    input,
  );
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    pick((e as DragEvent).dataTransfer?.files?.[0]);
  });
  return h('div', { class: 'upload-wrap' },
    cvJob.error ? h('div', { class: 'notice warn slim', role: 'alert' }, icon('alert'), h('div', null, cvJob.error)) : null,
    zone,
    h('div', { class: 'samples' },
      h('span', { class: 'muted' }, 'No CV handy? Try one of ours:'),
      h('button', { class: 'btn small', onclick: () => importSample('sample-cv-single-column.pdf', 'Sample CV, single column.pdf') }, 'Single-column CV'),
      h('button', { class: 'btn small', onclick: () => importSample('sample-cv-two-column.pdf', 'Sample CV, two columns.pdf') }, 'Two-column CV'),
    ),
  );
}

/** Every step from the start: each one ticks when its work is done, and the one running says so. */
export function progressCard(): HTMLElement {
  const now = cvJob.steps.find((s) => s.state === 'now');
  return h('section', { class: 'card cv-progress', 'aria-busy': 'true' },
    h('div', { class: 'cvp-head' }, h('div', { class: 'cta-icon' }, icon('doc')), h('div', null, h('h2', null, 'Reading your CV'), h('p', { class: 'muted small' }, cvJob.name))),
    h('ol', { class: 'cvp-steps' }, ...cvJob.steps.map((s) => h('li', { class: s.state, 'aria-current': s.state === 'now' ? 'step' : undefined },
      h('span', { class: 'cvp-dot' }, s.state === 'done' ? icon('check', 'ico ico-xs') : null),
      h('span', null, s.state === 'done' ? s.done : s.doing),
    ))),
    h('p', { class: 'sr', 'aria-live': 'polite' }, now ? now.doing : ''),
    h('p', { class: 'privacy' }, icon('lock', 'ico ico-xs'), 'Your CV stays on this device.'),
  );
}
