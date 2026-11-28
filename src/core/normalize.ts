// Turns a raw posting from any source into one clean Job.
import { cleanLogo } from './company.ts';
import { htmlToText, tidy, clip, normKey } from './text.ts';
import { parseLocation } from './location.ts';
import { titleInfo, salaryFromRaw, salaryFromText, jobType, seniorityFromYears } from './extract.ts';
import { parseJd } from './jd.ts';
import { kb } from './kb.ts';
import { shortId, hash53 } from './hash.ts';
import { readReach, reachAreas, type Reach } from './reach.ts';
import type { Area, Family, Job, Place, RawJob, Seniority } from './types.ts';
import { FLAG } from './types.ts';

/** Bump when normalizing changes in a way old stored jobs should pick up.
 *  3: refusals and exclusions in remote jobs, "Worldwide" read as remote, time-zone phrases are not places. */
export const NORM_VERSION = 3;

// Location wording whose reading changed in version 3: re-read these from the saved location text.
const LOC_REREAD = /\b(?:worldwide|world-wide|except|excluding|excl\.?|other than|apart from|but not|not including|time ?zones?|timezones?|hours)\b|^[^A-Za-z]*(?:global|international)[^A-Za-z]*$/i;

/** Areas for a remote job: its places plus where it hires. Anywhere and not-stated go to the remote shard. */
export function remoteAreas(places: Place[], reach: Reach): Area[] {
  const out = new Set<Area>();
  for (const p of places) if (p.area) out.add(p.area);
  for (const a of reachAreas(reach.allow)) out.add(a);
  if (out.size > 1) out.delete('xx');
  return Array.from(out);
}

/** Works out where a remote job hires, from what a stored job keeps. Used for jobs saved by an older version. */
export function refreshReach(j: Job): Job {
  if (LOC_REREAD.test(j.locText || '')) {
    // "Worldwide (excluding India)" was once read as a job in India. Read it again; a remote job stays remote.
    const loc = parseLocation(j.locText, { remote: j.mode === 'remote' ? true : undefined });
    const mode = loc.mode || (loc.places.some((p) => p.city) ? 'onsite' : '') || j.mode;
    j.mode = mode;
    j.places = loc.places.slice(0, 12);
    j.scope = loc.scope;
    j.areas = loc.areas;
  }
  if (j.mode !== 'remote') {
    j.reach = undefined;
    j.nv = NORM_VERSION;
    return j;
  }
  const reach = readReach({
    remote: true,
    locText: j.locText,
    placeCountries: Array.from(new Set(j.places.map((p) => p.country).filter((c): c is string => !!c))),
    desc: [j.reqText || '', j.desc || ''].join('\n'),
    title: j.title,
    salaryCur: j.salary?.cur,
  });
  j.reach = reach;
  j.areas = remoteAreas(j.places, reach);
  j.nv = NORM_VERSION;
  return j;
}

const CAT_FAMILY: Record<string, Family> = {
  lang: 'eng', web: 'eng', backend: 'eng', mobile: 'eng', cloud: 'eng', devops: 'eng', security: 'eng', qa: 'eng',
  data: 'data', db: 'data', bi: 'data', ml: 'data', design: 'design', product: 'product', pm: 'pm',
  marketing: 'marketing', sales: 'sales', cs: 'cs', finance: 'finance', hr: 'hr', ops: 'ops', health: 'health',
  legal: 'legal', edu: 'edu', eng: 'hw',
};

const COMPANY_SUFFIX = /\b(inc|incorporated|llc|ltd|limited|pvt|private|plc|gmbh|ag|sa|bv|corp|corporation|co|company|technologies|technology|tech|labs|group|holdings|software|solutions|systems|services|global|international|india|usa)\b/g;

export function companyKey(name: string): string {
  return normKey(name).replace(COMPANY_SUFFIX, ' ').replace(/\s+/g, ' ').trim() || normKey(name);
}

export function fingerprint(company: string, title: string, where: string): string {
  const t = normKey(title).replace(/\b(remote|hybrid|onsite|on site|wfh|new|urgent|immediate|hiring)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return hash53(companyKey(company) + '|' + t + '|' + where).toString(36);
}

export const DESC_MAX = 2400;

export function normalizeJob(r: RawJob, now: number): Job {
  const desc = r.descText ? tidy(r.descText) : htmlToText(r.descHtml);
  const title = tidy(r.title).replace(/\s+/g, ' ').slice(0, 160);
  const company = tidy(r.company).slice(0, 120) || r.board;
  const locInput = r.locations && r.locations.length ? r.locations : r.location;
  let loc = parseLocation(locInput, { country: r.country, remote: r.remote, workplace: r.workplace });
  if (!loc.mode && desc) {
    const head = desc.slice(0, 700);
    if (/\b(fully remote|100% remote|remote[- ]first|this (role|position) is remote|work from anywhere|remote position|remote role)\b/i.test(head)) {
      loc = parseLocation(locInput, { country: r.country, remote: true, workplace: r.workplace });
    } else if (/\bhybrid\b/i.test(head)) loc = { ...loc, mode: 'hybrid' };
  }
  const ti = titleInfo(title);
  const jd = desc ? parseJd(desc, title) : null;
  const skills = jd ? jd.all : [];
  const req = jd ? jd.req : [];
  const pref = jd ? jd.pref : [];
  const salary = salaryFromRaw(r.salary) || (desc ? salaryFromText(desc) : undefined);
  const years = jd?.years;
  let family: Family = ti.family;
  if (family === 'other' && r.dept) family = titleInfo(r.dept).family;
  if (family === 'other' && skills.length) {
    const votes = new Map<Family, number>();
    for (const id of skills) {
      const f = CAT_FAMILY[kb().skills[id]?.cat || ''];
      if (f) votes.set(f, (votes.get(f) || 0) + 1);
    }
    const best = Array.from(votes.entries()).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] >= 2) family = best[0];
  }
  const hintLevel = levelFromHint(r.levelHint);
  const type = jobType(r.employmentType, title, desc);
  let seniority: Seniority = ti.seniority || hintLevel || seniorityFromYears(years) || 'mid';
  if (type === 'internship') seniority = 'intern';
  const where = loc.places[0] ? (loc.places[0].country || '') + ':' + (loc.places[0].city || '') : loc.scope || '';
  const mode = loc.mode || (loc.places.some((p) => p.city) ? 'onsite' : '');
  const locJoined = Array.isArray(locInput) ? locInput.join(' | ') : locInput || '';
  let reach: Reach | undefined;
  let areas = loc.areas;
  if (mode === 'remote') {
    reach = readReach({
      remote: true,
      locText: locJoined,
      placeCountries: Array.from(new Set(loc.places.map((p) => p.country).filter((c): c is string => !!c))),
      desc,
      title,
      salaryCur: salary?.cur,
      hintCountry: !loc.places.length && r.country && r.country.length === 2 ? r.country.toUpperCase() : undefined,
    });
    areas = remoteAreas(loc.places, reach);
  }
  const posted = r.posted && r.posted > 946684800 && r.posted <= now + 86400 ? Math.floor(r.posted) : now;
  let flags = 0;
  if (desc) flags |= FLAG.DETAIL;
  else flags |= FLAG.NO_DESC;
  if (now - posted > 30 * 86400) flags |= FLAG.OLD;
  const job: Job = {
    id: shortId(r.src + '|' + r.board + '|' + r.sid),
    src: r.src,
    board: r.board,
    sid: String(r.sid),
    company,
    title,
    url: r.url,
    applyUrl: r.applyUrl && r.applyUrl !== r.url ? r.applyUrl : undefined,
    locText: locJoined.slice(0, 200),
    places: loc.places.slice(0, 12),
    mode,
    scope: loc.scope,
    reach,
    areas,
    posted,
    firstSeen: now,
    updated: r.updated,
    salary,
    type,
    seniority,
    family,
    dept: r.dept ? tidy(r.dept).slice(0, 80) : undefined,
    skills,
    req,
    pref,
    years,
    degree: jd?.degree,
    visa: jd?.visa,
    reqText: jd?.reqText ? clip(jd.reqText, 1200) : undefined,
    desc: desc ? clip(desc, DESC_MAX) : undefined,
    fp: fingerprint(company, title, where),
    flags,
    nv: NORM_VERSION,
  };
  const logo = cleanLogo(r.logo);
  if (logo) job.logo = logo;
  return job;
}

function levelFromHint(h: string | undefined): Seniority | undefined {
  if (!h) return undefined;
  const v = h.toLowerCase();
  if (/intern|student/.test(v)) return 'intern';
  if (/entry|junior|graduate|associate/.test(v)) return 'entry';
  if (/mid/.test(v)) return 'mid';
  if (/senior|experienced/.test(v)) return 'senior';
  if (/lead|principal|staff/.test(v)) return 'lead';
  if (/manager/.test(v)) return 'manager';
  if (/director|head/.test(v)) return 'director';
  if (/executive|vp|chief/.test(v)) return 'exec';
  return undefined;
}

const SRC_RANK: Record<string, number> = {
  greenhouse: 1, lever: 1, ashby: 1, smartrecruiters: 1, workable: 1, recruitee: 1, workday: 1, site: 2, remotive: 3, arbeitnow: 3,
  himalayas: 3, remotejobs: 3, workingnomads: 3, jobicy: 3, remoteok: 3, fourdayweek: 3,
};

/** Groups the same job posted on several sites. Keeps the best copy and records the others in "also". */
export function mergeDuplicates(jobs: Job[]): Job[] {
  const groups = new Map<string, Job[]>();
  for (const j of jobs) {
    const g = groups.get(j.fp);
    if (g) g.push(j);
    else groups.set(j.fp, [j]);
  }
  const out: Job[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) {
      out.push(g[0]);
      continue;
    }
    g.sort((a, b) => (SRC_RANK[a.src] || 9) - (SRC_RANK[b.src] || 9) || b.skills.length - a.skills.length || a.posted - b.posted);
    const keep = g[0];
    const sameBoard = g.filter((x) => x.src === keep.src && x.board === keep.board);
    // The same company listing one role many times (one per city) is one job with several places.
    for (const x of g.slice(1)) {
      if (x.src === keep.src && x.board === keep.board && sameBoard.length > 1) {
        for (const p of x.places) if (!keep.places.some((q) => q.city === p.city && q.country === p.country)) keep.places.push(p);
        for (const a of x.areas) if (!keep.areas.includes(a)) keep.areas.push(a);
      }
    }
    keep.also = g.slice(1).map((x) => x.id);
    keep.firstSeen = Math.min(...g.map((x) => x.firstSeen));
    out.push(keep);
  }
  return out;
}
