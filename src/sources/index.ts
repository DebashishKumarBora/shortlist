import type { SourceId } from '../core/types.ts';
import type { Adapter } from './types.ts';
import { greenhouse, lever, ashby, smartrecruiters, workable, recruitee, workday } from './ats.ts';
import { remotive, arbeitnow, himalayas, remotejobs, workingnomads, jobicy, remoteok, fourdayweek } from './boards.ts';
import { site } from './site.ts';

export const ADAPTERS: Record<SourceId, Adapter> = {
  greenhouse, lever, ashby, smartrecruiters, workable, recruitee, workday, site, remotive, arbeitnow,
  himalayas, remotejobs, workingnomads, jobicy, remoteok, fourdayweek,
};

export const SOURCE_LABELS: Record<SourceId, string> = {
  greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', smartrecruiters: 'SmartRecruiters', workable: 'Workable',
  recruitee: 'Recruitee', workday: 'Workday', site: 'Company websites', remotive: 'Remotive', arbeitnow: 'Arbeitnow',
  himalayas: 'Himalayas', remotejobs: 'RemoteJobs.org', workingnomads: 'Working Nomads', jobicy: 'Jobicy', remoteok: 'Remote OK', fourdayweek: '4 Day Week',
};

export { detectBoard } from './detect.ts';
export type { Adapter, Board } from './types.ts';
