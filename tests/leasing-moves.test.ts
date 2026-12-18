import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { checkMove, nextSteps, NO_OFFICE, officeViews, prospectKeyOk, type LeasingMove } from "@/lib/world/leasing-moves";
import { movesStore, PgMovesStore } from "@/lib/world/moves-store";
import { withOffice } from "@/lib/world/console/leasing";
import type { ClientLeasingView, ClientProspect } from "@/lib/world/model";

// The office's leasing moves (leasing-moves.ts, moves-store.ts). Made-up prospects only.

const move = (prospect: string, kind: LeasingMove["kind"], value: string, at: string): LeasingMove => ({ id: `${prospect}-${at}`, prospect, kind, value, at });

describe("leasing moves", () => {
  it("add up in the order they were made, keeping every note", () => {
    const v = officeViews([
      move("p-1", "note", "Wants a ground floor home", "2026-12-18T10:05:00Z"),
      move("p-1", "stage", "tourBooked", "2026-12-18T10:00:00Z"),
      move("p-1", "stage", "toured", "2026-12-18T15:00:00Z"),
      move("p-1", "shownBy", "Dana", "2026-12-18T11:00:00Z"),
      move("p-1", "note", "Liked the light", "2026-12-18T15:01:00Z"),
      move("p-2", "shownBy", "Dana", "2026-12-18T09:00:00Z"),
      move("p-2", "shownBy", "", "2026-12-18T09:30:00Z"),
      move("p-2", "stage", "not-a-stage", "2026-12-18T09:40:00Z"),
    ]);
    expect(v.get("p-1")).toEqual({
      stage: "toured",
      stageAt: "2026-12-18T15:00:00Z",
      shownBy: "Dana",
      notes: [
        { text: "Wants a ground floor home", at: "2026-12-18T10:05:00Z" },
        { text: "Liked the light", at: "2026-12-18T15:01:00Z" },
      ],
    });
    // A name taken away is gone, and a stage World does not know is never shown.
    expect(v.get("p-2")).toEqual(NO_OFFICE);
  });

  it("offer the next sensible steps", () => {
    expect(nextSteps("asked")).toEqual(["tourBooked", "lost"]);
    expect(nextSteps("tourBooked")).toEqual(["toured", "noShow"]);
    expect(nextSteps("toured")).toEqual(["applied", "lost"]);
    expect(nextSteps("applied")).toEqual(["leased", "lost"]);
    expect(nextSteps("leased")).toEqual([]);
  });

  it("check what the office types before it is kept", () => {
    expect(checkMove("stage", "applied")).toEqual({ ok: true, kind: "stage", value: "applied" });
    expect(checkMove("stage", "deleted").ok).toBe(false);
    expect(checkMove("note", "  Can   move in Feb 1  ")).toEqual({ ok: true, kind: "note", value: "Can move in Feb 1" });
    expect(checkMove("note", "Card 4111 1111 1111 1111").ok).toBe(false);
    expect(checkMove("note", "SSN 123-45-6789").ok).toBe(false);
    expect(checkMove("note", "The gate code is 4417").ok).toBe(false);
    expect(checkMove("note", "x").ok).toBe(false);
    expect(checkMove("shownBy", "Dana")).toEqual({ ok: true, kind: "shownBy", value: "Dana" });
    expect(checkMove("shownBy", "").ok).toBe(true);
    expect(checkMove("shownBy", "Dana 555 0100").ok).toBe(false);
    expect(checkMove("shownBy", "dana@example.test").ok).toBe(false);
    expect(checkMove("delete", "everything").ok).toBe(false);
    expect(prospectKeyOk("p-cmabc123")).toBe(true);
    expect(prospectKeyOk("p-1; DROP TABLE")).toBe(false);
  });

  it("show on each prospect, and say when saving is not switched on", () => {
    const p: ClientProspect = { key: "p-1", name: "Rae", when: "Dec 18", asked: "Asked about a studio.", agent: "Sarah", stage: "asked", tour: null, buildingId: null, address: null, office: NO_OFFICE };
    const view: ClientLeasingView = { client: "Maple Homes", span: null, prospects: [p], toSchedule: [], homes: null, facts: [], calendar: { connected: false, since: null }, system: null, consoleUrl: null, saving: { on: false, problem: null } };
    expect(withOffice(view, null).saving).toEqual({ on: false, problem: null });
    expect(withOffice(view, { ok: false, missing: "Could not read." }).saving).toEqual({ on: true, problem: "Could not read." });
    const done = withOffice(view, { ok: true, value: [move("p-1", "stage", "applied", "2026-12-18T10:00:00Z")] });
    expect(done.prospects[0]!.office.stage).toBe("applied");
    expect(done.saving).toEqual({ on: true, problem: null });
  });

  it("are kept only in a database, never in memory", () => {
    expect(movesStore({} as NodeJS.ProcessEnv)).toBeNull();
    expect(movesStore({ DATABASE_URL: "not a database" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

// Against a real Postgres when one is given (WORLD_TEST_DATABASE_URL); skipped otherwise.
const url = process.env.WORLD_TEST_DATABASE_URL;
describe.skipIf(!url)("the Postgres store", () => {
  const pool = new Pool({ connectionString: url });
  const store = new PgMovesStore(pool);
  const org = `console-test-${Date.now()}`;
  afterAll(async () => {
    await pool.query("DELETE FROM world_leasing_moves WHERE org_id = $1", [org]);
    await pool.end();
  });

  it("adds moves with new random ids, keeps each company apart, and reads them back in order", async () => {
    const a = await store.add(org, { prospect: "p-1", kind: "stage", value: "tourBooked" });
    const b = await store.add(org, { prospect: "p-1", kind: "note", value: "Wants parking" });
    await store.add(`${org}-other`, { prospect: "p-1", kind: "stage", value: "lost" });
    if (!a.ok || !b.ok) throw new Error("should save");
    expect(a.value.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.value.id).not.toBe(b.value.id);
    const mine = await store.list(org);
    if (!mine.ok) throw new Error("should read");
    expect(mine.value.map((m) => m.value)).toEqual(["tourBooked", "Wants parking"]);
    expect(officeViews(mine.value).get("p-1")!.stage).toBe("tourBooked");
    await pool.query("DELETE FROM world_leasing_moves WHERE org_id = $1", [`${org}-other`]);
  });

  it("says so in plain words when the database is not there", async () => {
    const gone = new PgMovesStore(new Pool({ connectionString: "postgres://nobody:wrong@127.0.0.1:1/none", connectionTimeoutMillis: 2000 }));
    expect(await gone.add(org, { prospect: "p-1", kind: "note", value: "Hello there" })).toEqual({ ok: false, problem: "Your update was not saved. Try again in a minute." });
    expect((await gone.list(org)).ok).toBe(false);
  });
});
