import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { evaluate } from '../scripts/ats-eval.ts';
import { readCv } from '../src/ats/read.ts';
import { readTxt } from '../src/ats/doc.ts';
import { analyze } from '../src/ats/report.ts';
import { matchJob, matchInfo, type CvSummary } from '../src/ats/match.ts';
import { kb } from '../src/core/kb.ts';
import type { JobRow } from '../src/core/row.ts';
import { findRanges, totalYears } from '../src/ats/dates.ts';
import { joinSplitDates, sectionOf } from '../src/ats/parse.ts';

const dir = path.resolve(import.meta.dirname, 'cvs');
const open = async (f: string) => analyze(await readCv(new Uint8Array(fs.readFileSync(path.join(dir, f))), f, pdfjs), new Date('2026-11-27'));

test('accuracy: the smart reading gets every field right on the test set', async () => {
  const rows = await evaluate(false);
  const smart = rows.filter((r) => r.read === 'smart' && !r.layout.includes('image'));
  const ok = smart.reduce((n, r) => n + r.score.ok, 0);
  const total = smart.reduce((n, r) => n + r.score.total, 0);
  console.log('Smart reading accuracy: ' + ok + '/' + total);
  assert.ok(ok / total >= 0.97, 'accuracy ' + ok + '/' + total);
});

test('layout risks lower the readability score and say why', async () => {
  const clean = await open('priya-classic.pdf');
  const sidebar = await open('priya-sidebar.pdf');
  const header = await open('rahul-docx-header-table.docx');
  const box = await open('emily-docx-textbox.docx');
  const scan = await open('daniel-image-only.pdf');
  assert.ok(clean.readability.score >= 95, 'clean ' + clean.readability.score);
  for (const r of [sidebar, header, box]) {
    assert.ok(r.readability.score < 85, r.file.name + ' ' + r.readability.score);
    assert.ok(r.findings.some((f) => f.id === 'layout-loss'), r.file.name + ' has no layout finding');
  }
  assert.ok(scan.readability.score <= 5);
  assert.equal(scan.findings[0].id, 'scanned');
});

test('job match separates a fitting CV from a different career', async () => {
  const jd = ['Requirements', '• 3+ years of experience as a data analyst', '• Strong SQL and Python', '• Tableau or Power BI', "• Bachelor's degree or equivalent experience", 'Nice to have', '• dbt', '• Snowflake'].join('\n');
  const priya = await open('priya-classic.pdf');
  const emily = await open('emily-classic.pdf');
  const a = matchJob(priya.profile, priya.readability.score, { title: 'Data Analyst', text: jd }, new Date('2026-11-27'));
  const b = matchJob(emily.profile, emily.readability.score, { title: 'Data Analyst', text: jd }, new Date('2026-11-27'));
  assert.ok(a.score >= 80, 'fit ' + a.score);
  assert.ok(b.score <= 45, 'non-fit ' + b.score);
  assert.ok(a.searches.every((s) => s.found));
  assert.deepEqual(a.pref.missing.length, 2);
});

test('dates and headings', () => {
  assert.equal(findRanges('Mar 2023 – Present')[0].end, 'present');
  assert.deepEqual(findRanges('01/2019 - 03/2021')[0].start, { y: 2019, m: 1 });
  assert.equal(findRanges("Mar'20 - Till date")[0].start?.y, 2020);
  assert.equal(totalYears([{ start: { y: 2020, m: 1 }, end: { y: 2020, m: 12 } }, { start: { y: 2020, m: 6 }, end: { y: 2021, m: 12 } }]), 2);
  assert.deepEqual(joinSplitDates(['Jan 2021 –   Engineer, Acme', 'Present   Built things']), ['Jan 2021 – Present   Engineer, Acme', 'Built things']);
  assert.equal(sectionOf('WORK EXPERIENCE'), 'experience');
  assert.equal(sectionOf('E X P E R I E N C E'), 'experience');
  assert.equal(sectionOf('Technical Skills:'), 'skills');
  assert.equal(sectionOf('Led the team to success.'), null);
});

test('names in any alphabet are names', () => {
  for (const name of ['José Ñúñez', 'Søren Kierkegaard', 'Zoë Saldaña', "Siobhán O'Brien", 'Priya Sharma']) {
    const p = analyze(readTxt(name + '\nme@example.com\nEXPERIENCE\nAnalyst\nAcme | Jan 2020 – Present\n• Built models', 'x.txt', 10)).profile;
    assert.equal(p.name, name);
  }
});

test('quick match: your skills first, the right level, a reason for every score', () => {
  const id = (n: string) => {
    const x = kb().skillByName.get(n.toLowerCase());
    assert.ok(x !== undefined, 'skill ' + n);
    return x!;
  };
  const cv: CvSummary = { skills: ['SQL', 'Python', 'Tableau', 'Excel', 'Power BI'].map(id), titles: ['Data Analyst'], years: 4, degree: 3, families: ['data'] };
  const job = (o: Partial<JobRow>): JobRow => ({ id: 'j', title: 'Data Analyst', company: 'Acme', loc: 'Bengaluru, India', countries: ['IN'], cities: ['Bengaluru'], mode: 'onsite', posted: 0, seen: 0, seniority: 'mid', type: 'full-time', src: 'greenhouse', family: 'data', skills: [], req: [], years: 3, degree: 3, visa: '', flags: 0, also: 0, areas: ['in'], ...o });
  const all = matchInfo(job({ req: ['SQL', 'Python', 'Tableau'].map(id), skills: ['SQL', 'Python', 'Tableau', 'Excel'].map(id) }), cv);
  assert.deepEqual(all.missing, []);
  assert.equal(all.have.length, 3);
  assert.ok(all.score >= 90, 'all key skills ' + all.score);
  const half = matchInfo(job({ req: ['SQL', 'Python', 'Apache Spark', 'Apache Airflow'].map(id) }), cv);
  assert.deepEqual(half.missing.map((x) => kb().skills[x].name), ['Apache Spark', 'Apache Airflow']);
  assert.ok(half.score < all.score);
  // Other tools the job mentions count a little: all key skills but none of the rest is not a perfect match.
  const rest = matchInfo(job({ req: ['SQL', 'Python'].map(id), skills: ['SQL', 'Python', 'Docker', 'Kubernetes', 'Terraform'].map(id) }), cv);
  assert.ok(rest.score < 100 && rest.score > half.score, 'key skills, other tools missing ' + rest.score);
  // An internship is below four years of experience; a role asking for ten years is above it.
  const intern = matchInfo(job({ seniority: 'intern', years: -1, req: ['SQL', 'Python', 'Tableau'].map(id) }), cv);
  assert.equal(intern.level, 'over');
  assert.ok(intern.score < all.score);
  const senior = matchInfo(job({ seniority: 'director', years: 10, req: ['SQL', 'Python', 'Tableau'].map(id) }), cv);
  assert.equal(senior.level, 'under');
  assert.equal(senior.need, 10);
  assert.ok(senior.needStated);
  // A different career scores low, and every score stays between 0 and 100.
  const nurse = matchInfo(job({ title: 'Staff Nurse', family: 'health', req: ['Patient Care', 'BLS'].map(id) }), cv);
  assert.ok(nurse.score < 45, 'different career ' + nurse.score);
  for (const m of [all, half, rest, intern, senior, nurse]) assert.ok(m.score >= 0 && m.score <= 100);
});
