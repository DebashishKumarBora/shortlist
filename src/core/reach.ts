// Who can apply: for a remote job, which countries it hires in. Read from the location first, then the description.
// Output is a list of country codes and region keys ('*' means anywhere), the places it rules out, how sure we are,
// the working hours it asks for, and the words that show it.
import { kb } from './kb.ts';
import type { Area } from './types.ts';

export interface Reach {
  /** Countries (ISO codes) and regions ('@APAC', '@EMEA'...) the job hires in. '*' means anywhere. Empty when not stated. */
  allow: string[];
  /** Countries or regions the posting rules out: "anywhere except India", "we cannot hire in Brazil". */
  deny?: string[];
  /** Working hours the job asks for, as a window of UTC offsets in hours. */
  tz?: [number, number];
  /** How the hours are meant. 's': you must live in that window ("located in a US time zone", "UTC+5 to UTC+9").
   *  'r': you must work those hours ("working hours 10am to 7pm IST"). Not set: only mentioned. */
  tzk?: 's' | 'r';
  /** 2: stated in the location. 1: stated in the description. 0: not stated. */
  how: 0 | 1 | 2;
  /** True when the only clues are indirect, such as US-only benefits. */
  weak?: boolean;
  /** The words in the posting that show it. */
  ev?: string;
}

export const REGIONS: Record<string, { label: string; areas: Area[]; members?: string[] }> = {
  '@APAC': { label: 'Asia Pacific', areas: ['apac', 'in'] },
  '@ASIA': { label: 'Asia', areas: ['apac', 'in'] },
  '@SASIA': { label: 'South Asia', areas: ['in', 'apac'], members: ['IN', 'PK', 'BD', 'LK', 'NP', 'BT', 'MV', 'AF'] },
  '@SEA': { label: 'Southeast Asia', areas: ['apac'], members: ['SG', 'MY', 'ID', 'TH', 'VN', 'PH', 'MM', 'KH'] },
  '@EASIA': { label: 'East Asia', areas: ['apac'], members: ['CN', 'JP', 'KR', 'TW', 'HK', 'MN', 'KP'] },
  '@CASIA': { label: 'Central Asia', areas: ['apac'], members: ['KZ', 'UZ'] },
  '@ANZ': { label: 'Australia and New Zealand', areas: ['apac'], members: ['AU', 'NZ'] },
  '@IMEA': { label: 'India, Middle East and Africa', areas: ['in', 'mea'] },
  '@EMEA': { label: 'EMEA', areas: ['uk', 'eu', 'mea'] },
  '@EUROPE': { label: 'Europe', areas: ['uk', 'eu'] },
  '@EU': { label: 'the EU', areas: ['eu'] },
  '@DACH': { label: 'DACH', areas: ['eu'], members: ['DE', 'AT', 'CH'] },
  '@NORDICS': { label: 'the Nordics', areas: ['eu'], members: ['SE', 'NO', 'DK', 'FI', 'IS'] },
  '@BENELUX': { label: 'Benelux', areas: ['eu'], members: ['BE', 'NL', 'LU'] },
  '@MEA': { label: 'the Middle East and Africa', areas: ['mea'] },
  '@GCC': { label: 'the Gulf', areas: ['mea'], members: ['AE', 'SA', 'QA', 'KW', 'BH', 'OM'] },
  '@NA': { label: 'North America', areas: ['us', 'ca'], members: ['US', 'CA', 'PR'] },
  '@AMER': { label: 'the Americas', areas: ['us', 'ca', 'latam'] },
  '@LATAM': { label: 'Latin America', areas: ['latam'] },
};

let memberCache: Map<string, Set<string>> | null = null;

/** Countries in a region key. */
export function regionMembers(key: string): Set<string> {
  if (!memberCache) {
    memberCache = new Map();
    const K = kb();
    const byArea = (areas: Area[]) => new Set(Array.from(K.countries.values()).filter((c) => areas.includes(c.area)).map((c) => c.cc));
    for (const [k, r] of Object.entries(REGIONS)) {
      let set = r.members ? new Set(r.members) : byArea(r.areas);
      if (k === '@ASIA') set = new Set(Array.from(set).filter((c) => !['AU', 'NZ'].includes(c)));
      if (k === '@EU') set = new Set(Array.from(set).filter((c) => !['GB', 'CH', 'NO', 'IS', 'UA', 'MD', 'BY', 'RS', 'BA', 'MK', 'AL', 'ME', 'TR', 'GE', 'AM', 'AZ', 'RU'].includes(c)));
      memberCache.set(k, set);
    }
  }
  return memberCache.get(key) || new Set();
}

/** Does this reach include one of these countries? */
export function reachIncludes(allow: string[], countries: string[]): boolean {
  for (const a of allow) {
    if (a === '*') return true;
    if (a[0] === '@') {
      const m = regionMembers(a);
      if (countries.some((c) => m.has(c))) return true;
    } else if (countries.includes(a)) return true;
  }
  return false;
}

/** Is this one country ruled out by a deny list of countries and regions? */
export function deniedIn(deny: string[] | undefined, cc: string): boolean {
  if (!deny || !deny.length) return false;
  return deny.some((d) => d === cc || (d[0] === '@' && regionMembers(d).has(cc)));
}

/** Areas (index shards) a reach belongs to. Anywhere and unknown go to the 'remote' shard. */
export function reachAreas(allow: string[]): Area[] {
  const K = kb();
  const out = new Set<Area>();
  for (const a of allow) {
    if (a === '*') out.add('remote');
    else if (a[0] === '@') for (const x of REGIONS[a]?.areas || []) out.add(x);
    else {
      const c = K.countries.get(a);
      if (c) out.add(c.area);
    }
  }
  if (!out.size) out.add('remote');
  return Array.from(out);
}

export function reachLabel(allow: string[]): string {
  if (!allow.length) return '';
  if (allow.includes('*')) return 'anywhere';
  const K = kb();
  const names = allow.map((a) => (a[0] === '@' ? REGIONS[a]?.label || a : a === 'US' ? 'US' : a === 'GB' ? 'UK' : K.countries.get(a)?.name || a));
  if (names.length === 1) return names[0];
  if (names.length === 2) return names[0] + ' or ' + names[1];
  return names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1];
}

// ---------- reading places and regions out of a phrase ----------

interface Matcher {
  re: RegExp;
  code: string;
}

interface Matchers {
  regions: Matcher[];
  global: RegExp;
  ci: RegExp;
  cs: RegExp;
  ciMap: Map<string, string>;
  csMap: Map<string, string>;
  states: RegExp;
  stateCodes: RegExp;
  otherStates: RegExp | null;
  otherStateMap: Map<string, string>;
  demonym: RegExp;
}

let matchers: Matchers | null = null;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "Indian nationals", "American citizens", "UK residents": a country, said through its people.
export const DEMONYMS: Record<string, string> = {
  indian: 'IN', american: 'US', british: 'GB', canadian: 'CA', australian: 'AU', german: 'DE', french: 'FR', dutch: 'NL', irish: 'IE',
  spanish: 'ES', italian: 'IT', polish: 'PL', brazilian: 'BR', mexican: 'MX', singaporean: 'SG', filipino: 'PH', pakistani: 'PK',
  bangladeshi: 'BD', 'sri lankan': 'LK', nepali: 'NP', nepalese: 'NP', emirati: 'AE', saudi: 'SA', japanese: 'JP', chinese: 'CN', swiss: 'CH',
  swedish: 'SE', norwegian: 'NO', danish: 'DK', finnish: 'FI', portuguese: 'PT', austrian: 'AT', belgian: 'BE', israeli: 'IL', turkish: 'TR',
  egyptian: 'EG', nigerian: 'NG', kenyan: 'KE', 'south african': 'ZA', 'new zealand': 'NZ', korean: 'KR', vietnamese: 'VN', indonesian: 'ID',
  malaysian: 'MY', thai: 'TH', russian: 'RU', ukrainian: 'UA', romanian: 'RO', european: '@EUROPE',
};
const PEOPLE = 'nationals?|citizens?|residents?|passport holders?|passports?|candidates|applicants|talent|employees|engineers|developers|professionals|people|workers|contractors|freelancers|students|graduates|companies|company|entities|entity|work permit holders?';

function M(): Matchers {
  if (matchers) return matchers;
  const K = kb();
  const regions: Matcher[] = [
    { re: /\b(?:imea|india,? (?:the )?middle east,? (?:and|&) africa)\b/i, code: '@IMEA' },
    { re: /\bemea\b/i, code: '@EMEA' },
    { re: /\b(?:apac|apj|asia[- ]?pac(?:ific)?|asia and (?:the )?pacific)\b/i, code: '@APAC' },
    { re: /\bsouth[- ]?east(?:ern)? asia|\basean\b/i, code: '@SEA' },
    { re: /\bsouth asia(?:n)?\b|\bsaarc\b|\bindian subcontinent\b/i, code: '@SASIA' },
    { re: /\b(?:north[- ]?east(?:ern)?|east(?:ern)?|north(?:ern)?) asia\b|\bgreater china\b/i, code: '@EASIA' },
    { re: /\bwest(?:ern)? asia\b/i, code: '@MEA' },
    { re: /\bcentral asia\b/i, code: '@CASIA' },
    { re: /\b(?:anz|australia (?:and|&) new zealand|oceania)\b/i, code: '@ANZ' },
    { re: /\b(?:latam|latin america|south america|central america)\b/i, code: '@LATAM' },
    { re: /\bnorth(?:ern)? america(?:n)?\b/i, code: '@NA' },
    { re: /\b(?:the )?americas\b|\bamer\b/i, code: '@AMER' },
    { re: /\b(?:mena|middle east|mideast)\b/i, code: '@MEA' },
    { re: /\b(?:gcc|gulf (?:region|countries|states))\b/i, code: '@GCC' },
    { re: /\bafrica\b/i, code: '@MEA' },
    { re: /\bdach\b/i, code: '@DACH' },
    { re: /\b(?:nordics?|scandinavia(?:n)?)\b/i, code: '@NORDICS' },
    { re: /\bbenelux\b/i, code: '@BENELUX' },
    { re: /\beuropean union\b|\beuropean economic area\b/i, code: '@EU' },
    { re: /\b(?:EU|EEA)\b/, code: '@EU' },
    { re: /\b(?:europe|cet time ?zone)\b|\beuropean(?!\s+(?:time|hours|union))\b/i, code: '@EUROPE' },
    { re: /\basia\b(?![- ]?pac)|\basian\b(?!\s+(?:time|hours))/i, code: '@ASIA' },
  ];
  // Long names match in any case. Short codes ("US", "UK", "U.S.") only in capitals, so "join us" is not the US.
  const ciMap = new Map<string, string>();
  const csMap = new Map<string, string>();
  for (const c of K.countries.values()) ciMap.set(c.name.toLowerCase(), c.cc);
  for (const [name, cc] of K.countryByName.entries()) {
    if (name.length <= 3 || name === 'america') continue;
    ciMap.set(name, cc);
  }
  for (const [a, cc] of [['US', 'US'], ['USA', 'US'], ['U.S.', 'US'], ['U.S.A.', 'US'], ['U.S', 'US'], ['UK', 'GB'], ['U.K.', 'GB'], ['UAE', 'AE'], ['KSA', 'SA'], ['NZ', 'NZ'], ['IND', 'IN']] as [string, string][]) csMap.set(a, cc);
  ciMap.set('america', 'US');
  ciMap.set('united states of america', 'US');
  ciMap.set('continental us', 'US');
  ciMap.set('great britain', 'GB');
  ciMap.set('england', 'GB');
  ciMap.set('bharat', 'IN');
  const ciNames = Array.from(ciMap.keys()).sort((a, b) => b.length - a.length);
  const ci = new RegExp('(?<![A-Za-z])(' + ciNames.map(esc).join('|') + ')(?![A-Za-z])', 'gi');
  const cs = new RegExp('(?<![A-Za-z.])(' + Array.from(csMap.keys()).sort((a, b) => b.length - a.length).map(esc).join('|') + ')(?![A-Za-z])', 'g');
  const usStates = Array.from(K.states.values()).filter((s) => s.cc === 'US');
  const states = new RegExp('(?<![a-z])(' + usStates.map((s) => esc(s.name.toLowerCase())).join('|') + ')(?![a-z])', 'i');
  const stateCodes = new RegExp('(?<![A-Za-z])(' + usStates.map((s) => s.code).join('|') + ')(?![A-Za-z])', 'g');
  // States and provinces of other countries ("Karnataka", "Ontario"): only names that belong to one country and are not a country.
  const otherStateMap = new Map<string, string>();
  const seen = new Map<string, Set<string>>();
  for (const s of K.states.values()) {
    const n = s.name.toLowerCase();
    if (!seen.has(n)) seen.set(n, new Set());
    seen.get(n)!.add(s.cc);
  }
  for (const [n, ccs] of seen) {
    if (ccs.size !== 1 || n.length < 5 || ciMap.has(n)) continue;
    const cc = Array.from(ccs)[0];
    if (cc === 'US') continue;
    otherStateMap.set(n, cc);
  }
  const otherStates = otherStateMap.size ? new RegExp('(?<![A-Za-z])(' + Array.from(otherStateMap.keys()).sort((a, b) => b.length - a.length).map(esc).join('|') + ')(?![A-Za-z])', 'gi') : null;
  const demonym = new RegExp('\\b(' + Object.keys(DEMONYMS).sort((a, b) => b.length - a.length).join('|') + ')\\s+(?:' + PEOPLE + ')\\b', 'gi');
  const global = /\b(?:world ?wide|globally|global|anywhere|any ?where in the world|all countries|any country|most countries|many countries|international(?:ly)?|earth|planet|all locations|any location|location independent)\b/i;
  matchers = { regions, global, ci, cs, ciMap, csMap, states, stateCodes, otherStates, otherStateMap, demonym };
  return matchers;
}

/** Country codes and region keys named in a short phrase. */
export function placesIn(phrase: string, opts: { statesMeanUS?: boolean; cities?: boolean } = {}): { codes: string[]; global: boolean } {
  const m = M();
  let s = phrase;
  const codes: string[] = [];
  const add = (c: string) => {
    if (!codes.includes(c)) codes.push(c);
  };
  m.demonym.lastIndex = 0;
  s = s.replace(m.demonym, (w: string, d: string) => {
    add(DEMONYMS[d.toLowerCase()]);
    return ' '.repeat(w.length);
  });
  for (const r of m.regions) {
    const re = new RegExp(r.re.source, r.re.flags.includes('g') ? r.re.flags : r.re.flags + 'g');
    if (re.test(s)) {
      add(r.code);
      s = s.replace(re, ' ');
    }
  }
  m.ci.lastIndex = 0;
  s = s.replace(m.ci, (w: string) => {
    const cc = m.ciMap.get(w.toLowerCase());
    if (cc) add(cc);
    return ' ';
  });
  m.cs.lastIndex = 0;
  s.replace(m.cs, (w: string) => {
    const cc = m.csMap.get(w);
    if (cc) add(cc);
    return ' ';
  });
  if (m.otherStates) {
    m.otherStates.lastIndex = 0;
    s = s.replace(m.otherStates, (w: string) => {
      const cc = m.otherStateMap.get(w.toLowerCase());
      if (cc) add(cc);
      return ' ';
    });
  }
  if (!codes.includes('US') && (m.states.test(s) || (opts.statesMeanUS && (s.match(m.stateCodes) || []).length >= 2))) add('US');
  if (opts.cities && !codes.length) {
    // Capitalized place names only, so ordinary words that happen to be towns do not count.
    const K = kb();
    const re = /[A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+){0,2}/g;
    let w: RegExpExecArray | null;
    while ((w = re.exec(s))) {
      const toks = w[0].split(' ');
      // "Salem, OR": a US state code after the town decides the country.
      const st = s.slice(w.index + w[0].length).match(/^\s*,\s*([A-Z]{2})\b/);
      const usState = st && K.stateCodes.get(st[1])?.find((x) => x.cc === 'US' || x.cc === 'CA');
      let hit = false;
      for (let n = Math.min(3, toks.length); n >= 1 && !hit; n--) {
        for (let i = 0; i + n <= toks.length && !hit; i++) {
          const key = toks.slice(i, i + n).join(' ').toLowerCase();
          if (key.length < 4) continue;
          const city = K.cities.get(key);
          if (city) {
            add(usState && city.state !== usState.code ? usState.cc : city.cc);
            hit = true;
          }
        }
      }
    }
  }
  const global = m.global.test(phrase) && !/\banywhere[\s(\[–—,:-]+(?:in|within|across|inside) (?!the world)/i.test(phrase);
  return { codes, global };
}

// ---------- time zones ----------

const TZ_NAMES: [RegExp, number | [number, number]][] = [
  [/\b(?:PST|PDT|PT)\b|\bpacific (?:standard |daylight )?time\b|\bpacific time ?zone\b/i, -8],
  [/\b(?:MST|MDT)\b|\bmountain (?:standard )?time\b/i, -7],
  [/\b(?:CST|CDT)\b|\bcentral (?:standard )?time\b(?! europe)/i, -6],
  [/\b(?:EST|EDT|ET)\b|\beastern (?:standard |daylight )?time\b(?! europe)/i, -5],
  [/\bBST\b|\bUK (?:time|hours)\b|\bbritish summer time\b/i, 0],
  [/\b(?:CET|CEST)\b|\bcentral european (?:summer )?time\b/i, 1],
  [/\b(?:EET|EEST)\b|\beastern european time\b/i, 2],
  [/\b(?:IST)\b|\bindia(?:n)? (?:standard )?time\b|\bindia time ?zone\b/i, 5.5],
  [/\b(?:SGT|HKT|AWST)\b|\bsingapore time\b/i, 8],
  [/\b(?:JST|KST)\b/, 9],
  [/\b(?:AEST|AEDT)\b|\baustralian eastern\b/i, 10],
  [/\b(?:NZST|NZDT)\b/, 12],
  [/\b(?:US|U\.S\.|USA|American|North American)\s+(?:time ?zones?|timezones?|business hours|working hours|work hours|office hours|hours)\b/i, [-8, -5]],
  [/\b(?:EU|European|Europe)\s+(?:time ?zones?|timezones?|business hours|working hours|work hours|office hours|hours)\b/i, [0, 2]],
  [/\b(?:APAC|Asian?|Asia[- ]Pacific)\s+(?:time ?zones?|timezones?|business hours|working hours|work hours|office hours|hours)\b/i, [5.5, 10]],
  [/\b(?:EMEA)\s+(?:time ?zones?|timezones?|business hours|working hours|work hours|office hours|hours)\b/i, [0, 4]],
  [/\b(?:Americas?|LATAM|Latin American?)\s+(?:time ?zones?|timezones?|business hours|working hours|work hours|office hours|hours)\b/i, [-8, -3]],
];

/** Working-hours window asked for in a text, in UTC offsets. */
export function timeWindow(text: string): [number, number] | undefined {
  const offs: number[] = [];
  const re = /\b(?:UTC|GMT)\s*([+\-−–])\s*(\d{1,2})(?::?([0-5]\d))?\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const sign = m[1] === '+' ? 1 : -1;
    const v = sign * (parseInt(m[2], 10) + (m[3] ? parseInt(m[3], 10) / 60 : 0));
    if (v >= -12 && v <= 14) offs.push(v);
  }
  if (/\b(?:UTC|GMT)\b(?!\s*[+\-−–]\s*\d)/.test(text) && /\b(?:UTC|GMT)\s*(?:±|\+\/-|plus or minus)/.test(text)) offs.push(0);
  for (const [r, v] of TZ_NAMES) if (r.test(text)) offs.push(...(Array.isArray(v) ? v : [v]));
  if (!offs.length) return undefined;
  let lo = Math.min(...offs);
  let hi = Math.max(...offs);
  const pm = text.match(/(?:±|\+\/-|\+\/−|plus or minus|within)\s*(\d{1,2})\s*(?:hours?|hrs?|h)\b/i);
  if (pm) {
    lo -= parseInt(pm[1], 10);
    hi += parseInt(pm[1], 10);
  }
  return [Math.max(-12, lo), Math.min(14, hi)];
}

// "US time zones", "U.S. hours", "IST timezone": working hours, not a place to live in.
const TZ_PHRASE = /\b(?:U\.?S\.?A?\.?|EU|UK|EMEA|APAC|LATAM|IST|CET|CEST|EST|EDT|PST|PDT|CST|MST|GMT|UTC|BST|SGT|AEST|India|Indian|European|Europe|American|Americas|North American|Asian|Asia|Asia[- ]Pacific|Australian|Australian Eastern|British|Eastern|Pacific|Central|Mountain|Latin American)(?:\s*(?:\/|or|and|&|,)\s*(?:U\.?S\.?A?\.?|EU|UK|EMEA|APAC|LATAM|IST|CET|EST|PST|GMT|India|Indian|European|American|Asian))*\s+(?:time ?zones?|timezones?|business hours|working hours|work hours|office hours|hours|time|tz)\b/gi;

export function stripTz(s: string): string {
  return s.replace(TZ_PHRASE, ' ');
}

const TZ_STRICT = /\b(?:located|based|live|lives|living|reside|resides|residing)\s+(?:\w+\s+){0,2}?(?:in|within|between|from)\b[^.;]{0,24}?\b(?:time ?zones?|timezones?|UTC|GMT)\b|\b(?:anyone|everyone|candidates|applicants|people|you)\s+(?:who\s+(?:are|is|live)\s+)?(?:located\s+|based\s+)?(?:between|within)\s+(?:UTC|GMT)/i;
const TZ_REQUIRED = /\b(?:must|required|requires?|need(?:s|ed)?|available|availability|overlap(?:ping)?|working hours|work hours|core hours|business hours|office hours|hours are|hours\s*:|shifts?|this role works|role works|work (?:on|in) [^.]{0,30}(?:time|hours)|be able to work)\b/i;
const UTC_WINDOW = /\b(?:UTC|GMT)\s*[+\-−–]\s*\d|\b(?:UTC|GMT)\s*(?:±|\+\/-)/i;

// ---------- the description ----------

// Abbreviations whose dots do not end a sentence: "e.g. India", "U.S. hours", "Inc.".
const ABBR = /\b(?:e\.g|i\.e|etc|vs|incl|excl|approx|est|inc|ltd|co|corp|mr|ms|mrs|dr|st|no|jr|sr|pvt|a\.m|p\.m|u\.s\.a|u\.s|u\.k|e\.u)\./gi;
const DOT = '․';

function sentences(text: string): string[] {
  const safe = text.replace(ABBR, (w) => w.replace(/\./g, DOT));
  return safe
    .split(/(?<=[.!?;])\s+(?=[A-Z0-9•("'])|\n+/)
    .map((s) => s.split(DOT).join('.').trim())
    .filter((s) => s.length > 6 && s.length < 600);
}

interface Clue {
  kind: 'only' | 'open' | 'global' | 'weak' | 'deny';
  codes: string[];
  deny?: string[];
  quote: string;
  strong: boolean;
  /** How much an indirect clue counts. */
  w?: number;
}

const SEP = '[\\s(\\[–—,:-]+';

// "Anywhere in the US", "regardless of where you live in the US": a limit dressed as freedom.
const SCOPED: RegExp[] = [
  new RegExp('\\b(?:anywhere|any\\s?where|any (?:location|state|city|province|place))(?:\\s+you (?:like|want|choose))?' + SEP + '(?:in|within|across|inside|throughout)\\s+(?:the\\s+)?(?!world\\b|globe\\b|planet\\b)(.{2,120})', 'i'),
  /\b(?:regardless|irrespective)\s+of\s+(?:where\s+you\s+(?:live|are|reside|work)|(?:your\s+)?(?:location|city|state))\s+(?:in|within|across|inside)\s+(?:the\s+)?(.{2,120})/i,
  /\bno\s+(?:location|geographic(?:al)?|geo)\s+(?:restrictions?|requirements?|limits?|limitations?)\s+(?:within|in|inside|across)\s+(?:the\s+)?(.{2,120})/i,
];

const NOUNS = '(?:candidates\\s+|people\\s+|applicants\\s+|employees\\s+|individuals\\s+|talent\\s+|contractors\\s+|freelancers\\s+|workers\\s+|staff\\s+|team members\\s+|full[- ]time employees\\s+)?';

// Phrases that limit where people can work from.
const ONLY: RegExp[] = [
  /\b(?:must|should|need to|needs to|required to|will need to|have to|has to|are required to|is required to)\s+(?:also\s+|still\s+)?(?:currently\s+)?(?:be\s+)?(?:currently\s+)?(?:physically\s+)?(?:based|located|living|residing|reside|live|resident|domiciled|situated)\s+(?:in|within|inside)\s+(.{2,140})/i,
  /\b(?:must|need to|needs to|have to|has to)\s+(?:also\s+|still\s+)?(?:currently\s+)?be\s+(?:physically\s+)?in\s+(?:the\s+)?(?!a\b|an\b|good|the office)(.{2,120})/i,
  /\b(?:must|should|need to|needs to)\s+(?:be\s+)?(?:able\s+to\s+)?(?:legally\s+)?work\s+(?:from|in|within)\s+(.{2,140})/i,
  /\brequires?\s+(?:you|candidates|applicants|the candidate|employees|team members)\s+to\s+(?:be\s+)?(?:currently\s+)?(?:based|located|living|residing|reside|live|work)\s+(?:in|within|from|inside)\s+(.{2,140})/i,
  /\b(?:as long as|so long as|provided(?: that)?)\s+(?:you(?:'re|’re|\s+are)?|it(?:'s|’s|\s+is)|that(?:'s|’s|\s+is))\s+(?:currently\s+)?(?:(?:based|located|living|residing|reside|live)\s+)?(?:in|within|inside)\s+(?:the\s+)?(.{2,140})/i,
  /\b(?:legally\s+)?(?:authori[sz]ed|eligible|permitted|entitled|allowed|cleared)\s+to\s+(?:legally\s+)?(?:live\s+and\s+)?work\s+(?:for\s+(?:any|an|a\s+\w+)\s+employer\s+)?(?:in|within|for)\s+(?:the\s+)?(?!any\b|the country|the location|this country|which|where)(.{2,140})/i,
  /\bfrom\s+anywhere\s+(?:in|within|across|inside)\s+(?:the\s+)?(?!world\b)(.{2,120})/i,
  /\bwork\s+(?:authori[sz]ation|permit|eligibility|rights?|visa)\s+(?:in|for|within)\s+(?:the\s+)?(?!any\b|the country)(.{2,140})/i,
  /\bright\s+to\s+work\s+in\s+(?:the\s+)?(?!any\b|the country)(.{2,140})/i,
  /\b(?:only|exclusively)\s+(?:open|available|accepting|considering|hiring|recruiting|eligible)\s+(?:to\s+)?(?:applications?\s+|candidates\s+|applicants\s+|residents\s+)?(?:who\s+(?:are|live)\s+)?(?:from|in|within|based\s+in|located\s+in|residing\s+in)\s+(.{2,140})/i,
  /\b(?:open|available)\s+(?:only\s+)?to\s+(?:candidates|applicants|residents|people|those|individuals|talent|professionals)\s+(?:who\s+(?:are|live|reside)\s+)?(?:currently\s+)?(?:based\s+|located\s+|residing\s+|living\s+)?(?:in|within|from)\s+(?!anywhere|any\b)(.{2,140})/i,
  /\b(?:limited|restricted)\s+to\s+(?:candidates\s+|applicants\s+|residents\s+|people\s+)?(?:based\s+|located\s+|living\s+|residing\s+)?(?:(?:in|within|from)\b)?\s*(?:the\s+)?(.{2,120})/i,
  new RegExp('\\b(?:can|able to|are able to|is able to|are only able to|can only|could)\\s+(?:only\\s+|also\\s+|now\\s+|currently\\s+)?(?:hire|employ|consider|accept|recruit|engage|onboard)\\s+' + NOUNS + '(?:who\\s+(?:are|live|reside)\\s+)?(?:based\\s+|located\\s+|residing\\s+)?(?:in|from|within)\\s*:?\\s+(?!anywhere|any\\b)(.{2,140})', 'i'),
  /\b(?:countries|locations|regions|places)\s+(?:where|in which)\s+(?:we|you)\s+(?:can|are able to|may)\s+(?:hire|employ|work|be based|engage)\s*:?\s*(.{2,200})/i,
  /\b(?:this|the)\s+(?:role|position|job|opportunity|opening)\s+(?:is|can be|will be)\s+(?:fully\s+|100%\s+)?(?:remote|performed remotely|done remotely|worked remotely|based)\s+(?:from\s+)?(?:anywhere\s+)?(?:in|within|across|from)\s+(?!the world|anywhere)(?:the\s+)?(.{2,140})/i,
  /\bremote(?:ly)?\s+(?:from\s+)?(?:anywhere\s+)?(?:within|in|across)\s+(?:the\s+)?(?!the world|anywhere|any\b|an?\b|our|this|your|a\s)(.{2,120})/i,
  /\b(?:work|working)\s+remotely\s+from\s+(?!anywhere|home\b|your\b)(?:the\s+)?([A-Z].{1,120})/,
  /\b(?:residents?|citizens?|nationals?)\s+of\s+(?:the\s+)?(.{2,120})/i,
  /\b(?:location|locations|location requirements?|eligible (?:countries|locations|regions)|where)\s*:\s*(.{2,120})/i,
];

// The role itself is based somewhere: "This is a US-based role", "This role is US-based".
const ROLE_BASED: RegExp[] = [
  /\b(?:is|be)\s+(?:an?\s+)?((?:[A-Z][A-Za-z.]*|U\.S\.)(?:\s(?:or|and|&)\s(?:[A-Z][A-Za-z.]*|U\.S\.))?)[- ]based\s+(?:role|position|job|opportunity|opening)\b/,
  /\b(?:[Tt]his|[Tt]he)\s+(?:role|position|job|opportunity|opening)\s+is\s+(?:an?\s+)?((?:[A-Z][A-Za-z.]*|U\.S\.)(?:\s(?:or|and|&)\s(?:[A-Z][A-Za-z.]*|U\.S\.))?)[- ]based\b/,
];

// "Open to US residents", "available to EU citizens": the place comes before the people.
const ONLY_BEFORE = /\b(?:open|available|limited|restricted)\s+(?:only\s+)?to\s+((?:[A-Z][A-Za-z.]*\.?\s?){1,4}?)[- ]?(?:residents|citizens|nationals|candidates|applicants|talent|persons)\b/;

// Phrases that welcome people from places (also limits, but friendlier wording).
const OPEN: RegExp[] = [
  /\b(?:we(?:'re| are)?|currently|actively)\s+(?:also\s+)?(?:hiring|recruiting)\s+(?:only\s+)?(?:in|from|across)\s+(?!anywhere|any\b|all\b)(?:the\s+)?(.{2,120})/i,
  /\b(?:we\s+(?:can|could)\s+)?(?:hire|employ)\s+(?:people\s+|candidates\s+|talent\s+)?in\s+(?:the\s+)?following\s+(?:countries|locations|regions|states)\s*:?\s*(.{2,200})/i,
  /\bopen\s+to\s+(?:candidates|applicants|people|talent)\s+(?:based\s+|located\s+)?(?:in|from|across)\s+(?!anywhere|any\b|all\b)(?:the\s+)?(.{2,140})/i,
  /\bwe\s+(?:also\s+)?(?:hire|recruit|employ)\s+(?:people\s+|candidates\s+|talent\s+)?(?:in|from|across)\s+(?!anywhere|any\b|all\b|over\b|more\b|most\b)(?:the\s+)?(.{2,120})/i,
  new RegExp('\\b(?:to|we|can)\\s+(?:hire|employ|engage|recruit)\\s+(?:full[- ]time\\s+|part[- ]time\\s+|remote\\s+)?' + NOUNS + '(?:in|from|across)\\s+(?!anywhere|any\\b|all\\b|over\\b|more\\b|most\\b)(?:the\\s+)?(.{2,120})', 'i'),
];

// "We cannot hire in India", "India-based applicants are not eligible", "not open to candidates outside the EU".
const DENY: RegExp[] = [
  /\b(?:do not|don't|does not|doesn't|cannot|can't|can not|could not|couldn't|are unable to|is unable to|unable to|are not able to|is not able to|not able to|won't|will not|no longer|are not|is not|aren't|isn't|not)\s+(?:currently\s+|yet\s+|presently\s+|at this time\s+)?(?:able\s+to\s+)?(?:hire|hiring|employ|employing|recruit|recruiting|accept|accepting|consider|considering|engage|engaging|onboard|onboarding|open|available|eligible|support|supporting)\b\s*(?:to\s+)?(?:applications\s+from\s+)?(?:candidates|applicants|people|residents|talent|individuals|employees|contractors|anyone|applications|staff|workers)?\s*(?:who\s+(?:are|live|reside)\s+)?(?:currently\s+)?(?:based|located|living|residing)?\s*(?:(?:in|from|of|within)\b)?\s*(?:the\s+following\s+(?:countries|locations|regions|states)\s*:?\s*)?(.{2,160})/i,
  /^(?:(?:please\s+)?note\s*:?\s*|unfortunately,?\s*|at this time,?\s*|due to [^,]{2,60},\s*)?((?:candidates|applicants|residents|people|those|individuals|anyone|applications)\b.{0,80}?|[A-Z][\w.]*(?:\s[A-Z][\w.]*)?[- ]based\s+(?:candidates|applicants|residents|people|talent)|(?:[A-Z][\w.]*\s){1,3}(?:residents|citizens|nationals|passport holders))\s+(?:are|is|will be|would be|will)\s+(?:not|ineligible|unable)\b.{0,30}?\b(?:eligible|considered|able|accepted|hired|apply|qualify)/i,
  /\bbut\s+not\s+(?:(?:in|from|for)\b)?\s*(?:the\s+)?([A-Z].{1,80})/,
  /\b(?:paused|suspended|stopped|halted|frozen|freezing|pausing|closed)\s+(?:all\s+)?(?:hiring|recruiting|recruitment|applications)\s+(?:in|from|for)\s+(?:the\s+)?(.{2,80})/i,
  /\b(?:hiring|recruiting|recruitment)\s+(?:in|from)\s+(?:the\s+)?(.{2,60}?)\s+(?:is|has been|are|remains)\s+(?:currently\s+)?(?:paused|suspended|on hold|closed|frozen|not possible)/i,
  /\b(?:please\s+)?(?:do not|don't)\s+apply\s+if\s+you(?:'re|’re|\s+are)?\s+(?:currently\s+)?(?:based|located|living|residing|reside|live|in)\s+(?:in\s+)?(?:the\s+)?(.{2,80})/i,
  /\bif\s+you(?:'re|’re|\s+are)\s+(?:currently\s+)?(?:based|located|living|residing|in)\s+(?:in\s+)?(?:the\s+)?(.{2,60}?),?\s+(?:this|the)\s+(?:role|position|job|opportunity)\s+(?:is not|isn't|is n't|won't be|will not be)\b/i,
  /^(?:the\s+)?(.{2,60}?)\s+(?:is|are)\s+not\s+(?:a\s+)?(?:supported|eligible|available|permitted|allowed|approved)\s+(?:locations?|countr(?:y|ies)|regions?)\b/i,
  /\bcannot\s+be\s+(?:performed|done|worked|carried out)\s+(?:remotely\s+)?(?:from|in)\s+(?:the\s+)?(.{2,60})/i,
  /\b(?:excluded|ineligible|restricted|unsupported|non-eligible|sanctioned)\s+(?:countries|locations|regions|territories)\s*:?\s*(.{2,160})/i,
];

const GLOBAL: RegExp[] = [
  /\banywhere\s+in\s+the\s+(?:world|globe)\b/i,
  new RegExp('\\b(?:work|working|live|living)\\s+(?:remotely\\s+)?from\\s+anywhere\\b(?!' + SEP + '(?:in|within|across|inside)\\s+(?!the world))', 'i'),
  new RegExp('\\b(?:hire|hiring|recruit|recruiting|employ|employing|welcome|welcoming)\\s+(?:talent\\s+|people\\s+|candidates\\s+|applicants\\s+|team members\\s+)?(?:globally|worldwide|internationally|from anywhere|anywhere|in any country|from any country|in all countries|in most countries|across the (?:globe|world)|all over the world|around the world)\\b(?!' + SEP + '(?:in|within|across|inside)\\s+(?!the world))', 'i'),
  new RegExp('\\b(?:open|available)\\s+to\\s+(?:candidates|applicants|everyone|anyone|people|talent|applications)\\s+(?:from\\s+|in\\s+|located\\s+|based\\s+)?(?:anywhere|worldwide|all over the world|around the world|any country|any location|all countries|every country)\\b(?!' + SEP + '(?:in|within|across|inside)\\s+(?!the world))', 'i'),
  /\b(?:regardless|irrespective)\s+of\s+(?:your\s+|their\s+|the candidate'?s?\s+)?(?:location|country|geography|where you (?:live|are))\b(?!\s+(?:in|within|across|inside)\b)/i,
  /\blocation[- ](?:agnostic|independent)\b/i,
  /\b(?:no|without\s+any|without)\s+(?:location|geographic(?:al)?|country)\s+(?:restrictions?|requirements?|limits?|limitations)\b(?!\s+(?:in|within|across|inside)\b)/i,
  new RegExp('\\b(?:remote|remotely)\\s*[(,:\\-–]\\s*(?:worldwide|global|anywhere)\\b(?!' + SEP + '(?:in|within|across|inside)\\s+(?!the world))', 'i'),
  new RegExp('\\b100%\\s+remote\\s*[(,:\\-–]?\\s*(?:worldwide|global|anywhere)\\b(?!' + SEP + '(?:in|within|across|inside)\\s+(?!the world))', 'i'),
  /\b(?:can|able to)\s+(?:hire|employ|engage)\s+(?:in|from)\s+(?:all|most|many|over \d+|\d+\+?)\s+countries\b/i,
];

const MEDIUM_GLOBAL = /\b(?:fully distributed|globally distributed|deel|remote\.com|oyster hr|multiplier|papaya global|velocity global|employer of record|we (?:pay|hire) (?:contractors|people) in (?:\d+|over \d+|more than \d+) countries|team (?:spread |distributed )?(?:across|in) (?:\d{2,}|over \d+|more than \d+) countries)\b/i;
// Pay, benefits and kit the same everywhere says nothing certain about who can apply.
const PAY_WORDS = /\b(?:pay|paid|salary|salaries|compensation|band|bands|rate|rates|equity|benefits?|perks?|equipment|budget|stipend|allowance|pto|leave|holidays?|laptop)\b/i;
// "except India", "excl. India", "ex-India", "with the exception of India", "anywhere but India", "outside of the EU".
const EXCEPT = /\b(?:except(?:\s+(?:for|in)\b)?|excluding|excl\.?|ex-|other than|apart from|but not|not including|with the exception of|save for|barring|outside of|minus)\s*(.{2,100})/i;
const EXCEPT_AFTER = /\(\s*([^()]{2,60}?)\s+(?:excluded|not included|not eligible|ineligible)\s*\)|\b([A-Z][\w.]*(?:(?:,\s*|\s+(?:and|&)\s+)[A-Z][\w.]*){0,4})\s+(?:excluded|not included)\b|\(\s*(?:no|not)\s+([^()]{2,60})\)|\b(?:anywhere|worldwide|everywhere|globally|any country|all countries|any location)\s+but\s+(?:not\s+)?(?:in\s+)?(?:the\s+)?([A-Z][^.;,()]{1,60})/i;
const NEGATION = /\b(?:not|never|unable|cannot|can't|can not|don't|do not|doesn't|does not|won't|will not|isn't|aren't|no longer|ineligible)\b/i;
// Refusals count only when the sentence is about hiring, not "the product is not available in China".
const HIRING_WORDS = /\b(?:hire|hires|hiring|hired|recruit|recruiting|candidates?|applicants?|applications?|apply|applying|role|position|job|opening|vacancy|residents?|employ|employs|employment|employees?|staff|contractors?|workers?|talent|based|located|eligible|considered|location|locations)\b/i;
// "Applicants who are not authorized to work in the US will not be considered": two negatives make a limit.
const DOUBLE_NEG = /(?:\b(?:not|without|lack(?:s|ing)?|no)|n't)\s+(?:currently\s+)?(?:\w+\s+){0,2}?(?:authori[sz]ed|authori[sz]ation|eligible to work|permitted|entitled|allowed to work|right to work|work permit|based|located|living|live|lives|residing|reside|resides|resident|staying|in)\b/i;
// "India-based candidates are not required to overlap with US hours": not a refusal.
const NOT_REQUIRED_TO = /\b(?:are|is|will be)\s+not\s+(?:required|needed|expected|obliged|asked|necessary|disadvantaged)\b|\bwill\s+not\s+(?:reject|disadvantage|penali[sz]e)\b/i;
// "We are also hiring in India for other roles": a welcome that is not about this job.
const OTHER_ROLES = /\b(?:other|those|different|separate|similar)\s+(?:roles|positions|openings|jobs|teams)\b|\bcareers?\s+page\b|\bopen\s+roles\b/i;
// "We can also hire in Canada" widens the job; "must also be located in the US" does not.
const ALSO_OPEN = /\b(?:can|could|will|are|is|we|we're|we are)\s+also\s+(?:able to\s+)?(?:hire|hiring|consider|considering|accept|accepting|recruit|recruiting|employ|employing|welcome|welcoming|open|engage)\b|\balso\s+open\s+to\b|\b(?:too|as well)\s*[.!]?$/i;
// A sentence about the product, the customers or the mission, not about who can apply.
const PRODUCT_CONTEXT = /^(?:our|the)\s+(?:mission|product|products|platform|app|apps|tools?|software|services?|solutions?|customers?|clients?|users?|vision|marketplace|community|network)\b|\b(?:help|helps|helping|enable|enables|enabling|let|lets|letting|allow|allows|allowing|empower|empowers|empowering)\s+(?:\w+\s+){0,2}(?:companies|businesses|teams|organi[sz]ations|employers|customers|clients|users|people|startups|enterprises|brands|creators)\b|\b(?:available|accessible|sold|used)\s+(?:to\s+)?(?:users|customers|clients|businesses)\b|^we\s+(?:build|make|sell|create|design|develop)\b/i;
// A preference is not a limit: "US preferred", "ideally based in the UK".
const PREFERRED = /\b(?:preferred|preferably|ideally|is a plus|a plus|nice to have|bonus)\b/i;
// Benefits and relocation sentences: "Residents of the EU are eligible for relocation support".
const PERKS_CONTEXT = /\b(?:relocat\w*|benefits?|bonus|stipend|allowance|insurance|reimburse\w*|perks?|401\s*\(?k\)?|pension)\b/i;

// Signals that point at a country without saying so, with how much each counts.
const WEAK: [RegExp, string, number][] = [
  [/\b401\s*\(?k\)?/i, 'US', 2],
  [/\bW-?2\b/, 'US', 2],
  [/\bE-?Verify\b/i, 'US', 2],
  [/\b(?:pay|salary|compensation)\s+(?:range|transparency|band)\b[^.\n]{0,160}\b(?:california|colorado|new york|washington|nyc|seattle|san francisco|bay area|united states|u\.s\.)/i, 'US', 2],
  [/\bHSA\b|\bFSA\b/, 'US', 1.5],
  [/\bmedical,?\s+dental,?\s+(?:and|&)\s+vision\b/i, 'US', 1],
  [/\b(?:LPA|lakhs?|lacs?|CTC)\b|₹\s?\d|\bINR\s?\d|\bpan[- ]india\b/i, 'IN', 2],
  [/\bIR35\b|\b(?:pension scheme|private medical insurance)\b[^.\n]{0,60}£|£\s?\d{2,3}(?:,\d{3}|k)/i, 'GB', 2],
  [/€\s?\d{2,3}(?:[.,]\d{3}|k)/, '@EUROPE', 2],
  [/\bCAD\s?\$?\d|\bC\$\s?\d/, 'CA', 2],
];
// US-only benefits that say the company also has people elsewhere: "Benefits (US only)", "401(k) for US employees".
const US_SCOPED_BENEFIT = /\b(?:US|U\.S\.)[- ]only\b|\bfor\s+(?:US|U\.S\.)(?:[- ]based)?\s+(?:employees|staff|team members|hires)\b|\b(?:US|U\.S\.)(?:[- ]based)?\s+(?:employees|staff|team members)\b/;
const STRONG_US = /\b(?:US|U\.S\.)\s+(?:[Cc]itizen(?:ship)?s?|[Pp]ersons?|[Nn]ationals?|[Gg]reen [Cc]ard)|\b(?:US|U\.S\.|United States)\s+work\s+(?:authori[sz]ation|permit|eligibility)\b/;
const STRONG_US_I = /\b(?:security|secret|top secret|ts\/sci|public trust|dod|doe q)\s+clearance\b|\bpublic trust\b|\bTS\/SCI\b|\bITAR\b/i;
const NOT_REQUIRED = /\b(?:no|not|without|n't|never)\b[^.]{0,40}?\b(?:clearance|citizenship|citizens?|authori[sz]ation)\b|\b(?:clearance|citizenship|citizens?|authori[sz]ation)\b[^.]{0,30}?\b(?:not|isn't|is not|are not|aren't)\s+(?:required|needed|necessary|a requirement)/i;

function stopAt(obj: string): string {
  // The place list ends where the sentence turns to something else.
  return obj.split(/\s(?:and (?:have|be|are|must|will|can|should|able)|who|which|with|to (?![A-Z])|so that|because|in order|for (?:the|this|a|other|those)|as (?:a|an|the|well)|while|where|during|at (?:the|least|this)|if|unless|by|on a|but|we\b|you\b|our\b|without|plus|since|due|via|through|is\b|are\b|was\b|will\b)\s|,?\s+or\s+(?=(?:be|have|are|work|live|reside|able|hold)\b)|(?<!\b[a-zA-Z])[.;!?]\s|[.;!?]$|\s[-–]\s(?=[a-z])/)[0];
}

function quote(s: string): string {
  const q = s.replace(/\s+/g, ' ').trim();
  return q.length > 150 ? q.slice(0, 147).replace(/\s\S*$/, '') + '...' : q;
}

/** Places a text rules out, and where the ruled-out part starts. */
function exceptOf(text: string): { cut?: number; deny: string[] } {
  const a = text.match(EXCEPT_AFTER);
  const b = text.match(EXCEPT);
  const ai = a && a.index !== undefined ? a.index : Infinity;
  const bi = b && b.index !== undefined ? b.index : Infinity;
  if (a && ai <= bi) {
    const list = a[1] || a[2] || a[3] || a[4] || '';
    const deny = placesIn(stopAt(list)).codes;
    if (deny.length) return { cut: ai, deny };
  }
  if (b && bi !== Infinity) {
    const deny = placesIn(stopAt(b[1])).codes;
    if (deny.length) return { cut: bi, deny };
  }
  return { deny: [] };
}

/** Places named in the object of a phrase, with "except ..." read as places ruled out. */
function placesOf(raw: string, sentence: string): { codes: string[]; deny: string[]; global: boolean } {
  let obj = stripTz(raw).replace(new RegExp('\\b[A-Z][\\w.]*(?:\\s+\\w+)?\\s+' + PREFERRED.source, 'gi'), ' ');
  const ex = exceptOf(obj);
  if (ex.cut !== undefined) obj = obj.slice(0, ex.cut);
  const opts = { statesMeanUS: /\bstates?\b/i.test(sentence), cities: true };
  let p = placesIn(stopAt(obj), opts);
  if (!p.codes.length && raw.includes(':')) {
    // "one of our hubs: Mauritius or Seychelles"
    p = placesIn(stopAt(stripTz(raw.slice(raw.indexOf(':') + 1))), opts);
  }
  return { codes: p.codes, deny: ex.deny, global: p.global };
}

/** Is a match negated in its own clause ("not open to candidates in India")? */
function negatedBefore(s: string, at: number): boolean {
  const pre = s.slice(Math.max(0, at - 45), at);
  const clause = pre.split(/[,;:]|\bbut\b|\bhowever\b/i).pop() || '';
  return NEGATION.test(clause) && !/\bnot\s+(?:only|just|limited|restricted)\b/i.test(clause);
}

/** A sentence about the company's own team, not about who can apply. */
function aboutCompany(s: string): boolean {
  return /^(?:our|we've|we have|we've been|since|founded|the company)\b/i.test(s) && !/\b(?:you|your|anyone|everyone|candidates?|applicants?|this role|the role|this position|the position|hire|hiring|recruit|recruiting|must|eligible|authori[sz]ed|welcome)\b/i.test(s);
}

function uniq<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}

function sentenceClues(s: string): Clue[] {
  const q = quote(s);
  const company = aboutCompany(s);
  const product = PRODUCT_CONTEXT.test(s);
  const also = ALSO_OPEN.test(s);
  const otherRoles = OTHER_ROLES.test(s);
  const only: string[] = [];
  const open: string[] = [];
  const deny: string[] = [];
  let global = false;
  let globalStrong = true;

  // 1. Clear refusals, and limits said as refusals ("cannot hire outside the US").
  const explicitList = /\b(?:excluded|ineligible|restricted|unsupported|non-eligible|sanctioned)\s+(?:countries|locations|regions|territories)\b/i.test(s);
  if ((HIRING_WORDS.test(s) || explicitList) && !NOT_REQUIRED_TO.test(s)) {
    for (const re of DENY) {
      const m = s.match(re);
      if (!m) continue;
      const obj = m[1];
      const span = s.slice(m.index || 0, (m.index || 0) + m[0].length);
      if (/\bsponsor|\bvisa\b|\brelocat|\bbenefits?\b/i.test(span)) continue;
      if (re === DENY[0] && /^\s*for\s/i.test(obj)) continue;
      const dn = obj.match(DOUBLE_NEG);
      const outside = obj.match(/\boutside\s+(?:of\s+)?(?:the\s+)?(.+)$/i);
      if (dn && dn.index !== undefined) {
        only.push(...placesIn(stripTz(obj.slice(dn.index + dn[0].length)), { cities: true }).codes);
      } else if (outside) {
        only.push(...placesOf(outside[1], s).codes);
      } else {
        const p = placesOf(obj, s);
        // Ruling out a few US states is not ruling out the US.
        deny.push(...p.codes.filter((c) => !(c === 'US' && /\bstates?\b/i.test(s) && !/\b(?:US|U\.S\.|United States|USA)\b/.test(obj))));
      }
    }
  }

  // 2. "Anywhere in the US" and its cousins.
  if (!only.length && !company && !product) {
    for (const re of SCOPED) {
      const m = s.match(re);
      if (!m || negatedBefore(s, m.index || 0)) continue;
      const p = placesOf(m[1], s);
      if (p.codes.length) {
        only.push(...p.codes);
        deny.push(...p.deny);
        break;
      }
    }
  }

  // 3. Limits ("must be based in"), unless negated: a refusal was read above.
  if (!only.length && !company && !product) {
    for (const re of ONLY) {
      const m = s.match(re);
      if (!m) continue;
      const at = m.index || 0;
      const notOnly = /\bnot\s+(?:only|just)\s*$/i.test(s.slice(Math.max(0, at - 12), at));
      if (negatedBefore(s, at) && !notOnly) continue;
      // "Residents of the EU are eligible for relocation support": a perk, not who can apply.
      if ((/residents?|citizens?|nationals?/i.test(m[0].slice(0, 12)) || /^\s*(?:location|where)/i.test(m[0])) && PERKS_CONTEXT.test(s)) continue;
      const p = placesOf(m[1], s);
      if (p.global && !p.codes.length) {
        global = true;
        deny.push(...p.deny);
        break;
      }
      if (!p.codes.length) {
        deny.push(...p.deny);
        continue;
      }
      if (/^\s*(?:the\s+)?outside\b/i.test(m[1])) {
        deny.push(...p.codes);
        break;
      }
      (also || notOnly ? open : only).push(...p.codes);
      deny.push(...p.deny);
      // "must be in the US, or able to work US hours from India"
      const after = s.slice(at + m[0].length - m[1].length + stopAt(m[1]).length);
      const alt = after.match(/\bor\b.{0,80}?\b(?:from|in|within)\s+(?:the\s+)?([A-Z][^,.;]{1,60})/);
      if (alt) open.push(...placesIn(stripTz(alt[1])).codes);
      break;
    }
    if (!only.length && !open.length) {
      for (const re of ROLE_BASED) {
        const m = s.match(re);
        if (m && !negatedBefore(s, m.index || 0)) {
          only.push(...placesIn(m[1]).codes);
          if (only.length) break;
        }
      }
    }
    if (!only.length && !open.length) {
      const b = s.match(ONLY_BEFORE);
      if (b && !negatedBefore(s, b.index || 0)) only.push(...placesIn(b[1]).codes);
    }
    if (!only.length && !open.length && !NOT_REQUIRED.test(s)) {
      // "Indian nationals only", "Must hold an Indian passport", "applicants must be Indian citizens".
      const d = s.match(new RegExp('\\b(?:must|should|need to|needs to|required to)\\s+(?:be|hold|have|possess)\\s+(?:an?\\s+)?(' + Object.keys(DEMONYMS).join('|') + ')\\s+(?:citizens?|nationals?|residents?|passport|passport holders?|citizenship|nationality|work permit)\\b|\\b(?:open|available|limited|restricted)\\s+(?:only\\s+)?to\\s+(' + Object.keys(DEMONYMS).join('|') + ')\\s+(?:citizens?|nationals?|residents?|passport holders?)\\b|\\b(' + Object.keys(DEMONYMS).join('|') + ')\\s+(?:citizens?|nationals?|residents?|passport holders?)\\s+only\\b|^(' + Object.keys(DEMONYMS).join('|') + ')\\s+(?:citizens?|nationals?|residents?|passport holders?)(?:\\s+(?:and|or)\\s+[^.]{0,40})?\\s+(?:are|is)\\s+(?:welcome|encouraged|invited)', 'i'));
      if (d && !negatedBefore(s, d.index || 0)) only.push(DEMONYMS[(d[1] || d[2] || d[3] || d[4]).toLowerCase()]);
    }
  }

  // 4. Welcomes ("we are hiring in the US and India"), unless they are about other roles.
  if (!only.length && !company && !product && !otherRoles) {
    for (const re of OPEN) {
      const m = s.match(re);
      if (!m || negatedBefore(s, m.index || 0)) continue;
      const p = placesOf(m[1], s);
      if (p.codes.length) {
        open.push(...p.codes);
        deny.push(...p.deny);
        break;
      }
      if (p.global || /\b(?:most|all|many)\s+countries\b/i.test(m[1])) {
        global = true;
        deny.push(...p.deny);
        break;
      }
      deny.push(...p.deny);
    }
  }

  // 5. Open to everyone.
  if (!product) {
    for (const re of GLOBAL) {
      const m = s.match(re);
      if (!m) continue;
      global = true;
      // "We pay the same regardless of location" says something about pay, not who can apply.
      if (/regardless|irrespective/i.test(m[0]) && PAY_WORDS.test(s)) globalStrong = false;
      deny.push(...exceptOf(s.slice(m.index || 0)).deny);
      break;
    }
  }

  // 6. "US-based candidates only", "India-based applicants". Not "our India-based team".
  if (!only.length && !open.length && !company && !product) {
    const based = s.match(/\b((?:[A-Z][A-Za-z.]+|U\.S\.|US|UK|EU)(?:[- ]based)?(?:,?\s(?:or|and|&)\s(?:[A-Z][A-Za-z.]+|US|UK|EU))?)[- ]based\s+(?:candidates|applicants|roles?|position|team members?|employees?|contractors?|talent|professionals?|engineers|developers|only)\b/);
    if (based) {
      const pre = s.slice(Math.max(0, (based.index || 0) - 30), based.index || 0);
      const post = s.slice((based.index || 0) + based[0].length, (based.index || 0) + based[0].length + 40);
      const p = placesIn(based[1]);
      // Only when it is about who can apply: "US-based candidates only", "we're looking for India-based engineers".
      const refused = /^\s*(?:are|is|will be)\s+(?:not|ineligible)\b/i.test(post) && !NOT_REQUIRED_TO.test(post);
      const aboutApplying = /\bonly\b/i.test(based[0]) || /^\s*(?:only|are (?:welcome|preferred|encouraged)|can apply|may apply|should apply|preferred|please)\b/i.test(post) || /\b(?:open to|seeking|looking for|hiring|we hire|welcome|for|considering|accepting)\s+(?:\w+\s+){0,1}$/i.test(pre) || refused;
      if (p.codes.length && aboutApplying && !/\b(?:our|with|alongside|join(?:ing)?|existing|current|the)\s+(?:\w+\s+){0,1}$/i.test(pre) && !PREFERRED.test(post.slice(0, 20))) {
        if (negatedBefore(s, based.index || 0) || refused) deny.push(...p.codes);
        else only.push(...p.codes);
      }
    }
  }

  // 7. Clearances, US persons and US work authorization, unless the text says they are not needed.
  if (!only.length && (STRONG_US.test(s) || STRONG_US_I.test(s)) && !NOT_REQUIRED.test(s) && !PREFERRED.test(s)) only.push('US');

  const denyU = uniq(deny);
  if (only.length) return [{ kind: 'only', codes: uniq(only).filter((c) => !denyU.includes(c)).concat(uniq(open).filter((c) => !only.includes(c))), deny: denyU.length ? denyU : undefined, quote: q, strong: true }];
  if (global) return [{ kind: 'global', codes: ['*'], deny: denyU.length ? denyU : undefined, quote: q, strong: globalStrong }];
  if (open.length) return [{ kind: 'open', codes: uniq(open).filter((c) => !denyU.includes(c)), deny: denyU.length ? denyU : undefined, quote: q, strong: true }];
  if (denyU.length) return [{ kind: 'deny', codes: [], deny: denyU, quote: q, strong: true }];

  // 8. Indirect clues.
  if (product || company) return [];
  if (MEDIUM_GLOBAL.test(s)) return [{ kind: 'global', codes: ['*'], quote: q, strong: false }];
  let best: { cc: string; w: number } | null = null;
  const usScoped = US_SCOPED_BENEFIT.test(s);
  for (const [re, cc, w] of WEAK) if (re.test(s) && !(cc === 'US' && usScoped) && (!best || w > best.w)) best = { cc, w };
  // "US employees get a 401(k); employees in India get health insurance": every other country it names.
  const named = placesIn(s.replace(US_SCOPED_BENEFIT, ' ')).codes.filter((c) => c[0] !== '@' && !(usScoped && c === 'US'));
  if (best) return [{ kind: 'weak', codes: uniq([best.cc, ...named]), quote: q, strong: false, w: best.w }];
  if (usScoped && named.length && /\b(?:employees|staff|team members)\b/i.test(s)) return [{ kind: 'weak', codes: named, quote: q, strong: false, w: 1.5 }];
  return [];
}

function cluesOf(text: string): Clue[] {
  const out: Clue[] = [];
  for (const sRaw of sentences(text)) out.push(...sentenceClues(sRaw.replace(/\s+/g, ' ')));
  return out;
}

/** Working hours and how they are meant, read sentence by sentence. Hours in a sentence about the team are only a note. */
function hoursOf(desc: string, loc: string): { tz?: [number, number]; tzk?: 's' | 'r' } {
  const locTz = timeWindow(loc);
  if (locTz) return { tz: locTz, tzk: UTC_WINDOW.test(loc) ? 's' : 'r' };
  let strict: number[] = [];
  let required: number[] = [];
  let mentioned: number[] = [];
  for (const sRaw of sentences(desc.slice(0, 20000)).flatMap((x) => x.split(/;\s+/))) {
    const s = sRaw.replace(/\s+/g, ' ');
    const w = timeWindow(s);
    if (!w) continue;
    const team = aboutCompany(s) || /\bour\s+(?:\w+\s+){0,2}(?:team|teams|engineers|office|offices|colleagues|staff|hq|headquarters|hub)\b/i.test(s) && !/\b(?:you|your|candidates?|applicants?)\b/i.test(s.replace(/\bour\s+(?:\w+\s+){0,2}(?:team|teams)\b/i, ''));
    if (!team && TZ_STRICT.test(s)) strict = strict.concat(w);
    else if (!team && TZ_REQUIRED.test(s)) required = required.concat(w);
    else mentioned = mentioned.concat(w);
  }
  const win = (xs: number[]): [number, number] => [Math.min(...xs), Math.max(...xs)];
  if (strict.length) return { tz: win(strict), tzk: 's' };
  if (required.length) return { tz: win(required), tzk: 'r' };
  if (mentioned.length) return { tz: win(mentioned) };
  return {};
}

export interface ReachInput {
  remote: boolean;
  /** The location field(s) as posted. */
  locText: string;
  /** Countries already read from the location field. */
  placeCountries: string[];
  /** Plain-text description. */
  desc?: string;
  title?: string;
  salaryCur?: string;
  /** A country the source gives for the posting (Lever, SmartRecruiters). */
  hintCountry?: string;
}

const LOC_NOISE = /\b(?:remote|hybrid|on-?site|office|wfh|work from home|virtual|distributed|telecommute|only|first|friendly|based|preferred|position|role|team|full[- ]time|part[- ]time|contract|time ?zones?|tz|hours)\b/gi;
const LOC_LIMIT = /\b(?:only|citizens?|authori[sz]ed|must|residents?)\b/i;

/** Works out where a job hires. Only meaningful for remote jobs; others are judged by their places. */
export function readReach(i: ReachInput): Reach {
  const loc = i.locText || '';
  // 1. The location field: "Remote - US", "Remote (EMEA)", "Anywhere", "Worldwide (excl. India)", "Remote, India | Remote, Singapore".
  // A preference is not a limit: "Remote (US preferred)".
  const locNoTz = stripTz(loc).replace(new RegExp('\\b[A-Z][\\w.]*(?:\\s+\\w+)?\\s+(?:preferred|preferably|ideally)\\b', 'g'), ' ');
  const ex = exceptOf(locNoTz);
  const main = ex.cut !== undefined ? locNoTz.slice(0, ex.cut) : locNoTz;
  let deny: string[] = ex.deny;
  const fromLoc = placesIn(main.replace(LOC_NOISE, ' '), { cities: true, statesMeanUS: true });
  let allow: string[] = [];
  let how: Reach['how'] = 0;
  let ev: string | undefined;
  const preferredOnly = PREFERRED.test(loc) && !fromLoc.global;
  if (!preferredOnly || fromLoc.codes.length) for (const c of [...fromLoc.codes, ...i.placeCountries]) if (!allow.includes(c) && !deny.includes(c)) allow.push(c);
  // "Remote - APAC (Singapore, Australia, Japan)": the countries in brackets narrow the region.
  const narrow = main.match(/\(([^()]+)\)/);
  if (narrow) {
    const inside = placesIn(narrow[1], { cities: true }).codes.filter((c) => c[0] !== '@');
    const regions = allow.filter((c) => c[0] === '@');
    if (inside.length && regions.length && inside.every((c) => regions.some((r) => regionMembers(r).has(c)))) allow = inside;
  }
  // A country listed next to its own region adds nothing: "Remote, Europe, Germany" is Europe.
  allow = allow.filter((c) => c[0] === '@' || !allow.some((r) => r[0] === '@' && regionMembers(r).has(c)));
  // A limit written into the location itself: "Anywhere (US citizens only)", "Remote, Anywhere - Must be authorized to work in the US".
  const locClues = sentenceClues(locNoTz).filter((c) => c.kind === 'only' && c.strong && c.codes.length);
  if (locClues.length) allow = uniq(locClues.flatMap((c) => c.codes));
  else if (fromLoc.global && !allow.length) allow = ['*'];
  else if (fromLoc.global && allow.length && /\b(?:worldwide|anywhere|global)\b/i.test(main) && !/\banywhere (?:in|within)\b/i.test(main) && !LOC_LIMIT.test(main)) allow = ['*'];
  if (allow.length) {
    how = 2;
    ev = loc.length > 120 ? loc.slice(0, 117) + '...' : loc;
  }
  const desc = i.desc || '';
  const clues = desc ? cluesOf(desc.slice(0, 20000)) : [];
  const hours = hoursOf(desc, loc);
  const strongOnly = clues.filter((c) => c.kind === 'only' && c.strong);
  const opens = clues.filter((c) => c.kind === 'open');
  const globals = clues.filter((c) => c.kind === 'global');
  const weak = clues.filter((c) => c.kind === 'weak');
  const denies = clues.filter((c) => c.deny && c.deny.length);
  let isWeak = false;

  if (i.remote) {
    const locIsGeneric = how === 2 && allow.length === 1 && allow[0] === '*';
    if (!allow.length || locIsGeneric) {
      if (strongOnly.length) {
        // A clear limit in the text wins over a bare "Remote" or a generic "Worldwide".
        allow = uniq(strongOnly.flatMap((c) => c.codes).concat(opens.flatMap((c) => c.codes)));
        how = 1;
        ev = strongOnly[0].quote;
      } else if (opens.length && !globals.some((g) => g.strong)) {
        allow = uniq(opens.flatMap((c) => c.codes));
        how = 1;
        ev = opens[0].quote;
      } else if (!allow.length && globals.length) {
        allow = ['*'];
        how = 1;
        const strongG = globals.find((g) => g.strong);
        if (!strongG) isWeak = true;
        ev = (strongG || globals[0]).quote;
      } else if (!allow.length && i.hintCountry) {
        allow = [i.hintCountry];
        how = 1;
        isWeak = true;
        ev = 'Posted for ' + (kb().countries.get(i.hintCountry)?.name || i.hintCountry);
      } else if (!allow.length && weak.length) {
        // Only indirect clues: the country they point at most. A tie keeps every country in it.
        const votes = new Map<string, number>();
        for (const w of weak) for (const c of w.codes) votes.set(c, (votes.get(c) || 0) + (w.w || 1));
        const top = Math.max(...Array.from(votes.values()));
        allow = Array.from(votes.entries()).filter(([, v]) => v === top).map(([c]) => c);
        how = 1;
        isWeak = true;
        ev = weak.find((w) => w.codes.includes(allow[0]))!.quote;
      } else if (!allow.length && i.salaryCur && ['INR', 'GBP', 'EUR', 'CAD', 'AUD', 'SGD'].includes(i.salaryCur)) {
        const map: Record<string, string> = { INR: 'IN', GBP: 'GB', EUR: '@EUROPE', CAD: 'CA', AUD: 'AU', SGD: 'SG' };
        allow = [map[i.salaryCur]];
        how = 1;
        isWeak = true;
        ev = 'Pays in ' + i.salaryCur;
      }
    } else if (how === 2 && opens.length) {
      // "Remote - US" plus "we also hire in India and the UK" in the text.
      for (const c of opens.flatMap((x) => x.codes)) if (!allow.includes(c)) allow.push(c);
    }
    // Places the text rules out, wherever they were said.
    if (denies.length) {
      deny = uniq([...deny, ...denies.flatMap((c) => c.deny!)]);
      if (!ev) ev = denies[0].quote;
    }
  }
  if (deny.length) allow = allow.filter((c) => !deny.includes(c));
  const out: Reach = { allow, how };
  if (deny.length) out.deny = deny;
  if (hours.tz) out.tz = hours.tz;
  if (hours.tzk) out.tzk = hours.tzk;
  if (isWeak) out.weak = true;
  if (ev) out.ev = ev;
  return out;
}

/** Compact text form for the index rows: "2|IN,@APAC|-5,1,r", "1w|US", "0|", "2|*!IN". */
export function encodeReach(r: Reach | undefined): string {
  if (!r) return '';
  let s = r.how + (r.weak ? 'w' : '') + '|' + r.allow.join(',');
  if (r.deny?.length) s += '!' + r.deny.join(',');
  if (r.tz) s += '|' + r.tz[0] + ',' + r.tz[1] + (r.tzk ? ',' + r.tzk : '');
  return s;
}

export function decodeReach(s: string | undefined): Reach | undefined {
  if (!s) return undefined;
  const [head, allowRaw = '', tzRaw] = s.split('|');
  const [allowPart, denyPart] = allowRaw.split('!');
  const r: Reach = { how: (parseInt(head, 10) || 0) as Reach['how'], allow: allowPart ? allowPart.split(',') : [] };
  if (head.includes('w')) r.weak = true;
  if (denyPart) r.deny = denyPart.split(',');
  if (tzRaw) {
    const [a, b, k] = tzRaw.split(',');
    if (Number.isFinite(Number(a)) && Number.isFinite(Number(b))) r.tz = [Number(a), Number(b)];
    if (k === 's' || k === 'r') r.tzk = k;
  }
  return r;
}
