// Free job boards with public feeds. Each one asks for a link back and credit, which the app shows.
import type { RawJob } from '../core/types.ts';
import type { Adapter, Board, ListContext, ListResult } from './types.ts';

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

export const remotive: Adapter = {
  id: 'remotive',
  label: 'Remotive',
  pageUrl: () => 'https://remotive.com/remote-jobs',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const data: any = await ctx.http.json('https://remotive.com/api/remote-jobs?limit=300');
    const list: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
    const jobs = list.map((j): RawJob => ({
      src: 'remotive',
      board: b.token,
      sid: str(j.id),
      company: str(j.company_name),
      title: str(j.title),
      url: str(j.url),
      location: str(j.candidate_required_location) || 'Worldwide',
      remote: true,
      posted: Date.parse(str(j.publication_date)) ? Math.floor(Date.parse(str(j.publication_date)) / 1000) : undefined,
      descHtml: str(j.description),
      dept: str(j.category) || undefined,
      employmentType: str(j.job_type).replace(/_/g, '-') || undefined,
      salary: j.salary ? { text: str(j.salary) } : undefined,
      logo: str(j.company_logo) || str(j.company_logo_url) || undefined,
    }));
    return { jobs, complete: false };
  },
};

export const arbeitnow: Adapter = {
  id: 'arbeitnow',
  label: 'Arbeitnow',
  pageUrl: () => 'https://www.arbeitnow.com/',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const jobs: RawJob[] = [];
    for (let page = 1; page <= Math.max(1, ctx.maxPages); page++) {
      const data: any = await ctx.http.json('https://www.arbeitnow.com/api/job-board-api?page=' + page);
      const list: any[] = Array.isArray(data?.data) ? data.data : [];
      for (const j of list) {
        jobs.push({
          src: 'arbeitnow',
          board: b.token,
          sid: str(j.slug),
          company: str(j.company_name),
          title: str(j.title),
          url: str(j.url),
          location: str(j.location),
          remote: j.remote === true ? true : null,
          posted: typeof j.created_at === 'number' ? j.created_at : undefined,
          descHtml: str(j.description),
          employmentType: Array.isArray(j.job_types) ? j.job_types.join(', ') : undefined,
        });
      }
      if (!list.length || !data?.links?.next) break;
    }
    return { jobs, complete: false };
  },
};

// ---------- Remote job boards that say where each job hires ----------
// Each asks for a visible link back and credit. The app shows "Listing from X" with a link on every job.

const isoTime = (v: unknown): number | undefined => {
  if (typeof v === 'number') return v > 1e12 ? Math.floor(v / 1000) : Math.floor(v);
  const t = Date.parse(str(v));
  return Number.isFinite(t) ? Math.floor(t / 1000) : undefined;
};

const utc = (o: number) => 'UTC' + (o >= 0 ? '+' : '-') + Math.abs(o);

export const himalayas: Adapter = {
  id: 'himalayas',
  label: 'Himalayas',
  pageUrl: () => 'https://himalayas.app/jobs',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const jobs: RawJob[] = [];
    const country = (ctx.focus && ctx.focus[0]) || '';
    for (let page = 1; page <= Math.max(1, ctx.maxPages); page++) {
      const url = 'https://himalayas.app/jobs/api/search?sort=recent&page=' + page + (country ? '&country=' + encodeURIComponent(country) : '');
      const data: any = await ctx.http.json(url);
      const list: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
      for (const j of list) {
        const where: string[] = Array.isArray(j.locationRestrictions) ? j.locationRestrictions.map(str).filter(Boolean) : [];
        const tz: number[] = Array.isArray(j.timezoneRestrictions) ? j.timezoneRestrictions.filter((x: unknown) => typeof x === 'number') : [];
        const tzText = tz.length ? ' (' + utc(Math.min(...tz)) + ' to ' + utc(Math.max(...tz)) + ')' : '';
        const sal = j.minSalary || j.maxSalary ? { min: Number(j.minSalary) || undefined, max: Number(j.maxSalary) || undefined, currency: str(j.currency) || 'USD', period: str(j.salaryPeriod) || 'year' } : undefined;
        jobs.push({
          src: 'himalayas',
          board: b.token,
          sid: str(j.guid || j.applicationLink || j.title),
          company: str(j.companyName),
          title: str(j.title),
          url: str(j.guid) || str(j.applicationLink),
          applyUrl: str(j.applicationLink) || undefined,
          location: (where.length ? where.join(', ') : 'Anywhere') + tzText,
          remote: true,
          posted: isoTime(j.pubDate),
          descHtml: str(j.description) || str(j.excerpt),
          dept: Array.isArray(j.parentCategories) ? str(j.parentCategories[0]) || undefined : undefined,
          employmentType: str(j.employmentType) || undefined,
          levelHint: Array.isArray(j.seniority) ? str(j.seniority[0]) || undefined : undefined,
          salary: sal,
          logo: str(j.companyLogo) || undefined,
        });
      }
      if (list.length < 20) break;
    }
    return { jobs, complete: false };
  },
};

export const remotejobs: Adapter = {
  id: 'remotejobs',
  label: 'RemoteJobs.org',
  pageUrl: () => 'https://remotejobs.org/',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const jobs: RawJob[] = [];
    for (let page = 0; page < Math.max(1, ctx.maxPages); page++) {
      const data: any = await ctx.http.json('https://remotejobs.org/api/v1/jobs?limit=50&offset=' + page * 50);
      const list: any[] = Array.isArray(data?.data) ? data.data : [];
      for (const j of list) {
        const n = j.location_normalization || {};
        const allowed: string[] = [...(Array.isArray(n.allowed_countries) ? n.allowed_countries : []), ...(Array.isArray(n.regions) ? n.regions : [])].map(str).filter(Boolean);
        const excluded: string[] = Array.isArray(n.excluded_countries) ? n.excluded_countries.map(str).filter(Boolean) : [];
        const scope = str(n.scope).toLowerCase();
        let location = str(j.location);
        // Use the site's own reading when it is sure; a bare "Remote" stays unclear on purpose.
        if (str(n.status) === 'known' || str(n.status) === 'partial') {
          if (/world|global|anywhere/.test(scope) && !allowed.length) location = 'Anywhere' + (excluded.length ? ' except ' + excluded.join(', ') : '');
          else if (allowed.length) location = allowed.join(', ');
        }
        const sal = j.salary_min || j.salary_max ? { min: Number(j.salary_min) || undefined, max: Number(j.salary_max) || undefined, currency: str(j.salary_currency), period: str(j.salary_period), text: str(j.salary_text) || undefined } : undefined;
        jobs.push({
          src: 'remotejobs',
          board: b.token,
          sid: str(j.id),
          company: str(j.company?.name),
          title: str(j.title),
          url: str(j.url),
          applyUrl: str(j.apply_url) || undefined,
          location: location || 'Remote',
          remote: str(n.work_arrangement) ? /remote/i.test(str(n.work_arrangement)) || null : true,
          workplace: /hybrid/i.test(str(n.work_arrangement)) ? 'hybrid' : undefined,
          posted: isoTime(j.posted_at),
          descHtml: str(j.description),
          dept: str(j.category?.name) || undefined,
          employmentType: str(j.type) || undefined,
          salary: sal,
          logo: str(j.company?.logo) || str(j.company?.logo_url) || undefined,
        });
      }
      if (!list.length || data?.pagination?.has_more === false) break;
    }
    return { jobs, complete: false };
  },
};

export const workingnomads: Adapter = {
  id: 'workingnomads',
  label: 'Working Nomads',
  pageUrl: () => 'https://www.workingnomads.com/jobs',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const data: any = await ctx.http.json('https://www.workingnomads.com/api/exposed_jobs/');
    const list: any[] = Array.isArray(data) ? data : [];
    const jobs = list.map((j): RawJob => ({
      src: 'workingnomads',
      board: b.token,
      sid: str(j.url).replace(/\/+$/, '').split('/').pop() || str(j.url),
      company: str(j.company_name),
      title: str(j.title),
      url: str(j.url),
      location: str(j.location) || 'Remote',
      remote: true,
      posted: isoTime(j.pub_date),
      descHtml: str(j.description),
      dept: str(j.category_name) || undefined,
    }));
    return { jobs, complete: false };
  },
};

export const jobicy: Adapter = {
  id: 'jobicy',
  label: 'Jobicy',
  pageUrl: () => 'https://jobicy.com/',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const data: any = await ctx.http.json('https://jobicy.com/api/jobs?count=200');
    const list: any[] = Array.isArray(data?.jobs) ? data.jobs : Array.isArray(data) ? data : [];
    const jobs = list.map((j): RawJob => ({
      src: 'jobicy',
      board: b.token,
      sid: str(j.id || j.jobSlug),
      company: str(j.companyName),
      title: str(j.jobTitle),
      url: str(j.url),
      location: str(j.jobGeo) || 'Remote',
      remote: true,
      posted: isoTime(j.pubDate),
      descHtml: str(j.jobDescription) || str(j.jobExcerpt),
      dept: Array.isArray(j.jobIndustry) ? str(j.jobIndustry[0]) || undefined : str(j.jobIndustry) || undefined,
      employmentType: Array.isArray(j.jobType) ? j.jobType.map(str).join(', ') : str(j.jobType) || undefined,
      levelHint: str(j.jobLevel) || undefined,
      salary: j.salaryMin || j.salaryMax ? { min: Number(j.salaryMin) || undefined, max: Number(j.salaryMax) || undefined, currency: str(j.salaryCurrency), period: str(j.salaryPeriod) } : undefined,
      logo: str(j.companyLogo) || undefined,
    }));
    return { jobs, complete: false };
  },
};

export const remoteok: Adapter = {
  id: 'remoteok',
  label: 'Remote OK',
  pageUrl: () => 'https://remoteok.com/',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const data: any = await ctx.http.json('https://remoteok.com/api');
    const list: any[] = Array.isArray(data) ? data.filter((x: any) => x && x.id && x.position) : [];
    const jobs = list.map((j): RawJob => ({
      src: 'remoteok',
      board: b.token,
      sid: str(j.id),
      company: str(j.company),
      title: str(j.position),
      url: str(j.url) || 'https://remoteok.com/remote-jobs/' + str(j.id),
      applyUrl: str(j.apply_url) || undefined,
      location: str(j.location) || 'Remote',
      remote: true,
      posted: isoTime(j.epoch) || isoTime(j.date),
      descHtml: str(j.description),
      salary: Number(j.salary_min) || Number(j.salary_max) ? { min: Number(j.salary_min) || undefined, max: Number(j.salary_max) || undefined, currency: 'USD', period: 'year' } : undefined,
      logo: str(j.company_logo) || str(j.logo) || undefined,
    }));
    return { jobs, complete: false };
  },
};

export const fourdayweek: Adapter = {
  id: 'fourdayweek',
  label: '4 Day Week',
  pageUrl: () => 'https://4dayweek.io/',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const jobs: RawJob[] = [];
    for (let page = 1; page <= Math.max(1, ctx.maxPages); page++) {
      const data: any = await ctx.http.json('https://4dayweek.io/api/v2/jobs?limit=100&page=' + page);
      const list: any[] = Array.isArray(data?.data) ? data.data : [];
      for (const j of list) {
        const locs: any[] = Array.isArray(j.locations) ? j.locations : [];
        const arrangement = str(j.work_arrangement).toLowerCase();
        const names = locs.map((l) => str(l.country) || str(l.continent)).filter(Boolean);
        const tzs: string[] = Array.isArray(j.timezones) ? j.timezones.map(str).filter(Boolean) : [];
        jobs.push({
          src: 'fourdayweek',
          board: b.token,
          sid: str(j.id || j.slug),
          company: str(j.company?.name),
          title: str(j.title),
          url: str(j.url) || 'https://4dayweek.io/remote-job/' + str(j.slug),
          location: (names.length ? names.join(', ') : arrangement === 'remote' ? 'Anywhere' : '') + (tzs.length && arrangement === 'remote' ? ' (' + tzs.slice(0, 3).join(', ') + ')' : ''),
          remote: arrangement === 'remote' ? true : null,
          workplace: arrangement || undefined,
          posted: isoTime(j.posted_at),
          descText: str(j.description),
          dept: str(j.category) || undefined,
          employmentType: str(j.contract_type) || undefined,
          levelHint: str(j.level) || undefined,
          salary: j.salary_min || j.salary_max ? { min: Number(j.salary_min) / 100 || undefined, max: Number(j.salary_max) / 100 || undefined, currency: str(j.salary_currency), period: str(j.salary_period) } : undefined,
        });
      }
      if (!list.length || data?.has_more === false) break;
    }
    return { jobs, complete: false };
  },
};
