import "server-only";
import { Pool } from "pg";
import type { LeasingMove, MoveKind } from "./leasing-moves";
import type { Loaded, Saved } from "./source";

// Where a client's leasing moves are kept (leasing-moves.ts). Real clients' moves must last, so they are kept only in
// a database: Postgres, from DATABASE_URL (on Render, a Render Postgres database's internal address). Without one,
// saving says it is not switched on yet: World never keeps a real client's moves in memory, where a restart would lose
// them without a word. Moves are only ever added, never changed or removed.
//
// Settings, on the server only:
//   DATABASE_URL   postgres://... Never in the browser, git or chat.

export interface MovesStore {
  list(orgId: string): Promise<Loaded<LeasingMove[]>>;
  add(orgId: string, move: { prospect: string; kind: MoveKind; value: string }): Promise<Saved<LeasingMove>>;
}

const TABLE = `
CREATE TABLE IF NOT EXISTS world_leasing_moves (
  id uuid PRIMARY KEY,
  org_id text NOT NULL,
  prospect text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('stage', 'note', 'shownBy')),
  value text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS world_leasing_moves_org_at ON world_leasing_moves (org_id, at);
`;

const MAX_PER_ORG = 20_000;
const SAVE_FAILED = "Your update was not saved. Try again in a minute.";
const READ_FAILED = "Your updates could not be read just now. Try again in a minute.";

export class PgMovesStore implements MovesStore {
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

  async list(orgId: string): Promise<Loaded<LeasingMove[]>> {
    try {
      await this.table();
      const r = await this.pool.query<{ id: string; prospect: string; kind: MoveKind; value: string; at: Date }>(
        "SELECT id, prospect, kind, value, at FROM world_leasing_moves WHERE org_id = $1 ORDER BY at DESC, id DESC LIMIT $2",
        [orgId, MAX_PER_ORG],
      );
      // The newest moves are read, so a busy office never loses today's work; they are handed back oldest first.
      return { ok: true, value: r.rows.reverse().map((x) => ({ id: x.id, prospect: x.prospect, kind: x.kind, value: x.value, at: x.at.toISOString() })) };
    } catch {
      return { ok: false, missing: READ_FAILED };
    }
  }

  async add(orgId: string, move: { prospect: string; kind: MoveKind; value: string }): Promise<Saved<LeasingMove>> {
    try {
      await this.table();
      const r = await this.pool.query<{ id: string; at: Date }>(
        "INSERT INTO world_leasing_moves (id, org_id, prospect, kind, value) VALUES ($1, $2, $3, $4, $5) RETURNING id, at",
        [crypto.randomUUID(), orgId, move.prospect, move.kind, move.value],
      );
      const row = r.rows[0]!;
      return { ok: true, value: { id: row.id, prospect: move.prospect, kind: move.kind, value: move.value, at: row.at.toISOString() } };
    } catch {
      return { ok: false, problem: SAVE_FAILED };
    }
  }
}

const shared = globalThis as typeof globalThis & { __pestaWorldMoves?: { url: string; store: PgMovesStore } };

/** The store, when a database is set; null when saving is not switched on. One pool for the whole server. */
export function movesStore(env: NodeJS.ProcessEnv = process.env): MovesStore | null {
  const url = env.DATABASE_URL?.trim();
  if (!url || !/^postgres(ql)?:\/\//.test(url)) return null;
  if (shared.__pestaWorldMoves?.url !== url) {
    const pool = new Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
    // A dropped connection is retried on the next query; it must never stop the server.
    pool.on("error", () => undefined);
    shared.__pestaWorldMoves = { url, store: new PgMovesStore(pool) };
  }
  return shared.__pestaWorldMoves.store;
}
