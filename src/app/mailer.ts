// Outreach, the moving parts: talking to your mailer (the small script in your own Google account), handing it the
// emails you approved, reading back what happened, Autopilot, and the shared do-not-contact list on the Shortlist
// server. The Outreach page, the compose sheet and the tracker all go through here.
import { outreach, newMailId, type Mail, type MailerConf, type MailerStatus, type OutreachPrefs } from './outreach-store.ts';
import { studioStore, type Variant } from './studio-store.ts';
import { buildKit, kitFiles } from '../studio/kit.ts';
import { checkText } from '../studio/truth.ts';
import { firstEmail, followUps, kindFor, type MailKind } from '../outreach/compose.ts';
import { emailsIn, mergeContacts, bestContact, siteDomain, usable, normEmail, nameFromAddress, type Contact } from '../outreach/contacts.ts';
import { stopsSequence, type ReplyKind } from '../outreach/replies.ts';
import { listed, normEntry, fingerprintsFor } from '../outreach/dnc.ts';
import { tzFor, validTz } from '../outreach/schedule.ts';
import { detailOf, rowById, logoOf } from './data.ts';
import { S, track, stageOf, trackedOf, cloudMode, softRender } from './main.ts';
import { call as cloudCall, session } from './cloud/api.ts';
import { raw } from './store.ts';
import { toast } from './ui.ts';
import type { Facts } from '../studio/facts.ts';
import type { Kit } from '../studio/kit.ts';

export class MailerError extends Error {
  constructor(
    message: string,
    public code = '',
  ) {
    super(message);
  }
}

// ---------- the connection ----------

const URL_OK = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
const DEV_OK = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?\/[A-Za-z0-9/_.-]*$/;

/** The web app link from Deploy, cleaned up; '' when it is not one. People often paste the /dev link or add a query. */
export function cleanMailerUrl(input: string): string {
  const s = String(input || '').trim().replace(/[?#].*$/, '').replace(/\/dev$/, '/exec').replace(/\/+$/, '');
  return URL_OK.test(s) || DEV_OK.test(s) ? s : '';
}

function randomKey(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

function deviceName(): string {
  const ua = navigator.userAgent || '';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iPhone' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return br + ' on ' + os;
}

export function myTz(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && validTz(tz) ? tz : 'Etc/UTC';
  } catch {
    return 'Etc/UTC';
  }
}

async function post<T>(url: string, op: string, body: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    // Plain text keeps this a simple request: Apps Script answers no CORS preflight.
    res = await fetch(url, { method: 'POST', body: JSON.stringify({ ...body, op }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', cache: 'no-store', credentials: 'omit' });
  } catch {
    throw new MailerError('Could not reach your mailer. Check your internet, and that the deployment has "Who has access" set to Anyone.', 'offline');
  }
  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  if (!data) throw new MailerError(res.status === 404 ? 'That link does not open your mailer. Copy the Web app URL from Deploy, Manage deployments.' : 'Your mailer did not answer. Check that the deployment runs as you and that "Who has access" is Anyone.', 'bad');
  if (data.ok !== true) throw new MailerError(typeof data.error === 'string' ? data.error : 'Your mailer said no.', typeof data.code === 'string' ? data.code : 'bad');
  return data as T;
}

/** Whether you have a mailer at all (set up on any of your devices). */
export function mailerSetUp(): boolean {
  return !!outreach.conf();
}

/** Whether this device can use the mailer. */
export function mailerReady(): boolean {
  const c = outreach.conf();
  const d = outreach.device();
  return !!(c && d && d.url === c.url);
}

async function mcall<T>(op: string, body: Record<string, unknown> = {}): Promise<T> {
  const c = outreach.conf();
  const d = outreach.device();
  if (!c || !d || d.url !== c.url) throw new MailerError('Connect this device to your mailer first.', 'unpaired');
  try {
    return await post<T>(c.url, op, { ...body, key: d.key });
  } catch (e) {
    if (e instanceof MailerError && (e.code === 'key' || e.code === 'unpaired')) {
      // The mailer no longer knows this device, for example after resetPairing.
      outreach.setDevice(null);
      emit();
    }
    throw e;
  }
}

export interface Hello {
  version: string;
  paired: boolean;
  account: string;
}

export async function hello(url: string): Promise<Hello> {
  return post<Hello & { ok: true }>(url, 'hello');
}

/** Connects this device. The first device needs only the link; later ones also need a code from a connected device. */
export async function connectMailer(input: string, code = ''): Promise<MailerStatus> {
  const url = cleanMailerUrl(input);
  if (!url) throw new MailerError('That is not a web app link. It looks like https://script.google.com/macros/s/.../exec', 'url');
  await hello(url);
  const key = randomKey();
  const name = deviceName();
  const r = await post<{ status: MailerStatus }>(url, 'pair', { key, code, device: name, tz: myTz() });
  const before = outreach.conf();
  if (!before || before.url !== url) outreach.setSeq(0);
  outreach.setDevice({ key, url, name });
  outreach.setConf({ url, account: r.status.account, pairedAt: before?.url === url ? before.pairedAt : Date.now(), status: r.status, statusAt: Date.now() });
  await pushSettings().catch(() => {});
  emit();
  runOutreach({ quiet: true });
  return r.status;
}

/** Forgets the mailer on this device only. The mailer and your other devices carry on. */
export async function disconnectHere(): Promise<void> {
  const d = outreach.device();
  if (d && mailerReady()) {
    try {
      const list = await devices();
      const me = list.find((x) => x.you);
      if (me) await mcall('forget', { device: me.id });
    } catch {
      /* forgotten here either way */
    }
  }
  outreach.setDevice(null);
  emit();
}

/** Forgets the mailer everywhere: your devices stop using it. The script stays in your Google account. */
export function removeMailer(): void {
  outreach.setDevice(null);
  outreach.setConf(null);
  outreach.setSeq(0);
  emit();
}

export async function inviteCode(): Promise<{ code: string; until: number }> {
  return mcall('invite');
}

export interface DeviceInfo {
  id: string;
  name: string;
  at: number;
  seen: number;
  you: boolean;
}

export async function devices(): Promise<DeviceInfo[]> {
  return (await mcall<{ devices: DeviceInfo[] }>('devices')).devices;
}

export async function forgetDevice(id: string): Promise<DeviceInfo[]> {
  return (await mcall<{ devices: DeviceInfo[] }>('forget', { device: id })).devices;
}

function saveStatus(st: MailerStatus): void {
  const c = outreach.conf();
  if (!c) return;
  const notice = st.pauseUntil ? 'Sending paused after bounces. It starts again ' + new Date(st.pauseUntil).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) + ', or resume it now.' : '';
  outreach.setConf({ ...c, account: st.account || c.account, status: st, statusAt: Date.now(), notice });
}

export async function refreshStatus(): Promise<MailerStatus> {
  const r = await mcall<{ status: MailerStatus }>('status');
  saveStatus(r.status);
  emit();
  return r.status;
}

/** Your name for the From line: from your facts, or your CV. */
export function fromName(): string {
  const f = studioStore.facts();
  return (f?.name || S.cv?.report.profile.name || '').trim().slice(0, 80);
}

/** Sends your sending choices to the mailer. */
export async function pushSettings(p: OutreachPrefs = outreach.prefs()): Promise<void> {
  if (!mailerReady()) return;
  const r = await mcall<{ status: MailerStatus }>('settings', { settings: { cap: p.cap, gapMin: p.gapMin, window: p.window, tz: myTz(), brief: { on: p.brief.on, hour: p.brief.hour }, fromName: fromName() } });
  saveStatus(r.status);
}

export async function setPaused(paused: boolean): Promise<void> {
  const r = await mcall<{ status: MailerStatus }>('settings', { settings: { paused } });
  saveStatus(r.status);
  emit();
}

export async function sendTest(): Promise<{ sameThread: boolean; gmailService: boolean }> {
  return mcall('test', { fromName: fromName() });
}

/** Asks the mailer to do its work now (send what is due, read replies) instead of waiting up to ten minutes. */
export async function checkNow(): Promise<void> {
  const r = await mcall<{ status: MailerStatus }>('check');
  saveStatus(r.status);
  await runOutreach({ quiet: true });
}

// ---------- listeners ----------

const listeners = new Set<() => void>();

export function onOutreach(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(): void {
  for (const fn of Array.from(listeners)) {
    try {
      fn();
    } catch {
      /* one page's repaint never stops another */
    }
  }
}

// ---------- the shared do-not-contact list ----------

function sharedOn(): boolean {
  return cloudMode() && !!session();
}

/** Asks the Shortlist server whether anyone asked not to be contacted at this address, and says you are writing. */
async function sharedClaim(to: string): Promise<{ ok: boolean; why?: string; others?: number }> {
  if (!sharedOn()) return { ok: true };
  try {
    const fp = await fingerprintsFor(to);
    return await cloudCall<{ ok: boolean; why?: string; others?: number }>('POST', '/outreach/claim', { h: [fp.email, fp.domain] });
  } catch {
    // The shared list is a courtesy: being offline never blocks your own email.
    return { ok: true };
  }
}

export async function sharedCheck(to: string): Promise<{ blocked?: string; others: number }> {
  if (!sharedOn()) return { others: 0 };
  try {
    const fp = await fingerprintsFor(to);
    const r = await cloudCall<{ blocked: Record<string, string>; others: Record<string, number> }>('POST', '/outreach/check', { h: [fp.email, fp.domain] });
    return { blocked: r.blocked[fp.email] || r.blocked[fp.domain], others: r.others[fp.email] || 0 };
  } catch {
    return { others: 0 };
  }
}

async function sharedReport(to: string, kind: 'optout' | 'bounce'): Promise<void> {
  if (!sharedOn()) return;
  try {
    const fp = await fingerprintsFor(to);
    await cloudCall('POST', '/outreach/report', { items: [{ h: fp.email, kind }] });
  } catch {
    /* best effort */
  }
}

export function blockedLocally(to: string): boolean {
  return listed(to, outreach.dnc());
}

export async function addDnc(entries: string[]): Promise<void> {
  const clean = entries.map(normEntry).filter(Boolean);
  if (!clean.length) return;
  outreach.setDnc([...outreach.dnc(), ...clean]);
  // Waiting emails to these addresses stop here too.
  const stop = outreach.mails().filter((m) => m.status === 'pending' && listed(m.to, clean));
  for (const m of stop) outreach.saveMail({ ...m, status: 'cancelled', error: 'On your do-not-contact list' });
  if (mailerReady()) await mcall('dnc', { add: clean }).catch(() => {});
  emit();
}

export async function removeDnc(entry: string): Promise<void> {
  const e = normEntry(entry);
  outreach.setDnc(outreach.dnc().filter((x) => x !== e));
  if (mailerReady()) await mcall('dnc', { remove: [e] }).catch(() => {});
  emit();
}

// ---------- contacts for a job ----------

interface SiteContacts {
  v: number;
  domains: Record<string, string[]>;
}
let siteP: Promise<SiteContacts | null> | null = null;

function loadSiteContacts(): Promise<SiteContacts | null> {
  if (!siteP) {
    siteP = fetch('data/contacts.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<SiteContacts>) : null))
      .catch(() => null);
  }
  return siteP;
}

/** The company's own site, as a domain, from the index. */
export function companyDomain(company: string): string {
  return siteDomain(logoOf(company));
}

/** Careers inboxes published on the company's own site, when the crawler found them. */
export async function siteContacts(company: string): Promise<Contact[]> {
  const d = companyDomain(company);
  if (!d) return [];
  const data = await loadSiteContacts();
  const list = data?.domains?.[d] || [];
  return list.filter(usable).map((email) => ({ email: normEmail(email), role: 'careers' as const, src: 'site' as const, from: 'Listed on ' + d }));
}

/** Every address Shortlist knows for a job: the posting, people you added, and the company's site. */
export async function contactsFor(jobId: string, company: string): Promise<Contact[]> {
  const d = await detailOf(jobId).catch(() => null);
  // A job pasted into the CV studio has its description there, often with "send your CV to ...".
  const v = studioStore.variantFor(jobId) || studioStore.variants().find((x) => x.id === jobId);
  const text = d ? [d.r || '', d.d || ''].join('\n') : v?.job.text || '';
  return mergeContacts(emailsIn(text), outreach.contacts(jobId), await siteContacts(company));
}

/** Checks a domain takes email at all (it has MX records), with public DNS over HTTPS. */
export async function domainTakesMail(domain: string): Promise<boolean | null> {
  const d = siteDomain(domain);
  if (!d) return false;
  const ask = async (url: string, headers: Record<string, string> = {}) => {
    const r = await fetch(url, { headers, cache: 'no-store', credentials: 'omit' });
    if (!r.ok) throw new Error('dns');
    const j = (await r.json()) as { Status: number; Answer?: { type: number }[] };
    if (j.Status === 3) return false;
    return !!j.Answer?.some((a) => a.type === 15);
  };
  try {
    return await ask('https://dns.google/resolve?name=' + encodeURIComponent(d) + '&type=MX');
  } catch {
    try {
      return await ask('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(d) + '&type=MX', { Accept: 'application/dns-json' });
    } catch {
      return null;
    }
  }
}

// ---------- kits for email ----------

export interface JobRef {
  id: string;
  title: string;
  company: string;
  country?: string;
  loc?: string;
}

/** The job behind a tracker card or a kit, with its country for the recipient's time zone. */
export function jobRef(jobId: string, fallback?: Partial<JobRef>): JobRef {
  const r = rowById(jobId);
  const t = trackedOf(jobId);
  const v = studioStore.variantFor(jobId) || studioStore.variants().find((x) => x.id === jobId);
  return {
    id: jobId,
    title: r?.title || t?.title || v?.job.title || fallback?.title || 'the role',
    company: r?.company || t?.company || v?.job.company || fallback?.company || '',
    country: r?.countries?.[0] || fallback?.country,
    loc: r?.loc || t?.loc || v?.job.location || fallback?.loc,
  };
}

/** The tailored kit for a job, made now from the posting when there is none yet. Null without facts or a description. */
export async function kitForJob(job: JobRef): Promise<{ f: Facts; v: Variant; kit: Kit } | null> {
  const f = studioStore.facts();
  if (!f) return null;
  let v = studioStore.variantFor(job.id) || studioStore.variants().find((x) => x.id === job.id);
  if (!v) {
    const d = await detailOf(job.id).catch(() => null);
    const text = [d?.r ? 'Requirements\n' + d.r : '', d?.d || ''].join('\n').trim();
    if (text.length < 60) return null;
    const now = Math.floor(Date.now() / 1000);
    v = { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), jobId: job.id, job: { id: job.id, title: job.title, company: job.company, text, url: d?.a || d?.u, location: job.loc }, createdAt: now, updatedAt: now, status: 'draft', opts: {}, tone: studioStore.prefs().tone };
    studioStore.saveVariant(v);
  }
  return { f, v, kit: buildKit(f, v) };
}

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The tailored CV as a PDF for the email, made fresh from the kit. */
function attachmentFor(m: Mail): { name: string; type: string; b64: string } | null {
  if (!m.attach || !m.kitId) return null;
  const f = studioStore.facts();
  const v = studioStore.variants().find((x) => x.id === m.kitId);
  if (!f || !v) return null;
  const kit = buildKit(f, v);
  if (!kit.truth.ok) return null;
  const files = kitFiles(kit, f, v.job.company || '', studioStore.prefs());
  return { name: files.cvName, type: 'application/pdf', b64: b64(files.cv) };
}

// ---------- making emails ----------

export interface DraftInput {
  job: JobRef;
  to: Contact;
  kind?: MailKind;
  subject: string;
  body: string;
  follow: { days: number; body: string }[];
  attach: boolean;
  kitId?: string;
  auto?: boolean;
  /** Wait this long before it may go out, so you can still cancel it. */
  delayMin?: number;
}

/** The time zone your email goes out in: the recipient's, from the job's country, when you chose their hours. */
export function recipientTz(job: JobRef): string {
  return outreach.prefs().theirHours ? tzFor(job.country, myTz()) : myTz();
}

export function makeMail(d: DraftInput): Mail {
  const now = Date.now();
  return {
    id: d.auto ? 'ap-' + d.job.id.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 60) : newMailId(),
    jobId: d.job.id,
    kitId: d.kitId,
    title: d.job.title,
    company: d.job.company,
    country: d.job.country,
    to: normEmail(d.to.email),
    name: d.to.name,
    role: d.to.role,
    src: d.to.src,
    kind: d.kind || kindFor(d.to.role, !!d.to.apply, !!stageOf(d.job.id) && stageOf(d.job.id) !== 'saved'),
    subject: d.subject.trim(),
    body: d.body.trim(),
    attach: d.attach && !!d.kitId,
    follow: d.follow.filter((x) => x.body.trim()).slice(0, 2).map((x, i) => ({ kind: i ? 'followup2' : 'followup1', days: Math.max(1, Math.min(30, Math.round(x.days))), body: x.body.trim() })),
    tz: recipientTz(d.job),
    status: 'pending',
    auto: d.auto || undefined,
    createdAt: now,
    updatedAt: now,
    sendAfter: d.delayMin ? now + d.delayMin * 60000 : undefined,
  };
}

/** Saves an approved email and hands it to the mailer. */
export async function approve(m: Mail): Promise<Mail> {
  if (blockedLocally(m.to)) throw new MailerError('That address is on your do-not-contact list.', 'dnc');
  outreach.saveMail(m);
  emit();
  if (mailerReady()) await queuePending();
  return outreach.mails().find((x) => x.id === m.id) || m;
}

let queueing: Promise<number> | null = null;

/** Hands approved emails to the mailer, five at a time, each checked against the shared list first. */
export function queuePending(): Promise<number> {
  if (!queueing) queueing = doQueue().finally(() => (queueing = null));
  return queueing;
}

async function doQueue(): Promise<number> {
  if (!mailerReady()) return 0;
  let n = 0;
  for (let round = 0; round < 6; round++) {
    const pend = outreach.mails().filter((m) => m.status === 'pending').slice(0, 5);
    if (!pend.length) break;
    const items: Record<string, unknown>[] = [];
    const sending: Mail[] = [];
    for (const m of pend) {
      if (blockedLocally(m.to)) {
        outreach.saveMail({ ...m, status: 'cancelled', error: 'On your do-not-contact list' });
        continue;
      }
      const shared = await sharedClaim(m.to);
      if (!shared.ok) {
        const why = shared.why === 'optout' ? 'This person asked Shortlist users not to contact them.' : shared.why === 'bounce' ? 'This address bounced for another Shortlist user.' : 'Several Shortlist users wrote to this address this week. Try another contact, or wait a few days.';
        outreach.saveMail({ ...m, status: shared.why === 'busy' ? 'failed' : 'cancelled', error: why });
        continue;
      }
      items.push({ id: m.id, to: m.to, subject: m.subject, body: m.body, tz: m.tz, after: m.sendAfter || 0, follow: m.follow.map((f) => ({ days: f.days, body: f.body })), attach: attachmentFor(m) });
      sending.push(m);
    }
    if (!items.length) continue;
    const r = await mcall<{ accepted: { id: string; plannedAt: number }[]; rejected: { id: string; why: string; message: string }[] }>('queue', { items, fromName: fromName() });
    const byId = new Map(sending.map((m) => [m.id, m]));
    const done: Mail[] = [];
    for (const a of r.accepted) {
      const m = byId.get(a.id);
      if (m) done.push({ ...latest(m), status: latest(m).status === 'pending' ? 'scheduled' : latest(m).status, plannedAt: a.plannedAt || latest(m).plannedAt });
      n++;
    }
    for (const x of r.rejected) {
      const m = byId.get(x.id);
      if (m) done.push({ ...latest(m), status: x.why === 'dnc' ? 'cancelled' : 'failed', error: x.message });
    }
    outreach.saveMails(done);
  }
  emit();
  return n;
}

function latest(m: Mail): Mail {
  return outreach.mails().find((x) => x.id === m.id) || m;
}

/** Cancels an email that has not gone out, or stops the follow-ups of one that has. */
export async function cancelMail(id: string): Promise<void> {
  const m = outreach.mails().find((x) => x.id === id);
  if (!m) return;
  if (m.status === 'pending') {
    outreach.saveMail({ ...m, status: 'cancelled', error: undefined });
    emit();
    return;
  }
  if (mailerReady()) await mcall('cancel', { ids: [id] });
  await runOutreach({ quiet: true });
}

// ---------- reading back what happened ----------

interface MailerEvent {
  s: number;
  t: string;
  id: string;
  at: number;
  plannedAt?: number;
  thread?: string;
  nextAt?: number;
  step?: number;
  kind?: ReplyKind;
  why?: string;
  snippet?: string;
  from?: string;
  error?: string;
  until?: number;
  what?: string;
}

/** Applies the mailer's events to your emails. Each email remembers the last event it took, so nothing runs twice. */
export function applyEvents(events: MailerEvent[]): { changed: number; moved: string[] } {
  const all = outreach.mails();
  const byId = new Map(all.map((m) => [m.id, { ...m }]));
  const changed = new Map<string, Mail>();
  const moved: string[] = [];
  const optouts: string[] = [];
  const reports: { to: string; kind: 'optout' | 'bounce' }[] = [];
  const prefs = outreach.prefs();
  for (const e of events) {
    if (e.t === 'paused') continue;
    const m = byId.get(e.id);
    if (!m) continue;
    const seen = m.seen || [];
    if (seen.includes(e.s)) continue;
    m.seen = [...seen, e.s].slice(-24);
    switch (e.t) {
      case 'queued':
        if (m.status === 'pending') m.status = 'scheduled';
        m.plannedAt = e.plannedAt || m.plannedAt;
        break;
      case 'sent':
        m.status = m.status === 'replied' || m.status === 'bounced' ? m.status : 'sent';
        m.sentAt = e.at;
        m.thread = e.thread;
        m.nextAt = e.nextAt || 0;
        m.steps = 0;
        m.error = undefined;
        break;
      case 'followup': {
        m.steps = Math.max(m.steps || 0, e.step || 0);
        m.nextAt = m.status === 'sent' ? e.nextAt || 0 : 0;
        const f = m.follow[(e.step || 1) - 1];
        if (f) f.sentAt = e.at;
        break;
      }
      case 'reply': {
        const kind = (e.kind || 'other') as ReplyKind;
        // An automatic reply never hides a real one.
        if (kind !== 'auto' || !m.reply || m.reply.kind === 'auto') m.reply = { at: e.at, kind, why: e.why, snippet: e.snippet || '', from: e.from };
        if (stopsSequence(kind) && (m.status === 'sent' || m.status === 'scheduled')) {
          m.status = 'replied';
          m.nextAt = 0;
        }
        if (kind === 'interview' && prefs.autoMove && m.jobId) {
          const st = stageOf(m.jobId);
          if (st !== 'interview' && st !== 'offer' && st !== 'closed') {
            track({ id: m.jobId, title: m.title, company: m.company }, 'interview');
            moved.push(m.company || m.title);
          }
        }
        if (kind === 'optout') {
          optouts.push(m.to);
          reports.push({ to: m.to, kind: 'optout' });
        }
        break;
      }
      case 'bounce':
        m.status = 'bounced';
        m.nextAt = 0;
        m.error = e.why ? 'Bounced: ' + e.why.slice(0, 160) : 'Bounced';
        reports.push({ to: m.to, kind: 'bounce' });
        break;
      case 'failed':
        if (e.step) m.error = 'Follow-up ' + e.step + ' did not go out yet: ' + (e.error || '') + ' It will try again.';
        else {
          m.status = 'failed';
          m.error = e.error || 'Gmail did not send it.';
        }
        break;
      case 'cancelled':
        if (m.status !== 'sent' && m.status !== 'replied') m.status = 'cancelled';
        m.nextAt = 0;
        if (e.why === 'dnc') m.error = 'On your do-not-contact list';
        break;
      case 'stopped':
        m.nextAt = 0;
        m.follow = m.follow.filter((f) => f.sentAt);
        break;
      default:
        break;
    }
    changed.set(m.id, m);
  }
  if (changed.size) outreach.saveMails(Array.from(changed.values()));
  if (optouts.length) outreach.setDnc([...outreach.dnc(), ...optouts]);
  for (const r of reports) sharedReport(r.to, r.kind);
  return { changed: changed.size, moved };
}

async function pump(): Promise<{ changed: number; moved: string[] }> {
  let since = outreach.seq();
  let changed = 0;
  const moved: string[] = [];
  for (let i = 0; i < 12; i++) {
    const r = await mcall<{ seq: number; first: number; events: MailerEvent[]; more: boolean }>('events', { since });
    // A new mailer starts counting again: read it from the start.
    if (r.seq < since) {
      since = 0;
      continue;
    }
    if (r.events.length) {
      const a = applyEvents(r.events);
      changed += a.changed;
      moved.push(...a.moved);
    }
    since = r.more && r.events.length ? r.events[r.events.length - 1].s : r.seq;
    outreach.setSeq(since);
    for (const e of r.events) if (e.t === 'paused') toast('Sending paused for today after three bounces. Check the addresses in Outreach.');
    if (!r.more) break;
  }
  return { changed, moved };
}

let running: Promise<void> | null = null;
let lastRun = 0;

/** One round: read what happened, hand over approved emails, and run Autopilot. Safe to call often. */
export function runOutreach(o: { quiet?: boolean } = {}): Promise<void> {
  if (!running) running = doRun(o).finally(() => (running = null));
  return running;
}

async function doRun(o: { quiet?: boolean }): Promise<void> {
  if (!mailerReady()) return;
  lastRun = Date.now();
  try {
    const p = await pump();
    if (p.moved.length) toast(p.moved.length === 1 ? p.moved[0] + ' wants to talk. It moved to Interview on your tracker.' : p.moved.length + ' replies want to talk. They moved to Interview on your tracker.');
    await autopilot();
    await queuePending();
    // The morning email picks matches from your CV and tracker: refresh what the mailer knows once a day.
    const local = raw.get<LocalState & { briefAt?: number }>('outreach.local', {});
    if (outreach.prefs().brief.on && Date.now() - (local.briefAt || 0) > 20 * 3600000) {
      await pushBrief().catch(() => {});
      raw.set('outreach.local', { ...raw.get<LocalState>('outreach.local', {}), briefAt: Date.now() });
    }
    const c = outreach.conf();
    if (!c?.statusAt || Date.now() - c.statusAt > 60000) await refreshStatus().catch(() => {});
    if (p.changed || p.moved.length) softRender();
  } catch (e) {
    if (!o.quiet) toast((e as Error).message);
  } finally {
    emit();
  }
}

let loop = 0;

/** Keeps outreach up to date while Shortlist is open: every three minutes, and when you come back to the tab. */
export function startOutreachLoop(): void {
  if (loop) return;
  loop = window.setInterval(() => {
    if (document.visibilityState === 'visible') runOutreach({ quiet: true });
  }, 180000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastRun > 60000) runOutreach({ quiet: true });
  });
  runOutreach({ quiet: true });
}

// ---------- Autopilot ----------

interface LocalState {
  hunter?: string;
  tried?: Record<string, number>;
}

function tried(): Record<string, number> {
  return (raw.get<LocalState>('outreach.local', {}).tried || {}) as Record<string, number>;
}

function markTried(jobId: string, why: string): void {
  const s = raw.get<LocalState>('outreach.local', {});
  const t = { ...(s.tried || {}) };
  t[jobId] = Date.now();
  const keys = Object.keys(t);
  for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete t[k];
  raw.set('outreach.local', { ...s, tried: t });
  autopilotLog.unshift({ jobId, why, at: Date.now() });
  autopilotLog.length = Math.min(autopilotLog.length, 30);
}

/** What Autopilot skipped this session, and why, for the Outreach page. */
export const autopilotLog: { jobId: string; why: string; at: number }[] = [];

/** For each job you applied to since Autopilot came on: the best address, a truthful email and its follow-ups. */
async function autopilot(): Promise<number> {
  const p = outreach.prefs();
  if (!p.auto || !p.autoSince || !mailerReady()) return 0;
  const f = studioStore.facts();
  if (!f) return 0;
  // Tracker times are whole seconds: compare in whole seconds, so a job applied in the same second still counts.
  const since = Math.floor(Math.max(p.autoSince, Date.now() - 3 * 86400000) / 1000);
  const mails = outreach.mails();
  const done = tried();
  let n = 0;
  for (const t of S.saved) {
    if (n >= 8) break;
    if (t.stage !== 'applied' || (t.moved || t.at) < since || done[t.id]) continue;
    if (mails.some((m) => m.jobId === t.id)) continue;
    const job = jobRef(t.id, { title: t.title, company: t.company, loc: t.loc });
    const contacts = (await contactsFor(t.id, job.company)).filter((c) => !c.guess && (c.src === 'post' || c.src === 'site' || c.src === 'you') && !blockedLocally(c.email));
    const to = bestContact(contacts);
    if (!to) {
      markTried(t.id, 'No email address in the posting or on the company site.');
      continue;
    }
    const k = await kitForJob(job);
    if (!k) {
      markTried(t.id, 'The posting has no description to write from.');
      continue;
    }
    const who = { name: to.name || nameFromAddress(to.email), role: to.role };
    const kind = kindFor(to.role, !!to.apply, true);
    const first = firstEmail(k.f, k.kit.t, kind, who);
    const ctx = { jobTitle: job.title, company: job.company, allowJobTitle: true };
    const ups = followUps(k.f, k.kit.t, who);
    const texts = [first.body, ...ups.map((u) => u.body)];
    if (texts.some((x) => !checkText(x, k.f, ctx).ok)) {
      markTried(t.id, 'The truth check stopped the email. Write it yourself from the job.');
      continue;
    }
    const m = makeMail({
      job,
      to,
      kind,
      subject: first.subject,
      body: first.body,
      follow: p.follow.map((days, i) => ({ days, body: ups[i]?.body || '' })),
      attach: p.attach,
      kitId: k.v.id,
      auto: true,
      delayMin: p.delayMin,
    });
    if (outreach.mails().some((x) => x.id === m.id)) continue;
    outreach.saveMail(m);
    markTried(t.id, 'Email to ' + m.to + ' waits ' + Math.round(p.delayMin / 60) + ' hours so you can check it.');
    n++;
  }
  return n;
}

/** Turns Autopilot on or off. It only writes for jobs you apply to from now on. */
export function setAutopilot(on: boolean): void {
  const p = outreach.prefs();
  outreach.setPrefs({ ...p, auto: on, autoSince: on ? Date.now() : p.autoSince });
  emit();
  if (on) runOutreach({ quiet: true });
}

// ---------- the morning email ----------

/** What the mailer needs to pick your morning matches: your CV summary, where you can work, and links back here. */
export async function pushBrief(): Promise<void> {
  if (!mailerReady()) return;
  const p = outreach.prefs();
  if (!p.brief.on) {
    await mcall('profile', { profile: null });
    await pushSettings(p);
    return;
  }
  const base = location.href.replace(/#.*$/, '').replace(/[^/]*$/, '');
  const jobs: Record<string, string> = {};
  for (const m of outreach.mails().slice(0, 150)) jobs[m.id] = m.title + (m.company ? ' at ' + m.company : '');
  const interviews = S.saved
    .filter((t) => t.stage === 'interview' && t.interviewAt && t.interviewAt > Date.now())
    .slice(0, 10)
    .map((t) => ({ title: t.title, company: t.company, at: t.interviewAt! }));
  const profile = {
    app: base,
    data: base + 'data/',
    name: (fromName().split(/\s+/)[0] || '').slice(0, 30),
    cv: S.cv?.summary || null,
    countries: S.work?.countries || [],
    min: p.brief.min,
    hidden: Array.from(S.hiddenCo).slice(-300),
    tracked: S.saved.map((t) => t.id).slice(0, 500),
    jobs,
    interviews,
  };
  await mcall('profile', { profile });
  await pushSettings(p);
}

export type { MailerConf, MailerStatus };
