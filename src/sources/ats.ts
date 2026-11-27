// Adapters for company career boards that publish open job feeds.
import type { RawJob } from '../core/types.ts';
import { HttpError } from './http.ts';
import type { Adapter, Board, FocusState, ListContext, ListResult } from './types.ts';
import { kb } from '../core/kb.ts';
import { parseLocation } from '../core/location.ts';

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const time = (v: unknown): number | undefined => {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return v > 1e12 ? Math.floor(v / 1000) : Math.floor(v);
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? Math.floor(t / 1000) : undefined;
};

// ---------- Greenhouse ----------
export const greenhouse: Adapter = {
  id: 'greenhouse',
  label: 'Greenhouse',
  pageUrl: (b) => 'https://job-boards.greenhouse.io/' + b.token,
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const path = '/v1/boards/' + encodeURIComponent(b.token) + '/jobs?content=true&pay_transparency=true';
    let data: any;
    try {
      data = await ctx.http.json('https://boards-api.greenhouse.io' + path);
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) data = await ctx.http.json('https://boards-api.eu.greenhouse.io' + path);
      else throw e;
    }
    const jobs: RawJob[] = (Array.isArray(data?.jobs) ? data.jobs : []).map((j: any): RawJob => {
      const pay = Array.isArray(j.pay_input_ranges) ? j.pay_input_ranges[0] : undefined;
      const offices = Array.isArray(j.offices) ? j.offices.map((o: any) => str(o?.location || o?.name)).filter(Boolean) : [];
      const loc = str(j.location?.name);
      return {
        src: 'greenhouse',
        board: b.token,
        sid: str(j.id),
        company: str(j.company_name) || b.name,
        title: str(j.title),
        url: str(j.absolute_url) || 'https://job-boards.greenhouse.io/' + b.token + '/jobs/' + j.id,
        location: loc,
        locations: loc ? undefined : offices,
        posted: time(j.first_published) || time(j.updated_at),
        updated: time(j.updated_at),
        descHtml: str(j.content),
        dept: str(j.departments?.[0]?.name) || undefined,
        salary: pay && (pay.min_cents || pay.max_cents)
          ? { min: pay.min_cents / 100, max: pay.max_cents / 100, currency: str(pay.currency_type), period: str(pay.title || pay.blurb), text: str(pay.title) }
          : undefined,
        employmentType: metaValue(j.metadata, /employment|job type|commitment/i),
      };
    });
    return { jobs, complete: true };
  },
};

function metaValue(meta: unknown, re: RegExp): string | undefined {
  if (!Array.isArray(meta)) return undefined;
  for (const m of meta) if (m && re.test(str(m.name)) && m.value) return Array.isArray(m.value) ? m.value.join(', ') : str(m.value);
  return undefined;
}

// ---------- Lever ----------
export const lever: Adapter = {
  id: 'lever',
  label: 'Lever',
  pageUrl: (b) => (b.region === 'eu' ? 'https://jobs.eu.lever.co/' : 'https://jobs.lever.co/') + b.token,
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const host = b.region === 'eu' ? 'https://api.eu.lever.co' : 'https://api.lever.co';
    const data: any = await ctx.http.json(host + '/v0/postings/' + encodeURIComponent(b.token) + '?mode=json');
    const list: any[] = Array.isArray(data) ? data : [];
    const jobs = list.map((p): RawJob => {
      const cats = p.categories || {};
      const lists = Array.isArray(p.lists) ? p.lists.map((l: any) => '<h3>' + str(l.text) + '</h3><ul>' + str(l.content) + '</ul>').join('') : '';
      const sr = p.salaryRange;
      const all: string[] = Array.isArray(cats.allLocations) ? cats.allLocations.map(str).filter(Boolean) : [];
      return {
        src: 'lever',
        board: b.token,
        sid: str(p.id),
        company: b.name,
        title: str(p.text),
        url: str(p.hostedUrl),
        applyUrl: str(p.applyUrl) || undefined,
        location: all.length > 1 ? undefined : str(cats.location),
        locations: all.length > 1 ? all : undefined,
        country: str(p.country) || undefined,
        workplace: str(p.workplaceType) || undefined,
        posted: time(p.createdAt),
        descHtml: str(p.description) + lists + str(p.additional),
        descText: !p.description && p.descriptionPlain ? str(p.descriptionPlain) : undefined,
        dept: str(cats.department || cats.team) || undefined,
        employmentType: str(cats.commitment) || undefined,
        salary: sr && (sr.min || sr.max) ? { min: sr.min, max: sr.max, currency: str(sr.currency), period: str(sr.interval) } : undefined,
      };
    });
    return { jobs, complete: true };
  },
};

// ---------- Ashby ----------
export const ashby: Adapter = {
  id: 'ashby',
  label: 'Ashby',
  pageUrl: (b) => 'https://jobs.ashbyhq.com/' + b.token,
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const data: any = await ctx.http.json('https://api.ashbyhq.com/posting-api/job-board/' + encodeURIComponent(b.token) + '?includeCompensation=true');
    const list: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
    const jobs: RawJob[] = [];
    for (const j of list) {
      if (j.isListed === false) continue;
      const jobUrl = str(j.jobUrl);
      const sid = str(j.id) || jobUrl.split('/').filter(Boolean).pop() || '';
      const addr = j.address?.postalAddress || {};
      const primary = [str(j.location), !str(j.location).includes(str(addr.addressCountry)) ? str(addr.addressCountry) : ''].filter(Boolean).join(', ');
      const extra = Array.isArray(j.secondaryLocations) ? j.secondaryLocations.map((s: any) => {
        const a = s?.address?.postalAddress || s?.address || {};
        return [str(s?.location), str(a.addressCountry)].filter(Boolean).join(', ');
      }).filter(Boolean) : [];
      const comp = j.compensation || data?.compensation;
      const sal = Array.isArray(comp?.summaryComponents) ? comp.summaryComponents.find((c: any) => /salary/i.test(str(c?.compensationType))) : undefined;
      jobs.push({
        src: 'ashby',
        board: b.token,
        sid,
        company: b.name,
        title: str(j.title),
        url: jobUrl,
        applyUrl: str(j.applyUrl) || undefined,
        location: extra.length ? undefined : primary,
        locations: extra.length ? [primary, ...extra] : undefined,
        remote: j.isRemote === true ? true : null,
        workplace: str(j.workplaceType) || undefined,
        posted: time(j.publishedAt),
        descHtml: str(j.descriptionHtml) || undefined,
        descText: !j.descriptionHtml ? str(j.descriptionPlain) : undefined,
        dept: str(j.department || j.team) || undefined,
        employmentType: str(j.employmentType) || undefined,
        salary: sal && (sal.minValue || sal.maxValue)
          ? { min: sal.minValue, max: sal.maxValue, currency: str(sal.currencyCode), period: str(sal.interval), text: str(comp?.scrapeableCompensationSalarySummary || comp?.compensationTierSummary) }
          : comp?.scrapeableCompensationSalarySummary ? { text: str(comp.scrapeableCompensationSalarySummary) } : undefined,
      });
    }
    return { jobs, complete: true };
  },
};

// ---------- SmartRecruiters ----------
export const smartrecruiters: Adapter = {
  id: 'smartrecruiters',
  label: 'SmartRecruiters',
  pageUrl: (b) => 'https://jobs.smartrecruiters.com/' + b.token,
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const jobs: RawJob[] = [];
    const seen = new Set<string>();
    const read = (content: any[]) => {
      for (const p of content) {
        const id = str(p.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const l = p.location || {};
        jobs.push({
          src: 'smartrecruiters',
          board: b.token,
          sid: id,
          company: str(p.company?.name) || b.name,
          title: str(p.name),
          url: 'https://jobs.smartrecruiters.com/' + b.token + '/' + id,
          location: [str(l.city), str(l.region), str(l.country).toUpperCase()].filter(Boolean).join(', '),
          country: str(l.country).toUpperCase() || undefined,
          remote: l.remote === true ? true : null,
          workplace: l.hybrid === true ? 'hybrid' : undefined,
          posted: time(p.releasedDate),
          dept: str(p.department?.label || p.function?.label) || undefined,
          employmentType: str(p.typeOfEmployment?.label) || undefined,
          levelHint: str(p.experienceLevel?.label) || undefined,
          detailRef: id,
        });
      }
    };
    const base = 'https://api.smartrecruiters.com/v1/companies/' + encodeURIComponent(b.token) + '/postings?limit=100';
    // Focus pass: the countries someone can work in, read in full over a few runs.
    let focusState: FocusState | undefined;
    if (ctx.focus?.length) {
      const fx: FocusState = { ...(ctx.focusState || { at: ctx.now, off: 0 }) };
      let off = fx.off || 0;
      let total = Infinity;
      for (let pages = 0; pages < (ctx.focusPages ?? 3) && off < total; pages++) {
        const data: any = await ctx.http.json(base + '&offset=' + off + '&country=' + ctx.focus.map((c) => c.toLowerCase()).join(','));
        const content: any[] = Array.isArray(data?.content) ? data.content : [];
        total = Number(data?.totalFound) || content.length;
        read(content);
        off += 100;
        if (!content.length) break;
      }
      fx.off = off >= total ? 0 : off;
      fx.at = ctx.now;
      focusState = fx;
    }
    let offset = 0;
    let total = Infinity;
    let pages = 0;
    while (offset < total && pages < Math.max(1, ctx.maxPages)) {
      const data: any = await ctx.http.json(base + '&offset=' + offset);
      const content: any[] = Array.isArray(data?.content) ? data.content : [];
      total = Number(data?.totalFound) || content.length;
      read(content);
      offset += 100;
      pages++;
      if (!content.length) break;
    }
    return { jobs, complete: offset >= total && !ctx.focus?.length ? true : offset >= total, focusState };
  },
  async detail(b, job, http) {
    const d: any = await http.json('https://api.smartrecruiters.com/v1/companies/' + encodeURIComponent(b.token) + '/postings/' + encodeURIComponent(job.detailRef || job.sid));
    const s = d?.jobAd?.sections || {};
    const html = ['jobDescription', 'qualifications', 'additionalInformation']
      .map((k) => (s[k]?.text ? '<h3>' + str(s[k].title) + '</h3>' + str(s[k].text) : ''))
      .join('');
    return { descHtml: html, url: str(d?.postingUrl) || job.url, applyUrl: str(d?.applyUrl) || undefined };
  },
};

// ---------- Workable ----------
export const workable: Adapter = {
  id: 'workable',
  label: 'Workable',
  pageUrl: (b) => 'https://apply.workable.com/' + b.token + '/',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const data: any = await ctx.http.json('https://apply.workable.com/api/v1/widget/accounts/' + encodeURIComponent(b.token) + '?details=true');
    const list: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
    const company = str(data?.name) || b.name;
    const jobs = list.map((j): RawJob => {
      const locs: string[] = Array.isArray(j.locations)
        ? j.locations.filter((l: any) => !l?.hidden).map((l: any) => [str(l.city), str(l.region), str(l.country || l.countryCode)].filter(Boolean).join(', '))
        : [];
      const one = [str(j.city), str(j.state), str(j.country)].filter(Boolean).join(', ') || str(j.location?.location_str);
      const code = str(j.shortcode || j.code || j.id);
      return {
        src: 'workable',
        board: b.token,
        sid: code,
        company,
        title: str(j.title),
        url: str(j.url) || str(j.shortlink) || 'https://apply.workable.com/' + b.token + '/j/' + code + '/',
        applyUrl: str(j.application_url) || undefined,
        location: locs.length > 1 ? undefined : one || locs[0],
        locations: locs.length > 1 ? locs : undefined,
        remote: j.telecommuting === true || j.location?.telecommuting === true ? true : null,
        workplace: str(j.location?.workplace_type) || undefined,
        posted: time(j.published_on) || time(j.created_at),
        descHtml: str(j.description) + str(j.requirements || '') + str(j.benefits || '') || str(j.full_description) || undefined,
        dept: str(j.department) || undefined,
        employmentType: str(j.employment_type) || undefined,
        levelHint: str(j.experience) || undefined,
      };
    });
    return { jobs, complete: true };
  },
};

// ---------- Recruitee ----------
export const recruitee: Adapter = {
  id: 'recruitee',
  label: 'Recruitee',
  pageUrl: (b) => 'https://' + b.token + '.recruitee.com/',
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const data: any = await ctx.http.json('https://' + encodeURIComponent(b.token) + '.recruitee.com/api/offers/');
    const list: any[] = Array.isArray(data?.offers) ? data.offers : [];
    const jobs = list.map((o): RawJob => {
      const sal = o.salary && (o.salary.min || o.salary.max) ? { min: Number(o.salary.min) || undefined, max: Number(o.salary.max) || undefined, currency: str(o.salary.currency), period: str(o.salary.period) } : undefined;
      return {
        src: 'recruitee',
        board: b.token,
        sid: str(o.id || o.slug),
        company: str(o.company_name) || b.name,
        title: str(o.title),
        url: str(o.careers_url) || 'https://' + b.token + '.recruitee.com/o/' + str(o.slug),
        applyUrl: str(o.careers_apply_url) || undefined,
        location: str(o.location) || [str(o.city), str(o.country)].filter(Boolean).join(', '),
        country: str(o.country_code).toUpperCase() || undefined,
        remote: o.remote === true ? true : null,
        workplace: o.hybrid ? 'hybrid' : o.on_site ? 'onsite' : undefined,
        posted: time(o.published_at) || time(o.created_at),
        descHtml: str(o.description) + (o.requirements ? '<h3>Requirements</h3>' + str(o.requirements) : ''),
        dept: str(o.department) || undefined,
        employmentType: str(o.employment_type_code) || undefined,
        levelHint: str(o.experience_code) || undefined,
        salary: sal,
      };
    });
    return { jobs, complete: true };
  },
};

// ---------- Workday ----------
function wd(b: Board) {
  const [tenant, shard, site] = b.token.split('|');
  return { tenant, site, base: 'https://' + tenant + '.' + shard + '.myworkdayjobs.com' };
}

/** "Posted Today", "Posted Yesterday", "Posted 3 Days Ago", "Posted 30+ Days Ago". */
export function workdayAge(s: string, now: number): number | undefined {
  const v = s.toLowerCase();
  if (/today|just posted|hour/.test(v)) return now;
  if (/yesterday/.test(v)) return now - 86400;
  const m = v.match(/(\d+)\+?\s*days?/);
  if (m) return now - parseInt(m[1], 10) * 86400;
  return undefined;
}

export const workday: Adapter = {
  id: 'workday',
  label: 'Workday',
  pageUrl: (b) => {
    const w = wd(b);
    return w.base + '/' + w.site;
  },
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    const w = wd(b);
    const url = w.base + '/wday/cxs/' + w.tenant + '/' + w.site + '/jobs';
    const post = (body: unknown): Promise<any> => ctx.http.json(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const jobs: RawJob[] = [];
    const seen = new Set<string>();
    const read = (list: any[]): number => {
      let old = 0;
      for (const p of list) {
        const path = str(p.externalPath);
        if (!path) continue;
        if (/30\+/.test(str(p.postedOn))) old++;
        const sid = path.split('_').pop() || path;
        if (seen.has(sid)) continue;
        seen.add(sid);
        jobs.push({
          src: 'workday',
          board: b.token,
          sid,
          company: b.name,
          title: str(p.title),
          url: w.base + '/' + w.site + path,
          location: str(p.locationsText),
          posted: workdayAge(str(p.postedOn), ctx.now),
          detailRef: path,
        });
      }
      return old;
    };
    // Focus pass: find the site's own country filter once a week, then read those jobs in full over a few runs.
    let focusState: FocusState | undefined;
    let firstPage: any;
    if (ctx.focus?.length) {
      let fx: FocusState | undefined = ctx.focusState ? { ...ctx.focusState } : undefined;
      if (!fx || ctx.now - fx.at > 7 * 86400) {
        firstPage = await post({ appliedFacets: {}, limit: 20, offset: 0, searchText: '' });
        fx = { ...workdayFocusFacet(firstPage?.facets, ctx.focus), at: ctx.now, off: 0 };
      }
      if (fx.p && fx.ids?.length) {
        let off = fx.off || 0;
        let total = Infinity;
        for (let pages = 0; pages < (ctx.focusPages ?? 10) && off < total; pages++) {
          const d: any = await post({ appliedFacets: { [fx.p]: fx.ids }, limit: 20, offset: off, searchText: '' });
          if (typeof d?.total === 'number') total = d.total;
          const list: any[] = Array.isArray(d?.jobPostings) ? d.jobPostings : [];
          if (!list.length) break;
          read(list);
          off += 20;
        }
        fx.off = off >= total ? 0 : off;
      }
      focusState = fx;
    }
    let offset = ctx.cursor || 0;
    let total = Infinity;
    let pages = 0;
    let sawOldPage = false;
    while (pages < ctx.maxPages && offset < total) {
      const data: any = offset === 0 && firstPage ? firstPage : await post({ appliedFacets: {}, limit: 20, offset, searchText: '' });
      if (typeof data?.total === 'number') total = data.total;
      const list: any[] = Array.isArray(data?.jobPostings) ? data.jobPostings : [];
      if (!list.length) break;
      const old = read(list);
      offset += 20;
      pages++;
      if (old === list.length) {
        sawOldPage = true;
        break;
      }
    }
    const done = offset >= total || sawOldPage;
    return { jobs, complete: false, cursor: done ? 0 : offset, focusState };
  },
  async detail(b, job, http) {
    const w = wd(b);
    const d: any = await http.json(w.base + '/wday/cxs/' + w.tenant + '/' + w.site + (job.detailRef || ''));
    const info = d?.jobPostingInfo || {};
    const extra = Array.isArray(info.additionalLocations) ? info.additionalLocations.map(str) : [];
    const loc = str(info.location) || job.location;
    return {
      descHtml: str(info.jobDescription),
      applyUrl: str(info.externalUrl) || undefined,
      locations: extra.length ? [loc || '', ...extra].filter(Boolean) : undefined,
      location: extra.length ? undefined : loc,
      country: undefined,
      posted: time(info.startDate) || job.posted,
      employmentType: str(info.timeType) || undefined,
      workplace: str(info.remoteType) || undefined,
      company: str(d?.hiringOrganization?.name) || job.company,
    };
  },
};

/** Finds a Workday site's filter for the focus countries: its country filter if it has one, otherwise matching city filters. */
export function workdayFocusFacet(facets: unknown, focus: string[]): { p?: string; ids?: string[] } {
  const K = kb();
  const names = new Set(focus.map((cc) => (K.countries.get(cc)?.name || cc).toLowerCase()));
  let country: { p: string; ids: string[] } | undefined;
  let loc: { p: string; ids: string[] } | undefined;
  const walk = (list: any[]) => {
    for (const f of list) {
      const p = str(f?.facetParameter);
      const vals: any[] = Array.isArray(f?.values) ? f.values : [];
      if (vals.some((v) => Array.isArray(v?.values))) {
        walk(vals);
        continue;
      }
      if (!p || !vals.length) continue;
      if (/country/i.test(p)) {
        const ids = vals.filter((v) => names.has(str(v?.descriptor).toLowerCase().trim())).map((v) => str(v?.id)).filter(Boolean);
        if (ids.length && !country) country = { p, ids };
      } else if (/location/i.test(p) && !/type|remote|time/i.test(p)) {
        const ids = vals
          .filter((v) => {
            const d = str(v?.descriptor);
            if (focus.some((cc) => new RegExp('\\b' + (K.countries.get(cc)?.name || cc) + '\\b', 'i').test(d))) return true;
            return parseLocation(d).places.some((pl) => pl.country && focus.includes(pl.country));
          })
          .map((v) => str(v?.id))
          .filter(Boolean);
        if (ids.length && !loc) loc = { p, ids: ids.slice(0, 60) };
      }
    }
  };
  walk(Array.isArray(facets) ? facets : []);
  return country || loc || {};
}
