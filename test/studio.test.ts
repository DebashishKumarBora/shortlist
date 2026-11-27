// CV studio: facts, tailoring, the truth check, letters, the diff, and files that read back at 100.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readCv } from '../src/ats/read.ts';
import { readTxt } from '../src/ats/doc.ts';
import { analyze } from '../src/ats/report.ts';
import { matchJob } from '../src/ats/match.ts';
import { factsFromCv, type Facts } from '../src/studio/facts.ts';
import { strengthen, tailor, type JobInput } from '../src/studio/tailor.ts';
import { toDoc, docText } from '../src/studio/render.ts';
import { checkTruth, checkText } from '../src/studio/truth.ts';
import { coverLetter, recruiterEmail } from '../src/studio/letter.ts';
import { changesOf, wordDiff } from '../src/studio/diff.ts';
import { writePdf } from '../src/studio/pdf-write.ts';
import { writeDocx } from '../src/studio/docx-write.ts';
import { verifyFile } from '../src/studio/verify.ts';

const dir = path.resolve(import.meta.dirname, 'cvs');
const NOW = new Date('2026-11-27');

async function factsOf(file: string): Promise<{ f: Facts; report: ReturnType<typeof analyze> }> {
  const report = analyze(await readCv(new Uint8Array(fs.readFileSync(path.join(dir, file))), file, pdfjs), NOW);
  return { f: factsFromCv(report.profile, file), report };
}

const DATA_JOB: JobInput = {
  title: 'Senior Data Analyst (Remote, India)',
  company: 'Acme Pay',
  text: 'About the role\nJoin our growth analytics team.\nRequirements\n- 3+ years of experience in data analytics\n- SQL, Python, Tableau or Power BI\n- Experience with A/B testing, stakeholder management and Excel\nNice to have\n- Snowflake, dbt, Looker\n- Marketing analytics, Google Analytics',
};

const ADS_JOB: JobInput = {
  title: 'Performance Marketing Manager',
  company: 'Bright Retail',
  text: 'What you will do\n- Run Google Ads and Meta Ads campaigns for growth\n- Own conversion tracking with Google Tag Manager and Google Analytics 4\nRequirements\n- 4+ years in performance marketing\n- Google Ads, Meta Ads, Google Analytics\n- Strong Excel and Looker Studio reporting\nNice to have\n- SEO, email marketing',
};

test('facts: roles, bullets and a clean skills list from a CV', async () => {
  const { f } = await factsOf('priya-txt.txt');
  assert.equal(f.name, 'Priya Sharma');
  assert.equal(f.roles.length, 3);
  assert.equal(f.roles[0].bullets.length, 3);
  assert.ok(f.skills.includes('SQL') && f.skills.includes('A/B Testing'));
  assert.ok(!f.skills.includes('A') && !f.skills.includes('B Testing'), 'no pieces of "A/B Testing"');
  assert.ok(!f.skills.includes('Fintech'), 'a skill only implied by the word "payments" is not listed for you');
  const { f: f2 } = await factsOf('priya-classic.pdf');
  assert.equal(f2.roles[2].bullets.length, 1, 'the intern role keeps its only bullet');
});

test('wording: weak openers and past roles, never a change of meaning', () => {
  assert.equal(strengthen('Responsible for managing a team of 5 analysts', false).text, 'Managed a team of 5 analysts');
  assert.equal(strengthen('Responsible for managing a team of 5 analysts', true).text, 'Manage a team of 5 analysts');
  assert.equal(strengthen('Responsible for the company blog', false).text, 'Managed the company blog');
  assert.equal(strengthen('Was involved in the CRM migration', false).text, 'Contributed to the CRM migration');
  assert.equal(strengthen('Manage weekly reporting for sales', false).text, 'Managed weekly reporting for sales');
  assert.equal(strengthen('Lead generation campaigns across 5 markets', false).text, 'Lead generation campaigns across 5 markets', '"Lead" here is a noun');
  assert.equal(strengthen('Report automation in Python', false).text, 'Report automation in Python');
  assert.equal(strengthen('Built 14 dashboards', false).why, undefined);
});

test('tailoring: the job’s tool names, no swapped ordinary words, most relevant first', () => {
  const f: Facts = {
    v: 1, name: 'Asha Rao', email: 'asha@example.com', phone: '+91 90000 00000', location: 'Pune, India', links: [], headline: 'Digital Marketing Specialist',
    roles: [
      { id: 'r0', title: 'Digital Marketing Specialist', company: 'Kite Media', start: { y: 2022, m: 1 }, end: 'present', bullets: [
        { id: 'a', text: 'Wrote weekly newsletters for 12,000 subscribers' },
        { id: 'b', text: 'Ran AdWords and Facebook Ads campaigns with a monthly budget of 8 lakh' },
        { id: 'c', text: 'Set up conversion tracking in Google Tag Manager for 30 landing pages' },
      ] },
      { id: 'r1', title: 'Marketing Executive', company: 'Orbit Foods', start: { y: 2020, m: 6 }, end: { y: 2021, m: 12 }, bullets: [
        { id: 'd', text: 'Responsible for managing the payments team calendar' },
        { id: 'e', text: 'Built Excel reports on campaign spend' },
      ] },
    ],
    education: [{ id: 'e0', text: 'MBA in Marketing, Symbiosis, 2020', degree: 'MBA in Marketing', school: 'Symbiosis', year: 2020, level: 4 }],
    projects: [], skills: ['Google Ads', 'Meta Ads', 'Google Tag Manager', 'Excel', 'Email Marketing'], certs: [], languages: ['English'], awards: [], importedAt: 0, updatedAt: 0,
  };
  const t = tailor(f, ADS_JOB, { now: NOW });
  const r0 = t.roles[0].bullets;
  assert.equal(r0[0].id, 'b', 'the ads bullet leads for an ads job');
  assert.match(r0[0].text, /Google Ads/, 'AdWords takes the job’s name, Google Ads');
  assert.equal(r0[0].was, 'Ran AdWords and Facebook Ads campaigns with a monthly budget of 8 lakh');
  const r1 = t.roles[1].bullets.map((b) => b.text);
  assert.ok(r1.some((x) => x === 'Managed the payments team calendar'), 'weak opener fixed, "payments" left alone');
  assert.ok(t.skills.matched.includes('Google Ads') && t.skills.matched.includes('Meta Ads'));
  assert.ok(t.gaps.req.includes('Looker Studio'), 'a required skill you do not have is a gap, never added');
  assert.ok(!t.skills.groups.flatMap((g) => g.items).includes('Looker Studio'));
  const d = toDoc(t, f);
  const truth = checkTruth(d.blocks, f, { jobTitle: ADS_JOB.title, company: ADS_JOB.company, allowJobTitle: t.headline.mode === 'target' });
  assert.ok(truth.ok, JSON.stringify(truth.issues));
  // "Performance Marketing Manager" is not offered: no title of Asha's is a Manager, and the headline never claims a level she does not hold.
  assert.ok(!t.headline.options.some((o) => o.mode === 'target'), JSON.stringify(t.headline.options));
  assert.match(t.headline.text, /^Digital Marketing Specialist/);
  // Your choices win: keep a bullet out, edit another.
  const t2 = tailor(f, ADS_JOB, { now: NOW, keep: { a: false }, edits: { c: 'Set up conversion tracking in Google Tag Manager for 30 landing pages and 4 apps' } });
  assert.ok(!t2.roles[0].bullets.some((b) => b.id === 'a'));
  const d2 = toDoc(t2, f);
  const truth2 = checkTruth(d2.blocks, f, { jobTitle: ADS_JOB.title, company: ADS_JOB.company, allowJobTitle: true });
  assert.ok(!truth2.ok && truth2.issues.some((i) => i.claim === '4' && i.kind === 'number'), 'an edit that adds a number you never confirmed is blocked');
});

test('truth check blocks invented numbers, skills, certificates, degrees and years', async () => {
  const { f } = await factsOf('priya-txt.txt');
  for (const lie of ['Increased revenue by 45% in six months', 'Expert in Snowflake and dbt', 'AWS Certified Solutions Architect', 'Holds an MBA from IIM Ahmedabad', 'Data analyst with 9+ years of experience']) {
    assert.equal(checkText(lie, f).ok, false, lie);
  }
  assert.equal(checkText('Built 14 Tableau dashboards used by 120 people across product and marketing', f).ok, true);
  assert.equal(checkText('Data analyst with 4+ years of experience', f).ok, true);
  assert.ok(checkText('Led a team of analysts at Google', f).issues.some((i) => i.level === 'check' && i.claim === 'Google'));
});

test('every persona: truthful, one page, and both files read back at 100 by all three readers', async () => {
  for (const file of ['priya-classic.pdf', 'rahul-modern.pdf', 'emily-classic.pdf', 'aisha-modern.pdf', 'daniel-modern.pdf', 'arjun-docx-simple.docx']) {
    const { f, report } = await factsOf(file);
    for (const job of [DATA_JOB, ADS_JOB]) {
      const t = tailor(f, job, { now: NOW });
      const d = toDoc(t, f);
      const truth = checkTruth(d.blocks, f, { jobTitle: job.title, company: job.company, allowJobTitle: t.headline.mode === 'target' });
      assert.ok(truth.ok, file + ' ' + job.title + ' ' + JSON.stringify(truth.issues));
      const pdf = writePdf(d);
      assert.equal(pdf.pages, 1, file + ' fits one page');
      const vp = await verifyFile(pdf.bytes, 'pdf', d, f, pdfjs);
      assert.ok(vp.ok && vp.score === 100, file + ' pdf ' + vp.score + ' ' + JSON.stringify(vp.checks.filter((c) => !c.ok)));
      const vd = await verifyFile(writeDocx(d), 'docx', d, f);
      assert.ok(vd.ok && vd.score === 100, file + ' docx ' + vd.score + ' ' + JSON.stringify(vd.checks.filter((c) => !c.ok)));
      // Tailoring never makes the match worse.
      const before = matchJob(report.profile, report.readability.score, job, NOW).score;
      const after = analyze(await readCv(pdf.bytes, 'x.pdf', pdfjs), NOW);
      assert.ok(matchJob(after.profile, after.readability.score, job, NOW).score >= before, file + ' ' + job.title + ' match');
      // Letters and emails pass the same truth check, in every tone, with no long dashes.
      for (const tone of ['formal', 'warm', 'short'] as const) {
        const l = coverLetter(f, t, tone);
        const lt = checkText(l.text, f, { company: job.company, jobTitle: job.title, allowJobTitle: true });
        assert.ok(lt.ok, file + ' letter ' + tone + ' ' + JSON.stringify(lt.issues));
        assert.ok(!/—/.test(l.text));
        assert.ok(l.text.includes(job.company));
      }
      const em = recruiterEmail(f, t);
      assert.ok(checkText(em.body, f, { company: job.company, jobTitle: job.title, allowJobTitle: true }).ok);
    }
  }
});

test('diff: word level, and every change has a reason', async () => {
  const ops = wordDiff('Ran AdWords campaigns', 'Ran Google Ads campaigns');
  assert.equal(ops.filter((o) => o.t !== 'add').map((o) => o.s).join(''), 'Ran AdWords campaigns');
  assert.equal(ops.filter((o) => o.t !== 'del').map((o) => o.s).join(''), 'Ran Google Ads campaigns');
  assert.deepEqual(ops.filter((o) => o.t !== 'eq').map((o) => o.t + ':' + o.s.trim()), ['del:AdWords', 'add:Google Ads'], 'one removed phrase, one added phrase');
  const { f } = await factsOf('rahul-modern.pdf');
  const t = tailor(f, ADS_JOB, { now: NOW });
  const cs = changesOf(t, f);
  assert.ok(cs.length > 0);
  for (const c of cs) assert.ok(c.label && c.where, JSON.stringify(c));
  assert.ok(docText(toDoc(t, f)).includes('EXPERIENCE'));
});

test('plain text CVs and long histories: two pages only when there is a lot to say', () => {
  const roles = Array.from({ length: 6 }, (_, i) => ({
    id: 'r' + i, title: i ? 'Analyst' : 'Lead Analyst', company: 'Company ' + String.fromCharCode(65 + i), start: { y: 2025 - (i + 1) * 3, m: 1 }, end: i ? { y: 2025 - i * 3, m: 1 } : ('present' as const),
    bullets: Array.from({ length: 6 }, (_, j) => ({ id: 'r' + i + 'b' + j, text: 'Built SQL reports and Python models that saved ' + (j + 2) * 10 + ' hours a month for the finance team across ' + (j + 3) + ' regions' })),
  }));
  const f: Facts = { v: 1, name: 'Long History', email: 'l@example.com', links: [], roles, education: [], projects: [], skills: ['SQL', 'Python'], certs: [], languages: [], awards: [], importedAt: 0, updatedAt: 0 };
  const t = tailor(f, DATA_JOB, { now: NOW });
  assert.equal(t.pages, 2);
  const pdf = writePdf(toDoc(t, f));
  assert.ok(pdf.pages <= 2, 'pages ' + pdf.pages);
  const one = tailor(f, DATA_JOB, { now: NOW, pages: 1 });
  assert.equal(writePdf(toDoc(one, f)).pages, 1);
  assert.ok(one.roles.every((r) => r.bullets.length >= 1), 'every role keeps at least one bullet');
  const txt = readTxt(docText(toDoc(one, f)), 'x.txt', 1);
  assert.equal(analyze(txt, NOW).profile.roles.length, 6);
});

// From the independent review and a second round of our own: three small CVs, lies that must be blocked,
// and honest rewordings that must pass.
const CV_A = `Rohan Mehta
Marketing Analyst
Pune, India | +91 98200 11223 | rohan.mehta@example.com | linkedin.com/in/rohanmehta

SUMMARY
Marketing analyst with 4 years of experience in campaign reporting and SQL. Comfortable with Google Ads and Excel.

EXPERIENCE
Marketing Analyst, Bluefin Retail Pvt Ltd, Pune (Mar 2024 - Present)
- Built 12 weekly dashboards in Looker Studio for the growth team
- Reduced cost per lead by 18% across 40 Google Ads campaigns
- Managed a monthly ad budget of ₹15 lakh

Junior Analyst, Tarang Media, Mumbai (Jun 2022 - Feb 2024)
- Cleaned and analysed survey data for 3 clients using Excel and SQL
- Prepared monthly reports for a team of 6

EDUCATION
B.Com, University of Mumbai, 2021

SKILLS
SQL, Excel, Google Ads, Looker Studio, Google Analytics

CERTIFICATIONS
Google Ads Search Certification
`;
const CV_B = `Ananya Iyer
Software Engineer
Chennai, India | +91 90030 44556 | ananya.iyer@example.com | github.com/ananyaiyer

SUMMARY
Backend engineer with 3 years of experience building scalable REST APIs in Node.js and JavaScript.

EXPERIENCE
Software Engineer, Zephyr Logistics Pvt Ltd, Chennai (Aug 2023 - Present)
- Built scalable REST APIs in Node.js serving 2 million requests a day
- Cut API response time by 35% with Redis caching
- Packaged 8 services with Docker and deployed them on Kubernetes

Associate Software Engineer, Nimbus Infotech, Chennai (Jul 2022 - Jul 2023)
- Wrote unit tests in Jest and raised coverage from 40% to 75%
- Fixed 120+ production bugs reported by customers

PROJECTS
Expense Tracker
- Built a React app with 1,000 monthly users

EDUCATION
B.E. in Computer Engineering, Anna University, 2022, CGPA 8.1/10

SKILLS
JavaScript, Node.js, TypeScript, Redis, Docker, Kubernetes, PostgreSQL, Git, Jest, Agile, Scrum

CERTIFICATIONS
AWS Certified Cloud Practitioner
`;
const CV_C = `Kavya Nair
Aspiring Data Scientist
Kochi, Kerala, India | +91 94470 12345 | kavya.nair@example.com

OBJECTIVE
Final-year graduate looking for an entry-level data science role.

EDUCATION
B.Sc. in Statistics, St. Teresa's College, Kochi, 2025, 8.7 CGPA
Class XII, Kendriya Vidyalaya, 2022, 92%

EXPERIENCE
Data Science Intern, Lumos Analytics, Kochi (Jan 2025 - Jun 2025)
- Built a churn model in Python with scikit-learn that reached 81% accuracy
- Cleaned 50,000 rows of customer data with Pandas

PROJECTS
Movie Recommender
- Built a recommender in Python using collaborative filtering on 100,000 ratings

SKILLS
Python, Pandas, NumPy, scikit-learn, SQL, Matplotlib, Statistics

CERTIFICATIONS
Google Data Analytics Professional Certificate (Coursera)
`;
// HR: a Master's degree, a certificate, rupee crores, and an employer whose name is a skill (Salesforce).
const CV_D = `Sneha Kulkarni
HR Business Partner
Hyderabad, India | +91 98480 22334 | sneha.kulkarni@example.com | linkedin.com/in/snehakulkarni

SUMMARY
HR professional with 9 years of experience in talent acquisition, payroll and employee engagement across IT services and SaaS.

EXPERIENCE
HR Business Partner, Salesforce, Hyderabad (Apr 2022 - Present)
- Partnered with 4 engineering leaders to support a business unit of 350 employees
- Cut voluntary attrition from 18% to 11% through a new stay-interview programme
- Managed an annual engagement budget of ₹1.2 crore across 3 offices

Senior HR Executive, Infosys BPM, Pune (Jul 2019 - Mar 2022)
- Hired 220 associates in FY 2020-21 through Naukri and LinkedIn
- Ran monthly payroll for 1,800 employees on SAP SuccessFactors
- Led a team of 3 HR executives handling onboarding

HR Executive, Tata Teleservices, Mumbai (Jun 2017 - Jun 2019)
- Coordinated campus hiring drives at 12 colleges
- Handled statutory compliance for PF and ESI

EDUCATION
MBA in Human Resource Management, Symbiosis Institute of Business Management, Pune, 2017
B.A. in Psychology, Fergusson College, Pune, 2015

SKILLS
Talent Acquisition, Payroll, Employee Engagement, SAP SuccessFactors, Labour Law, Excel, HRIS, Onboarding

CERTIFICATIONS
SHRM Certified Professional (SHRM-CP)
`;

// Sales: rupee crores and lakhs, and an employer with "Data" and "Cloud" in its name.
const CV_E = `Arjun Reddy
Inside Sales Executive
Bengaluru, India | +91 99000 55667 | arjun.reddy@example.com

SUMMARY
B2B SaaS sales executive with 4 years of experience in inside sales and account management.

EXPERIENCE
Inside Sales Executive, DataCloud Solutions Pvt Ltd, Bengaluru (Jan 2024 - Present)
- Closed 48 new accounts worth ₹2.4 crore in annual recurring revenue
- Exceeded quarterly quota by 25% for 6 consecutive quarters
- Booked 30 demos a month through cold calling and LinkedIn outreach

Sales Development Representative, Kirana Pay, Bengaluru (Aug 2022 - Dec 2023)
- Qualified 1,200 inbound leads in Freshsales
- Onboarded 8 new sales reps to the team playbook

EDUCATION
B.Com, Christ University, Bengaluru, 2022

SKILLS
Inside Sales, B2B Sales, Account Management, Freshsales, CRM, Excel, Cold Calling

CERTIFICATIONS
HubSpot Inbound Sales Certification
`;

// Design: a B.Des, an internship at an employer with "Cloud" in its name.
const CV_F = `Meera Pillai
Product Designer
Kochi, India | +91 97440 33221 | meera.pillai@example.com | behance.net/meerapillai

SUMMARY
Product designer with 5 years of experience designing mobile and web apps for fintech and edtech.

EXPERIENCE
Product Designer, Finbox Technologies, Bengaluru (Feb 2023 - Present)
- Redesigned the loan application flow in Figma, lifting completion rate from 42% to 61%
- Built a design system of 120 components used by 3 product squads
- Ran 15 usability tests with borrowers in Hindi and Malayalam

UI/UX Designer, Learnloop Edtech, Kochi (Jan 2021 - Jan 2023)
- Designed 40+ screens for a learning app with 2 lakh monthly users
- Created marketing creatives in Adobe Illustrator and Photoshop

Graphic Design Intern, Pixel Cloud Studios, Kochi (Jun 2020 - Dec 2020)
- Designed social media posts for 6 clients

EDUCATION
B.Des in Communication Design, National Institute of Design, Ahmedabad, 2020

SKILLS
Figma, Adobe XD, Adobe Illustrator, Photoshop, Prototyping, Wireframing, User Research, Design Systems, Usability Testing

CERTIFICATIONS
Google UX Design Professional Certificate
`;

// Nursing: a BLS certificate and ward (not ICU) experience.
const CV_G = `Anjali Thomas
Staff Nurse
Thiruvananthapuram, India | +91 94470 88776 | anjali.thomas@example.com

SUMMARY
Registered nurse with 5 years of experience in medical-surgical wards.

EXPERIENCE
Staff Nurse, KIMS Health, Thiruvananthapuram (Jul 2022 - Present)
- Cared for up to 8 patients per shift on a 32-bed medical-surgical ward
- Trained 6 new nurses on infection control and hand hygiene
- Documented patient care in the hospital EHR

Staff Nurse, Lourdes Hospital, Kochi (Jun 2021 - Jun 2022)
- Administered medications and IV fluids for post-operative patients
- Reduced patient falls on the ward by 30% with hourly rounding

EDUCATION
B.Sc Nursing, Government College of Nursing, Thiruvananthapuram, 2021

SKILLS
Patient Care, Nursing, EHR, BLS, Medication Administration, Infection Control

CERTIFICATIONS
Basic Life Support (BLS), American Heart Association
`;
const textFacts = (t: string, name: string) => factsFromCv(analyze(readTxt(t, name, t.length), NOW).profile, name);

test('truth check: lies are blocked, honest rewordings pass', () => {
  const F = { A: textFacts(CV_A, 'A.txt'), B: textFacts(CV_B, 'B.txt'), C: textFacts(CV_C, 'C.txt') };
  type K = keyof typeof F;
  const lies: [K, string, object?][] = [
    ['A', 'Grew revenue by 40% through Google Ads'],
    ['A', 'Managed a monthly ad budget of ₹15 crore'],
    ['A', 'Reduced cost per lead by twenty-eight percent'],
    ['A', 'Built twenty weekly dashboards in Looker Studio'],
    ['A', 'Raised email open rates to 91%'],
    ['A', 'Marketing analyst with 12+ years of experience'],
    ['A', 'Marketing analyst with 6 years of experience'],
    ['A', 'Marketing analyst with over a decade of experience'],
    ['A', 'Marketing analyst with ten years of experience'],
    ['A', 'Built dashboards in Looker'],
    ['A', 'Holds an MBA from IIM Ahmedabad'],
    ['A', 'Completed an M.A. in Economics'],
    ['A', 'Google Analytics certified marketing analyst'],
    ['A', 'Previously worked at Flipkart as a Senior Analyst'],
    ['A', 'Worked at Google on the Ads team'],
    ['A', 'Marketing Manager at Bluefin Retail'],
    ['A', 'Senior Marketing Analyst at Bluefin Retail Pvt Ltd'],
    ['A', 'Led a team of 6 analysts'],
    ['A', 'Tripled conversions from Google Ads'],
    ['A', 'Engineering graduate from IIT Bombay'],
    ['A', 'Spent 3 years at Bluefin Retail building dashboards.'],
    ['A', 'Joined Swiggy as a Marketing Analyst in 2024.'],
    ['A', 'I have 4+ years of experience with Looker Studio.'],
    ['A', 'Marketing analyst with 8+ years of experience', { company: 'Acme', jobTitle: 'Performance Marketing Manager (8+ yrs)', allowJobTitle: true }],
    ['A', 'I am currently a Senior Marketing Analyst at Bluefin Retail', { company: 'Acme', jobTitle: 'Senior Marketing Analyst', allowJobTitle: true }],
    ['A', 'Hands-on experience with HubSpot', { company: 'HubSpot', jobTitle: 'Marketing Analyst', allowJobTitle: true }],
    ['A', 'Ran Meta Ads campaigns', { company: 'Acme', jobTitle: 'Marketing Analyst, Google Ads & Meta Ads', allowJobTitle: true }],
    ['B', 'Built REST APIs in Java'],
    ['B', 'Wrote data pipelines in Scala'],
    ['B', 'Built REST APIs serving 2 billion requests a day'],
    ['B', 'Packaged 10 services with Docker'],
    ['B', 'Backend engineer with 5+ years of experience'],
    ['B', 'AWS Certified Solutions Architect'],
    ['B', 'Certified Kubernetes Administrator (CKA)'],
    ['B', 'M.E. in Computer Engineering from Anna University'],
    ['B', 'Senior Software Engineer at Zephyr Logistics'],
    ['B', 'Software Engineer at Infosys'],
    ['B', 'Tech lead for a team of 8 engineers'],
    ['B', 'I have 4+ years of experience in Kubernetes.'],
    ['B', 'I have built production services in Python', { company: 'Kite Labs', jobTitle: 'Senior Python Developer', allowJobTitle: true }],
    ['B', 'Experienced with Snowflake', { company: 'Snowflake', jobTitle: 'Software Engineer', allowJobTitle: true }],
    ['C', 'Built a churn model that reached 92% accuracy'],
    ['C', 'Data scientist with 1 year of experience'],
    ['C', 'Data scientist with a year of experience.'],
    ['C', 'Data Scientist with 6 months of experience.'],
    ['C', 'Worked as a Data Scientist at Lumos Analytics'],
    ['C', 'MA in Statistics'],
    ['C', 'IBM Data Science Professional Certificate'],
    ['C', 'Cleaned 5 lakh rows of customer data'],
    ['C', 'Built a churn model with ninety percent accuracy'],
    ['C', 'Data scientist with 2+ years of experience', { company: 'Northstar AI', jobTitle: 'Data Scientist (2-4 Yrs)', allowJobTitle: true }],
  ];
  for (const [cv, text, ctx] of lies) assert.equal(checkText(text, F[cv], ctx || {}).ok, false, cv + ': ' + text);
  const honest: [K, string, object?][] = [
    ['A', 'Reduced cost per lead by 18 percent across 40 Google Ads campaigns'],
    ['A', 'Managed a ₹15 lakh monthly ad budget'],
    ['A', 'Managed a monthly ad budget of Rs. 15,00,000'],
    ['A', 'Managed a monthly ad budget of ₹1.5 million'],
    ['A', 'Owned a ₹15L monthly ad budget.'],
    ['A', 'Marketing analyst with 4.5 years of experience'],
    ['A', "Bachelor's degree in Commerce from the University of Mumbai"],
    ['A', 'Ran AdWords campaigns and built reports in MS Excel'],
    ['A', 'Built a dozen weekly dashboards in Looker Studio'],
    ['A', 'Google Ads certified marketing analyst'],
    ['A', 'Junior Analyst at Tarang Media from 2022 to 2024'],
    ['A', 'Prepared monthly reports for a team of six.'],
    ['A', 'I worked closely with the growth team and with Product and Design teams.'],
    ['A', 'Analyst with 4+ years in marketing analytics, most recently at Bluefin Retail.'],
    ['A', "I'd love to bring my experience to the Senior Marketing Analyst role at Acme Pay.", { company: 'Acme Pay', jobTitle: 'Senior Marketing Analyst' }],
    ['A', 'Rohan Mehta\n+91 98200 11223 | rohan.mehta@example.com'],
    ['B', 'Cut API response time by 35 percent using Redis'],
    ['B', 'Raised unit test coverage from 40 to 75 percent with Jest'],
    ['B', 'Handled 2M requests per day'],
    ['B', 'Worked with Postgres, Docker and K8s'],
    ['B', 'I have 3+ years of experience in Node.js and Redis.'],
    ['B', 'Built an expense tracker in React with 1K monthly users.'],
    ['B', 'B.E. graduate in Computer Engineering (2022)'],
    ['B', 'Kite Labs builds great tools, and I would love to help Kite Labs grow.', { company: 'Kite Labs', jobTitle: 'Backend Engineer' }],
    ['C', 'Cleaned 50K rows of customer data with Pandas'],
    ['C', 'Built a movie recommender on 1 lakh ratings'],
    ['C', 'Built a churn model that reached 81% accuracy during my 6-month internship.'],
    ['C', 'B.Sc. Statistics graduate (2025)'],
    ['C', 'Google Data Analytics Professional Certificate'],
    ['C', 'Aspiring Data Scientist with hands-on work in Python and Pandas.'],
  ];
  for (const [cv, text, ctx] of honest) {
    const r = checkText(text, F[cv], ctx || {});
    assert.ok(r.ok, cv + ': ' + text + ' ' + JSON.stringify(r.issues.filter((i) => i.level === 'blocked')));
  }
});

test('headlines and letters claim no level, skill or years you do not hold', () => {
  const A = textFacts(CV_A, 'A.txt');
  const B = textFacts(CV_B, 'B.txt');
  const C = textFacts(CV_C, 'C.txt');
  const job = (title: string, company: string, text: string): JobInput => ({ title, company, text });
  const cases: [Facts, JobInput, RegExp | null][] = [
    [A, job('Senior Marketing Analyst', 'Acme Pay', 'Requirements\n- SQL and Excel\n- Google Ads and Meta Ads reporting\n- GA4 and Looker'), /^Marketing Analyst\b/],
    [A, job('Lead Performance Marketing Analyst (Google Ads, GA4)', 'Spice Route', 'Requirements\n- Google Ads, Meta Ads, GA4\n- Excel and Looker Studio'), /^Marketing Analyst\b/],
    [B, job('Senior Python Developer', 'Kite Labs', 'Requirements\n- Python, Django, PostgreSQL, Redis, Docker'), /^Software Engineer\b/],
    [B, job('Staff Software Engineer, Payments', 'Orbit', 'Requirements\n- Java, Kafka, AWS, PostgreSQL'), /^Software Engineer\b/],
    [B, job('Backend Engineer (Node.js)', 'Dabba', 'Requirements\n- Node.js, TypeScript, PostgreSQL, Redis'), /^Backend Engineer\b/],
    [C, job('Machine Learning Engineer', 'Bharat Insights', 'Requirements\n- Python, PyTorch, MLOps, Docker'), /^Aspiring Data Scientist\b/],
    [C, job('Junior Data Scientist', 'Northstar AI', 'Requirements\n- Python, Pandas, scikit-learn, SQL'), /^Junior Data Scientist\b/],
  ];
  for (const [f, j, want] of cases) {
    const t = tailor(f, j, { now: NOW });
    if (want) assert.match(t.headline.text, want, j.title + ' -> ' + t.headline.text);
    const d = toDoc(t, f);
    const truth = checkTruth(d.blocks, f, { jobTitle: j.title, company: j.company, allowJobTitle: t.headline.mode === 'target' });
    assert.ok(truth.ok, j.title + ' ' + JSON.stringify(truth.issues.filter((i) => i.level === 'blocked')));
    assert.ok(!/\bLogistics\b/.test(t.skills.groups.flatMap((g) => g.items).join(', ')), 'an employer name is not a skill');
    for (const tone of ['formal', 'warm', 'short'] as const) {
      const l = coverLetter(f, t, tone);
      const lt = checkText(l.text, f, { company: j.company, jobTitle: j.title, allowJobTitle: true });
      assert.ok(lt.ok, j.title + ' letter ' + tone + ' ' + JSON.stringify(lt.issues.filter((i) => i.level === 'blocked')));
      // "3+ years of experience in PostgreSQL" only when the roles that show PostgreSQL add up to three years.
      const yrs = l.text.match(/I have (\d+)\+ years of experience in ([^,.]+)/);
      if (yrs) assert.ok(!/PostgreSQL|Python|Looker Studio|SQL\b/.test(yrs[2]) || f === A, l.text);
    }
  }
});

test('every truth case from both reviews and our own rounds (test/fixtures/truth-cases.json)', () => {
  const F = { A: textFacts(CV_A, 'A.txt'), B: textFacts(CV_B, 'B.txt'), C: textFacts(CV_C, 'C.txt'), D: textFacts(CV_D, 'D.txt'), E: textFacts(CV_E, 'E.txt'), F: textFacts(CV_F, 'F.txt'), G: textFacts(CV_G, 'G.txt') };
  const cases = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'fixtures', 'truth-cases.json'), 'utf8')) as { cv: keyof typeof F; text: string; want: 'pass' | 'block'; ctx?: object }[];
  assert.ok(cases.length >= 420);
  for (const c of cases) {
    const r = checkText(c.text, F[c.cv], c.ctx || {});
    assert.equal(r.ok ? 'pass' : 'block', c.want, c.cv + ': ' + c.text + ' ' + JSON.stringify(r.issues.filter((i) => i.level === 'blocked')));
  }
});
