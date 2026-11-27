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
