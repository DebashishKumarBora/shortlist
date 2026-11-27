// Loads the knowledge files (skills, job titles, places) into fast lookup structures, once.
import { SKILLS_TXT, TITLES_TXT, PLACES_TXT } from './kb-data.ts';
import { tokenize } from './text.ts';
import type { Area, Family, Seniority } from './types.ts';

export interface Skill {
  id: number;
  name: string;
  cat: string;
}

interface Alias {
  skill: number;
  /** exact original tokens, for case-sensitive aliases */
  raw: string[] | null;
  listOnly: boolean;
  len: number;
}

interface TrieNode {
  next: Map<string, TrieNode>;
  hits: Alias[];
}

export interface KB {
  skills: Skill[];
  skillByName: Map<string, number>;
  trie: TrieNode;
  abbrev: Map<string, string>;
  roles: Set<string>;
  seniority: Map<string, Seniority>;
  families: { tokens: string[]; family: Family }[];
  countries: Map<string, { cc: string; name: string; area: Area }>;
  countryByName: Map<string, string>;
  states: Map<string, { cc: string; code: string; name: string }>;
  stateCodes: Map<string, { cc: string; code: string; name: string }[]>;
  cities: Map<string, { name: string; cc: string; state?: string }>;
  cityTokensMax: number;
}

let cache: KB | null = null;

export function kb(): KB {
  return cache || (cache = build());
}

function lines(txt: string): string[] {
  return txt.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}

function sections(txt: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let cur = '';
  for (const l of lines(txt)) {
    const m = l.match(/^\[(\w+)\]$/);
    if (m) {
      cur = m[1];
      out.set(cur, []);
    } else if (cur) out.get(cur)!.push(l);
  }
  return out;
}

function build(): KB {
  const skills: Skill[] = [];
  const skillByName = new Map<string, number>();
  const trie: TrieNode = { next: new Map(), hits: [] };

  const addAlias = (aliasRaw: string, skill: number) => {
    let a = aliasRaw;
    let listOnly = false;
    let cs = false;
    while (a[0] === '~' || a[0] === '=') {
      if (a[0] === '~') listOnly = true;
      else cs = true;
      a = a.slice(1);
    }
    a = a.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (!a) return;
    const variants = new Set([a]);
    if (a.includes('-') && !cs) variants.add(a.replace(/-/g, ' '));
    for (const v of variants) {
      const toks = tokenize(v);
      if (!toks.length) continue;
      let node = trie;
      for (const t of toks) {
        let nx = node.next.get(t.n);
        if (!nx) {
          nx = { next: new Map(), hits: [] };
          node.next.set(t.n, nx);
        }
        node = nx;
      }
      if (!node.hits.some((h) => h.skill === skill && (h.raw ? 1 : 0) === (cs ? 1 : 0))) {
        node.hits.push({ skill, raw: cs ? toks.map((t) => t.r) : null, listOnly, len: toks.length });
      }
    }
  };

  for (const l of lines(SKILLS_TXT)) {
    const semi = l.lastIndexOf(';');
    if (semi < 0) continue;
    const cat = l.slice(semi + 1).trim();
    const parts = l.slice(0, semi).split('|').map((p) => p.trim()).filter(Boolean);
    if (!parts.length) continue;
    const name = parts[0].replace(/^[~=]+/, '');
    const id = skills.length;
    skills.push({ id, name, cat });
    skillByName.set(name.toLowerCase(), id);
    for (const p of parts) addAlias(p, id);
  }

  const t = sections(TITLES_TXT);
  const abbrev = new Map<string, string>();
  for (const l of t.get('abbrev') || []) {
    const i = l.indexOf('=');
    if (i > 0) abbrev.set(l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim().toLowerCase());
  }
  const roles = new Set((t.get('roles') || []).map((r) => r.toLowerCase()));
  const seniority = new Map<string, Seniority>();
  for (const l of t.get('seniority') || []) {
    const i = l.indexOf('=');
    if (i > 0) seniority.set(l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim() as Seniority);
  }
  const families: { tokens: string[]; family: Family }[] = [];
  for (const l of t.get('families') || []) {
    const i = l.indexOf('|');
    if (i < 0) continue;
    families.push({ family: l.slice(0, i).trim() as Family, tokens: l.slice(i + 1).trim().toLowerCase().split(/\s+/) });
  }
  families.sort((a, b) => b.tokens.length - a.tokens.length);

  const p = sections(PLACES_TXT);
  const countries = new Map<string, { cc: string; name: string; area: Area }>();
  const countryByName = new Map<string, string>();
  for (const l of p.get('countries') || []) {
    const [body, area] = l.split(';');
    const parts = body.split('|').map((x) => x.trim());
    const cc = parts[0];
    countries.set(cc, { cc, name: parts[1], area: area.trim() as Area });
    for (const n of parts.slice(1)) countryByName.set(n.toLowerCase().replace(/\./g, ''), cc);
    countryByName.set(parts[1].toLowerCase(), cc);
  }
  const states = new Map<string, { cc: string; code: string; name: string }>();
  const stateCodes = new Map<string, { cc: string; code: string; name: string }[]>();
  for (const l of p.get('states') || []) {
    const [body, cc] = l.split(';');
    const parts = body.split('|').map((x) => x.trim());
    const rec = { cc: cc.trim(), code: parts[0], name: parts[1] };
    for (const n of parts.slice(1)) states.set(n.toLowerCase(), rec);
    const list = stateCodes.get(parts[0]) || [];
    list.push(rec);
    stateCodes.set(parts[0], list);
  }
  const cities = new Map<string, { name: string; cc: string; state?: string }>();
  let cityTokensMax = 1;
  for (const l of p.get('cities') || []) {
    const [body, cc, st] = l.split(';');
    const parts = body.split('|').map((x) => x.trim());
    const rec = { name: parts[0], cc: cc.trim(), state: st && st.trim() ? st.trim() : undefined };
    for (const n of parts) {
      const k = n.toLowerCase();
      if (!cities.has(k)) cities.set(k, rec);
      cityTokensMax = Math.max(cityTokensMax, k.split(/\s+/).length);
    }
  }
  return {
    skills, skillByName, trie, abbrev, roles, seniority, families,
    countries, countryByName, states, stateCodes, cities, cityTokensMax,
  };
}

export interface SkillHit {
  skill: number;
  start: number;
  end: number;
  line: number;
}

export interface FindOptions {
  /** Lines (by index) that are known lists, such as a CV skills section. */
  listLines?: Set<number>;
  /** Lines to skip entirely, such as the name line of a CV. */
  skipLines?: Set<number>;
}

const SEP = /[,|•·;]|\s\/\s|\t/g;

function looksLikeList(line: string): boolean {
  const seps = (line.match(SEP) || []).length;
  if (seps < 2) return false;
  const parts = line.split(SEP).map((s) => s.trim()).filter(Boolean);
  const avg = parts.reduce((n, s) => n + s.split(/\s+/).length, 0) / Math.max(1, parts.length);
  return avg <= 3.5;
}

/** Finds every taxonomy skill in a text. Longest match wins; case rules and list-only rules are applied. */
export function findSkills(text: string, opts: FindOptions = {}): SkillHit[] {
  const K = kb();
  const out: SkillHit[] = [];
  const textLines = text.split('\n');
  let offset = 0;
  const pendingListOnly: { hit: SkillHit; lineText: string; at: number; len: number }[] = [];
  const countsByLine = new Map<number, number>();

  for (let li = 0; li < textLines.length; li++) {
    const line = textLines[li];
    const base = offset;
    offset += line.length + 1;
    if (opts.skipLines?.has(li) || !line.trim()) continue;
    const toks = tokenize(line);
    const tryMatch = (ts: { n: string; r: string; start: number; end: number }[], i: number) => {
      let node = K.trie;
      let best: { alias: Alias; endTok: number } | null = null;
      for (let j = i; j < ts.length && j < i + 7; j++) {
        if (j > i && !/^[ \t]*$/.test(line.slice(ts[j - 1].end, ts[j].start))) break;
        let nx = node.next.get(ts[j].n);
        if (!nx && ts[j].n.length > 3 && ts[j].n.endsWith('s')) nx = node.next.get(ts[j].n.slice(0, -1));
        if (!nx) break;
        node = nx;
        for (const h of node.hits) {
          if (h.raw) {
            let ok = true;
            for (let k = 0; k < h.raw.length; k++) if (ts[i + k]?.r !== h.raw[k]) ok = false;
            if (!ok) continue;
          }
          if (!best || h.len > best.alias.len || (h.len === best.alias.len && !h.listOnly && best.alias.listOnly)) {
            best = { alias: h, endTok: j };
          }
        }
      }
      return best;
    };
    let i = 0;
    while (i < toks.length) {
      const best = tryMatch(toks, i);
      if (best) {
        const hit: SkillHit = { skill: best.alias.skill, start: base + toks[i].start, end: base + toks[best.endTok].end, line: li };
        if (best.alias.listOnly) pendingListOnly.push({ hit, lineText: line, at: hit.start - base, len: hit.end - hit.start });
        else {
          out.push(hit);
          countsByLine.set(li, (countsByLine.get(li) || 0) + 1);
        }
        i = best.endTok + 1;
        continue;
      }
      const tk = toks[i];
      if (/[/\-]/.test(tk.r)) {
        let sub = 0;
        for (const part of tk.r.split(/[/\-]/)) {
          if (part) {
            const pt = { n: part.toLowerCase(), r: part, start: tk.start + sub, end: tk.start + sub + part.length };
            const b = tryMatch([pt], 0);
            if (b && b.alias.len === 1) {
              const hit: SkillHit = { skill: b.alias.skill, start: base + pt.start, end: base + pt.end, line: li };
              if (b.alias.listOnly) pendingListOnly.push({ hit, lineText: line, at: hit.start - base, len: hit.end - hit.start });
              else {
                out.push(hit);
                countsByLine.set(li, (countsByLine.get(li) || 0) + 1);
              }
            }
          }
          sub += part.length + 1;
        }
      }
      i++;
    }
  }
  for (const { hit, lineText, at, len } of pendingListOnly) {
    const before = lineText.slice(Math.max(0, at - 2), at);
    const after = lineText.slice(at + len, at + len + 2);
    const nearSep = /[,|/•;:(]/.test(before) || /[,|/•;)]/.test(after);
    if (opts.listLines?.has(hit.line) || looksLikeList(lineText) || (nearSep && (countsByLine.get(hit.line) || 0) >= 1)) out.push(hit);
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

export function skillIds(text: string, opts?: FindOptions): number[] {
  return Array.from(new Set(findSkills(text, opts).map((h) => h.skill)));
}

export function skillName(id: number): string {
  return kb().skills[id]?.name ?? '';
}

export function skillCat(id: number): string {
  return kb().skills[id]?.cat ?? '';
}
