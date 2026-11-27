// Any company website: reads the Google job tags (schema.org JobPosting) and spots embedded job boards.
import type { RawJob } from '../core/types.ts';
import { decodeEntities } from '../core/text.ts';
import { hash53 } from '../core/hash.ts';
import type { Adapter, Board, ListContext, ListResult } from './types.ts';
import { detectBoard } from './detect.ts';

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

/** All JSON-LD objects in a page, flattened through @graph and arrays. */
export function jsonLdBlocks(html: string): any[] {
  const out: any[] = [];
  const re = /<script[^>]+type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const raw = m[1].trim().replace(/^<!--|-->$/g, '');
    try {
      const v = JSON.parse(raw);
      const walk = (x: any) => {
        if (!x) return;
        if (Array.isArray(x)) x.forEach(walk);
        else if (typeof x === 'object') {
          out.push(x);
          if (x['@graph']) walk(x['@graph']);
          if (x.itemListElement) walk(Array.isArray(x.itemListElement) ? x.itemListElement.map((e: any) => e.item || e) : x.itemListElement);
        }
      };
      walk(v);
    } catch {
      /* broken JSON-LD is common; skip it */
    }
  }
  return out;
}

function isPosting(x: any): boolean {
  const t = x?.['@type'];
  return t === 'JobPosting' || (Array.isArray(t) && t.includes('JobPosting'));
}

function placeText(loc: any): string {
  if (!loc) return '';
  const a = loc.address || loc;
  if (typeof a === 'string') return a;
  const country = typeof a.addressCountry === 'object' ? str(a.addressCountry?.name) : str(a.addressCountry);
  return [str(a.addressLocality), str(a.addressRegion), country].filter(Boolean).join(', ');
}

export function postingToRaw(p: any, b: Board, pageUrl: string): RawJob {
  const locs = (Array.isArray(p.jobLocation) ? p.jobLocation : p.jobLocation ? [p.jobLocation] : []).map(placeText).filter(Boolean);
  const remote = /telecommute/i.test(str(p.jobLocationType)) || undefined;
  const reqs = Array.isArray(p.applicantLocationRequirements) ? p.applicantLocationRequirements : p.applicantLocationRequirements ? [p.applicantLocationRequirements] : [];
  const reqText = reqs.map((r: any) => str(r?.name || r)).filter(Boolean);
  const bs = p.baseSalary;
  const val = bs?.value;
  const salary = bs
    ? {
        min: Number(val?.minValue ?? val?.value ?? (typeof val === 'number' ? val : undefined)) || undefined,
        max: Number(val?.maxValue) || undefined,
        currency: str(bs.currency || val?.currency),
        period: str(val?.unitText || bs.unitText),
      }
    : undefined;
  const id = str(p.identifier?.value || p.identifier) || str(p.url) || hash53(str(p.title) + locs.join('|') + pageUrl).toString(36);
  const org = typeof p.hiringOrganization === 'object' ? str(p.hiringOrganization?.name) : str(p.hiringOrganization);
  return {
    src: 'site',
    board: b.token,
    sid: id.slice(0, 200),
    company: org || b.name,
    title: decodeEntities(str(p.title)),
    url: str(p.url) || pageUrl,
    location: locs.length > 1 ? undefined : locs[0] || reqText.join(', '),
    locations: locs.length > 1 ? locs : undefined,
    remote: remote ? true : null,
    posted: Date.parse(str(p.datePosted)) ? Math.floor(Date.parse(str(p.datePosted)) / 1000) : undefined,
    descHtml: str(p.description),
    employmentType: Array.isArray(p.employmentType) ? p.employmentType.join(', ') : str(p.employmentType) || undefined,
    salary: salary && (salary.min || salary.max) && salary.currency ? salary : undefined,
  };
}

const JOBLINK = /\/(jobs?|careers?|positions?|openings?|vacanc(y|ies)|opportunit(y|ies)|role|requisition)s?\/[^"'#?\s]{3,}/i;

export function jobLinks(html: string, base: string, max: number): string[] {
  const out = new Set<string>();
  const origin = new URL(base).origin;
  const re = /href=["']([^"'#]+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.size < max) {
    try {
      const u = new URL(decodeEntities(m[1]), base);
      if (u.origin !== origin) continue;
      if (!JOBLINK.test(u.pathname) || u.href === base) continue;
      if (/\.(pdf|jpg|png|svg|css|js)$/i.test(u.pathname)) continue;
      out.add(u.href);
    } catch {
      /* ignore bad links */
    }
  }
  return Array.from(out);
}

/** Job boards linked or embedded in a page (Greenhouse iframe, Lever links, Workday links...). */
export function embeddedBoards(html: string): Board[] {
  const found = new Map<string, Board>();
  const re = /(https?:)?\/\/[a-z0-9.-]+\.(greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|recruitee\.com|myworkdayjobs\.com)[^"'\s<>)]*/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const url = (m[0].startsWith('//') ? 'https:' : '') + decodeEntities(m[0]);
    const b = detectBoard(url);
    if (b && b.src !== 'site') found.set(b.src + ':' + b.token.toLowerCase(), b);
  }
  return Array.from(found.values());
}

export const site: Adapter = {
  id: 'site',
  label: 'Company websites',
  pageUrl: (b) => b.token,
  async list(b: Board, ctx: ListContext): Promise<ListResult> {
    if (!(await ctx.http.allowed(b.token))) return { jobs: [], complete: false };
    const html = await ctx.http.text(b.token);
    const discovered = embeddedBoards(html);
    const jobs: RawJob[] = [];
    for (const x of jsonLdBlocks(html)) if (isPosting(x)) jobs.push(postingToRaw(x, b, b.token));
    if (!jobs.length) {
      const links = jobLinks(html, b.token, Math.max(5, ctx.maxPages * 6));
      for (const link of links) {
        try {
          if (!(await ctx.http.allowed(link))) continue;
          const page = await ctx.http.text(link);
          for (const x of jsonLdBlocks(page)) if (isPosting(x)) jobs.push(postingToRaw(x, b, link));
          for (const d of embeddedBoards(page)) discovered.push(d);
        } catch {
          /* one bad page should not stop the rest */
        }
      }
    }
    const seen = new Set<string>();
    return {
      jobs: jobs.filter((j) => (seen.has(j.sid) ? false : (seen.add(j.sid), true))),
      complete: jobs.length > 0,
      discovered,
    };
  },
};
