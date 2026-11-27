// CV studio evaluation: every test CV against many jobs. Checks the promises the studio makes:
// truthful output, letters that pass the truth check, files that read back at 100, a match that never drops, and speed.
// Run: npm run eval:studio
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readCv } from '../src/ats/read.ts';
import { readTxt } from '../src/ats/doc.ts';
import { analyze } from '../src/ats/report.ts';
import { matchJob } from '../src/ats/match.ts';
import { htmlToText } from '../src/core/text.ts';
import { factsFromCv, factsText, type Facts } from '../src/studio/facts.ts';
import { tailor, type JobInput } from '../src/studio/tailor.ts';
import { toDoc, docText } from '../src/studio/render.ts';
import { checkTruth, checkText } from '../src/studio/truth.ts';
import { coverLetter, recruiterEmail } from '../src/studio/letter.ts';
import { writePdf } from '../src/studio/pdf-write.ts';
import { writeDocx } from '../src/studio/docx-write.ts';
import { verifyFile } from '../src/studio/verify.ts';
import { sampleJobs } from './sample-world.ts';

const root = path.resolve(import.meta.dirname, '..');
const NOW = new Date('2026-11-27T12:00:00Z');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'test', 'cvs', 'manifest.json'), 'utf8')) as { file: string; layout: string }[];

// Forty jobs from the pretend market, spread across fields.
const pool = sampleJobs(Math.floor(NOW.getTime() / 1000));
const byDept = new Map<string, typeof pool>();
for (const j of pool) byDept.set(j.dept, [...(byDept.get(j.dept) || []), j]);
const jobs: JobInput[] = [];
for (let round = 0; jobs.length < 40 && round < 20; round++) {
  for (const list of byDept.values()) {
    if (jobs.length >= 40) break;
    const j = list[round];
    if (j) jobs.push({ title: j.title, company: j.company.name, text: htmlToText(j.html), location: j.location });
  }
}

const fails: string[] = [];
const fail = (s: string) => {
  fails.push(s);
  if (fails.length <= 25) console.log('FAIL ' + s);
};
let runs = 0;
let ms = 0;
let up = 0;
let same = 0;
let roundTrips = 0;
let claims = 0;
const LONG_DASH = /—/;
const banks: { file: string; f: Facts }[] = [];

for (const m of manifest) {
  if (/image-only/.test(m.file)) continue;
  const bytes = new Uint8Array(fs.readFileSync(path.join(root, 'test', 'cvs', m.file)));
  const report = analyze(await readCv(bytes, m.file, pdfjs), NOW);
  const f = factsFromCv(report.profile, m.file);
  banks.push({ file: m.file, f });
  for (let ji = 0; ji < jobs.length; ji++) {
    const job = jobs[ji];
    const t0 = performance.now();
    const t = tailor(f, job, { now: NOW });
    const doc = toDoc(t, f);
    ms += performance.now() - t0;
    runs++;
    const ctx = { jobTitle: job.title, company: job.company, allowJobTitle: t.headline.mode === 'target' };
    const truth = checkTruth(doc.blocks, f, ctx);
    claims += truth.claims;
    if (!truth.ok) fail(m.file + ' x ' + job.title + ': ' + truth.issues.filter((i) => i.level === 'blocked').map((i) => i.kind + ' "' + i.claim + '"').join(', '));
    for (const tone of ['warm', 'formal', 'short'] as const) {
      const l = coverLetter(f, t, tone);
      const lt = checkText(l.text, f, { ...ctx, allowJobTitle: true });
      if (!lt.ok) fail(m.file + ' x ' + job.title + ' letter ' + tone + ': ' + lt.issues.filter((i) => i.level === 'blocked').map((i) => i.claim).join(', '));
      if (LONG_DASH.test(l.text)) fail(m.file + ' letter has a long dash');
    }
    const e = recruiterEmail(f, t);
    if (!checkText(e.body, f, { ...ctx, allowJobTitle: true }).ok) fail(m.file + ' x ' + job.title + ' email');
    if (LONG_DASH.test(t.summary.text) && !LONG_DASH.test(f.summary || '')) fail(m.file + ' summary added a long dash');
    // The match on the tailored text never drops below your CV's.
    const before = matchJob(report.profile, report.readability.score, job, NOW).score;
    const back = analyze(readTxt(docText(doc), 'x.txt', 1), NOW);
    const after = matchJob(back.profile, back.readability.score, job, NOW).score;
    if (after < before) fail(m.file + ' x ' + job.title + ': match ' + before + ' -> ' + after);
    else if (after > before) up++;
    else same++;
    // Full file round trips for a share of the pairs.
    if (ji % 8 === 0) {
      roundTrips++;
      const pdf = writePdf(doc);
      if (pdf.pages > t.pages) fail(m.file + ' x ' + job.title + ': ' + pdf.pages + ' pages, budget ' + t.pages);
      const vp = await verifyFile(pdf.bytes, 'pdf', doc, f, pdfjs);
      if (!vp.ok || vp.score < 100) fail(m.file + ' x ' + job.title + ': pdf ' + vp.score + ' ' + vp.checks.filter((c) => !c.ok).map((c) => c.label).join(','));
      const vd = await verifyFile(writeDocx(doc), 'docx', doc, f);
      if (!vd.ok || vd.score < 100) fail(m.file + ' x ' + job.title + ': docx ' + vd.score + ' ' + vd.checks.filter((c) => !c.ok).map((c) => c.label).join(','));
    }
  }
}

// Awkward fact banks: the studio must not crash, and must still tell the truth.
const awkward: Facts[] = [
  { v: 1, name: 'José Ñúñez', email: 'jose@example.com', links: [], roles: [], education: [], projects: [], skills: [], certs: [], languages: [], awards: [], importedAt: 0, updatedAt: 0 },
  { v: 1, name: 'Ananya Iyer', email: 'ananya@example.com', phone: '+91 90000 11111', location: 'Guwahati, Assam, India', links: ['linkedin.com/in/ananya'], headline: 'Marketing Associate', summary: 'Marketer with 2 years of experience — brand, social and ₹5 Cr launches 🚀. देवनागरी text stays readable.',
    roles: [{ id: 'r0', title: 'Marketing Associate', company: 'Brahmaputra Foods', bullets: [{ id: 'b0', text: 'Ran Instagram and Meta Ads campaigns worth ₹12 lakh with a 3.1x return 🚀' }, { id: 'b1', text: 'x'.repeat(520) }] }, { id: 'r1', title: 'Intern', company: 'Tea Co', start: { y: 2022 }, end: { y: 2022 }, bullets: [] }],
    education: [{ id: 'e0', text: 'BBA, Gauhati University' }], projects: [{ id: 'p0', name: 'Café “Chai” launch', bullets: [{ id: 'pb', text: 'Built the launch plan – 3 cities, €20k budget' }] }], skills: ['Meta Ads', 'Instagram Marketing', 'Canva', 'Hindi copywriting'], certs: ['Meta Certified Digital Marketing Associate'], languages: ['English', 'Hindi', 'Assamese'], awards: ['Best Campaign 2023'], importedAt: 0, updatedAt: 0 },
  { v: 1, name: 'Many Roles', email: 'many@example.com', links: [], roles: Array.from({ length: 15 }, (_, i) => ({ id: 'r' + i, title: 'Analyst ' + (i + 1), company: 'Firm ' + (i + 1), start: { y: 2025 - i, m: 1 }, end: i ? { y: 2025 - i, m: 12 } : 'present' as const, bullets: Array.from({ length: 5 }, (_, j) => ({ id: 'r' + i + 'b' + j, text: 'Built SQL models for ' + (j + 1) * 10 + ' stores' })) })), education: [], projects: [], skills: Array.from({ length: 40 }, (_, i) => ['SQL', 'Python', 'Excel', 'Tableau', 'Power BI'][i % 5] + (i > 4 ? ' ' + i : '')), certs: [], languages: [], awards: [], importedAt: 0, updatedAt: 0 },
];
for (const f of awkward) {
  for (const job of jobs.slice(0, 6)) {
    try {
      const t = tailor(f, job, { now: NOW });
      const doc = toDoc(t, f);
      const truth = checkTruth(doc.blocks, f, { jobTitle: job.title, company: job.company, allowJobTitle: t.headline.mode === 'target' });
      if (!truth.ok) fail('awkward ' + f.name + ' x ' + job.title + ': ' + truth.issues.filter((i) => i.level === 'blocked').map((i) => i.kind + ' "' + i.claim + '"').join(', '));
      const pdf = writePdf(doc);
      writeDocx(doc);
      coverLetter(f, t, 'warm');
      if (f.name === 'Ananya Iyer' && !pdf.replaced.length) fail('awkward: characters the PDF fonts lack were not reported');
      if (f.name === 'José Ñúñez') {
        const v = await verifyFile(pdf.bytes, 'pdf', doc, f, pdfjs);
        if (!v.checks.find((c) => c.label === 'Name')?.ok) fail('awkward: accented name lost in the PDF');
      }
    } catch (e) {
      fail('awkward ' + f.name + ' crashed: ' + (e as Error).message);
    }
  }
}

// Every fact, said plainly or with its own employer, passes the truth check. The same fact moved to another employer,
// a title moved to another employer, or a number made bigger is blocked.
let selfTrue = 0;
let selfFalse = 0;
for (const { file, f } of banks) {
  const short = (c: string) => c.replace(/[\s,]+(?:Pvt\.?\s+)?(?:Ltd\.?|Inc\.?|LLC)$/i, '').trim();
  const lower = (x: string) => (/^[A-Z][a-z]/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x);
  const all = factsText(f);
  const pass = (text: string) => {
    selfTrue++;
    const r = checkText(text, f, {});
    if (!r.ok) fail('self ' + file + ': true line blocked: ' + text + ' ' + r.issues.filter((i) => i.level === 'blocked').map((i) => i.claim).join(', '));
  };
  const block = (text: string) => {
    selfFalse++;
    if (checkText(text, f, {}).ok) fail('self ' + file + ': untrue line passed: ' + text);
  };
  f.roles.forEach((r, ri) => {
    const co = short(r.company);
    if (r.title && co) pass(r.title + ' at ' + co);
    const other = f.roles.find((x, xi) => xi !== ri && x.company && short(x.company) !== co);
    // A title at another employer is untrue, unless it is a shorter form of the title held there.
    if (r.title && other && !(' ' + other.title.toLowerCase() + ' ').includes(' ' + r.title.toLowerCase() + ' ')) block(r.title + ' at ' + short(other.company));
    for (const b of r.bullets) {
      const t = b.text.replace(/\.$/, '');
      pass(t);
      if (co) pass('At ' + co + ', I ' + lower(t) + '.');
      const nums = t.match(/\d[\d,.]*/g) || [];
      if (other && nums.length && !/\b(?:19|20)\d\d\b/.test(t) && !nums.some((n) => other.bullets.some((x) => x.text.includes(n)))) block('At ' + short(other.company) + ', I ' + lower(t) + '.');
      const m = t.match(/(?<![\d.,])(\d{2,3})(?![\d,.])(?!\s*(?:-|–)\s*\d)/);
      if (m) {
        const bigger = String(Math.round(Number(m[1]) * 1.5) + 1);
        if (!all.includes(bigger)) block(t.replace(m[1], bigger));
      }
    }
  });
  for (const p of f.projects) for (const b of p.bullets) pass(b.text.replace(/\.$/, ''));
  for (const e of f.education) pass(e.text);
  for (const c of f.certs) pass(c);
  if (f.summary) pass(f.summary);
}

console.log('\nCV studio evaluation');
console.log('  Tailored CVs: ' + runs + ' (' + (manifest.length - 1) + ' CVs x ' + jobs.length + ' jobs), ' + (ms / runs).toFixed(1) + ' ms each');
console.log('  Claims checked: ' + claims.toLocaleString('en-IN'));
console.log('  Match higher: ' + up + ', same: ' + same + ', lower: ' + fails.filter((x) => /match/.test(x)).length);
console.log('  File round trips (PDF and Word): ' + roundTrips);
console.log('  Your facts restated: ' + selfTrue + ' true lines checked, ' + selfFalse + ' untrue ones (moved or made bigger)');
console.log('  Problems: ' + fails.length);
if (fails.length) process.exit(1);
