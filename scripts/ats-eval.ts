// Measures the CV parser against the test set: field by field, for every reading.
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readCv } from '../src/ats/read.ts';
import { parseCv, type CvProfile } from '../src/ats/parse.ts';
import { findSkills } from '../src/core/kb.ts';
import { normKey } from '../src/core/text.ts';
import type { ReadName } from '../src/ats/doc.ts';

const dir = path.resolve('test/cvs');
const people = JSON.parse(fs.readFileSync(path.join(dir, 'personas.json'), 'utf8'));
const manifest: { file: string; person: string; layout: string }[] = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

export interface FieldScore { ok: number; total: number; misses: string[] }

export function grade(p: any, prof: CvProfile): FieldScore {
  const misses: string[] = [];
  let ok = 0;
  let total = 0;
  const check = (label: string, pass: boolean) => {
    total++;
    if (pass) ok++;
    else misses.push(label);
  };
  check('name', normKey(prof.name || '') === normKey(p.name));
  check('email', prof.email === p.email);
  const digits = (s?: string) => (s || '').replace(/\D/g, '');
  check('phone', digits(prof.phone).endsWith(digits(p.phone).slice(-10)));
  check('location', !!prof.location && normKey(prof.location).includes(normKey(p.location.split(',')[0])));
  for (const r of p.roles) {
    const m = prof.roles.find((x) => normKey(x.title || '') === normKey(r.title));
    check('role title: ' + r.title, !!m);
    check('company: ' + r.company, !!m && normKey(m.company || '').includes(normKey(r.company).split(' ')[0]));
    check('dates: ' + r.title, !!m && m.start?.y === r.sy);
  }
  for (const e of p.education) {
    const m = prof.education.find((x) => x.level === e.level && x.year === e.year);
    check('education: ' + e.degree, !!m);
  }
  const want = p.skills.map((s: string) => findSkills(s, { listLines: new Set([0]) })[0]?.skill);
  const found = want.filter((id: number | undefined) => id !== undefined && prof.skills.includes(id)).length;
  check('skills (' + found + '/' + want.length + ')', found / want.length >= 0.8);
  return { ok, total, misses };
}

export async function evaluate(verbose = false) {
  const rows: { file: string; layout: string; read: ReadName; score: FieldScore }[] = [];
  for (const m of manifest) {
    const p = people.find((x: any) => x.id === m.person);
    const bytes = new Uint8Array(fs.readFileSync(path.join(dir, m.file)));
    const doc = await readCv(bytes, m.file, pdfjs);
    for (const read of ['strict', 'standard', 'smart'] as ReadName[]) {
      const prof = parseCv(doc.reads[read]);
      rows.push({ file: m.file, layout: m.layout, read, score: grade(p, prof) });
    }
  }
  if (verbose) {
    for (const r of rows) console.log(r.file.padEnd(30), r.read.padEnd(9), (r.score.ok + '/' + r.score.total).padEnd(6), r.score.misses.join('; '));
  }
  return rows;
}

if (process.argv[1]?.endsWith('ats-eval.ts')) {
  const rows = await evaluate(true);
  const smart = rows.filter((r) => r.read === 'smart' && !r.layout.includes('image'));
  const ok = smart.reduce((n, r) => n + r.score.ok, 0);
  const total = smart.reduce((n, r) => n + r.score.total, 0);
  console.log('\nSmart reading accuracy: ' + ok + '/' + total + ' = ' + ((ok / total) * 100).toFixed(1) + '%');
}
