// Plain-language names for everything the dashboard shows.
import type { Area, Family, JobType, Seniority, SourceId, WorkMode } from '../core/types.ts';

export const AREA_LABEL: Record<Area, string> = {
  in: 'India', us: 'United States', ca: 'Canada', uk: 'United Kingdom', eu: 'Europe', apac: 'Asia Pacific',
  mea: 'Middle East and Africa', latam: 'Latin America', remote: 'Remote, anywhere', xx: 'Location not listed',
};

export const FAMILY_LABEL: Record<Family, string> = {
  eng: 'Software engineering', data: 'Data and AI', design: 'Design', product: 'Product', pm: 'Project management',
  marketing: 'Marketing', sales: 'Sales', cs: 'Customer success', finance: 'Finance', hr: 'HR and recruiting',
  ops: 'Operations', legal: 'Legal', health: 'Healthcare', edu: 'Education', hw: 'Engineering', research: 'Research',
  consult: 'Consulting', exec: 'Leadership', other: 'Other',
};

export const SENIORITY_LABEL: Record<Seniority, string> = {
  intern: 'Internship', entry: 'Entry level', mid: 'Mid level', senior: 'Senior', lead: 'Lead or staff',
  manager: 'Manager', director: 'Director', exec: 'Executive',
};

export const TYPE_LABEL: Record<Exclude<JobType, ''>, string> = {
  'full-time': 'Full-time', 'part-time': 'Part-time', contract: 'Contract', internship: 'Internship', temporary: 'Temporary',
};

export const MODE_LABEL: Record<Exclude<WorkMode, ''>, string> = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' };

export const SOURCE_LABEL: Record<SourceId, string> = {
  greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', smartrecruiters: 'SmartRecruiters', workable: 'Workable',
  recruitee: 'Recruitee', workday: 'Workday', site: 'Company websites', remotive: 'Remotive', arbeitnow: 'Arbeitnow',
  himalayas: 'Himalayas', remotejobs: 'RemoteJobs.org', workingnomads: 'Working Nomads', jobicy: 'Jobicy', remoteok: 'Remote OK', fourdayweek: '4 Day Week',
};

export const COMPANY_SITES: SourceId[] = ['greenhouse', 'lever', 'ashby', 'workday', 'smartrecruiters', 'workable', 'recruitee', 'site'];
export const JOB_BOARDS: SourceId[] = ['himalayas', 'remotejobs', 'remotive', 'workingnomads', 'jobicy', 'remoteok', 'fourdayweek', 'arbeitnow'];

/** Home pages of the job boards, for the credit line on each of their listings. */
export const BOARD_HOME: Partial<Record<SourceId, string>> = {
  himalayas: 'https://himalayas.app/', remotejobs: 'https://remotejobs.org/', remotive: 'https://remotive.com/', workingnomads: 'https://www.workingnomads.com/',
  jobicy: 'https://jobicy.com/', remoteok: 'https://remoteok.com/', fourdayweek: 'https://4dayweek.io/', arbeitnow: 'https://www.arbeitnow.com/',
};
export const LATER_BOARDS = ['LinkedIn', 'Indeed', 'Naukri', 'Glassdoor', 'Foundit', 'Wellfound'];

export const POSTED_CHOICES: [number | null, string][] = [[1, 'Last hour'], [24, 'Last 24 hours'], [72, 'Last 3 days'], [168, 'Last week'], [720, 'Last 30 days'], [null, 'Any time']];

export const CURRENCIES = ['INR', 'USD', 'GBP', 'EUR', 'CAD', 'AUD', 'SGD', 'AED'];
