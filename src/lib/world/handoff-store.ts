import "server-only";
import type { Pool } from "pg";
import { worldPool } from "./db";
import type { HandoffMove } from "./handoff";
import type { Loaded, Saved } from "./source";

// Who holds each caller (handoff.ts). A real client's steps must last, so they are kept only in the database
// (DATABASE_URL); without one, saving says it is not switched on yet. The demo keeps its steps in memory, like
// everything else added to the demo. Steps are only added: the newest one for a caller says who holds them.
//
// Settings, on the server only:
//   DATABASE_URL   postgres://... Never in the browser, git or chat.

export interface HandoffStore {
  /** The newest step of every caller of one company. */
  latest(orgId: string): Promise<Loaded<HandoffMove[]>>;
  add(orgId: string, move: Omit<HandoffMove, "at">): Promise<Saved<HandoffMove>>;
}

const TABLE = `
CREATE TABLE IF NOT EXISTS world_handoffs (
  id uuid PRIMARY KEY,
  org_id text NOT NULL,
  caller text NOT NULL,
  take boolean NOT NULL,
  saved_by text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS world_handoffs_org_caller_at ON world_handoffs (org_id, caller, at);
`;

const SAVE_FAILED = "That was not saved. Try again in a minute.";
const READ_FAILED = "Who has each conversation could not be read just now. Try again in a minute.";

export class PgHandoffStore implements HandoffStore {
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

  async latest(orgId: string): Promise<Loaded<HandoffMove[]>> {
    try {
      await this.table();
      const r = await this.pool.query<{ caller: string; take: boolean; saved_by: string; at: Date }>(
        // The newest steps first, so a very busy company never loses the ones from today.
        "SELECT caller, take, saved_by, at FROM (SELECT DISTINCT ON (caller) caller, take, saved_by, at, id FROM world_handoffs WHERE org_id = $1 ORDER BY caller, at DESC, id DESC) s ORDER BY at DESC, id DESC LIMIT 5000",
        [orgId],
      );
      return { ok: true, value: r.rows.map((x) => ({ caller: x.caller, take: x.take, by: x.saved_by, at: x.at.toISOString() })) };
    } catch {
      return { ok: false, missing: READ_FAILED };
    }
  }

  async add(orgId: string, move: Omit<HandoffMove, "at">): Promise<Saved<HandoffMove>> {
    try {
      await this.table();
      const r = await this.pool.query<{ at: Date }>("INSERT INTO world_handoffs (id, org_id, caller, take, saved_by) VALUES ($1, $2, $3, $4, $5) RETURNING at", [
        crypto.randomUUID(),
        orgId,
        move.caller,
        move.take,
        move.by,
      ]);
      return { ok: true, value: { ...move, at: r.rows[0]!.at.toISOString() } };
    } catch {
      return { ok: false, problem: SAVE_FAILED };
    }
  }
}

/** The demo's steps, until the app restarts. */
export class MemoryHandoffStore implements HandoffStore {
  private readonly moves = new Map<string, HandoffMove>();

  async latest(orgId: string): Promise<Loaded<HandoffMove[]>> {
    return { ok: true, value: [...this.moves].filter(([k]) => k.startsWith(`${orgId}|`)).map(([, m]) => m) };
  }

  async add(orgId: string, move: Omit<HandoffMove, "at">): Promise<Saved<HandoffMove>> {
    const saved = { ...move, at: new Date().toISOString() };
    this.moves.set(`${orgId}|${move.caller}`, saved);
    return { ok: true, value: saved };
  }
}

const shared = globalThis as typeof globalThis & { __pestaWorldHandoffs?: { pool: Pool; store: PgHandoffStore }; __pestaWorldDemoHandoffs?: MemoryHandoffStore };

/** The database store, when a database is set; null when saving is not switched on. */
export function handoffStore(env: NodeJS.ProcessEnv = process.env): HandoffStore | null {
  const pool = worldPool(env);
  if (!pool) return null;
  if (shared.__pestaWorldHandoffs?.pool !== pool) shared.__pestaWorldHandoffs = { pool, store: new PgHandoffStore(pool) };
  return shared.__pestaWorldHandoffs.store;
}

/** The demo's store. */
export function demoHandoffStore(): MemoryHandoffStore {
  return (shared.__pestaWorldDemoHandoffs ??= new MemoryHandoffStore());
}
