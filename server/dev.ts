// Runs the accounts server on this computer with Node's built-in SQLite, for development and the browser tests.
// Usage: npx tsx server/dev.ts [port] [database file]
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { handle, migrate, type Db, type Env, type Row } from './src/core.ts';

export function sqliteDb(file = ':memory:'): Db {
  const d = new DatabaseSync(file);
  let depth = 0;
  return {
    all: (q, ...p) => d.prepare(q).all(...(p as never[])) as Row[],
    one: (q, ...p) => (d.prepare(q).get(...(p as never[])) as Row | undefined) ?? null,
    run: (q, ...p) => {
      d.prepare(q).run(...(p as never[]));
    },
    tx: (fn) => {
      if (depth) return fn();
      depth++;
      d.exec('BEGIN');
      try {
        const r = fn();
        d.exec('COMMIT');
        return r;
      } catch (e) {
        d.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
  };
}

export function startDev(port: number, opts: { file?: string; env?: Env } = {}): Promise<http.Server> {
  const db = sqliteDb(opts.file);
  migrate(db);
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const ch of req) chunks.push(ch as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const method = req.method || 'GET';
    const request = new Request('http://localhost:' + port + (req.url || '/'), { method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks) });
    const response = await handle(request, db, opts.env || {});
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.argv[2] || 8787);
  startDev(port, { file: process.argv[3] }).then(() => console.log('Shortlist accounts server on http://localhost:' + port));
}
