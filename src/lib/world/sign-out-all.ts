import "server-only";
import { worldPool } from "./db";

// "Sign out everyone" (Pesta HQ): every team and client session made before this moment stops working, on every phone
// and computer, at once. Use it when the team password got out or someone leaves. Each session carries the time it ends
// (sign-in.ts), so the time it was made is known without a list of sessions: a session made before the moment is out.
// Portal phones are not touched: each portal link is taken back on its own (People with access).
//
// The moment is kept in World's database (world_settings), so a restart does not undo it; without a database it lasts
// until the server restarts, which ends no sessions by itself. The proxy asks on every page, so the moment is read at
// most every 15 seconds per server. When the database cannot be read, the last moment read stays in force.

const KEY = "signed_out_before";
const FRESH_MS = 15_000;

const TABLE = `
CREATE TABLE IF NOT EXISTS world_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`;

const shared = globalThis as typeof globalThis & {
  __pestaWorldSignedOut?: { at: number | null; readAt: number; table: boolean };
};
const state = (shared.__pestaWorldSignedOut ??= { at: null, readAt: 0, table: false });

async function table(env: NodeJS.ProcessEnv): Promise<ReturnType<typeof worldPool>> {
  const pool = worldPool(env);
  if (pool && !state.table) {
    await pool.query(TABLE);
    state.table = true;
  }
  return pool;
}

/** Sessions made before this time (milliseconds) are signed out. null: nobody has been signed out. */
export async function signedOutBefore(env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<number | null> {
  if (now - state.readAt < FRESH_MS) return state.at;
  const pool = worldPool(env);
  if (!pool) return state.at;
  try {
    await table(env);
    const r = await pool.query<{ value: string }>("SELECT value FROM world_settings WHERE key = $1", [KEY]);
    const at = Number(r.rows[0]?.value);
    // Never earlier than a moment this server already holds, so a slow read cannot bring sessions back.
    state.at = Number.isFinite(at) && at > 0 ? Math.max(at, state.at ?? 0) : state.at;
    state.readAt = now;
  } catch {
    // Keep the last moment read; try again on the next page.
  }
  return state.at;
}

/** Signs out every team and client session made before now. Throws when the database cannot keep it. */
export async function signOutEveryone(env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<number> {
  const pool = await table(env);
  if (pool) {
    await pool.query(
      `INSERT INTO world_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = GREATEST(world_settings.value::bigint, EXCLUDED.value::bigint)::text, updated_at = now()`,
      [KEY, String(now)],
    );
  }
  state.at = Math.max(now, state.at ?? 0);
  state.readAt = now;
  return state.at;
}

/** Tests only: forget what this server holds. */
export function forgetSignOut(): void {
  state.at = null;
  state.readAt = 0;
  state.table = false;
}
