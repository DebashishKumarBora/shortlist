// One document model for every output: the on-screen preview, Word, PDF, plain text and the truth check.
// Single column, standard headings, contact details in the body: the layout every ATS parser reads cleanly.
import { datesOf, type Facts } from './facts.ts';
import type { SectionKey, Src, Tailored } from './tailor.ts';

export type BlockKind = 'name' | 'contact' | 'headline' | 'heading' | 'para' | 'role' | 'meta' | 'bullet' | 'entry' | 'line';

export interface Block {
  kind: BlockKind;
  text: string;
  /** Contact items with their link targets. */
  parts?: { text: string; url?: string }[];
  /** Where this line came from, for the preview and the truth check. */
  src?: Src[];
  /** Your original wording, when the studio changed it. */
  was?: string;
  /** Bullet id, so the preview can edit or drop it. */
  id?: string;
  why?: string[];
}

export interface Doc {
  title: string;
  author: string;
  blocks: Block[];
}

export const HEADINGS: Record<SectionKey, string> = {
  summary: 'Summary', skills: 'Skills', experience: 'Experience', projects: 'Projects', education: 'Education',
  certifications: 'Certifications', awards: 'Awards', languages: 'Languages',
};

function linkOf(s: string): string | undefined {
  if (/@/.test(s) && !/\s/.test(s)) return 'mailto:' + s;
  if (/^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(s)) return /^https?:\/\//.test(s) ? s : 'https://' + s;
  return undefined;
}

export function contactParts(f: Facts): { text: string; url?: string }[] {
  const out: { text: string; url?: string }[] = [];
  if (f.email) out.push({ text: f.email, url: 'mailto:' + f.email });
  // Phone numbers stay plain text: a link whose target differs from the visible number reads as a hidden link to ATS checks.
  if (f.phone) out.push({ text: f.phone });
  if (f.location) out.push({ text: f.location });
  for (const l of f.links.slice(0, 3)) out.push({ text: l, url: linkOf(l) });
  return out;
}

/** Education in your own words: the degree on the first line, the rest of what you wrote on the second. */
export function eduLines(e: { degree?: string; school?: string; year?: number; grade?: string; text: string }): [string, string] {
  const text = e.text.replace(/\s+/g, ' ').trim();
  if (e.degree && text.toLowerCase().startsWith(e.degree.toLowerCase())) {
    // "Surathkal 2021" read from a PDF lost its separator: put one back before a year.
    const rest = text.slice(e.degree.length).replace(/^[\s,|–:-]+/, '').trim().replace(/([A-Za-z)])\s+((?:19|20)\d{2})\b/, '$1 | $2');
    return [e.degree, rest];
  }
  if (e.degree) return [e.degree, [e.school, e.year ? String(e.year) : '', e.grade].filter(Boolean).join(' | ')];
  return [text, ''];
}

/** The tailored CV as ordered blocks. */
export function toDoc(t: Tailored, f: Facts): Doc {
  const blocks: Block[] = [];
  blocks.push({ kind: 'name', text: f.name || 'Your name', src: [{ k: 'contact' }] });
  const parts = contactParts(f);
  if (parts.length) blocks.push({ kind: 'contact', text: parts.map((p) => p.text).join(' | '), parts, src: [{ k: 'contact' }] });
  if (t.headline.text) blocks.push({ kind: 'headline', text: t.headline.text, src: [{ k: 'headline', note: t.headline.mode }] });
  for (const key of t.order) {
    const start = blocks.length;
    const head = () => blocks.splice(start, 0, { kind: 'heading', text: HEADINGS[key].toUpperCase() });
    if (key === 'summary' && t.summary.text) {
      blocks.push({ kind: 'para', text: t.summary.text, src: t.summary.sentences.flatMap((s) => s.src), id: 'summary' });
      head();
    } else if (key === 'skills' && t.skills.groups.length) {
      for (const g of t.skills.groups) blocks.push({ kind: 'line', text: (t.skills.groups.length > 1 || g.label !== 'Skills' ? g.label + ': ' : '') + g.items.join(', '), src: [{ k: 'skill' }] });
      head();
    } else if (key === 'experience' && t.roles.length) {
      for (const r of t.roles) {
        blocks.push({ kind: 'role', text: r.title || r.company, src: [{ k: 'role', id: r.id }] });
        const meta = [[r.title ? r.company : '', r.location].filter(Boolean).join(', '), r.dates].filter(Boolean).join(' | ');
        if (meta) blocks.push({ kind: 'meta', text: meta, src: [{ k: 'role', id: r.id }] });
        for (const b of r.bullets) blocks.push({ kind: 'bullet', text: b.text, src: [{ k: 'bullet', id: b.id }], was: b.was, id: b.id, why: b.why });
      }
      head();
    } else if (key === 'projects' && t.projects.length) {
      for (const p of t.projects) {
        blocks.push({ kind: 'role', text: p.name, src: [{ k: 'project', id: p.id }] });
        for (const b of p.bullets) blocks.push({ kind: 'bullet', text: b.text, src: [{ k: 'bullet', id: b.id }], was: b.was, id: b.id, why: b.why });
      }
      head();
    } else if (key === 'education' && t.education.length) {
      for (const e of t.education) {
        const [a, b] = eduLines(e);
        blocks.push({ kind: 'role', text: a, src: [{ k: 'edu', id: e.id }] });
        if (b) blocks.push({ kind: 'meta', text: b, src: [{ k: 'edu', id: e.id }] });
      }
      head();
    } else if (key === 'certifications' && t.certs.length) {
      for (const c of t.certs) blocks.push({ kind: 'bullet', text: c, src: [{ k: 'cert' }] });
      head();
    } else if (key === 'awards' && t.awards.length) {
      for (const a of t.awards.slice(0, 5)) blocks.push({ kind: 'bullet', text: a, src: [{ k: 'award' }] });
      head();
    } else if (key === 'languages' && t.languages.length) {
      blocks.push({ kind: 'line', text: t.languages.join(', '), src: [{ k: 'lang' }] });
      head();
    }
  }
  const file = (f.name || 'CV').replace(/\s+/g, ' ').trim();
  return { title: file + ' CV, ' + t.job.title + (t.job.company ? ', ' + t.job.company : ''), author: f.name || '', blocks };
}

/** Plain text, the way you would paste it into an application form. */
export function docText(d: Doc): string {
  const out: string[] = [];
  for (const b of d.blocks) {
    if (b.kind === 'heading') out.push('', b.text);
    else if (b.kind === 'bullet') out.push('• ' + b.text);
    else if (b.kind === 'role' && out.length && out[out.length - 1] !== '' && !/^[A-Z ]+$/.test(out[out.length - 1])) out.push('', b.text);
    else out.push(b.text);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/** Safe file name: "Priya-Sharma-CV-Northwind.pdf". */
export function fileName(f: Facts, company: string, kind: 'CV' | 'Cover-letter', ext: string): string {
  const clean = (s: string) => s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 40);
  return [clean(f.name || 'My'), kind, clean(company || '')].filter(Boolean).join('-') + '.' + ext;
}

/** Your facts as they are, in a clean layout: the "before" for match scores when your CV file is not at hand. */
export function factsDoc(f: Facts): Doc {
  const blocks: Block[] = [];
  blocks.push({ kind: 'name', text: f.name || 'Your name' });
  const parts = contactParts(f);
  if (parts.length) blocks.push({ kind: 'contact', text: parts.map((p) => p.text).join(' | '), parts });
  if (f.headline) blocks.push({ kind: 'headline', text: f.headline });
  const sec = (title: string, items: Block[]) => {
    if (items.length) blocks.push({ kind: 'heading', text: title }, ...items);
  };
  sec('SUMMARY', f.summary ? [{ kind: 'para', text: f.summary }] : []);
  sec('SKILLS', f.skills.length ? [{ kind: 'line', text: f.skills.join(', ') }] : []);
  sec('EXPERIENCE', f.roles.flatMap((r): Block[] => {
    const meta = [[r.title ? r.company : '', r.location].filter(Boolean).join(', '), datesOf(r)].filter(Boolean).join(' | ');
    return [{ kind: 'role', text: r.title || r.company }, ...(meta ? [{ kind: 'meta' as const, text: meta }] : []), ...r.bullets.map((b): Block => ({ kind: 'bullet', text: b.text, id: b.id }))];
  }));
  sec('PROJECTS', f.projects.flatMap((p): Block[] => [{ kind: 'role', text: p.name }, ...p.bullets.map((b): Block => ({ kind: 'bullet', text: b.text, id: b.id }))]));
  sec('EDUCATION', f.education.flatMap((e): Block[] => {
    const [a, b] = eduLines(e);
    return [{ kind: 'role', text: a }, ...(b ? [{ kind: 'meta' as const, text: b }] : [])];
  }));
  sec('CERTIFICATIONS', f.certs.map((c): Block => ({ kind: 'bullet', text: c })));
  sec('AWARDS', f.awards.map((a): Block => ({ kind: 'bullet', text: a })));
  sec('LANGUAGES', f.languages.length ? [{ kind: 'line', text: f.languages.join(', ') }] : []);
  return { title: (f.name || 'My') + ' CV', author: f.name || '', blocks };
}

/** A cover letter as a document, for PDF and Word. */
export function letterDoc(f: Facts, text: string, company: string): Doc {
  const blocks: Block[] = [{ kind: 'name', text: f.name || 'Your name' }];
  const parts = contactParts(f);
  if (parts.length) blocks.push({ kind: 'contact', text: parts.map((p) => p.text).join(' | '), parts });
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  blocks.push({ kind: 'para', text: today });
  for (const p of text.split(/\n{2,}/)) {
    const t = p.replace(/\n/g, ' ').trim();
    if (t) blocks.push({ kind: 'para', text: t });
  }
  return { title: (f.name || 'My') + ' cover letter, ' + company, author: f.name || '', blocks };
}
