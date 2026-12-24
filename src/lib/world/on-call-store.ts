import "server-only";
import type { Pool } from "pg";
import { worldPool } from "./db";
import { readOnCall, type OnCallList } from "./on-call";
import type { Loaded, Saved } from "./source";

// Where each town's emergency call list is kept (on-call.ts). A real client's list must last, so it is kept only in the
// database (DATABASE_URL); without one, saving says it is not switched on yet. The demo keeps its lists in memory, like
// everything else added to the demo. Each save is a new row; the newest one is the list.
//
// Settings, on the server only:
//   DATABASE_URL   postgres://... Never in the browser, git or chat.

export interface TownOnCall extends SavedOnCall {
  managerId: string;
}

export interface SavedOnCall {
  list: OnCallList;
  by: string;
  /** ISO time. */
  at: string;
}

export interface OnCallStore {
  get(orgId: string, managerId: string): Promise<Loaded<SavedOnCall | null>>;
  set(orgId: string, managerId: string, list: OnCallList, by: string): Promise<Saved<SavedOnCall>>;
  /** The newest list of every town of one company. */
  all(orgId: string): Promise<Loaded<TownOnCall[]>>;
}

const TABLE = `
CREATE TABLE IF NOT EXISTS world_on_call (
  id uuid PRIMARY KEY,
  org_id text NOT NULL,
  manager_id text NOT NULL,
  list text NOT NULL,
  saved_by text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS world_on_call_town_at ON world_on_call (org_id, manager_id, at);
`;

const SAVE_FAILED = "The list was not saved. Try again in a minute.";
const READ_FAILED = "The emergency call list could not be read just now. Try again in a minute.";

export class PgOnCallStore implements OnCallStore {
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

  async get(orgId: string, managerId: string): Promise<Loaded<SavedOnCall | null>> {
    try {
      await this.table();
      const r = await this.pool.query<{ list: string; saved_by: string; at: Date }>(
        "SELECT list, saved_by, at FROM world_on_call WHERE org_id = $1 AND manager_id = $2 ORDER BY at DESC, id DESC LIMIT 1",
        [orgId, managerId],
      );
      const row = r.rows[0];
      const list = row ? readOnCall(row.list) : null;
      return { ok: true, value: row && list ? { list, by: row.saved_by, at: row.at.toISOString() } : null };
    } catch {
      return { ok: false, missing: READ_FAILED };
    }
  }

  async all(orgId: string): Promise<Loaded<TownOnCall[]>> {
    try {
      await this.table();
      const r = await this.pool.query<{ manager_id: string; list: string; saved_by: string; at: Date }>(
        "SELECT DISTINCT ON (manager_id) manager_id, list, saved_by, at FROM world_on_call WHERE org_id = $1 ORDER BY manager_id, at DESC, id DESC LIMIT 1000",
        [orgId],
      );
      const out: TownOnCall[] = [];
      for (const row of r.rows) {
        const list = readOnCall(row.list);
        if (list) out.push({ managerId: row.manager_id, list, by: row.saved_by, at: row.at.toISOString() });
      }
      return { ok: true, value: out };
    } catch {
      return { ok: false, missing: READ_FAILED };
    }
  }

  async set(orgId: string, managerId: string, list: OnCallList, by: string): Promise<Saved<SavedOnCall>> {
    try {
      await this.table();
      const r = await this.pool.query<{ at: Date }>(
        "INSERT INTO world_on_call (id, org_id, manager_id, list, saved_by) VALUES ($1, $2, $3, $4, $5) RETURNING at",
        [crypto.randomUUID(), orgId, managerId, JSON.stringify(list), by],
      );
      return { ok: true, value: { list, by, at: r.rows[0]!.at.toISOString() } };
    } catch {
      return { ok: false, problem: SAVE_FAILED };
    }
  }
}

/** The demo's lists, until the app restarts. */
export class MemoryOnCallStore implements OnCallStore {
  private readonly lists = new Map<string, SavedOnCall>();

  async get(orgId: string, managerId: string): Promise<Loaded<SavedOnCall | null>> {
    return { ok: true, value: this.lists.get(`${orgId}|${managerId}`) ?? null };
  }

  async set(orgId: string, managerId: string, list: OnCallList, by: string): Promise<Saved<SavedOnCall>> {
    const saved = { list, by, at: new Date().toISOString() };
    this.lists.set(`${orgId}|${managerId}`, saved);
    return { ok: true, value: saved };
  }

  async all(orgId: string): Promise<Loaded<TownOnCall[]>> {
    const out: TownOnCall[] = [];
    for (const [k, v] of this.lists) {
      const [org, managerId] = k.split("|");
      if (org === orgId && managerId) out.push({ managerId, ...v });
    }
    return { ok: true, value: out };
  }
}

const shared = globalThis as typeof globalThis & { __pestaWorldOnCall?: { pool: Pool; store: PgOnCallStore }; __pestaWorldDemoOnCall?: MemoryOnCallStore };

/** The database store, when a database is set; null when saving is not switched on. */
export function onCallStore(env: NodeJS.ProcessEnv = process.env): OnCallStore | null {
  const pool = worldPool(env);
  if (!pool) return null;
  if (shared.__pestaWorldOnCall?.pool !== pool) shared.__pestaWorldOnCall = { pool, store: new PgOnCallStore(pool) };
  return shared.__pestaWorldOnCall.store;
}

/** The demo's store. */
export function demoOnCallStore(): MemoryOnCallStore {
  return (shared.__pestaWorldDemoOnCall ??= new MemoryOnCallStore());
}
