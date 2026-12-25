import "server-only";
import type { Pool } from "pg";
import { worldPool } from "./db";
import type { Loaded, Saved } from "./source";
import type { FactAsk } from "./tour-facts";

// When a client's office taps "Ask Sarah to find out" on a booked tour (console ask 37), the ask is kept here until the
// console collects it (GET /world/api/console/fact-asks). Only the console's call id and which facts are missing are
// kept: the console knows its own call, so no name or number is stored. Only in the database (DATABASE_URL); without
// one, saving says it is not switched on yet. Asks are only added, never changed.
//
// Settings, on the server only:
//   DATABASE_URL   postgres://... Never in the browser, git or chat.

export interface FactAskStore {
  /** One company's asks, newest first. */
  list(orgId: string): Promise<Loaded<FactAsk[]>>;
  add(orgId: string, ask: Omit<FactAsk, "id" | "at">): Promise<Saved<FactAsk>>;
}

const MOST = 500;

const TABLE = `
CREATE TABLE IF NOT EXISTS world_fact_asks (
  id uuid PRIMARY KEY,
  org_id text NOT NULL,
  call_id text NOT NULL,
  missing text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS world_fact_asks_org_at ON world_fact_asks (org_id, at);
`;

const SAVE_FAILED = "That was not saved. Try again in a minute.";
const READ_FAILED = "The asks could not be read just now. Try again in a minute.";

const keys = (v: string): FactAsk["missing"] => v.split(",").filter((k): k is FactAsk["missing"][number] => k === "moveIn" || k === "budget" || k === "pets" || k === "home");

export class PgFactAskStore implements FactAskStore {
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

  async list(orgId: string): Promise<Loaded<FactAsk[]>> {
    try {
      await this.table();
      const r = await this.pool.query<{ id: string; call_id: string; missing: string; at: Date }>(
        "SELECT id, call_id, missing, at FROM world_fact_asks WHERE org_id = $1 ORDER BY at DESC, id DESC LIMIT $2",
        [orgId, MOST],
      );
      return { ok: true, value: r.rows.map((x) => ({ id: x.id, callId: x.call_id, missing: keys(x.missing), at: x.at.toISOString() })) };
    } catch {
      return { ok: false, missing: READ_FAILED };
    }
  }

  async add(orgId: string, ask: Omit<FactAsk, "id" | "at">): Promise<Saved<FactAsk>> {
    try {
      await this.table();
      const id = crypto.randomUUID();
      const r = await this.pool.query<{ at: Date }>("INSERT INTO world_fact_asks (id, org_id, call_id, missing) VALUES ($1, $2, $3, $4) RETURNING at", [id, orgId, ask.callId, ask.missing.join(",")]);
      return { ok: true, value: { ...ask, id, at: r.rows[0]!.at.toISOString() } };
    } catch {
      return { ok: false, problem: SAVE_FAILED };
    }
  }
}

/** Asks kept until the app restarts: for checks without a database. */
export class MemoryFactAskStore implements FactAskStore {
  private readonly asks: { orgId: string; ask: FactAsk }[] = [];

  async list(orgId: string): Promise<Loaded<FactAsk[]>> {
    return { ok: true, value: this.asks.filter((a) => a.orgId === orgId).map((a) => a.ask).reverse().slice(0, MOST) };
  }

  async add(orgId: string, ask: Omit<FactAsk, "id" | "at">): Promise<Saved<FactAsk>> {
    const saved = { ...ask, id: crypto.randomUUID(), at: new Date().toISOString() };
    this.asks.push({ orgId, ask: saved });
    if (this.asks.length > 5000) this.asks.shift();
    return { ok: true, value: saved };
  }
}

const shared = globalThis as typeof globalThis & { __pestaWorldFactAsks?: { pool: Pool; store: PgFactAskStore } };

/** The database store, when a database is set; null when saving is not switched on. */
export function factAskStore(env: NodeJS.ProcessEnv = process.env): FactAskStore | null {
  const pool = worldPool(env);
  if (!pool) return null;
  if (shared.__pestaWorldFactAsks?.pool !== pool) shared.__pestaWorldFactAsks = { pool, store: new PgFactAskStore(pool) };
  return shared.__pestaWorldFactAsks.store;
}
