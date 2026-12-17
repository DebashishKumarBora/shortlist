// What the crawler remembers between hourly runs: every open job, each board's health, and recent closures.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { Job } from '../core/types.ts';
import type { Board, FocusState } from '../sources/types.ts';

export interface BoardState {
  last?: number;
  next?: number;
  err?: string;
  errs?: number;
  jobs?: number;
  cursor?: number;
  gone?: boolean;
  added?: number;
  /** focus pass progress (Workday, SmartRecruiters) */
  fx?: FocusState;
  /** the company's real name, when the seed list only had a short code */
  name?: string;
  nameAt?: number;
}

export interface Stored extends Job {
  lastSeen: number;
  key: string;
  h: string;
}

export interface RunRecord {
  t: number;
  total: number;
  added: number;
  closed: number;
  sec: number;
}

export interface State {
  v: 1;
  savedAt: number;
  boards: Record<string, BoardState>;
  discovered: Board[];
  /** fingerprint -> when a job with it closed, to spot reposts */
  tomb: Record<string, number>;
  history: RunRecord[];
  /** Company site -> careers inboxes found there, and when it was read. */
  contacts?: Record<string, { e: string[]; at: number }>;
  jobs: Map<string, Stored>;
}

export function emptyState(): State {
  return { v: 1, savedAt: 0, boards: {}, discovered: [], tomb: {}, history: [], jobs: new Map() };
}

export function boardKey(b: { src: string; token: string }): string {
  return b.src + ':' + b.token.toLowerCase();
}

export function loadState(file: string): State {
  if (!fs.existsSync(file)) return emptyState();
  try {
    const text = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8');
    const lines = text.split('\n');
    const head = JSON.parse(lines[0]);
    const st: State = { ...emptyState(), ...head, jobs: new Map() };
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i]) continue;
      const j = JSON.parse(lines[i]) as Stored;
      st.jobs.set(j.id, j);
    }
    return st;
  } catch (e) {
    console.warn('State file could not be read, starting fresh:', (e as Error).message);
    return emptyState();
  }
}

export function saveState(file: string, st: State): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const { jobs, ...head } = st;
  const parts: string[] = [JSON.stringify({ ...head, savedAt: Math.floor(Date.now() / 1000) })];
  for (const j of jobs.values()) parts.push(JSON.stringify(j));
  fs.writeFileSync(file, zlib.gzipSync(parts.join('\n'), { level: 6 }));
}
