// Talking to the Shortlist helper, the browser extension that fills application forms. The extension's bridge
// script on this page relays messages both ways; nothing here works, or is needed, without it.
import { applyProfile, answers, recordResult, workCountries, type ApplyPacket, type HelperResult } from './apply.ts';

const PAGE = 'shortlist-app';
const EXT = 'shortlist-helper';

const H: { version: string; seq: number; waiting: Map<number, (v: unknown) => void>; onChange: (() => void) | null; onResult: ((r: HelperResult, isNew: boolean) => void) | null; started: boolean } = {
  version: '',
  seq: 0,
  waiting: new Map(),
  onChange: null,
  onResult: null,
  started: false,
};

/** The helper's version when it is installed in this browser, otherwise ''. */
export function helperVersion(): string {
  return H.version;
}

function ask<T>(msg: Record<string, unknown>, ms = 2500): Promise<T | null> {
  const id = ++H.seq;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      H.waiting.delete(id);
      resolve(null);
    }, ms);
    H.waiting.set(id, (v) => {
      clearTimeout(timer);
      resolve(v as T);
    });
    window.postMessage({ from: PAGE, id, msg }, location.origin);
  });
}

async function takeResults(): Promise<void> {
  const r = await ask<{ results?: HelperResult[] }>({ type: 'results' });
  const list = r?.results || [];
  if (!list.length) return;
  const done: string[] = [];
  for (const x of list) {
    const isNew = recordResult(x);
    done.push(x.id);
    H.onResult?.(x, isNew);
  }
  ask({ type: 'ack', ids: done });
}

/** Sends your details and answers, so "Fill this page" in the helper works on any form. */
export function shareProfile(): void {
  if (H.version) ask({ type: 'profile', profile: applyProfile(), answers: answers(), where: workCountries() });
}

function connected(version: string): void {
  const was = H.version;
  H.version = version;
  if (!was) {
    shareProfile();
    takeResults();
    H.onChange?.();
  }
}

export function startHelper(handlers: { change?: () => void; result?: (r: HelperResult, isNew: boolean) => void }): void {
  H.onChange = handlers.change || null;
  H.onResult = handlers.result || null;
  if (H.started) return;
  H.started = true;
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window || !e.data || e.data.from !== EXT) return;
    const d = e.data as { hello?: { version: string }; id?: number; reply?: unknown; push?: { type: string; result?: HelperResult } };
    if (d.hello?.version) connected(d.hello.version);
    if (d.id && H.waiting.has(d.id)) {
      H.waiting.get(d.id)!(d.reply);
      H.waiting.delete(d.id);
    }
    if (d.push?.type === 'applied' && d.push.result) {
      const isNew = recordResult(d.push.result);
      H.onResult?.(d.push.result, isNew);
      ask({ type: 'ack', ids: [d.push.result.id] });
    }
  });
  // The bridge may have said hello before this page was listening: ask.
  ask<{ version?: string }>({ type: 'ping' }, 1500).then((r) => {
    if (r?.version) connected(r.version);
  });
}

/** Hands a packet to the helper, which opens the job's form in a new tab and fills it. */
export async function sendToHelper(packet: ApplyPacket): Promise<{ ok: boolean; why?: string }> {
  if (!H.version) return { ok: false, why: 'The helper is not installed in this browser.' };
  const r = await ask<{ ok?: boolean; error?: string }>({ type: 'apply', packet }, 6000);
  if (!r) return { ok: false, why: 'The helper did not answer. Refresh this page and try again.' };
  return r.ok ? { ok: true } : { ok: false, why: r.error || 'The helper could not open the job.' };
}
