import "server-only";
import type { Pool } from "pg";
import { worldPool } from "../db";
import type { Loaded, Saved } from "../source";
import type { ConsoleStep } from "./console-steps";

// The console's steps on residents' live chat requests (console-steps.ts). A resident must see them after a restart,
// so with a database (DATABASE_URL) they are kept there; without one, in memory until the app restarts. Steps are only
// added, never changed, and a step the console sends twice (a retry) is kept once.

export interface StepStore {
  /** Keeps one step. duplicate: it was already kept. */
  add(orgId: string, step: ConsoleStep): Promise<Saved<{ duplicate: boolean }>>;
  /** One resident's steps, oldest first. */
  forResident(orgId: string, residentId: string): Promise<Loaded<ConsoleStep[]>>;
}

const TABLE = `
CREATE TABLE IF NOT EXISTS world_console_steps (
  org_id text NOT NULL,
  id text NOT NULL,
  resident_id text NOT NULL,
  request_id text NOT NULL,
  at timestamptz NOT NULL,
  step jsonb NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, id)
);
CREATE INDEX IF NOT EXISTS world_console_steps_resident ON world_console_steps (org_id, resident_id, at);
`;

const SAVE_FAILED = "That step was not saved. Send it again later.";
const READ_FAILED = "Your live chat requests could not be read just now. Try again in a minute.";
/** The most steps one resident's portal reads. */
const MAX_STEPS = 1000;

export class PgStepStore implements StepStore {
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

  async add(orgId: string, step: ConsoleStep): Promise<Saved<{ duplicate: boolean }>> {
    try {
      await this.table();
      const r = await this.pool.query(
        "INSERT INTO world_console_steps (org_id, id, resident_id, request_id, at, step) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (org_id, id) DO NOTHING",
        [orgId, step.id, step.residentId, step.requestId, new Date(step.at), JSON.stringify(step)],
      );
      return { ok: true, value: { duplicate: r.rowCount === 0 } };
    } catch {
      return { ok: false, problem: SAVE_FAILED };
    }
  }

  async forResident(orgId: string, residentId: string): Promise<Loaded<ConsoleStep[]>> {
    try {
      await this.table();
      const r = await this.pool.query<{ step: ConsoleStep }>(
        "SELECT step FROM (SELECT step, at, id FROM world_console_steps WHERE org_id = $1 AND resident_id = $2 ORDER BY at DESC, id DESC LIMIT $3) s ORDER BY at, id",
        [orgId, residentId, MAX_STEPS],
      );
      return { ok: true, value: r.rows.map((x) => x.step) };
    } catch {
      return { ok: false, missing: READ_FAILED };
    }
  }
}

/** Without a database: kept until the app restarts. */
export class MemoryStepStore implements StepStore {
  private readonly steps = new Map<string, ConsoleStep>();

  async add(orgId: string, step: ConsoleStep): Promise<Saved<{ duplicate: boolean }>> {
    const key = `${orgId}|${step.id}`;
    if (this.steps.has(key)) return { ok: true, value: { duplicate: true } };
    this.steps.set(key, step);
    return { ok: true, value: { duplicate: false } };
  }

  async forResident(orgId: string, residentId: string): Promise<Loaded<ConsoleStep[]>> {
    const mine = [...this.steps].filter(([k, s]) => k.startsWith(`${orgId}|`) && s.residentId === residentId).map(([, s]) => s);
    return { ok: true, value: mine.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)).slice(-MAX_STEPS) };
  }
}

const shared = globalThis as typeof globalThis & { __pestaWorldSteps?: { pool: Pool; store: PgStepStore }; __pestaWorldMemorySteps?: MemoryStepStore };

/** The database store when a database is set, else the memory store. */
export function stepStore(env: NodeJS.ProcessEnv = process.env): StepStore {
  const pool = worldPool(env);
  if (!pool) return (shared.__pestaWorldMemorySteps ??= new MemoryStepStore());
  if (shared.__pestaWorldSteps?.pool !== pool) shared.__pestaWorldSteps = { pool, store: new PgStepStore(pool) };
  return shared.__pestaWorldSteps.store;
}
