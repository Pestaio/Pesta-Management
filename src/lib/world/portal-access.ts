import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { worldPool } from "./db";
import { DEMO_ORG } from "./demo/portfolio";
import type { AccessState, PortalKind } from "./model";
import type { Loaded, Saved } from "./source";

// Portal sign-in links (docs/portals.md, "Access"). When the property manager gives someone access, World makes a link
// that works once, for 7 days, for that one person's portal. The PM sends it from their own phone: World itself sends
// nothing. Opening it on a phone signs that phone in to that portal (sign-in.ts, the portal cookie).
//
// Only a hash of the link's secret part is kept, so the records alone open nothing. Each record also says whether the
// link was used, taken back or turned off, and every portal page reads it, so turning access off works at once.
//
// Real clients' links are kept only in the database (db.ts). Without one, only the demo company's links are kept, in
// memory, until the app restarts.

export const LINK_DAYS = 7;
const DAY = 86_400_000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const SEEN_EVERY = 3_600_000;

export type TakeBack = "cancel" | "off" | "replaced";

export interface PortalLink {
  id: string;
  orgId: string;
  portal: PortalKind;
  personId: string;
  personName: string;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  usedAt: number | null;
  revokedAt: number | null;
  revokeHow: TakeBack | null;
  lastSeenAt: number | null;
}

export interface NewLink {
  orgId: string;
  portal: PortalKind;
  personId: string;
  personName: string;
  createdBy: string;
}

export interface LinkStore {
  /** A new link for one person. Any earlier link of theirs that was not used yet stops working. */
  create(input: NewLink, now: number): Promise<Saved<{ link: PortalLink; token: string }>>;
  /** The link a token is for, without using it. */
  peek(token: string): Promise<Loaded<PortalLink | null>>;
  /** Use a link: once only, before it is too old, and only if it was not taken back. */
  use(token: string, now: number): Promise<Saved<PortalLink>>;
  byId(id: string): Promise<Loaded<PortalLink | null>>;
  /** Each person's newest link in one company, by "portal:person". */
  newest(orgId: string): Promise<Loaded<Map<string, PortalLink>>>;
  /** Stop a person's links: "cancel" the unused ones, or turn "off" every one. */
  takeBack(orgId: string, portal: PortalKind, personId: string, how: "cancel" | "off", now: number): Promise<Saved<{ count: number }>>;
  /** When this phone last opened the portal, at most once an hour. */
  seen(link: PortalLink, now: number): Promise<void>;
}

export const linkKey = (portal: PortalKind, personId: string) => `${portal}:${personId}`;

export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashOf(token) };
}

export function hashOf(token: string): string {
  return createHash("sha256").update(`pesta-world-portal-link:${token}`).digest("hex");
}

/** Why a link does not open, in words for the person holding it; null when it does. */
export function linkProblem(link: PortalLink | null, now: number): string | null {
  const ask = "Ask your property manager for a new one.";
  if (!link) return `This link is not right. ${ask}`;
  if (link.revokedAt !== null) return `This link was taken back. ${ask}`;
  if (link.usedAt !== null) return `This link was already used. ${ask}`;
  if (link.expiresAt <= now) return `This link is too old. ${ask}`;
  return null;
}

/** Why a link does not open right now; for pages, which do not read the clock themselves. */
export function linkProblemNow(link: PortalLink | null): string | null {
  return linkProblem(link, Date.now());
}

/** Where a person stands, from their newest link. */
export function linkState(link: PortalLink, now: number): { state: AccessState; at: number | null } {
  if (link.revokeHow === "off") return { state: "off", at: link.revokedAt };
  if (link.revokedAt !== null) return { state: "none", at: null };
  if (link.usedAt !== null) return { state: "active", at: link.usedAt };
  if (link.expiresAt > now) return { state: "invited", at: link.createdAt };
  return { state: "none", at: null };
}

/** Whether a portal session made from this link still opens the portal. */
export function linkOpens(link: PortalLink | null): link is PortalLink {
  return !!link && link.usedAt !== null && link.revokedAt === null;
}

const NOT_SAVED = "That did not save. Try again in a minute.";
const NOT_READ = "Portal access could not be read just now. Try again in a minute.";

export class MemoryLinkStore implements LinkStore {
  private readonly links = new Map<string, PortalLink & { hash: string }>();

  async create(input: NewLink, now: number): Promise<Saved<{ link: PortalLink; token: string }>> {
    const { token, hash } = newToken();
    for (const l of this.links.values()) {
      if (l.orgId === input.orgId && l.portal === input.portal && l.personId === input.personId && l.usedAt === null && l.revokedAt === null) {
        l.revokedAt = now;
        l.revokeHow = "replaced";
      }
    }
    const link: PortalLink & { hash: string } = { id: crypto.randomUUID(), ...input, createdAt: now, expiresAt: now + LINK_DAYS * DAY, usedAt: null, revokedAt: null, revokeHow: null, lastSeenAt: null, hash };
    this.links.set(link.id, link);
    return { ok: true, value: { link: plain(link), token } };
  }

  private byHash(token: string) {
    if (!TOKEN.test(token)) return null;
    const hash = hashOf(token);
    for (const l of this.links.values()) if (l.hash === hash) return l;
    return null;
  }

  async peek(token: string): Promise<Loaded<PortalLink | null>> {
    const l = this.byHash(token);
    return { ok: true, value: l ? plain(l) : null };
  }

  async use(token: string, now: number): Promise<Saved<PortalLink>> {
    const l = this.byHash(token);
    const problem = linkProblem(l, now);
    if (problem || !l) return { ok: false, problem: problem ?? "" };
    l.usedAt = now;
    l.lastSeenAt = now;
    return { ok: true, value: plain(l) };
  }

  async byId(id: string): Promise<Loaded<PortalLink | null>> {
    const l = this.links.get(id);
    return { ok: true, value: l ? plain(l) : null };
  }

  async newest(orgId: string): Promise<Loaded<Map<string, PortalLink>>> {
    const out = new Map<string, PortalLink>();
    for (const l of this.links.values()) {
      if (l.orgId !== orgId) continue;
      const k = linkKey(l.portal, l.personId);
      const had = out.get(k);
      if (!had || l.createdAt >= had.createdAt) out.set(k, plain(l));
    }
    return { ok: true, value: out };
  }

  async takeBack(orgId: string, portal: PortalKind, personId: string, how: "cancel" | "off", now: number): Promise<Saved<{ count: number }>> {
    let count = 0;
    for (const l of this.links.values()) {
      if (l.orgId !== orgId || l.portal !== portal || l.personId !== personId || l.revokedAt !== null) continue;
      if (how === "cancel" && l.usedAt !== null) continue;
      l.revokedAt = now;
      l.revokeHow = how;
      count++;
    }
    return { ok: true, value: { count } };
  }

  async seen(link: PortalLink, now: number): Promise<void> {
    const l = this.links.get(link.id);
    if (l) l.lastSeenAt = now;
  }
}

function plain(l: PortalLink & { hash?: string }): PortalLink {
  const { hash, ...rest } = l;
  void hash;
  return { ...rest };
}

const TABLE = `
CREATE TABLE IF NOT EXISTS world_portal_links (
  id uuid PRIMARY KEY,
  org_id text NOT NULL,
  portal text NOT NULL CHECK (portal IN ('landlord', 'vendor', 'resident')),
  person_id text NOT NULL,
  person_name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  revoke_how text CHECK (revoke_how IN ('cancel', 'off', 'replaced')),
  last_seen_at timestamptz
);
CREATE INDEX IF NOT EXISTS world_portal_links_person ON world_portal_links (org_id, portal, person_id, created_at);
`;

interface Row {
  id: string;
  org_id: string;
  portal: PortalKind;
  person_id: string;
  person_name: string;
  created_by: string;
  created_at: Date;
  expires_at: Date;
  used_at: Date | null;
  revoked_at: Date | null;
  revoke_how: TakeBack | null;
  last_seen_at: Date | null;
}

const COLUMNS = "id, org_id, portal, person_id, person_name, created_by, created_at, expires_at, used_at, revoked_at, revoke_how, last_seen_at";
const ms = (d: Date | null) => (d ? d.getTime() : null);
const fromRow = (r: Row): PortalLink => ({
  id: r.id,
  orgId: r.org_id,
  portal: r.portal,
  personId: r.person_id,
  personName: r.person_name,
  createdBy: r.created_by,
  createdAt: r.created_at.getTime(),
  expiresAt: r.expires_at.getTime(),
  usedAt: ms(r.used_at),
  revokedAt: ms(r.revoked_at),
  revokeHow: r.revoke_how,
  lastSeenAt: ms(r.last_seen_at),
});

export class PgLinkStore implements LinkStore {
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

  async create(input: NewLink, now: number): Promise<Saved<{ link: PortalLink; token: string }>> {
    try {
      await this.table();
      const { token, hash } = newToken();
      const at = new Date(now);
      const db = await this.pool.connect();
      try {
        await db.query("BEGIN");
        // One invite for a person at a time: two at once would each cancel the other, and neither link would open.
        await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${input.orgId} ${input.portal} ${input.personId}`]);
        const r = await db.query<Row>(
          `INSERT INTO world_portal_links (id, org_id, portal, person_id, person_name, token_hash, created_by, created_at, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNS}`,
          [crypto.randomUUID(), input.orgId, input.portal, input.personId, input.personName, hash, input.createdBy, at, new Date(now + LINK_DAYS * DAY)],
        );
        const link = fromRow(r.rows[0]!);
        await db.query(
          `UPDATE world_portal_links SET revoked_at = $5, revoke_how = 'replaced'
           WHERE org_id = $1 AND portal = $2 AND person_id = $3 AND id <> $4 AND used_at IS NULL AND revoked_at IS NULL`,
          [input.orgId, input.portal, input.personId, link.id, at],
        );
        await db.query("COMMIT");
        return { ok: true, value: { link, token } };
      } catch (e) {
        await db.query("ROLLBACK").catch(() => undefined);
        throw e;
      } finally {
        db.release();
      }
    } catch {
      return { ok: false, problem: NOT_SAVED };
    }
  }

  async peek(token: string): Promise<Loaded<PortalLink | null>> {
    if (!TOKEN.test(token)) return { ok: true, value: null };
    try {
      await this.table();
      const r = await this.pool.query<Row>(`SELECT ${COLUMNS} FROM world_portal_links WHERE token_hash = $1`, [hashOf(token)]);
      return { ok: true, value: r.rows[0] ? fromRow(r.rows[0]) : null };
    } catch {
      return { ok: false, missing: NOT_READ };
    }
  }

  async use(token: string, now: number): Promise<Saved<PortalLink>> {
    if (!TOKEN.test(token)) return { ok: false, problem: linkProblem(null, now)! };
    try {
      await this.table();
      const at = new Date(now);
      // One statement, so two taps at once cannot both use the link.
      const r = await this.pool.query<Row>(
        `UPDATE world_portal_links SET used_at = $2, last_seen_at = $2
         WHERE token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > $2 RETURNING ${COLUMNS}`,
        [hashOf(token), at],
      );
      if (r.rows[0]) return { ok: true, value: fromRow(r.rows[0]) };
      const seen = await this.peek(token);
      return { ok: false, problem: seen.ok ? linkProblem(seen.value, now)! : NOT_READ };
    } catch {
      return { ok: false, problem: "Your portal could not be opened just now. Try again in a minute." };
    }
  }

  async byId(id: string): Promise<Loaded<PortalLink | null>> {
    if (!/^[0-9a-f-]{36}$/.test(id)) return { ok: true, value: null };
    try {
      await this.table();
      const r = await this.pool.query<Row>(`SELECT ${COLUMNS} FROM world_portal_links WHERE id = $1`, [id]);
      return { ok: true, value: r.rows[0] ? fromRow(r.rows[0]) : null };
    } catch {
      return { ok: false, missing: NOT_READ };
    }
  }

  async newest(orgId: string): Promise<Loaded<Map<string, PortalLink>>> {
    try {
      await this.table();
      const r = await this.pool.query<Row>(
        `SELECT DISTINCT ON (portal, person_id) ${COLUMNS} FROM world_portal_links WHERE org_id = $1 ORDER BY portal, person_id, created_at DESC, id DESC`,
        [orgId],
      );
      return { ok: true, value: new Map(r.rows.map((x) => [linkKey(x.portal, x.person_id), fromRow(x)])) };
    } catch {
      return { ok: false, missing: NOT_READ };
    }
  }

  async takeBack(orgId: string, portal: PortalKind, personId: string, how: "cancel" | "off", now: number): Promise<Saved<{ count: number }>> {
    try {
      await this.table();
      const r = await this.pool.query(
        `UPDATE world_portal_links SET revoked_at = $5, revoke_how = $4
         WHERE org_id = $1 AND portal = $2 AND person_id = $3 AND revoked_at IS NULL ${how === "cancel" ? "AND used_at IS NULL" : ""}`,
        [orgId, portal, personId, how, new Date(now)],
      );
      return { ok: true, value: { count: r.rowCount ?? 0 } };
    } catch {
      return { ok: false, problem: NOT_SAVED };
    }
  }

  async seen(link: PortalLink, now: number): Promise<void> {
    if (link.lastSeenAt !== null && now - link.lastSeenAt < SEEN_EVERY) return;
    try {
      await this.pool.query("UPDATE world_portal_links SET last_seen_at = $2 WHERE id = $1", [link.id, new Date(now)]);
    } catch {
      // Only a note of when it was last opened; never stops the portal.
    }
  }
}

const shared = globalThis as typeof globalThis & { __pestaWorldLinks?: { pool: Pool | null; store: LinkStore } };

/** Where links are kept: the database when there is one, else memory (the demo company only, see `mayKeep`). */
export function linkStore(env: NodeJS.ProcessEnv = process.env): LinkStore {
  const pool = worldPool(env);
  if (!shared.__pestaWorldLinks || shared.__pestaWorldLinks.pool !== pool) {
    shared.__pestaWorldLinks = { pool, store: pool ? new PgLinkStore(pool) : new MemoryLinkStore() };
  }
  return shared.__pestaWorldLinks.store;
}

/** Whether this company's links can be kept: always with a database; without one, only the made-up demo company's. */
export function mayKeepLinks(orgId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return worldPool(env) !== null || orgId === DEMO_ORG;
}
