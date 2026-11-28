import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSkills, skillName } from '../src/core/kb.ts';
import { parseLocation } from '../src/core/location.ts';
import { parseSalary, yearsRequired, degreeRequired, visaInfo, titleInfo, titleSimilarity } from '../src/core/extract.ts';
import { parseJd } from '../src/core/jd.ts';
import { htmlToText } from '../src/core/text.ts';
import { normalizeJob, mergeDuplicates } from '../src/core/normalize.ts';
import { compile, emptyFilters, parseQuery } from '../src/core/filters.ts';
import { encodeRow, decodeRow } from '../src/core/row.ts';
import { detectBoard } from '../src/sources/detect.ts';
import { registrable, namedLike, companyDomain, cleanLogo } from '../src/core/company.ts';

const names = (t: string) => findSkills(t).map((h) => skillName(h.skill));

test('skills: symbols, slashes, case rules and list-only words', () => {
  assert.deepEqual(names('Python, SQL and React/Redux; C++ and C# with Node.js'), ['Python', 'SQL', 'React', 'Redux', 'C++', 'C#', 'Node.js']);
  assert.deepEqual(names('We excel at customer service and react quickly'), ['Customer Service']);
  assert.ok(names('Skills: R, C, Go, Excel').includes('R'));
  assert.ok(!names('Spring 2021 internship at a bank').includes('Spring Boot'));
  assert.deepEqual(names('AWS (EC2, S3)'), ['Amazon Web Services', 'AWS EC2', 'AWS S3']);
});

test('locations: cities, states, remote scope and regions', () => {
  const a = parseLocation('Bangalore Urban, Karnataka, India');
  assert.equal(a.places[0].city, 'Bengaluru');
  assert.equal(a.places[0].country, 'IN');
  assert.deepEqual(parseLocation('Remote - US').areas, ['us']);
  assert.equal(parseLocation('Cambridge, MA').places[0].country, 'US');
  assert.equal(parseLocation('Cambridge, UK').places[0].country, 'GB');
  assert.deepEqual(parseLocation('Remote (EMEA)').areas.sort(), ['eu', 'mea', 'uk']);
  assert.equal(parseLocation('Remote').scope, 'global');
  assert.equal(parseLocation('Berlin, Germany (Hybrid)').mode, 'hybrid');
});

test('salary: global formats become yearly numbers', () => {
  assert.deepEqual([parseSalary('₹12-18 LPA')?.amin, parseSalary('₹12-18 LPA')?.amax], [1200000, 1800000]);
  assert.equal(parseSalary('$50/hr')?.amin, 104000);
  assert.equal(parseSalary('€60.000 - €75.000')?.amin, 60000);
  assert.equal(parseSalary('INR 6,00,000 - 9,00,000 per annum')?.amax, 900000);
  assert.equal(parseSalary('Rs. 25,000 per month')?.amin, 300000);
  assert.equal(parseSalary('no money mentioned'), undefined);
});

test('requirements: years, degree, visa', () => {
  assert.equal(yearsRequired('3-5 years of experience with SQL'), 3);
  assert.equal(yearsRequired('a 10 years old company'), undefined);
  assert.deepEqual(degreeRequired("Bachelor's degree in CS or equivalent experience"), { level: 3, soft: true });
  assert.equal(degreeRequired('Proficient in MS Excel').level, undefined);
  assert.equal(visaInfo('Must be authorized to work in the US without sponsorship'), 'no');
  assert.equal(visaInfo('Visa sponsorship is available'), 'yes');
});

test('titles: family, level and similarity', () => {
  assert.equal(titleInfo('Sr. Data Analyst (Remote)').family, 'data');
  assert.equal(titleInfo('Sr. Data Analyst (Remote)').seniority, 'senior');
  assert.equal(titleInfo('Product Manager, Payments').seniority, undefined);
  assert.equal(titleInfo('Engineering Manager').seniority, 'manager');
  assert.equal(titleInfo('Lead Generation Specialist').seniority, undefined);
  assert.ok(titleSimilarity('Software Engineer', 'Backend Developer') > 0.6);
  assert.ok(titleSimilarity('Data Analyst', 'Software Engineer') < 0.2);
});

test('job descriptions: required vs nice to have', () => {
  const jd = parseJd(['About us', 'We build things.', 'Requirements:', '• 4+ years with Python and SQL', '• Experience with Tableau', "• Bachelor's degree", 'Nice to have', '• dbt', '• Looker'].join('\n'), 'Data Analyst');
  assert.deepEqual(jd.req.map(skillName).sort(), ['Python', 'SQL', 'Tableau']);
  assert.deepEqual(jd.pref.map(skillName).sort(), ['Looker', 'dbt']);
  assert.equal(jd.years, 4);
  assert.equal(jd.degree, 3);
});

test('html to text keeps lists readable', () => {
  const t = htmlToText('&lt;p&gt;Hi&lt;/p&gt;&lt;ul&gt;&lt;li&gt;One&lt;/li&gt;&lt;li&gt;Two &amp;amp; three&lt;/li&gt;&lt;/ul&gt;');
  assert.equal(t, 'Hi\n• One\n• Two & three');
});

test('normalize, dedupe and filter a job end to end', () => {
  const now = 1_790_000_000;
  const base = { src: 'greenhouse' as const, board: 'acme', company: 'Acme Analytics Pvt Ltd', title: 'Senior Data Analyst', url: 'https://x/1', location: 'Pune, India', posted: now - 3600, descHtml: '<h3>Requirements</h3><ul><li>3+ years of SQL and Python</li><li>Tableau</li></ul><p>Salary: ₹18-24 LPA</p>' };
  const a = normalizeJob({ ...base, sid: '1' }, now);
  const b = normalizeJob({ ...base, src: 'remotive', board: 'remotive', sid: '9', url: 'https://y/9' }, now);
  assert.equal(a.family, 'data');
  assert.equal(a.seniority, 'senior');
  assert.equal(a.mode, 'onsite');
  assert.equal(a.salary?.cur, 'INR');
  assert.equal(a.years, 3);
  const merged = mergeDuplicates([a, b]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].src, 'greenhouse');
  assert.deepEqual(merged[0].also, [b.id]);
  const dict = { companies: [] as string[], currencies: [] as string[] };
  const row = decodeRow(encodeRow(a, 'Pune, India', { company: (n) => (dict.companies.push(n), dict.companies.length - 1), currency: (c) => (dict.currencies.push(c), dict.currencies.length - 1) }), dict);
  const f = emptyFilters();
  f.countries = ['IN'];
  f.salaryMin = 2000000;
  f.salaryCur = 'INR';
  f.q = '"data analyst" -intern sql|tableau';
  assert.equal(compile(f, now).test(row), true);
  f.titleExc = ['senior'];
  assert.equal(compile(f, now).test(row), false);
  assert.deepEqual(parseQuery('a "b c" -d e|f'), { all: [['a'], ['b c'], ['e', 'f']], none: ['d'] });
});

test('detect any careers link', () => {
  assert.deepEqual(detectBoard('https://job-boards.greenhouse.io/acme/jobs/123'), { src: 'greenhouse', token: 'acme', name: 'Acme' });
  assert.equal(detectBoard('https://jobs.lever.co/acme-inc')?.src, 'lever');
  assert.equal(detectBoard('https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/x')?.token, 'nvidia|wd5|NVIDIAExternalCareerSite');
  assert.equal(detectBoard('https://acme.recruitee.com/o/role')?.token, 'acme');
  assert.equal(detectBoard('careers.example.com/jobs')?.src, 'site');
});

test("company sites for logos: only the company's own site, never a job board", () => {
  assert.equal(registrable('careers.acme.co.in'), 'acme.co.in');
  assert.equal(registrable('www.acme.com'), 'acme.com');
  assert.equal(registrable('jobs.eu.acme.io'), 'acme.io');
  assert.ok(namedLike('acme.com', 'Acme Labs'));
  assert.ok(namedLike('tcs.com', 'Tata Consultancy Services'));
  assert.ok(namedLike('zephyrlogistics.in', 'Zephyr Logistics Pvt Ltd'));
  assert.ok(!namedLike('google.com', 'Acme Labs'));
  assert.ok(!namedLike('io.com', 'Ion Energy'));
  assert.ok(namedLike('joinacme.com', 'Acme Robotics'));
  assert.ok(namedLike('lifeatspotify.com', 'Spotify'));
  assert.ok(!namedLike('notacme-partner.com', 'Acme Robotics'));
  // Applicant tracking systems and job boards never count, and the company's own site wins a vote.
  assert.equal(companyDomain(['https://boards.greenhouse.io/acme/jobs/1', 'https://jobs.lever.co/acme/2'], 'Acme'), '');
  assert.equal(companyDomain(['https://careers.acme.com/jobs/1', 'https://acme.com/careers/2', 'https://jobs.lever.co/acme/3'], 'Acme'), 'acme.com');
  assert.equal(companyDomain(['https://www.linkedin.com/jobs/view/1', 'https://acme.myworkdayjobs.com/x'], 'Acme'), '');
  assert.equal(companyDomain(['https://bit.ly/abc', 'https://notacme-partner.com/jobs'], 'Acme'), '');
  assert.equal(companyDomain(['not a url', undefined], 'Acme'), '');
  assert.equal(cleanLogo('https://cdn.example.com/acme.png'), 'https://cdn.example.com/acme.png');
  assert.equal(cleanLogo('http://cdn.example.com/acme.png'), undefined);
  assert.equal(cleanLogo('javascript:alert(1)'), undefined);
  assert.equal(cleanLogo('https://x.com/a b.png'), undefined);
  assert.equal(cleanLogo(42), undefined);
});
