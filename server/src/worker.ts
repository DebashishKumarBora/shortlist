// The Cloudflare side: one Worker in front, one Durable Object with its own SQLite database behind it.
// Everything that matters is in core.ts, which the tests run in Node.
import { DurableObject } from 'cloudflare:workers';
import { handle, migrate, type Db, type Env, type Row } from './core.ts';

interface WorkerEnv extends Env {
  ACCOUNTS: DurableObjectNamespace;
}

export class Accounts extends DurableObject<WorkerEnv> {
  private db: Db;

  constructor(ctx: DurableObjectState, env: WorkerEnv) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.db = {
      all: (q, ...p) => sql.exec(q, ...p).toArray() as Row[],
      one: (q, ...p) => (sql.exec(q, ...p).toArray()[0] as Row | undefined) ?? null,
      run: (q, ...p) => {
        sql.exec(q, ...p).toArray();
      },
      tx: (fn) => ctx.storage.transactionSync(fn),
    };
    ctx.blockConcurrencyWhile(async () => migrate(this.db));
  }

  fetch(req: Request): Promise<Response> {
    return handle(req, this.db, this.env);
  }
}

// Preflight checks never need the database.
const noDb: Db = {
  all: () => [],
  one: () => null,
  run: () => {},
  tx: (fn) => fn(),
};

export default {
  async fetch(req: Request, env: WorkerEnv): Promise<Response> {
    if (req.method === 'OPTIONS') return handle(req, noDb, env);
    const stub = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('main'));
    return stub.fetch(req);
  },
};
