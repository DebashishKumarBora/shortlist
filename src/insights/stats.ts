// Insights: what your own search says works. Counts and rates from your tracker and your emails, and comparisons
// that only speak once both sides have enough jobs behind them. Pure, so the app and tests share it.
export type StageId = 'saved' | 'applied' | 'interview' | 'offer' | 'closed';

export interface JobFact {
  id: string;
  stage: StageId;
  /** The furthest stage it reached, closed jobs included. */
  reached: StageId;
  /** When you applied (ms), if known. */
  appliedAt?: number;
  /** When the job was posted (ms), if known. */
  postedAt?: number;
  match?: number;
  tailored: boolean;
  emailed: boolean;
}

export interface MailFact {
  jobId: string;
  role: string;
  named: boolean;
  status: string;
  sentAt?: number;
  replyAt?: number;
  replyKind?: string;
  /** When the first follow-up went, if it did. */
  followAt?: number;
}

export interface Finding {
  id: string;
  title: string;
  a: { label: string; n: number; hits: number; rate: number };
  b: { label: string; n: number; hits: number; rate: number };
  text: string;
}

export interface Insights {
  funnel: { tracked: number; applied: number; interview: number; offer: number };
  interviewRate: number | null;
  offerRate: number | null;
  email: { sent: number; replied: number; interviews: number; bounced: number; replyRate: number | null; afterFollowUp: number; medianHours: number | null };
  weeks: { start: number; applied: number; emails: number }[];
  findings: Finding[];
  /** The fewest jobs on each side before a comparison is shown. */
  minEach: number;
}

const RANK: Record<StageId, number> = { saved: 0, applied: 1, interview: 2, offer: 3, closed: -1 };
const reachedAt = (j: JobFact, s: StageId) => RANK[j.reached] >= RANK[s];
const pct = (hits: number, n: number) => (n ? hits / n : 0);
const DAY = 86400000;
const WEEK = 7 * DAY;

function compare(id: string, title: string, all: JobFact[], test: (j: JobFact) => boolean | null, labels: [string, string], hit: (j: JobFact) => boolean, minEach: number, say: (a: Finding['a'], b: Finding['b']) => string): Finding | null {
  const a = { label: labels[0], n: 0, hits: 0, rate: 0 };
  const b = { label: labels[1], n: 0, hits: 0, rate: 0 };
  for (const j of all) {
    const side = test(j);
    if (side === null) continue;
    const s = side ? a : b;
    s.n++;
    if (hit(j)) s.hits++;
  }
  if (a.n < minEach || b.n < minEach) return null;
  a.rate = pct(a.hits, a.n);
  b.rate = pct(b.hits, b.n);
  // Small gaps on small numbers are noise: say nothing.
  if (Math.abs(a.rate - b.rate) < 0.05) return null;
  return { id, title, a, b, text: say(a, b) };
}

function times(a: number, b: number): string {
  if (!b) return 'more often';
  const x = a / b;
  return x >= 1.95 ? Math.round(x * 10) / 10 + ' times as often' : Math.round((x - 1) * 100) + '% more often';
}

export function insights(jobs: JobFact[], mails: MailFact[], now = Date.now(), minEach = 5): Insights {
  const applied = jobs.filter((j) => reachedAt(j, 'applied'));
  const interview = jobs.filter((j) => reachedAt(j, 'interview'));
  const offer = jobs.filter((j) => reachedAt(j, 'offer'));
  const sent = mails.filter((m) => m.sentAt);
  const replied = sent.filter((m) => m.replyAt && m.replyKind !== 'auto');
  const hours = replied.map((m) => (m.replyAt! - m.sentAt!) / 3600000).filter((x) => x >= 0).sort((a, b) => a - b);
  const median = hours.length ? hours[Math.floor(hours.length / 2)] : null;

  // The last eight weeks, oldest first, starting on Mondays.
  const d = new Date(now);
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * DAY;
  const weeks = Array.from({ length: 8 }, (_, i) => ({ start: monday - (7 - i) * WEEK, applied: 0, emails: 0 }));
  for (const j of applied) {
    if (!j.appliedAt) continue;
    const w = weeks.find((x) => j.appliedAt! >= x.start && j.appliedAt! < x.start + WEEK);
    if (w) w.applied++;
  }
  for (const m of sent) {
    const w = weeks.find((x) => m.sentAt! >= x.start && m.sentAt! < x.start + WEEK);
    if (w) w.emails++;
  }

  const isInterview = (j: JobFact) => reachedAt(j, 'interview');
  const findings: (Finding | null)[] = [
    compare('tailored', 'Tailored CVs', applied, (j) => j.tailored, ['With a tailored CV', 'Without'], isInterview, minEach,
      (a, b) => a.rate > b.rate ? 'Applications with a tailored CV got interviews ' + times(a.rate, b.rate) + '. Make a kit for every job you care about.' : 'Tailored and untailored applications did about as well, or untailored did better. Check your kits read naturally.'),
    compare('emailed', 'Emailing someone', applied, (j) => j.emailed, ['You emailed someone', 'You did not'], isInterview, minEach,
      (a, b) => a.rate > b.rate ? 'When you also emailed a person, interviews came ' + times(a.rate, b.rate) + '. Write to someone for your best matches.' : 'Emailing has not changed your interview rate yet. Try the hiring manager instead of a careers inbox.'),
    compare('match', 'Strong matches', applied, (j) => (j.match === undefined ? null : j.match >= 75), ['Match 75 or more', 'Below 75'], isInterview, minEach,
      (a, b) => a.rate > b.rate ? 'Strong matches turned into interviews ' + times(a.rate, b.rate) + '. Spend your time on them first.' : 'Lower matches did as well as strong ones. Your CV may undersell a skill: check My facts.'),
    compare('early', 'Applying early', applied, (j) => (j.appliedAt && j.postedAt ? j.appliedAt - j.postedAt <= 3 * DAY : null), ['Within 3 days of posting', 'Later'], isInterview, minEach,
      (a, b) => a.rate > b.rate ? 'Applying within three days of posting got interviews ' + times(a.rate, b.rate) + '. Turn on the morning email to catch new jobs.' : 'Timing has not mattered much for you so far.'),
  ];
  // Emails to a named person against careers inboxes, by reply rate.
  const named = sent.filter((m) => m.named);
  const inbox = sent.filter((m) => !m.named);
  if (named.length >= minEach && inbox.length >= minEach) {
    const a = { label: 'To a named person', n: named.length, hits: named.filter((m) => m.replyAt && m.replyKind !== 'auto').length, rate: 0 };
    const b = { label: 'To an inbox', n: inbox.length, hits: inbox.filter((m) => m.replyAt && m.replyKind !== 'auto').length, rate: 0 };
    a.rate = pct(a.hits, a.n);
    b.rate = pct(b.hits, b.n);
    if (Math.abs(a.rate - b.rate) >= 0.05) findings.push({ id: 'named', title: 'Who you write to', a, b, text: a.rate > b.rate ? 'Emails to a named person got replies ' + times(a.rate, b.rate) + '. Find the recruiter or hiring manager by name.' : 'Careers inboxes answered you as often as people did.' });
  }
  return {
    funnel: { tracked: jobs.length, applied: applied.length, interview: interview.length, offer: offer.length },
    interviewRate: applied.length >= minEach ? pct(interview.length, applied.length) : null,
    offerRate: interview.length >= 3 ? pct(offer.length, interview.length) : null,
    email: {
      sent: sent.length,
      replied: replied.length,
      interviews: replied.filter((m) => m.replyKind === 'interview').length,
      bounced: mails.filter((m) => m.status === 'bounced').length,
      replyRate: sent.length >= minEach ? pct(replied.length, sent.length) : null,
      afterFollowUp: replied.filter((m) => m.followAt && m.replyAt! > m.followAt).length,
      medianHours: median,
    },
    weeks,
    findings: findings.filter((f): f is Finding => !!f),
    minEach,
  };
}
