// Polite HTTP for the crawler: timeouts, retries, a per-host queue, an honest user agent, robots.txt for plain websites.

export interface HttpOptions {
  userAgent: string;
  timeoutMs: number;
  perHost: number;
  retries: number;
  /** Lets tests swap the network for fixtures. */
  fetchImpl?: typeof fetch;
  /** Rewrites real API hosts to a local mock server in tests. */
  rewrite?: (url: string) => string;
}

export class HttpError extends Error {
  constructor(public status: number, public url: string, msg?: string) {
    super(msg || 'HTTP ' + status + ' for ' + url);
  }
}

export interface Http {
  json<T = any>(url: string, init?: RequestInit): Promise<T>;
  text(url: string, init?: RequestInit): Promise<string>;
  allowed(url: string): Promise<boolean>;
  stats: { requests: number; errors: number; bytes: number; byHost: Record<string, number> };
}

export function createHttp(opts: HttpOptions): Http {
  const doFetch = opts.fetchImpl || fetch;
  const queues = new Map<string, { active: number; waiting: (() => void)[] }>();
  const robots = new Map<string, Promise<string[]>>();
  const stats = { requests: 0, errors: 0, bytes: 0, byHost: {} as Record<string, number> };

  const slot = async (host: string) => {
    let q = queues.get(host);
    if (!q) {
      q = { active: 0, waiting: [] };
      queues.set(host, q);
    }
    if (q.active >= opts.perHost) await new Promise<void>((res) => q!.waiting.push(res));
    q.active++;
    return () => {
      q!.active--;
      const next = q!.waiting.shift();
      if (next) next();
    };
  };

  const request = async (url0: string, init: RequestInit = {}, accept = 'application/json'): Promise<Response> => {
    const url = opts.rewrite ? opts.rewrite(url0) : url0;
    const host = new URL(url0).host;
    const release = await slot(host);
    try {
      let lastErr: unknown;
      for (let attempt = 0; attempt <= opts.retries; attempt++) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), opts.timeoutMs);
        try {
          stats.requests++;
          stats.byHost[host] = (stats.byHost[host] || 0) + 1;
          const res = await doFetch(url, {
            ...init,
            signal: ctl.signal,
            headers: { 'User-Agent': opts.userAgent, Accept: accept, 'Accept-Language': 'en-US,en;q=0.8', ...(init.headers || {}) },
            redirect: 'follow',
          });
          if (res.status === 429 || res.status >= 500) {
            lastErr = new HttpError(res.status, url0);
            const wait = Math.min(20000, (Number(res.headers.get('retry-after')) || 2 ** attempt * 1.5) * 1000);
            if (attempt < opts.retries) await sleep(wait);
            continue;
          }
          if (!res.ok) throw new HttpError(res.status, url0);
          return res;
        } catch (e) {
          lastErr = e;
          if (e instanceof HttpError && e.status < 500 && e.status !== 429) throw e;
          if (attempt < opts.retries) await sleep(1000 * 2 ** attempt);
        } finally {
          clearTimeout(timer);
        }
      }
      stats.errors++;
      throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
    } finally {
      release();
    }
  };

  return {
    stats,
    async json(url, init) {
      const res = await request(url, init, 'application/json');
      const body = await res.text();
      stats.bytes += body.length;
      try {
        return JSON.parse(body);
      } catch {
        throw new Error('Not JSON from ' + url);
      }
    },
    async text(url, init) {
      const res = await request(url, init, 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8');
      const body = await res.text();
      stats.bytes += body.length;
      return body.length > 3_000_000 ? body.slice(0, 3_000_000) : body;
    },
    async allowed(url) {
      const u = new URL(url);
      const key = u.origin;
      if (!robots.has(key)) {
        robots.set(key, (async () => {
          try {
            const res = await request(u.origin + '/robots.txt', {}, 'text/plain');
            return disallowed(await res.text(), 'shortlistbot');
          } catch {
            return [];
          }
        })());
      }
      const rules = await robots.get(key)!;
      return !rules.some((p) => p && u.pathname.startsWith(p));
    },
  };
}

/** Disallow rules that apply to our bot (its own group, or "*"). */
export function disallowed(txt: string, bot: string): string[] {
  const groups: { agents: string[]; dis: string[] }[] = [];
  let cur: { agents: string[]; dis: string[] } | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (k === 'user-agent') {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], dis: [] };
        groups.push(cur);
      }
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && k === 'disallow') cur.dis.push(v);
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && bot.includes(a)));
  const pick = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  return pick.flatMap((g) => g.dis);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
