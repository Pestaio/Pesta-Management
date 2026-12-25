import "server-only";
import type { Pool } from "pg";
import { worldPool } from "../db";

// The last client list the voice console gave (list_clients), kept in World's database. World keeps the list in
// memory, and memory is empty after every restart (each deploy, and each time the free server wakes up). If the
// console is slow just then, World would think it has no clients: client Worlds opened as the demo and showed no
// data. With this, a restart starts from the last list the console gave, until the console answers again.
//
// Only what list_clients gives is kept: each client's console id, name and status. Nothing else about a client.
// Without a database (DATABASE_URL), nothing is kept and World works as before.

export interface KeptClientRow {
  slug: string;
  name: string | null;
  status: string | null;
}

const TABLE = `
CREATE TABLE IF NOT EXISTS world_client_list (
  console_url text PRIMARY KEY,
  rows jsonb NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
`;

export class PgClientListStore {
  private ready: Promise<void> | null = null;
  constructor(private readonly pool: Pool) {}

  private table(): Promise<void> {
    this.ready ??= this.pool.query(TABLE).then(
      () => undefined,
      (e) => {
        this.ready = null;
        throw e;
      },
    );
    return this.ready;
  }

  /** The last list kept for this console, or null when there is none or it cannot be read. */
  async read(consoleUrl: string): Promise<KeptClientRow[] | null> {
    try {
      await this.table();
      const r = await this.pool.query<{ rows: unknown }>("SELECT rows FROM world_client_list WHERE console_url = $1", [consoleUrl]);
      const rows = r.rows[0]?.rows;
      if (!Array.isArray(rows)) return null;
      return rows.filter(
        (x): x is KeptClientRow =>
          !!x && typeof x === "object" && typeof (x as KeptClientRow).slug === "string" && ((x as KeptClientRow).name === null || typeof (x as KeptClientRow).name === "string") && ((x as KeptClientRow).status === null || typeof (x as KeptClientRow).status === "string"),
      );
    } catch {
      return null;
    }
  }

  /** Keeps the newest list. A failure is ignored: the list in memory still works. */
  async save(consoleUrl: string, rows: KeptClientRow[]): Promise<void> {
    try {
      await this.table();
      await this.pool.query(
        "INSERT INTO world_client_list (console_url, rows, at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (console_url) DO UPDATE SET rows = EXCLUDED.rows, at = EXCLUDED.at",
        [consoleUrl, JSON.stringify(rows.map((r) => ({ slug: r.slug, name: r.name, status: r.status })))],
      );
    } catch {
      // Not kept this time; the next good list tries again.
    }
  }
}

const shared = globalThis as unknown as { __pestaWorldClientListStore?: { pool: Pool; store: PgClientListStore } };

/** The store, or null without a database. */
export function clientListStore(env: NodeJS.ProcessEnv = process.env): PgClientListStore | null {
  const pool = worldPool(env);
  if (!pool) return null;
  if (shared.__pestaWorldClientListStore?.pool !== pool) shared.__pestaWorldClientListStore = { pool, store: new PgClientListStore(pool) };
  return shared.__pestaWorldClientListStore.store;
}
