import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { evaluate } from '../scripts/ats-eval.ts';
import { readCv } from '../src/ats/read.ts';
import { readTxt } from '../src/ats/doc.ts';
import { analyze } from '../src/ats/report.ts';
import { matchJob } from '../src/ats/match.ts';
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
