import "server-only";
import { Pool } from "pg";

// World's own database: Postgres, from DATABASE_URL (on Render, the database's address). It keeps what must last
// across restarts: a client's leasing moves (moves-store.ts) and portal sign-in links (portal-access.ts). One pool for
// the whole server.
//
// Settings, on the server only:
//   DATABASE_URL   postgres://... Never in the browser, git or chat.

const shared = globalThis as typeof globalThis & { __pestaWorldPool?: { url: string; pool: Pool } };

/** The pool, when a database is set; null otherwise. */
export function worldPool(env: NodeJS.ProcessEnv = process.env): Pool | null {
  const url = env.DATABASE_URL?.trim();
  if (!url || !/^postgres(ql)?:\/\//.test(url)) return null;
  if (shared.__pestaWorldPool?.url !== url) {
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
    // A dropped connection is retried on the next query; it must never stop the server.
    pool.on("error", () => undefined);
    shared.__pestaWorldPool = { url, pool };
  }
  return shared.__pestaWorldPool.pool;
}
