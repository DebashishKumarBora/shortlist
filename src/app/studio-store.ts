// What the CV studio keeps in your browser: your confirmed facts and one saved copy per job you tailor for.
import { raw, registerKeys } from './store.ts';
import type { Facts } from '../studio/facts.ts';
import type { JobInput, TailorOptions } from '../studio/tailor.ts';
import type { Tone } from '../studio/letter.ts';

export interface Variant {
  id: string;
  jobId?: string;
  job: JobInput;
  createdAt: number;
  updatedAt: number;
  status: 'draft' | 'ready' | 'applied';
  opts: Pick<TailorOptions, 'headline' | 'summary' | 'pages' | 'keep' | 'edits'>;
  tone: Tone;
  score?: { before: number; after: number };
  verified?: { pdf?: number; docx?: number; at: number };
}

export interface StudioPrefs {
  page: 'A4' | 'Letter';
  style: 'modern' | 'classic';
  tone: Tone;
}

registerKeys('facts', 'variants', 'studioPrefs');

const MAX_VARIANTS = 200;

export const studioStore = {
  facts(): Facts | null {
    return raw.get<Facts | null>('facts', null);
  },
  setFacts(f: Facts | null) {
    if (f) raw.set('facts', { ...f, updatedAt: Math.floor(Date.now() / 1000) });
    else raw.del('facts');
  },
  variants(): Variant[] {
    return raw.get<Variant[]>('variants', []);
  },
  saveVariant(v: Variant) {
    const all = this.variants().filter((x) => x.id !== v.id);
    all.unshift({ ...v, job: { ...v.job, text: v.job.text.slice(0, 9000) }, updatedAt: Math.floor(Date.now() / 1000) });
    // Oldest drafts go first when the list is full; applied ones are kept.
    while (all.length > MAX_VARIANTS) {
      const i = all.map((x) => x.status).lastIndexOf('draft');
      all.splice(i >= 0 ? i : all.length - 1, 1);
    }
    raw.set('variants', all);
  },
  deleteVariant(id: string) {
    raw.set('variants', this.variants().filter((x) => x.id !== id));
  },
  variantFor(jobId: string): Variant | undefined {
    return this.variants().find((v) => v.jobId === jobId);
  },
  prefs(): StudioPrefs {
    return { page: 'A4', style: 'modern', tone: 'warm', ...raw.get<Partial<StudioPrefs>>('studioPrefs', {}) };
  },
  setPrefs(p: StudioPrefs) {
    raw.set('studioPrefs', p);
  },
};
