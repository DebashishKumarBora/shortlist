// When an email may go out: inside the recipient's working hours on a working day, a few minutes apart, and never
// more than your daily limit. The mailer in your Google account runs this same code, built into it, so the app's
// "goes out at" and the real send time agree.

export interface SendWindow {
  /** Local hour the window opens, 0 to 23. */
  start: number;
  /** Local hour the window closes, 1 to 24. */
  end: number;
  /** Days of the week that count, 0 is Sunday. */
  days: number[];
}

export const DEFAULT_WINDOW: SendWindow = { start: 9, end: 17, days: [1, 2, 3, 4, 5] };

/** The time zone a country mostly works in. A country with several takes its biggest business hub. */
export const TZ_BY_COUNTRY: Record<string, string> = {
  IN: 'Asia/Kolkata', US: 'America/New_York', CA: 'America/Toronto', GB: 'Europe/London', IE: 'Europe/Dublin', DE: 'Europe/Berlin',
  FR: 'Europe/Paris', NL: 'Europe/Amsterdam', BE: 'Europe/Brussels', ES: 'Europe/Madrid', PT: 'Europe/Lisbon', IT: 'Europe/Rome',
  PL: 'Europe/Warsaw', SE: 'Europe/Stockholm', NO: 'Europe/Oslo', DK: 'Europe/Copenhagen', FI: 'Europe/Helsinki', CH: 'Europe/Zurich',
  AT: 'Europe/Vienna', CZ: 'Europe/Prague', RO: 'Europe/Bucharest', GR: 'Europe/Athens', TR: 'Europe/Istanbul', IL: 'Asia/Jerusalem',
  AE: 'Asia/Dubai', SA: 'Asia/Riyadh', QA: 'Asia/Qatar', EG: 'Africa/Cairo', ZA: 'Africa/Johannesburg', NG: 'Africa/Lagos', KE: 'Africa/Nairobi',
  PK: 'Asia/Karachi', BD: 'Asia/Dhaka', LK: 'Asia/Colombo', NP: 'Asia/Kathmandu', SG: 'Asia/Singapore', MY: 'Asia/Kuala_Lumpur',
  ID: 'Asia/Jakarta', TH: 'Asia/Bangkok', VN: 'Asia/Ho_Chi_Minh', PH: 'Asia/Manila', HK: 'Asia/Hong_Kong', CN: 'Asia/Shanghai',
  TW: 'Asia/Taipei', JP: 'Asia/Tokyo', KR: 'Asia/Seoul', AU: 'Australia/Sydney', NZ: 'Pacific/Auckland', BR: 'America/Sao_Paulo',
  MX: 'America/Mexico_City', AR: 'America/Argentina/Buenos_Aires', CL: 'America/Santiago', CO: 'America/Bogota', PE: 'America/Lima',
};

export interface LocalTime {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  /** Day of the week, 0 is Sunday. */
  dow: number;
}

type PartsFn = (ms: number, tz: string) => LocalTime;

const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const fmtCache = new Map<string, Intl.DateTimeFormat>();

/** The wall clock in a time zone, from the browser's (or the mailer's) own time zone tables. */
function intlParts(ms: number, tz: string): LocalTime {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short', hourCycle: 'h23' });
    fmtCache.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour % 24, mm: +p.minute, dow: DOW[p.weekday] ?? new Date(ms).getUTCDay() };
}

let partsFn: PartsFn = intlParts;

/** Lets the mailer use Apps Script's own date formatting where Intl time zones are not available. */
export function setPartsFn(fn: PartsFn | null): void {
  partsFn = fn || intlParts;
}

export function validTz(tz: string): boolean {
  try {
    partsFn(Date.now(), tz);
    return true;
  } catch {
    return false;
  }
}

export function localTime(ms: number, tz: string): LocalTime {
  try {
    return partsFn(ms, tz);
  } catch {
    return partsFn(ms, 'UTC');
  }
}

/** The instant a wall-clock time happens in a time zone. Close to daylight saving changes it is off by at most an hour. */
export function atLocal(y: number, m: number, d: number, hh: number, mm: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const t = localTime(guess, tz);
  const offset = Date.UTC(t.y, t.m - 1, t.d, t.hh, t.mm) - guess;
  return guess - offset;
}

/** The first moment at or after "from" that falls inside the window, in that time zone. */
export function nextSlot(from: number, tz: string, w: SendWindow = DEFAULT_WINDOW): number {
  const days = w.days && w.days.length ? w.days : DEFAULT_WINDOW.days;
  const start = Math.max(0, Math.min(23, Math.floor(w.start)));
  const end = Math.max(start + 1, Math.min(24, Math.floor(w.end)));
  let t = from;
  for (let i = 0; i < 16; i++) {
    const l = localTime(t, tz);
    if (days.includes(l.dow) && l.hh >= start && l.hh < end) return t;
    // Later today, or the window's opening on the next day.
    if (days.includes(l.dow) && l.hh < start) {
      t = atLocal(l.y, l.m, l.d, start, 0, tz);
      continue;
    }
    const next = new Date(Date.UTC(l.y, l.m - 1, l.d) + 86400000);
    t = atLocal(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), start, 0, tz);
  }
  return from;
}

/** "n" working days after a moment, at the same local time, clock changes included. */
export function addWorkingDays(ms: number, n: number, tz: string, days: number[] = DEFAULT_WINDOW.days): number {
  const l = localTime(ms, tz);
  let date = Date.UTC(l.y, l.m - 1, l.d);
  let left = Math.max(0, Math.round(n));
  let guard = 0;
  while (left > 0 && guard++ < 60) {
    date += 86400000;
    if (days.includes(new Date(date).getUTCDay())) left--;
  }
  const d = new Date(date);
  return atLocal(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), l.hh, l.mm, tz);
}

/** The recipient's time zone from the job's country, or yours when it is not known. */
export function tzFor(country: string | undefined, fallback: string): string {
  const tz = country ? TZ_BY_COUNTRY[country.toUpperCase()] : '';
  return tz && validTz(tz) ? tz : fallback;
}

/** A time a person reads easily, in their own zone: "Tue 10:40". */
export function shortWhen(ms: number, tz: string, now = Date.now()): string {
  const l = localTime(ms, tz);
  const n = localTime(now, tz);
  const hm = String(l.hh).padStart(2, '0') + ':' + String(l.mm).padStart(2, '0');
  if (l.y === n.y && l.m === n.m && l.d === n.d) return 'today ' + hm;
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (ms - now < 6 * 86400000 && ms > now ? names[l.dow] : l.d + ' ' + months[l.m - 1]) + ' ' + hm;
}
