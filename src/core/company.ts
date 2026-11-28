// Company websites read from job links, for logos. A wrong logo is worse than none, so a site counts only when
// it is the company's own: never a job board or an applicant tracking system, and named like the company.

// Hosts that carry other companies' jobs: applicant tracking systems, job boards, link shorteners and page builders.
const NOT_COMPANY = new RegExp('(?:^|\\.)(?:' + [
  'greenhouse\\.io', 'lever\\.co', 'ashbyhq\\.com', 'smartrecruiters\\.com', 'workable\\.com', 'recruitee\\.com', 'myworkdayjobs\\.com',
  'myworkdaysite\\.com', 'workday\\.com', 'bamboohr\\.com', 'jobvite\\.com', 'icims\\.com', 'taleo\\.net', 'successfactors\\.(?:com|eu)',
  'oraclecloud\\.com', 'linkedin\\.com', 'indeed\\.\\w+', 'naukri\\.com', 'glassdoor\\.\\w+', 'himalayas\\.app', 'remoteok\\.com',
  'remoteok\\.io', 'remotive\\.com', 'remotive\\.io', 'jobicy\\.com', 'workingnomads\\.com', 'remotejobs\\.org', '4dayweek\\.io',
  'arbeitnow\\.com', 'weworkremotely\\.com', 'wellfound\\.com', 'angel\\.co', 'breezy\\.hr', 'teamtailor\\.com', 'personio\\.(?:de|com)',
  'freshteam\\.com', 'zohorecruit\\.\\w+', 'keka\\.com', 'darwinbox\\.(?:in|com)', 'hirist\\.\\w+', 'instahyre\\.com', 'cutshort\\.io',
  'google\\.com', 'forms\\.gle', 'typeform\\.com', 'notion\\.site', 'notion\\.so', 'rippling\\.com', 'rippling-ats\\.com',
  'pinpointhq\\.com', 'jazzhr\\.com', 'applytojob\\.com', 'recruiterbox\\.com', 'trakstar\\.com', 'bit\\.ly', 'tinyurl\\.com', 't\\.co',
  'eightfold\\.ai', 'phenompeople\\.com', 'avature\\.net', 'brassring\\.com', 'ultipro\\.com', 'adp\\.com', 'paylocity\\.com',
  'paycom\\.com', 'dayforcehcm\\.com', 'csod\\.com', 'join\\.com', 'homerun\\.co', 'manatal\\.com', 'recruitcrm\\.io',
  'applicantstack\\.com', 'github\\.com', 'github\\.io', 'gitlab\\.com', 'medium\\.com', 'careers-page\\.com', 'withgoogle\\.com',
  'jobs\\.net', 'simplyhired\\.\\w+', 'monster\\.\\w+', 'foundit\\.in', 'shine\\.com', 'apna\\.co', 'internshala\\.com',
  'recruitee\\.io', 'hire\\.lever\\.co', 'jobscore\\.com', 'ycombinator\\.com', 'workatastartup\\.com', 'otta\\.com', 'welcometothejungle\\.com',
].join('|') + ')$', 'i');

/** "careers.acme.co.in" -> "acme.co.in", "www.acme.com" -> "acme.com". */
export function registrable(host: string): string {
  const parts = host.toLowerCase().replace(/^www\d?\./, '').replace(/\.$/, '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const sl = parts[parts.length - 2];
  const tld = parts[parts.length - 1];
  if (tld.length === 2 && /^(?:co|com|net|org|gov|ac|edu|ltd|plc|nic|res|gen|firm|ind)$/.test(sl)) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}

const NAME_STOP = new Set(['the', 'and', 'of', 'inc', 'ltd', 'llc', 'llp', 'plc', 'pvt', 'private', 'limited', 'co', 'corp', 'corporation', 'company', 'group', 'gmbh', 'sa', 'ag', 'bv']);
// Words companies put before their name in a careers site: joinacme.com, lifeatacme.com, getacme.com.
const SITE_PREFIX = ['join', 'get', 'go', 'try', 'use', 'hello', 'meet', 'team', 'weare', 'we', 'lifeat', 'life', 'careersat', 'careers', 'jobsat', 'jobs', 'workat', 'workwith', 'work', 'the', 'my', 'hey', 'its', 'with'];

/** Whether a site's name belongs to the company: acme.com for "Acme Labs", tcs.com for "Tata Consultancy Services". */
export function namedLike(domain: string, company: string): boolean {
  const label = domain.split('.')[0].replace(/[^a-z0-9]/g, '');
  const words = company.toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !NAME_STOP.has(w));
  if (!label || !words.length) return false;
  const joined = words.join('');
  if (label.length >= 3 && (joined.startsWith(label) || label.startsWith(joined))) return true;
  const first = words[0];
  // The site starts with the company's first word, on its own or after a careers-site word: never just contains it.
  if (first.length >= 4 && (label.startsWith(first) || SITE_PREFIX.some((p) => label.startsWith(p + first)))) return true;
  if (label.length >= 4 && first.startsWith(label.slice(0, 4)) && joined.includes(label.slice(0, Math.min(label.length, 6)))) return true;
  const initials = words.map((w) => w[0]).join('');
  return initials.length >= 2 && label === initials;
}

/** The company's own site from its job links, or '' when none of them is clearly its own. */
export function companyDomain(urls: (string | undefined)[], company: string): string {
  const votes = new Map<string, number>();
  for (const u of urls) {
    if (!u) continue;
    let host = '';
    try {
      host = new URL(u).hostname;
    } catch {
      continue;
    }
    if (!host || /^\d+\.\d+\.\d+\.\d+$/.test(host) || NOT_COMPANY.test(host)) continue;
    const d = registrable(host);
    if (!d.includes('.') || NOT_COMPANY.test(d)) continue;
    votes.set(d, (votes.get(d) || 0) + 1);
  }
  let best = '';
  let n = 0;
  for (const [d, v] of votes) {
    if (v > n && namedLike(d, company)) {
      best = d;
      n = v;
    }
  }
  return best;
}

/** A logo link from a job feed, kept only when it is a plain https image link. */
export function cleanLogo(u: unknown): string | undefined {
  if (typeof u !== 'string') return undefined;
  const s = u.trim();
  if (!/^https:\/\/[^\s"'<>]+$/i.test(s) || s.length > 400) return undefined;
  return s;
}
