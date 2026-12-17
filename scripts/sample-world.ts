// A pretend job market with made-up companies, served through the same feeds the real boards use.
// It powers the demo data and the crawler tests, so the whole pipeline runs without the internet.
import type { Board } from '../src/sources/types.ts';
import type { SourceId } from '../src/core/types.ts';

type Area = 'in' | 'us' | 'uk' | 'eu' | 'ca' | 'apac' | 'mea' | 'remote';

interface Role {
  titles: string[];
  dept: string;
  req: string[];
  pref: string[];
  duties: string[];
  years: [number, number];
  degree?: string;
}

const ROLES: Role[] = [
  { titles: ['Data Analyst', 'Senior Data Analyst', 'Business Data Analyst'], dept: 'Analytics', req: ['SQL', 'Python', 'Tableau', 'Excel', 'Statistics'], pref: ['dbt', 'Looker', 'A/B Testing'], duties: ['Build dashboards that leadership uses every week', 'Turn messy data into clear answers for product and marketing', 'Own weekly KPI reporting and explain what changed'], years: [1, 5], degree: "Bachelor's degree in a quantitative field or equivalent experience" },
  { titles: ['Data Scientist', 'Senior Data Scientist', 'Applied Scientist'], dept: 'Data Science', req: ['Python', 'Machine Learning', 'SQL', 'Statistics', 'scikit-learn'], pref: ['PyTorch', 'Spark', 'MLOps'], duties: ['Design models that predict churn and lifetime value', 'Run experiments and share results with clear recommendations', 'Ship models to production with the platform team'], years: [2, 7], degree: "Master's degree in Statistics, Computer Science or a related field" },
  { titles: ['Machine Learning Engineer', 'ML Engineer II', 'Senior Machine Learning Engineer'], dept: 'AI Platform', req: ['Python', 'PyTorch', 'Docker', 'Kubernetes', 'MLOps'], pref: ['Large Language Models', 'Retrieval-Augmented Generation', 'AWS'], duties: ['Build training and serving pipelines for large models', 'Improve latency and cost of inference', 'Partner with researchers to productionize new ideas'], years: [3, 8], degree: "Bachelor's degree in Computer Science or equivalent" },
  { titles: ['AI Engineer', 'Generative AI Engineer', 'LLM Applications Engineer'], dept: 'AI', req: ['Python', 'Large Language Models', 'Retrieval-Augmented Generation', 'Prompt Engineering', 'REST APIs'], pref: ['LangChain', 'Vector Databases', 'AI Agents'], duties: ['Build AI agents that complete real customer tasks', 'Design evaluation sets and guardrails for model output', 'Integrate model APIs into the product safely'], years: [2, 6] },
  { titles: ['Data Engineer', 'Senior Data Engineer', 'Analytics Engineer'], dept: 'Data Platform', req: ['SQL', 'Python', 'Apache Airflow', 'Apache Spark', 'Data Warehousing'], pref: ['Snowflake', 'dbt', 'Apache Kafka'], duties: ['Build reliable pipelines from product and finance systems', 'Model data for self-serve analytics', 'Own data quality checks and alerting'], years: [2, 7], degree: "Bachelor's degree in Engineering or a related field" },
  { titles: ['Software Engineer', 'Senior Software Engineer', 'Software Engineer II'], dept: 'Engineering', req: ['Java', 'Spring Boot', 'Microservices', 'SQL', 'REST APIs'], pref: ['Kubernetes', 'Apache Kafka', 'Amazon Web Services'], duties: ['Design and build services that handle millions of requests', 'Write clean, tested code and review your peers', 'Improve reliability and on-call health'], years: [2, 8], degree: "Bachelor's degree in Computer Science or equivalent practical experience" },
  { titles: ['Frontend Engineer', 'Senior Frontend Developer', 'React Developer'], dept: 'Engineering', req: ['JavaScript', 'TypeScript', 'React', 'HTML', 'CSS'], pref: ['Next.js', 'Web Accessibility', 'Design Systems'], duties: ['Build fast, accessible interfaces used on phones and desktops', 'Work closely with design on a shared component library', 'Measure and improve page speed'], years: [2, 6] },
  { titles: ['Backend Engineer', 'Senior Backend Engineer (Go)', 'Platform Engineer'], dept: 'Engineering', req: ['Golang', 'PostgreSQL', 'Docker', 'gRPC', 'Distributed systems'], pref: ['Kubernetes', 'Redis', 'Observability'], duties: ['Own core APIs end to end', 'Scale the platform for 10x growth', 'Lead design reviews for new services'], years: [3, 8] },
  { titles: ['Full Stack Developer', 'Full Stack Engineer', 'Senior Full Stack Engineer'], dept: 'Product Engineering', req: ['JavaScript', 'Node.js', 'React', 'MongoDB', 'REST APIs'], pref: ['TypeScript', 'GraphQL', 'Amazon Web Services'], duties: ['Ship features across the stack every week', 'Talk with customers to understand problems', 'Keep the codebase healthy and well tested'], years: [1, 5] },
  { titles: ['Mobile Engineer (Android)', 'Android Developer', 'Senior Android Engineer'], dept: 'Mobile', req: ['Kotlin', 'Android', 'Jetpack Compose', 'REST APIs'], pref: ['Kotlin Multiplatform', 'CI/CD'], duties: ['Build the Android app used by millions of people', 'Improve app startup time and stability', 'Collaborate with iOS and backend engineers'], years: [2, 6] },
  { titles: ['iOS Engineer', 'Senior iOS Developer'], dept: 'Mobile', req: ['Swift', 'iOS', 'SwiftUI', 'UIKit'], pref: ['CI/CD', 'Mobile Testing'], duties: ['Own key flows in the iOS app', 'Raise the quality bar with tests and reviews'], years: [2, 7] },
  { titles: ['DevOps Engineer', 'Site Reliability Engineer', 'Senior SRE'], dept: 'Infrastructure', req: ['Kubernetes', 'Terraform', 'Amazon Web Services', 'CI/CD', 'Linux'], pref: ['Prometheus', 'Grafana', 'Python'], duties: ['Run production infrastructure with high uptime', 'Automate everything that can be automated', 'Lead incident reviews and fixes'], years: [3, 8] },
  { titles: ['QA Automation Engineer', 'SDET', 'Quality Engineer'], dept: 'Quality', req: ['Automation Testing', 'Selenium', 'Java', 'API Testing'], pref: ['Playwright', 'CI/CD', 'Performance Testing'], duties: ['Build test frameworks the whole team uses', 'Catch bugs before customers do'], years: [2, 6] },
  { titles: ['Security Engineer', 'Application Security Engineer'], dept: 'Security', req: ['Cybersecurity', 'OWASP', 'Penetration Testing', 'Cloud Security'], pref: ['SIEM', 'Python', 'ISO 27001'], duties: ['Find and fix weaknesses before attackers do', 'Teach engineers secure coding'], years: [3, 8] },
  { titles: ['Product Manager', 'Senior Product Manager', 'Associate Product Manager'], dept: 'Product', req: ['Product Management', 'Product Roadmap', 'User Stories', 'Stakeholder Management', 'Data Analysis'], pref: ['SQL', 'A/B Testing', 'Product Analytics'], duties: ['Own the roadmap for a core product area', 'Talk to customers every week', 'Define success metrics and track them'], years: [2, 8], degree: "Bachelor's degree; MBA is a plus" },
  { titles: ['Product Designer', 'Senior Product Designer', 'UX Designer'], dept: 'Design', req: ['Figma', 'UX Design', 'Prototyping', 'User Research', 'Design Systems'], pref: ['Usability Testing', 'Motion Design'], duties: ['Design end to end flows from research to launch', 'Run usability tests and learn fast', 'Grow our design system'], years: [2, 7] },
  { titles: ['Graphic Designer', 'Visual Designer', 'Brand Designer'], dept: 'Creative', req: ['Adobe Photoshop', 'Adobe Illustrator', 'Graphic Design', 'Typography'], pref: ['Adobe After Effects', 'Figma', 'Canva'], duties: ['Create campaign visuals across social, web and print', 'Keep the brand consistent everywhere'], years: [1, 5] },
  { titles: ['Digital Marketing Executive', 'Digital Marketing Specialist', 'Digital Marketing Manager'], dept: 'Marketing', req: ['Digital Marketing', 'Google Ads', 'Meta Ads', 'Google Analytics', 'Search Engine Optimization'], pref: ['Google Tag Manager', 'Looker Studio', 'Email Marketing'], duties: ['Plan and run paid campaigns across Google and Meta', 'Track performance and report ROAS every week', 'Improve landing pages with A/B tests'], years: [1, 6], degree: "Bachelor's degree in Marketing, Business or a related field" },
  { titles: ['Performance Marketing Manager', 'Paid Media Specialist', 'Growth Marketing Manager'], dept: 'Growth', req: ['Performance Marketing', 'Google Ads', 'Meta Ads', 'Marketing Analytics', 'Conversion Rate Optimization'], pref: ['SQL', 'Looker Studio', 'Programmatic Advertising'], duties: ['Own a monthly paid budget and hit CAC targets', 'Run creative and audience tests at pace', 'Build attribution reporting with the data team'], years: [3, 8] },
  { titles: ['SEO Specialist', 'SEO Manager', 'Content and SEO Lead'], dept: 'Marketing', req: ['Search Engine Optimization', 'Google Search Console', 'Content Marketing', 'Google Analytics'], pref: ['SEMrush', 'Ahrefs', 'WordPress'], duties: ['Grow organic traffic with a clear content plan', 'Fix technical SEO issues with engineering'], years: [2, 6] },
  { titles: ['Content Writer', 'Copywriter', 'Content Marketing Manager'], dept: 'Marketing', req: ['Content Writing', 'Copywriting', 'Content Marketing'], pref: ['Search Engine Optimization', 'Email Marketing', 'WordPress'], duties: ['Write clear, useful content for our customers', 'Edit and improve pieces from the team'], years: [1, 5] },
  { titles: ['Social Media Manager', 'Social Media Executive'], dept: 'Brand', req: ['Social Media Marketing', 'Content Creation', 'Canva'], pref: ['Influencer Marketing', 'Video Editing', 'Meta Ads'], duties: ['Run our social channels day to day', 'Plan a monthly content calendar'], years: [1, 4] },
  { titles: ['Product Marketing Manager', 'Senior Product Marketing Manager'], dept: 'Marketing', req: ['Product Marketing', 'Go-to-Market Strategy', 'Market Research', 'Competitive Analysis'], pref: ['Salesforce', 'HubSpot'], duties: ['Own positioning and launches for a product line', 'Equip sales with clear messaging'], years: [4, 9] },
  { titles: ['Account Executive', 'Senior Account Executive', 'Enterprise Account Executive'], dept: 'Sales', req: ['B2B Sales', 'SaaS Sales', 'Salesforce', 'Negotiation', 'Sales Pipeline'], pref: ['Account-Based Marketing', 'LinkedIn Ads'], duties: ['Own a territory and a quarterly quota', 'Run discovery, demos and negotiations', 'Forecast accurately every week'], years: [2, 7] },
  { titles: ['Business Development Executive', 'Business Development Manager', 'Sales Development Representative'], dept: 'Sales', req: ['Business Development', 'Lead Qualification', 'CRM', 'Communication'], pref: ['HubSpot', 'Sales Operations'], duties: ['Find and qualify new customers', 'Book meetings for account executives'], years: [0, 4] },
  { titles: ['Customer Success Manager', 'Senior Customer Success Manager'], dept: 'Customer Success', req: ['Customer Success', 'Account Management', 'CRM', 'Stakeholder Management'], pref: ['Zendesk', 'SQL'], duties: ['Help customers get value from day one', 'Own renewals and expansion for your accounts'], years: [2, 6] },
  { titles: ['Customer Support Specialist', 'Technical Support Engineer'], dept: 'Support', req: ['Customer Service', 'Ticketing Systems', 'Troubleshooting'], pref: ['Zendesk', 'SQL', 'Intercom'], duties: ['Resolve customer issues quickly and kindly', 'Write help articles from common questions'], years: [0, 3] },
  { titles: ['Financial Analyst', 'Senior Financial Analyst', 'FP&A Analyst'], dept: 'Finance', req: ['Financial Analysis', 'Financial Modeling', 'Excel', 'FP&A', 'Forecasting'], pref: ['SQL', 'Power BI', 'NetSuite'], duties: ['Build the monthly forecast and budget', 'Explain variances to leadership'], years: [2, 6], degree: "Bachelor's degree in Finance or Accounting; CA or CFA is a plus" },
  { titles: ['Accountant', 'Senior Accountant', 'Accounts Executive'], dept: 'Finance', req: ['Accounting', 'GST', 'Tally', 'Reconciliation', 'Excel'], pref: ['TDS', 'SAP FICO', 'Audit'], duties: ['Own month-end close and reconciliations', 'File GST and TDS returns on time'], years: [1, 5], degree: 'B.Com or M.Com; CA Inter preferred' },
  { titles: ['HR Executive', 'HR Business Partner', 'People Operations Manager'], dept: 'People', req: ['HR Operations', 'Employee Relations', 'HRIS', 'Labour Law'], pref: ['Performance Management', 'HR Analytics'], duties: ['Support managers on people questions', 'Run onboarding and policies'], years: [2, 7] },
  { titles: ['Talent Acquisition Specialist', 'Technical Recruiter', 'Senior Recruiter'], dept: 'Talent', req: ['Recruitment', 'Sourcing', 'Applicant Tracking Systems', 'Stakeholder Management'], pref: ['Technical Recruiting', 'Employer Branding'], duties: ['Hire great people across engineering and product', 'Give every candidate a respectful experience'], years: [2, 6] },
  { titles: ['Operations Manager', 'Supply Chain Analyst', 'Logistics Coordinator'], dept: 'Operations', req: ['Operations Management', 'Supply Chain Management', 'Excel', 'Process Improvement'], pref: ['SAP', 'Six Sigma', 'Inventory Management'], duties: ['Keep daily operations running smoothly', 'Find and remove bottlenecks'], years: [2, 7] },
  { titles: ['Project Manager', 'Technical Program Manager', 'Scrum Master'], dept: 'Delivery', req: ['Project Management', 'Agile', 'Scrum', 'Jira', 'Stakeholder Management'], pref: ['PMP', 'Risk Management'], duties: ['Deliver complex projects on time', 'Keep teams and stakeholders aligned'], years: [3, 8] },
  { titles: ['Business Analyst', 'Senior Business Analyst'], dept: 'Strategy', req: ['Business Analysis', 'Requirements Gathering', 'SQL', 'Excel', 'Stakeholder Management'], pref: ['Power BI', 'Jira'], duties: ['Turn business needs into clear requirements', 'Analyze processes and recommend changes'], years: [1, 5] },
  { titles: ['Data Analyst Intern', 'Software Engineering Intern', 'Marketing Intern'], dept: 'Early Careers', req: ['Python', 'SQL', 'Communication'], pref: ['Excel', 'Tableau'], duties: ['Work on a real project with a mentor', 'Present your results at the end of the internship'], years: [0, 0], degree: 'Currently pursuing a Bachelor\'s or Master\'s degree' },
  { titles: ['Leasing Consultant', 'Property Manager', 'Community Manager'], dept: 'Property Operations', req: ['Customer Service', 'Real Estate', 'CRM', 'Communication'], pref: ['Microsoft Office', 'Excel'], duties: ['Welcome residents and guide tours', 'Keep the community running smoothly'], years: [1, 4] },
];

const COMPANIES: { name: string; token: string; src: SourceId; home: Area; size: number }[] = [
  { name: 'Northwind Analytics', token: 'northwindanalytics', src: 'greenhouse', home: 'in', size: 34 },
  { name: 'Kestrel Pay', token: 'kestrelpay', src: 'lever', home: 'in', size: 28 },
  { name: 'Saffron Systems', token: 'saffronsystems', src: 'ashby', home: 'in', size: 26 },
  { name: 'Monsoon Media', token: 'monsoonmedia', src: 'smartrecruiters', home: 'in', size: 22 },
  { name: 'Tidewater Logistics', token: 'tidewaterlogistics', src: 'workday', home: 'in', size: 30 },
  { name: 'Brightline Robotics', token: 'brightlinerobotics', src: 'greenhouse', home: 'us', size: 30 },
  { name: 'Cobalt Cloud', token: 'cobaltcloud', src: 'ashby', home: 'us', size: 32 },
  { name: 'Harbor Finance', token: 'harborfinance', src: 'workday', home: 'us', size: 26 },
  { name: 'Juniper Learning', token: 'juniperlearning', src: 'lever', home: 'us', size: 20 },
  { name: 'Pinecrest Software', token: 'pinecrestsoftware', src: 'greenhouse', home: 'uk', size: 22 },
  { name: 'Quill and Co', token: 'quillandco', src: 'workable', home: 'uk', size: 14 },
  { name: 'Fernway Commerce', token: 'fernway', src: 'recruitee', home: 'eu', size: 18 },
  { name: 'Nimbus AI', token: 'nimbusai', src: 'ashby', home: 'remote', size: 24 },
  { name: 'Granite Security', token: 'granitesecurity', src: 'greenhouse', home: 'eu', size: 16 },
  { name: 'Atlas Mobility', token: 'atlasmobility', src: 'smartrecruiters', home: 'apac', size: 18 },
  { name: 'Kitebird Bank', token: 'kitebird', src: 'workday', home: 'mea', size: 16 },
  { name: 'Lotus Care', token: 'lotuscare', src: 'lever', home: 'ca', size: 14 },
  { name: 'Redwood Data', token: 'redwooddata', src: 'workable', home: 'remote', size: 16 },
  { name: 'Copper Leaf Energy', token: 'copperleaf', src: 'recruitee', home: 'eu', size: 12 },
  { name: 'Zephyr Travel', token: 'zephyrtravel', src: 'greenhouse', home: 'in', size: 18 },
  { name: 'Orbit Health', token: 'orbithealth', src: 'site', home: 'us', size: 10 },
  { name: 'Mosaic Studio', token: 'mosaicstudio', src: 'site', home: 'in', size: 8 },
  { name: 'Bluepeak Labs', token: 'bluepeaklabs', src: 'lever', home: 'remote', size: 18 },
  { name: 'Sunrise Foods', token: 'sunrisefoods', src: 'smartrecruiters', home: 'in', size: 16 },
];

const PLACES: Record<Area, string[]> = {
  in: ['Bengaluru, Karnataka, India', 'Hyderabad, Telangana, India', 'Pune, Maharashtra, India', 'Gurugram, Haryana, India', 'Mumbai, India', 'Chennai, India', 'Noida, India', 'Kolkata, India', 'Guwahati, Assam, India', 'Ahmedabad, India'],
  us: ['San Francisco, CA', 'New York, NY', 'Austin, TX', 'Seattle, WA', 'Boston, MA', 'Chicago, IL', 'Denver, CO'],
  uk: ['London, United Kingdom', 'Manchester, United Kingdom', 'Edinburgh, United Kingdom'],
  eu: ['Berlin, Germany', 'Amsterdam, Netherlands', 'Dublin, Ireland', 'Paris, France', 'Lisbon, Portugal', 'Barcelona, Spain', 'Warsaw, Poland'],
  ca: ['Toronto, ON, Canada', 'Vancouver, BC, Canada'],
  apac: ['Singapore', 'Sydney, Australia', 'Tokyo, Japan'],
  mea: ['Dubai, United Arab Emirates', 'Tel Aviv, Israel'],
  remote: ['Remote', 'Remote', 'Remote', 'Remote', 'Remote - India', 'Remote - US', 'Remote (EMEA)', 'Remote, Anywhere', 'Remote - APAC', 'Worldwide (excluding India)', 'Remote (APAC time zone)'],
};

// How real postings say where a bare "Remote" job hires, or do not say it at all.
const REMOTE_WORDS = [
  'You can work from anywhere in the world. We hire globally and pay through Deel.',
  'You must be authorized to work in the United States. Benefits include a 401(k) with matching.',
  'This role is open to candidates based in India and Southeast Asia.',
  '',
  'Candidates must be located in Canada or the US.',
  'We are fully remote, with team members across 30 countries.',
  'We hire globally, but we are not able to hire in India at this time.',
  'This role can be done from anywhere in the United States.',
];

const PAY: Record<Area, (lvl: number) => string> = {
  in: (l) => '₹' + (6 + l * 6) + ' - ' + (10 + l * 9) + ' LPA',
  us: (l) => '$' + (85 + l * 35) + ',000 - $' + (120 + l * 45) + ',000 per year',
  uk: (l) => '£' + (38 + l * 14) + 'k - £' + (52 + l * 18) + 'k',
  eu: (l) => '€' + (45 + l * 14) + '.000 - €' + (60 + l * 18) + '.000 per year',
  ca: (l) => 'CAD ' + (75 + l * 25) + ',000 - ' + (100 + l * 30) + ',000 per year',
  apac: (l) => 'SGD ' + (70 + l * 25) + ',000 - ' + (95 + l * 30) + ',000 per year',
  mea: (l) => 'AED ' + (18 + l * 8) + ',000 - ' + (26 + l * 10) + ',000 per month',
  remote: (l) => '$' + (70 + l * 30) + ',000 - $' + (100 + l * 40) + ',000 per year',
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface SampleJob {
  company: (typeof COMPANIES)[number];
  id: string;
  title: string;
  dept: string;
  location: string;
  posted: number;
  html: string;
  pay?: string;
  remote: boolean;
  type: string;
}

export function sampleJobs(now: number): SampleJob[] {
  const r = rng(20261127);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const out: SampleJob[] = [];
  for (const c of COMPANIES) {
    for (let i = 0; i < c.size; i++) {
      const role = ROLES[Math.floor(r() * ROLES.length)];
      const title = pick(role.titles);
      const lvl = /senior|lead|ii\b|manager/i.test(title) ? 2 : /intern|associate|executive|representative/i.test(title) ? 0 : 1;
      const area: Area = r() < 0.62 ? c.home : pick(['in', 'us', 'uk', 'eu', 'remote', 'apac'] as Area[]);
      const location = pick(PLACES[area]);
      const ageH = Math.floor(Math.pow(r(), 2.2) * 24 * 34);
      const years = role.years[0] + Math.floor(r() * (role.years[1] - role.years[0] + 1));
      const reqSkills = role.req.slice(0, 3 + Math.floor(r() * (role.req.length - 2)));
      const prefSkills = role.pref.filter(() => r() < 0.8);
      const pay = r() < 0.55 ? PAY[area](lvl) : undefined;
      const visa = area === 'us' || area === 'uk' || area === 'eu' ? (r() < 0.3 ? 'We offer visa sponsorship for this role.' : r() < 0.5 ? 'We are unable to sponsor work visas for this role.' : '') : '';
      const where = area === 'remote' && location === 'Remote' ? pick(REMOTE_WORDS) : '';
      const parts = [
        '<p><strong>About ' + c.name + '</strong></p><p>' + c.name + ' is a growing team building products people rely on every day. We value clear thinking, kindness and ownership.</p>',
        '<h3>What you will do</h3><ul>' + role.duties.map((d) => '<li>' + d + '</li>').join('') + '</ul>',
        '<h3>What you will need</h3><ul>' +
          (years > 0 ? '<li>' + years + '+ years of experience in a similar role</li>' : '<li>Curiosity and a willingness to learn quickly</li>') +
          reqSkills.map((s) => '<li>Hands-on experience with ' + s + '</li>').join('') +
          (role.degree ? '<li>' + role.degree + '</li>' : '') +
          '</ul>',
        prefSkills.length ? '<h3>Nice to have</h3><ul>' + prefSkills.map((s) => '<li>' + s + '</li>').join('') + '</ul>' : '',
        pay ? '<h3>Compensation</h3><p>The salary range for this role is ' + pay + ', plus benefits.</p>' : '',
        '<h3>Benefits</h3><ul><li>Health insurance for you and your family</li><li>Learning budget every year</li><li>Flexible hours</li></ul>',
        visa ? '<p>' + visa + '</p>' : '',
        where ? '<h3>Where you can work</h3><p>' + where + '</p>' : '',
        '<p>We are an equal opportunity employer and welcome people of every background.</p>',
      ];
      out.push({
        company: c,
        id: c.token + '-' + (1000 + i),
        title,
        dept: role.dept,
        location,
        posted: now - ageH * 3600 - Math.floor(r() * 3600),
        html: parts.join(''),
        pay,
        remote: area === 'remote',
        type: /intern/i.test(title) ? 'Internship' : r() < 0.08 ? 'Contract' : 'Full-time',
      });
    }
  }
  return out;
}

export function sampleBoards(): Board[] {
  const boards: Board[] = COMPANIES.map((c) => ({
    src: c.src,
    token: c.src === 'workday' ? c.token + '|wd5|External' : c.src === 'site' ? 'https://careers.' + c.token + '.example/jobs' : c.token,
    name: c.name,
  }));
  boards.push({ src: 'remotive', token: 'remotive', name: 'Remotive' }, { src: 'arbeitnow', token: 'arbeitnow', name: 'Arbeitnow' });
  for (const id of ['himalayas', 'remotejobs', 'workingnomads', 'jobicy', 'remoteok', 'fourdayweek'] as const) boards.push({ src: id, token: id, name: id });
  return boards;
}

const iso = (t: number) => new Date(t * 1000).toISOString();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A fetch() that answers like the real job feeds, from the pretend market. */
// Job boards publish a logo link per company; the sample ones point at a domain that never resolves.
const logoUrl = (name: string) => 'https://logos.example/' + name.toLowerCase().replace(/[^a-z0-9]+/g, '') + '.png';

export function sampleFetch(now: number): typeof fetch {
  const jobs = sampleJobs(now);
  const by = (token: string) => jobs.filter((j) => j.company.token === token);
  const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } });
  const html = (v: string) => new Response(v, { status: 200, headers: { 'content-type': 'text/html' } });
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const p = u.pathname.split('/').filter(Boolean);
    if (u.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /private', { status: 200 });
    // Company sites: a careers page, with an inbox for every other company.
    if (/^[a-z0-9-]+\.example$/.test(u.host) && u.pathname === '/careers') {
      const name = u.host.split('.')[0];
      return name.length % 2 ? html('<html><body><h1>Careers</h1><p>Send your CV to <a href="mailto:careers@' + u.host + '">careers@' + u.host + '</a>. Press: press@' + u.host + '</p></body></html>') : html('<html><body><h1>Careers</h1><p>See our open roles.</p></body></html>');
    }
    if (u.host === 'boards-api.greenhouse.io') {
      const list = by(p[2]);
      if (!list.length) return new Response('not found', { status: 404 });
      return json({ jobs: list.map((j) => ({ id: Number(j.id.split('-').pop()), title: j.title, updated_at: iso(j.posted), first_published: iso(j.posted), location: { name: j.location }, absolute_url: (p[2].length % 2 ? 'https://careers.' + p[2] + '.example/jobs/' : 'https://job-boards.greenhouse.io/' + p[2] + '/jobs/') + j.id, content: esc(j.html), departments: [{ name: j.dept }], metadata: [{ name: 'Employment Type', value: j.type }] })), meta: { total: list.length } });
    }
    if (u.host === 'api.lever.co') {
      return json(by(p[2]).map((j) => ({ id: j.id, text: j.title, categories: { location: j.location, commitment: j.type, team: j.dept, allLocations: [j.location] }, createdAt: j.posted * 1000, description: j.html, lists: [], additional: '', hostedUrl: 'https://jobs.lever.co/' + p[2] + '/' + j.id, applyUrl: 'https://jobs.lever.co/' + p[2] + '/' + j.id + '/apply', workplaceType: j.remote ? 'remote' : 'on-site' })));
    }
    if (u.host === 'api.ashbyhq.com') {
      return json({ jobs: by(p[2]).map((j) => ({ title: j.title, location: j.location, department: j.dept, isListed: true, isRemote: j.remote, descriptionHtml: j.html, publishedAt: iso(j.posted), employmentType: j.type.replace('-', ''), jobUrl: 'https://jobs.ashbyhq.com/' + p[2] + '/' + j.id, applyUrl: 'https://jobs.ashbyhq.com/' + p[2] + '/' + j.id + '/application' })) });
    }
    if (u.host === 'api.smartrecruiters.com') {
      const list = by(p[2]);
      if (p[4]) {
        const j = list.find((x) => x.id === p[4]);
        return json({ jobAd: { sections: { jobDescription: { title: 'Job Description', text: j?.html || '' } } }, postingUrl: 'https://jobs.smartrecruiters.com/' + p[2] + '/' + p[4] });
      }
      const off = Number(u.searchParams.get('offset') || 0);
      const cc = u.searchParams.get('country');
      const pool = cc ? list.filter((j) => cc === 'in' && /India/.test(j.location)) : list;
      return json({ totalFound: pool.length, offset: off, limit: 100, content: pool.slice(off, off + 100).map((j) => ({ id: j.id, name: j.title, releasedDate: iso(j.posted), location: { city: j.location.split(',')[0], country: /India/.test(j.location) ? 'in' : '', remote: j.remote }, department: { label: j.dept }, typeOfEmployment: { label: j.type }, company: { name: j.company.name } })) });
    }
    if (u.host === 'apply.workable.com') {
      return json({ name: by(p[4])[0]?.company.name, jobs: by(p[4]).map((j) => ({ title: j.title, shortcode: j.id, employment_type: j.type, telecommuting: j.remote, department: j.dept, url: 'https://apply.workable.com/' + p[4] + '/j/' + j.id + '/', published_on: iso(j.posted), city: j.location.split(',')[0], country: j.location.split(',').slice(-1)[0].trim(), description: j.html })) });
    }
    if (u.host.endsWith('.recruitee.com')) {
      const tok = u.host.split('.')[0];
      return json({ offers: by(tok).map((j) => ({ id: j.id, slug: j.id, title: j.title, description: j.html, location: j.location, remote: j.remote, careers_url: 'https://' + tok + '.recruitee.com/o/' + j.id, published_at: iso(j.posted), department: j.dept, employment_type_code: j.type })) });
    }
    if (u.host.endsWith('.myworkdayjobs.com')) {
      const tenant = u.host.split('.')[0];
      const list = by(tenant);
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        const inIndia = (j: SampleJob) => /India/.test(j.location);
        const wantIndia = Array.isArray(body.appliedFacets?.locationCountry) && body.appliedFacets.locationCountry.includes('c4f78be1a8f14da0ab49ce1162348a5e');
        const pool = wantIndia ? list.filter(inIndia) : list;
        const page = pool.slice(body.offset, body.offset + 20);
        const facets = [
          { facetParameter: 'jobFamilyGroup', descriptor: 'Job Category', values: [{ descriptor: 'Engineering', id: 'f1', count: 3 }] },
          { facetParameter: 'locationMainGroup', descriptor: 'Locations', values: [
            { facetParameter: 'locationCountry', descriptor: 'Country', values: [{ descriptor: 'India', id: 'c4f78be1a8f14da0ab49ce1162348a5e', count: list.filter(inIndia).length }, { descriptor: 'United States of America', id: 'bc33aa3152ec42d4995f4791a106ed09', count: 5 }] },
            { facetParameter: 'locations', descriptor: 'Location', values: [{ descriptor: 'Bengaluru, India', id: 'l1', count: 2 }] },
          ] },
        ];
        return json({ total: pool.length, facets: body.offset === 0 ? facets : undefined, jobPostings: page.map((j) => ({ title: j.title, externalPath: '/job/' + encodeURIComponent(j.location.split(',')[0]) + '/' + j.title.replace(/\W+/g, '-') + '_' + j.id, locationsText: j.location, postedOn: now - j.posted < 86400 ? 'Posted Today' : 'Posted ' + Math.floor((now - j.posted) / 86400) + ' Days Ago' })) });
      }
      const id = u.pathname.split('_').pop();
      const j = list.find((x) => x.id === id);
      return json({ jobPostingInfo: { title: j?.title, jobDescription: j?.html, location: j?.location, startDate: j ? iso(j.posted).slice(0, 10) : undefined, timeType: j?.type, externalUrl: j ? 'https://' + u.host + '/External/job/' + j.id : undefined }, hiringOrganization: { name: j?.company.name } });
    }
    if (u.host.startsWith('careers.') && u.host.endsWith('.example')) {
      const tok = u.host.split('.')[1];
      const list = by(tok);
      if (p.length <= 1) return html('<html><body><h1>Careers</h1>' + list.map((j) => '<a href="/jobs/' + j.id + '">' + j.title + '</a>').join('') + '</body></html>');
      const j = list.find((x) => x.id === p[1]);
      if (!j) return new Response('not found', { status: 404 });
      const ld = { '@context': 'https://schema.org', '@type': 'JobPosting', title: j.title, description: j.html, datePosted: iso(j.posted), employmentType: j.type.toUpperCase(), hiringOrganization: { '@type': 'Organization', name: j.company.name }, jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: j.location.split(',')[0], addressCountry: j.location.split(',').slice(-1)[0].trim() } }, identifier: { '@type': 'PropertyValue', value: j.id }, url: 'https://' + u.host + '/jobs/' + j.id };
      return html('<html><head><script type="application/ld+json">' + JSON.stringify(ld) + '</script></head><body>' + j.title + '</body></html>');
    }
    if (u.host === 'remotive.com') {
      const roles = sampleJobs(now - 7200).filter((_, i) => i % 9 === 0).slice(0, 40);
      return json({ 'job-count': roles.length, jobs: roles.map((j, i) => ({ id: 900000 + i, url: 'https://remotive.com/remote-jobs/sample-' + i, title: j.title, company_name: j.company.name + ' Remote', company_logo: logoUrl(j.company.name), category: j.dept, job_type: 'full_time', publication_date: iso(j.posted - 86400), candidate_required_location: i % 3 ? 'Worldwide' : 'India', salary: j.pay || '', description: j.html })) });
    }
    if (u.host === 'www.arbeitnow.com') {
      const page = Number(u.searchParams.get('page') || 1);
      const roles = sampleJobs(now - 3600).filter((_, i) => i % 11 === 0).slice((page - 1) * 20, page * 20);
      return json({ data: roles.map((j, i) => ({ slug: 'sample-' + page + '-' + i, company_name: j.company.name + ' GmbH', title: j.title, description: j.html, remote: i % 4 === 0, url: 'https://www.arbeitnow.com/jobs/sample-' + page + '-' + i, tags: [], job_types: ['full time'], location: 'Berlin', created_at: j.posted })), links: { next: page < 2 ? 'next' : null } });
    }
    const feed = (salt: number, step: number) => sampleJobs(now - salt).filter((_, i) => i % step === 0).slice(0, 30);
    const WHERE = ['Anywhere', 'India', 'United States', 'Europe, LATAM, APAC, the U.S., Canada', 'USA only', 'Time zone: CET (+/- 3 hours)'];
    if (u.host === 'himalayas.app') {
      const page = Number(u.searchParams.get('page') || 1);
      const roles = page > 1 ? [] : feed(5400, 13);
      return json({ jobs: roles.map((j, i) => ({ title: j.title, excerpt: 'Remote role', companyName: j.company.name + ' Labs', companyLogo: logoUrl(j.company.name + ' Labs'), employmentType: 'Full Time', minSalary: null, maxSalary: null, currency: 'USD', seniority: ['Mid-level'], locationRestrictions: i % 3 === 0 ? [] : i % 3 === 1 ? ['India'] : ['United States'], timezoneRestrictions: i % 4 === 0 ? [-5, -4] : [], parentCategories: [j.dept], description: j.html, pubDate: j.posted - 3600, applicationLink: 'https://himalayas.app/companies/x/jobs/h' + i + '?utm_source=api', guid: 'https://himalayas.app/companies/x/jobs/h' + i })) });
    }
    if (u.host === 'remotejobs.org') {
      const off = Number(u.searchParams.get('offset') || 0);
      const roles = off > 0 ? [] : feed(6000, 17);
      return json({ data: roles.map((j, i) => ({ id: 'r' + i, title: j.title, url: 'https://remotejobs.org/jobs/r' + i, apply_url: 'https://remotejobs.org/jobs/r' + i + '/apply', company: { name: j.company.name + ' Remote', logo: logoUrl(j.company.name) }, category: { name: j.dept }, location: i % 2 ? 'Remote' : 'Remote - India', location_normalization: { status: i % 2 ? 'unknown' : 'known', scope: i % 2 ? '' : 'countries', allowed_countries: i % 2 ? [] : ['IN'], excluded_countries: [], regions: [], work_arrangement: 'remote' }, description: j.html, posted_at: iso(j.posted), type: 'Full-time' })), pagination: { total: roles.length, limit: 50, offset: off, has_more: false } });
    }
    if (u.host === 'www.workingnomads.com') {
      return json(feed(6600, 19).map((j, i) => ({ url: 'https://www.workingnomads.com/job/go/' + (300 + i) + '/', title: j.title, description: j.html, company_name: j.company.name + ' Global', category_name: j.dept, tags: '', location: WHERE[i % WHERE.length], pub_date: iso(j.posted) })));
    }
    if (u.host === 'jobicy.com') {
      return json({ jobCount: 10, jobs: feed(7200, 23).map((j, i) => ({ id: 7000 + i, url: 'https://jobicy.com/jobs/' + (7000 + i), jobSlug: String(7000 + i), jobTitle: j.title, companyName: j.company.name + ' Co', companyLogo: logoUrl(j.company.name + ' Co'), jobIndustry: [j.dept], jobType: ['full-time'], jobGeo: i % 2 ? 'Anywhere' : 'USA', jobLevel: 'Any', jobDescription: j.html, pubDate: iso(j.posted) })), nextCursor: null, hasMore: false });
    }
    if (u.host === 'remoteok.com') {
      return json([{ legal: 'Sample legal notice' }, ...feed(7800, 29).map((j, i) => ({ id: 8000 + i, slug: 's' + i, epoch: j.posted, date: iso(j.posted), company: j.company.name + ' OK', company_logo: i % 2 ? logoUrl(j.company.name) : '', position: j.title, tags: [], description: j.html, location: i % 2 ? 'Worldwide' : 'United States', apply_url: 'https://remoteok.com/l/' + (8000 + i), salary_min: 0, salary_max: 0, url: 'https://remoteok.com/remote-jobs/' + (8000 + i) }))]);
    }
    if (u.host === '4dayweek.io') {
      const page = Number(u.searchParams.get('page') || 1);
      const roles = page > 1 ? [] : feed(8400, 31);
      return json({ data: roles.map((j, i) => ({ id: 'f' + i, slug: 'f' + i, title: j.title, description: 'A four day week role. ' + j.title, url: 'https://4dayweek.io/job/f' + i, category: j.dept, level: 'mid', contract_type: 'full-time', work_arrangement: i % 2 ? 'remote' : 'hybrid', locations: i % 2 ? [{ country: 'India', continent: 'Asia', work_arrangement: 'remote', is_primary: true }] : [{ country: 'United Kingdom', continent: 'Europe', work_arrangement: 'hybrid', is_primary: true }], timezones: [], posted_at: iso(j.posted), company: { name: j.company.name + ' 4DW' } })), page, limit: 100, total: roles.length, has_more: false });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}
