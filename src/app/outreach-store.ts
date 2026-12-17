// What outreach keeps: every email you approved and what became of it, your mailer connection, your choices, the
// contacts you added and your do-not-contact list. All of it syncs between your devices when accounts are on.
import { raw, registerKeys } from './store.ts';
import type { Contact, ContactRole, ContactSource } from '../outreach/contacts.ts';
import type { MailKind } from '../outreach/compose.ts';
import type { ReplyKind } from '../outreach/replies.ts';
import { normEntry } from '../outreach/dnc.ts';
import { DEFAULT_WINDOW, type SendWindow } from '../outreach/schedule.ts';

export type MailStatus = 'draft' | 'pending' | 'scheduled' | 'sent' | 'replied' | 'bounced' | 'cancelled' | 'failed';

export interface MailFollow {
  kind: MailKind;
  /** Working days after the email before it. */
  days: number;
  body: string;
  sentAt?: number;
}

export interface Mail {
  id: string;
  jobId: string;
  kitId?: string;
  title: string;
  company: string;
  country?: string;
  to: string;
  name?: string;
  role: ContactRole;
  src: ContactSource;
  kind: MailKind;
  subject: string;
  body: string;
  attach: boolean;
  follow: MailFollow[];
  /** The recipient's time zone: emails go out in their working hours. */
  tz: string;
  status: MailStatus;
  /** Written and approved by Autopilot rather than by you. */
  auto?: boolean;
  createdAt: number;
  updatedAt: number;
  sendAfter?: number;
  plannedAt?: number;
  sentAt?: number;
  thread?: string;
  steps?: number;
  nextAt?: number;
  reply?: { at: number; kind: ReplyKind; why?: string; snippet: string; from?: string };
  error?: string;
  /** Mailer events already applied, so each device applies each one once. */
  seen?: number[];
}

export interface MailerStatus {
  version: string;
  account: string;
  tz: string;
  cap: number;
  gapMin: number;
  window: SendWindow;
  paused: boolean;
  pauseUntil: number;
  brief: { on: boolean; hour: number };
  sentToday: number;
  bouncesToday: number;
  quota: number;
  lastTick: number;
  counts: { scheduled: number; active: number; replied: number; bounced: number };
  triggers: boolean;
  hasGmailService: boolean;
}

/** Your mailer, as every device sees it. The key that lets a device use it never leaves that device. */
export interface MailerConf {
  url: string;
  account: string;
  pairedAt: number;
  status?: MailerStatus;
  statusAt?: number;
  /** Why sending paused, when the mailer paused itself (for example after bounces). */
  notice?: string;
}

export interface OutreachPrefs {
  /** Autopilot: write and send emails for jobs you applied to, after a delay you can cancel in. */
  auto: boolean;
  /** When Autopilot came on: it only writes for jobs you apply to after that. */
  autoSince?: number;
  /** Minutes an Autopilot email waits before it may go out. */
  delayMin: number;
  /** Working days before each follow-up; an empty list means no follow-ups. */
  follow: number[];
  attach: boolean;
  /** Send in the recipient's working hours, from the job's country. */
  theirHours: boolean;
  /** A reply that asks to talk moves the job to Interview on your tracker. */
  autoMove: boolean;
  cap: number;
  gapMin: number;
  window: SendWindow;
  brief: { on: boolean; hour: number; min: number };
}

export const DEFAULT_PREFS: OutreachPrefs = {
  auto: false,
  delayMin: 120,
  follow: [4, 9],
  attach: true,
  theirHours: true,
  autoMove: true,
  cap: 15,
  gapMin: 7,
  window: DEFAULT_WINDOW,
  brief: { on: false, hour: 8, min: 75 },
};

/** This device's own connection to the mailer: a random key the mailer knows only as a hash. Never synced. */
export interface MailerDevice {
  key: string;
  url: string;
  name: string;
}

registerKeys('mails', 'mailer', 'outreach', 'contacts', 'dnc', 'mailer.seq', 'mailer.device', 'outreach.local');

const MAX_MAILS = 600;

export const outreach = {
  mails(): Mail[] {
    return raw.get<Mail[]>('mails', []);
  },
  saveMail(m: Mail): void {
    const all = this.mails().filter((x) => x.id !== m.id);
    all.unshift({ ...m, updatedAt: Date.now() });
    all.sort((a, b) => b.updatedAt - a.updatedAt);
    raw.set('mails', all.slice(0, MAX_MAILS));
  },
  saveMails(list: Mail[]): void {
    const by = new Map(this.mails().map((m) => [m.id, m]));
    const now = Date.now();
    for (const m of list) by.set(m.id, { ...m, updatedAt: now });
    raw.set('mails', Array.from(by.values()).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_MAILS));
  },
  deleteMail(id: string): void {
    raw.set('mails', this.mails().filter((m) => m.id !== id));
  },
  mailsFor(jobId: string): Mail[] {
    return this.mails().filter((m) => m.jobId === jobId);
  },
  conf(): MailerConf | null {
    const c = raw.get<MailerConf | null>('mailer', null);
    return c && typeof c.url === 'string' && c.url ? c : null;
  },
  device(): MailerDevice | null {
    const d = raw.get<MailerDevice | null>('mailer.device', null);
    return d && typeof d.key === 'string' && d.key.length >= 32 ? d : null;
  },
  setDevice(d: MailerDevice | null): void {
    if (d) raw.set('mailer.device', d);
    else raw.del('mailer.device');
  },
  setConf(c: MailerConf | null): void {
    if (c) raw.set('mailer', c);
    else raw.del('mailer');
  },
  prefs(): OutreachPrefs {
    const p = raw.get<Partial<OutreachPrefs>>('outreach', {});
    return { ...DEFAULT_PREFS, ...p, window: { ...DEFAULT_PREFS.window, ...(p.window || {}) }, brief: { ...DEFAULT_PREFS.brief, ...(p.brief || {}) }, follow: Array.isArray(p.follow) ? p.follow.slice(0, 2) : DEFAULT_PREFS.follow };
  },
  setPrefs(p: OutreachPrefs): void {
    raw.set('outreach', p);
  },
  /** Contacts you added or confirmed, by job. */
  contacts(jobId: string): Contact[] {
    return raw.get<Record<string, Contact[]>>('contacts', {})[jobId] || [];
  },
  setContacts(jobId: string, list: Contact[]): void {
    const all = raw.get<Record<string, Contact[]>>('contacts', {});
    if (list.length) all[jobId] = list.slice(0, 12);
    else delete all[jobId];
    const keys = Object.keys(all);
    // The oldest jobs drop off first past 400.
    for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete all[k];
    raw.set('contacts', all);
  },
  dnc(): string[] {
    return raw.get<string[]>('dnc', []);
  },
  setDnc(list: string[]): void {
    const clean = Array.from(new Set(list.map(normEntry).filter(Boolean)));
    raw.set('dnc', clean.slice(-3000));
  },
  seq(): number {
    return raw.get<number>('mailer.seq', 0) || 0;
  },
  setSeq(n: number): void {
    raw.set('mailer.seq', n);
  },
  /** Things that stay on this device only, such as a lookup service key. */
  local(): { hunter?: string } {
    return raw.get<{ hunter?: string }>('outreach.local', {});
  },
  setLocal(v: { hunter?: string }): void {
    raw.set('outreach.local', v);
  },
};

export function newMailId(): string {
  return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Whether an email still has something ahead of it: sending, a follow-up, or a reply to read. */
export function isOpen(m: Mail): boolean {
  return m.status === 'pending' || m.status === 'scheduled' || (m.status === 'sent' && !!m.nextAt);
}
