import type { RawJob, SourceId } from '../core/types.ts';
import type { Http } from './http.ts';

export interface Board {
  src: SourceId;
  /** board token; for Workday "tenant|wdN|site"; for plain sites the careers page URL */
  token: string;
  name: string;
  region?: string;
}

export interface ListResult {
  jobs: RawJob[];
  /** true when the list is the board's full set of open jobs, so missing jobs can be marked closed */
  complete: boolean;
  /** other boards found along the way (a careers page that embeds Greenhouse, for example) */
  discovered?: Board[];
  /** where to continue next time, for sources read a few pages per run */
  cursor?: number;
}

export interface ListContext {
  http: Http;
  now: number;
  /** returns true if we already hold this posting with its description */
  known(sid: string): boolean;
  maxPages: number;
  cursor?: number;
}

export interface Adapter {
  id: SourceId;
  label: string;
  list(board: Board, ctx: ListContext): Promise<ListResult>;
  /** second request for sources whose list has no description */
  detail?(board: Board, job: RawJob, http: Http): Promise<Partial<RawJob>>;
  /** the public careers page, for people */
  pageUrl(board: Board): string;
}
