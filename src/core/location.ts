// Reads free-text job locations ("Bengaluru, India", "Remote - US", "New York, NY | London") into places and areas.
import { kb } from './kb.ts';
import { stripTz } from './reach.ts';
import { cleanChars, plainDashes } from './text.ts';
import type { Area, Place, WorkMode } from './types.ts';

export interface LocationInfo {
  places: Place[];
  mode: WorkMode;
  /** For remote jobs: 'global', a country code, or a region word. */
  scope?: string;
  areas: Area[];
  label: string;
}

const REMOTE = /\b(remote|anywhere|worldwide|world-wide|work from home|work-from-home|wfh|distributed|telecommute|telework|virtual|home[- ]based|work from anywhere)\b/i;
// A location that is only "Global" or "International" means anywhere; "Global Capability Centre, Pune" does not.
const ONLY_GLOBAL = /^[^A-Za-z]*(?:global|international)[^A-Za-z]*$/i;
// "Worldwide (excluding India)": the places after "except" are where the job is not.
const EXCEPT_PART = /\s*[(,\-–]?\s*\b(?:except(?:\s+for)?|excluding|excl\.?|other than|apart from|but not|not including)\b[^)|;]*\)?/gi;
const HYBRID = /\bhybrid\b/i;
const ONSITE = /\b(on-?site|in[- ]office|office[- ]based|in[- ]person)\b/i;
const GLOBAL = /\b(worldwide|global(ly)?|anywhere|international|all locations|any location|earth)\b/i;

const REGIONS: [RegExp, Area[], string][] = [
  [/\bemea\b/i, ['uk', 'eu', 'mea'], 'EMEA'],
  [/\b(europe|european union|\beu\b)\b/i, ['eu', 'uk'], 'Europe'],
  [/\b(apac|asia[- ]pacific|asia)\b/i, ['apac', 'in'], 'APAC'],
  [/\b(latam|latin america|south america|central america)\b/i, ['latam'], 'LATAM'],
  [/\bnorth america\b|\bnorthern america\b/i, ['us', 'ca'], 'North America'],
  [/\bamericas\b/i, ['us', 'ca', 'latam'], 'Americas'],
  [/\b(middle east|mena|gcc|gulf)\b/i, ['mea'], 'Middle East'],
  [/\bafrica\b/i, ['mea'], 'Africa'],
  [/\b(dach)\b/i, ['eu'], 'DACH'],
  [/\b(nordics|scandinavia)\b/i, ['eu'], 'Nordics'],
  [/\b(oceania|anz)\b/i, ['apac'], 'Oceania'],
];

const NOISE = /\b(remote|hybrid|on-?site|in[- ]office|office|anywhere|work from home|wfh|flexible|multiple locations|various locations|various|locations?|based|only|preferred|optional|time ?zones?|tz|first|friendly|position|role|country|city|area|metro(politan)?|greater|region|hq|headquarters|home|virtual|distributed|telecommute|work from anywhere|full[- ]time|part[- ]time)\b/gi;

function resolvePart(part: string): { place: Place | null; region?: { areas: Area[]; label: string }; global: boolean } {
  const K = kb();
  // "US time zones" are working hours, not a place.
  const raw = stripTz(plainDashes(part).replace(EXCEPT_PART, ' '));
  let region: { areas: Area[]; label: string } | undefined;
  for (const [re, areas, label] of REGIONS) {
    if (re.test(raw)) {
      region = { areas, label };
      break;
    }
  }
  const global = GLOBAL.test(raw);
  // "or" between places in lower case only: "Salem, OR" is Oregon.
  const cleaned = raw.replace(/[()[\]]/g, ',').replace(/\s+or\s+/g, ' , ').replace(NOISE, ' ').replace(/\s+-\s+|\s+–\s+/g, ',');
  const comps = cleaned.split(/,|\s-\s|^-|-$/).map((c) => c.replace(/[.\s-]+$/g, '').replace(/^[\s:.-]+/, '').trim()).filter(Boolean);
  let city: { name: string; cc: string; state?: string } | undefined;
  let state: { cc: string; code: string; name: string } | undefined;
  let country: string | undefined;

  for (let i = 0; i < comps.length; i++) {
    const c = comps[i];
    const lc = c.toLowerCase().replace(/\./g, '');
    if (/^[A-Z]{2,3}$/.test(c)) {
      let local = city || country ? pickState(c, city?.cc || country) : undefined;
      // "Salem, OR": a city we know in another country (Salem, Tamil Nadu) is a different town when the state code says so.
      if (local && city && city.state && local.code !== city.state) local = undefined;
      if (local) {
        state = local;
        continue;
      }
      const cc = K.countryByName.get(lc);
      if (cc) {
        country = cc;
        continue;
      }
      if (!K.cities.has(lc)) {
        const st = !country ? pickState(c, 'US') || pickState(c, 'CA') : undefined;
        if (st) state = st;
        continue;
      }
    }
    const cc = K.countryByName.get(lc);
    if (cc) {
      country = cc;
      continue;
    }
    const st = K.states.get(lc);
    if (st && (i > 0 || !K.cities.has(lc))) {
      state = st;
      continue;
    }
    const ct = K.cities.get(lc) || K.cities.get(lc.replace(/\s+(city|area|metro)$/, ''));
    if (ct) {
      city = ct;
      continue;
    }
    // "Bangalore Urban", "Pune Office", "Greater London": try the first words, then any run of words.
    const words = lc.split(/\s+/);
    for (let n = Math.min(words.length, K.cityTokensMax); n >= 1 && !city; n--) {
      for (let s0 = 0; s0 + n <= words.length && !city; s0++) {
        const ct2 = K.cities.get(words.slice(s0, s0 + n).join(' '));
        if (ct2 && words.slice(s0, s0 + n).join(' ').length > 2) city = ct2;
      }
    }
    if (!country) {
      for (let n = Math.min(words.length, 4); n >= 1 && !country; n--) {
        for (let s0 = 0; s0 + n <= words.length && !country; s0++) {
          const key = words.slice(s0, s0 + n).join(' ');
          const cc2 = K.countryByName.get(key);
          if (cc2 && key.length > 2) country = cc2;
        }
      }
    }
  }
  if (state && city && state.cc !== city.cc) {
    // "Cambridge, MA": the state decides the country.
    city = { name: city.name, cc: state.cc, state: state.code };
  }
  const cc = country || state?.cc || city?.cc;
  if (!cc && !city) return { place: null, region, global };
  const place: Place = {};
  if (city) place.city = city.name;
  if (state) place.state = state.code;
  else if (city?.state && city.cc === cc) place.state = city.state;
  if (cc) {
    place.country = cc;
    place.area = K.countries.get(cc)?.area;
  }
  return { place, region, global };
}

function pickState(code: string, cc?: string) {
  const list = kb().stateCodes.get(code);
  if (!list) return undefined;
  if (cc) return list.find((s) => s.cc === cc);
  return list.find((s) => s.cc === 'US') || list[0];
}

export function parseLocation(input: string | string[] | undefined, hints: { country?: string; remote?: boolean | null; workplace?: string } = {}): LocationInfo {
  const K = kb();
  const texts = (Array.isArray(input) ? input : [input || '']).map((t) => cleanChars(String(t || ''))).filter(Boolean);
  const all = texts.join(' | ');
  let mode: WorkMode = '';
  const wp = (hints.workplace || '').toLowerCase();
  if (hints.remote === true || /remote/.test(wp)) mode = 'remote';
  else if (/hybrid/.test(wp)) mode = 'hybrid';
  else if (/on-?site|office/.test(wp)) mode = 'onsite';
  if (!mode) {
    if (HYBRID.test(all)) mode = 'hybrid';
    else if (REMOTE.test(all) || texts.some((t) => ONLY_GLOBAL.test(t))) mode = 'remote';
    else if (ONSITE.test(all)) mode = 'onsite';
  }
  const parts: string[] = [];
  for (const t of texts) {
    // "Bengaluru or Pune" splits; "Salem, OR" (Oregon) does not.
    for (const p of t.split(/\s*(?:;|\||\n|\/\s|\s\/|\sor\s|·|•)\s*/)) if (p.trim()) parts.push(p.trim());
  }
  const places: Place[] = [];
  const areas = new Set<Area>();
  let scope: string | undefined;
  let sawGlobal = false;
  for (const part of parts) {
    const r = resolvePart(part);
    if (r.place) {
      if (!places.some((x) => x.city === r.place!.city && x.country === r.place!.country && x.state === r.place!.state)) places.push(r.place);
      if (r.place.area) areas.add(r.place.area);
    }
    if (r.region) {
      for (const a of r.region.areas) areas.add(a);
      scope = scope || r.region.label;
    }
    if (r.global) sawGlobal = true;
  }
  if (!places.length && hints.country && K.countries.has(hints.country.toUpperCase())) {
    const cc = hints.country.toUpperCase();
    places.push({ country: cc, area: K.countries.get(cc)!.area });
    areas.add(K.countries.get(cc)!.area);
  }
  // "Americas, EMEA, APAC" or "Asia, Europe": only regions, no city or office. That is a remote job.
  if (!mode && scope && !places.length && parts.every((pt) => {
    const r = resolvePart(pt);
    return !!r.region && !r.place;
  })) mode = 'remote';
  if (mode === 'remote') {
    if (sawGlobal || (!places.length && !scope)) {
      scope = 'global';
      areas.add('remote');
    } else if (!scope && places.length) {
      const ccs = Array.from(new Set(places.map((p) => p.country).filter(Boolean)));
      scope = ccs.length === 1 && !places.some((p) => p.city) ? ccs[0] : ccs.length === 1 ? ccs[0] : undefined;
    }
  }
  if (!areas.size) areas.add('xx');
  return { places, mode, scope, areas: Array.from(areas), label: label(places, mode, scope, texts[0] || '') };
}

export function countryName(cc?: string): string {
  return (cc && kb().countries.get(cc)?.name) || cc || '';
}

export function label(places: Place[], mode: WorkMode, scope: string | undefined, fallback: string): string {
  const one = (p: Place) => {
    const country = countryName(p.country);
    if (p.city) {
      if (p.country === 'US' && p.state) return p.city + ', ' + p.state;
      return p.city + (country && country !== p.city ? ', ' + country : '');
    }
    if (p.state && p.country) return (kb().states.get(p.state.toLowerCase())?.name || p.state) + ', ' + country;
    return country;
  };
  let base = '';
  if (places.length === 1) base = one(places[0]);
  else if (places.length > 1) base = one(places[0]) + ' +' + (places.length - 1);
  if (mode === 'remote') {
    if (scope === 'global') return 'Remote, anywhere';
    if (scope && scope.length === 2) return 'Remote, ' + countryName(scope);
    if (scope) return 'Remote, ' + scope;
    return base ? 'Remote, ' + base : 'Remote';
  }
  if (!base) return fallback.slice(0, 60) || 'Location not listed';
  return mode === 'hybrid' ? base + ' (hybrid)' : base;
}
