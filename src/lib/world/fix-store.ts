import "server-only";
import type { Pool } from "pg";
import { worldPool } from "./db";
import type { FactFix } from "./fact-fix";
import type { Loaded, Saved } from "./source";

// The fixes the office saved (fact-fix.ts). A real client's fixes must last, so they are kept only in the database
// (DATABASE_URL); without one, saving says it is not switched on yet. The demo keeps its fixes in memory. Fixes are
// only added: for the same thing, the newest fix wins.
//
// Settings, on the server only:
//   DATABASE_URL   postgres://... Never in the browser, git or chat.

export interface FixStore {
  /** One company's fixes, newest first. */
  list(orgId: string): Promise<Loaded<FactFix[]>>;
  add(orgId: string, fix: Omit<FactFix, "id" | "at">): Promise<Saved<FactFix>>;
}

const MOST = 200;

const TABLE = `
CREATE TABLE IF NOT EXISTS world_fact_fixes (
  id uuid PRIMARY KEY,
  org_id text NOT NULL,
  caller text NOT NULL,
  agent text,
  about text NOT NULL,
  fact_sheet text,
  fact_line text,
  right_text text NOT NULL,
  saved_by text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS world_fact_fixes_org_at ON world_fact_fixes (org_id, at);
`;

const SAVE_FAILED = "That was not saved. Try again in a minute.";
const READ_FAILED = "The fixes could not be read just now. Try again in a minute.";

interface Row {
  id: string;
  caller: string;
  agent: string | null;
  about: string;
  fact_sheet: string | null;
  fact_line: string | null;
  right_text: string;
  saved_by: string;
  at: Date;
}

const fromRow = (r: Row): FactFix => ({
  id: r.id,
  caller: r.caller,
  agent: r.agent,
  about: r.about,
  fact: r.fact_sheet !== null && r.fact_line !== null ? { sheet: r.fact_sheet, line: r.fact_line } : null,
  right: r.right_text,
  by: r.saved_by,
  at: r.at.toISOString(),
});

export class PgFixStore implements FixStore {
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

  async list(orgId: string): Promise<Loaded<FactFix[]>> {
    try {
      await this.table();
      const r = await this.pool.query<Row>(
        "SELECT id, caller, agent, about, fact_sheet, fact_line, right_text, saved_by, at FROM world_fact_fixes WHERE org_id = $1 ORDER BY at DESC, id DESC LIMIT $2",
        [orgId, MOST],
      );
      return { ok: true, value: r.rows.map(fromRow) };
    } catch {
      return { ok: false, missing: READ_FAILED };
    }
  }

  async add(orgId: string, fix: Omit<FactFix, "id" | "at">): Promise<Saved<FactFix>> {
    try {
      await this.table();
      const id = crypto.randomUUID();
      const r = await this.pool.query<{ at: Date }>(
        "INSERT INTO world_fact_fixes (id, org_id, caller, agent, about, fact_sheet, fact_line, right_text, saved_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING at",
        [id, orgId, fix.caller, fix.agent, fix.about, fix.fact?.sheet ?? null, fix.fact?.line ?? null, fix.right, fix.by],
      );
      return { ok: true, value: { ...fix, id, at: r.rows[0]!.at.toISOString() } };
    } catch {
      return { ok: false, problem: SAVE_FAILED };
    }
  }
}

/** The demo's fixes, until the app restarts. */
export class MemoryFixStore implements FixStore {
  private readonly fixes: { orgId: string; fix: FactFix }[] = [];

  async list(orgId: string): Promise<Loaded<FactFix[]>> {
    return { ok: true, value: this.fixes.filter((f) => f.orgId === orgId).map((f) => f.fix).reverse().slice(0, MOST) };
  }

  async add(orgId: string, fix: Omit<FactFix, "id" | "at">): Promise<Saved<FactFix>> {
    const saved = { ...fix, id: crypto.randomUUID(), at: new Date().toISOString() };
    this.fixes.push({ orgId, fix: saved });
    if (this.fixes.length > 2000) this.fixes.shift();
    return { ok: true, value: saved };
  }
}

const shared = globalThis as typeof globalThis & { __pestaWorldFixes?: { pool: Pool; store: PgFixStore }; __pestaWorldDemoFixes?: MemoryFixStore };

/** The database store, when a database is set; null when saving is not switched on. */
export function fixStore(env: NodeJS.ProcessEnv = process.env): FixStore | null {
  const pool = worldPool(env);
  if (!pool) return null;
  if (shared.__pestaWorldFixes?.pool !== pool) shared.__pestaWorldFixes = { pool, store: new PgFixStore(pool) };
  return shared.__pestaWorldFixes.store;
}

/** The demo's store. */
export function demoFixStore(): MemoryFixStore {
  return (shared.__pestaWorldDemoFixes ??= new MemoryFixStore());
}
