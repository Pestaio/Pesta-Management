import "server-only";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import type { Pool } from "pg";
import { worldPool } from "../db";

// The last copy of a client's property system World read from the voice console, kept in World's database. Reading it
// all takes many slow calls, and memory is empty after every restart (each deploy, and each time the free server wakes
// up). With this, the first page after a restart shows the last copy at once, and World only asks the console whether
// there is a newer one.
//
// Only what World already keeps in memory goes in (pms.ts and work.ts): buildings and homes, requests with any code,
// card or account number taken out, vendors, and leases with residents by name. Never a phone number, an email, a birth
// date or the raw records. A client's copy is removed when the console no longer has one, and after 30 days unused.
// Without a database (DATABASE_URL), nothing is kept and World works as before.

export type CopyPart = "buildings" | "work" | "history";

/**
 * Raise this whenever what World reads from the copy changes (pms.ts, work.ts), in shape or in meaning: older rows are
 * then read as none, and the copy is read again. Otherwise a fix there shows only once Pesta copies the system again.
 */
const FORM = 1;
/** A copy nobody opened for this long is removed. */
export const KEEP_DAYS = 30;
/** A database that is slow to answer must never hold a page: the console is read instead. */
const READ_WAIT_MS = 3_000;

const TABLE = `
CREATE TABLE IF NOT EXISTS world_pms_copy (
  console_url text NOT NULL,
  client text NOT NULL,
  part text NOT NULL,
  form integer NOT NULL,
  copied bigint NOT NULL,
  body bytea NOT NULL,
  checked timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (console_url, client, part)
);
`;

const zip = promisify(gzip);
const unzip = promisify(gunzip);

export class PgCopyStore {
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

  /** What was kept of one part, and the copy it is from. null when there is none, or it cannot be read in time. */
  async read(consoleUrl: string, client: string, part: CopyPart): Promise<{ copied: number; value: unknown } | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((r) => {
      timer = setTimeout(() => r(null), READ_WAIT_MS);
    });
    const got = (async () => {
      await this.table();
      const r = await this.pool.query<{ copied: string; body: Buffer }>(
        `SELECT copied, body FROM world_pms_copy WHERE console_url = $1 AND client = $2 AND part = $3 AND form = $4 AND checked > now() - interval '${KEEP_DAYS} days'`,
        [consoleUrl, client, part, FORM],
      );
      const row = r.rows[0];
      return row ? { copied: Number(row.copied), value: JSON.parse((await unzip(row.body)).toString("utf8")) as unknown } : null;
    })().catch(() => null);
    return Promise.race([got, late]).finally(() => clearTimeout(timer));
  }

  /** Keeps the newest read of one part. A failure is ignored: the copy in memory still works. */
  async save(consoleUrl: string, client: string, part: CopyPart, copied: number, value: unknown): Promise<void> {
    try {
      const body = await zip(Buffer.from(JSON.stringify(value), "utf8"));
      await this.table();
      await this.pool.query(
        `INSERT INTO world_pms_copy (console_url, client, part, form, copied, body, checked) VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (console_url, client, part) DO UPDATE SET form = EXCLUDED.form, copied = EXCLUDED.copied, body = EXCLUDED.body, checked = EXCLUDED.checked`,
        [consoleUrl, client, part, FORM, Math.round(copied), body],
      );
    } catch {
      // Not kept this time; the next read tries again.
    }
  }

  /** The console said this client's copy is still the newest: it is in use. Copies nobody opens any more are removed. */
  async used(consoleUrl: string, client: string): Promise<void> {
    try {
      await this.table();
      await this.pool.query("UPDATE world_pms_copy SET checked = now() WHERE console_url = $1 AND client = $2", [consoleUrl, client]);
      await this.pool.query(`DELETE FROM world_pms_copy WHERE checked < now() - interval '${KEEP_DAYS} days'`);
    } catch {
      // Tried again at the next check.
    }
  }

  /** The console has no copy of this part for the client any more: World keeps none either. */
  async drop(consoleUrl: string, client: string, part: CopyPart): Promise<void> {
    try {
      await this.table();
      await this.pool.query("DELETE FROM world_pms_copy WHERE console_url = $1 AND client = $2 AND part = $3", [consoleUrl, client, part]);
    } catch {
      // Tried again at the next check.
    }
  }
}

const shared = globalThis as unknown as { __pestaWorldCopyStore?: { pool: Pool; store: PgCopyStore } };

/** The store, or null without a database. */
export function copyStore(env: NodeJS.ProcessEnv = process.env): PgCopyStore | null {
  const pool = worldPool(env);
  if (!pool) return null;
  if (shared.__pestaWorldCopyStore?.pool !== pool) shared.__pestaWorldCopyStore = { pool, store: new PgCopyStore(pool) };
  return shared.__pestaWorldCopyStore.store;
}
