import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { copyStore } from "@/lib/world/console/copy-store";
import { NOT_READ } from "@/lib/world/console/mcp";
import { buildingsKeeper, readPmsBuildings, type PmsBuilding } from "@/lib/world/console/pms";
import { forgetWork, pmsHistory, readPmsWork, type PmsWork } from "@/lib/world/console/work";
import { consoleAnswer } from "./support/console-answer";

// After a restart World's memory is empty. The last copy of a client's property system shows at once from World's own
// database, and the console is only asked whether there is a newer one. Made-up records only.

const url = process.env.WORLD_TEST_DATABASE_URL;
const MIN = 60_000;
/** The value itself: a read that found nothing fails the test. */
const real = <T>(v: T | null | symbol): T => {
  if (v === null || typeof v === "symbol") throw new Error("should read");
  return v as T;
};
const settle = () => new Promise((r) => setTimeout(r, 250));

describe.skipIf(!url)("the copy of a client's property system, kept across restarts", () => {
  const link = { url: `https://copy-${Date.now()}.example.com`, key: "pk_staff_test-abcdefghijkl", org: "maple-homes" };
  let day = "2026-12-28T10:00:00Z";
  let stored: Record<string, number> = {};
  let down = false;
  let slow = 0;
  let asked: string[] = [];
  let rent = 2000;
  const rec = (Id: number, data: object, parentId: number | null = null) => ({ extId: String(Id), parentId, data: { Id, ...data } });
  const records = (): Record<string, unknown[]> => ({
    rental: [rec(1, { Name: "Maple Court", IsActive: true, RentalSubType: "MultiFamily", Address: { AddressLine1: "120 Main St", City: "Fairview", State: "CA", PostalCode: "90001" } })],
    unit: [rec(11, { PropertyId: 1, UnitNumber: "1", IsUnitOccupied: true }), rec(12, { PropertyId: 1, UnitNumber: "2", IsUnitOccupied: false, IsUnitListed: true })],
    task: [rec(21, { Title: "Gate code 4521 does not work", Description: "The gate code is 4521. Call me.", TaskStatus: "New", CreatedDateTime: "2026-12-20T10:00:00Z", Property: { Id: 1 }, UnitId: 11 })],
    work_order: [],
    vendor: [rec(31, { FirstName: "Vic", LastName: "Pipe", PhoneNumbers: [{ Number: "555-0100" }], Email: "vic@hidden.example" })],
    user: [],
    lease: [rec(41, { PropertyId: 1, UnitId: 11, UnitNumber: "1", LeaseStatus: "Active", AccountDetails: { Rent: rent }, CurrentTenants: [{ Id: 51, FirstName: "Ana", LastName: "Ruiz", DateOfBirth: "1990-01-01", Email: "ana@hidden.example" }] })],
    task_history: [rec(61, { CreatedDateTime: "2026-12-20T12:00:00Z", CreatedByUser: { UserType: "Staff" } }, 21)],
  });
  const reads = () => asked.filter((x) => x !== "status");
  const restart = () => {
    forgetWork();
    buildingsKeeper.forget();
    asked = [];
  };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    down = false;
    slow = 0;
    stored = { rental: 1, unit: 2, task: 1, vendor: 1, lease: 1, task_history: 1 };
    vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      const { name, arguments: args } = body.params;
      asked.push(name === "mirror_pms_status" ? "status" : args.kind);
      if (slow) await new Promise((r) => setTimeout(r, slow));
      if (down) return new Response("down", { status: 503 });
      if (name === "mirror_pms_status") return consoleAnswer(body.id, name, { stored, updated_at: day, state: { phase: "done" } });
      const all = records()[args.kind] ?? [];
      return consoleAnswer(body.id, name, { kind: args.kind, total: all.length, offset: args.offset, records: all.slice(args.offset), next_offset: null });
    });
    restart();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.DATABASE_URL;
  });
  afterAll(async () => {
    const pool = new Pool({ connectionString: url });
    await pool.query("DELETE FROM world_pms_copy WHERE console_url = $1", [link.url]).catch(() => undefined);
    await pool.end();
  });

  it("shows the kept copy at once after a restart, and only asks for the copy's day", async () => {
    const now = Date.now();
    const b = real<PmsBuilding[]>(await readPmsBuildings(link, now));
    const w = real<PmsWork>(await readPmsWork(link, now));
    expect(pmsHistory(link, w.copied)).toBe("reading");
    await settle();
    const h = pmsHistory(link, w.copied);
    expect(h).toBeInstanceOf(Map);

    restart();
    slow = 200;
    const t = Date.now();
    expect(await readPmsBuildings(link, now)).toEqual(b);
    expect(await readPmsWork(link, now)).toEqual(w);
    expect(Date.now() - t).toBeLessThan(150);
    slow = 0;
    pmsHistory(link, w.copied);
    await settle();
    expect(pmsHistory(link, w.copied)).toEqual(h);
    // Nothing was read again: the console said there is nothing newer.
    expect(reads()).toEqual([]);
    // Both parts share one question when they ask at the same moment.
    expect(asked.length).toBeLessThanOrEqual(2);
  });

  it("puts a newer copy in place of the kept one, without holding the page", async () => {
    day = "2026-12-29T10:00:00Z";
    rent = 2100;
    const now = Date.now();
    const before = await readPmsWork(link, now);
    expect(real<PmsWork>(before).leases[0].rent).toBe(2000);
    await settle();
    const after = await readPmsWork(link, now + 1000);
    expect(real<PmsWork>(after).leases[0].rent).toBe(2100);
    restart();
    down = true;
    // Kept for the next restart too, even when the console does not answer then.
    const again = await readPmsWork(link, now + 2000);
    expect(real<PmsWork>(again).leases[0].rent).toBe(2100);
    await settle();
    expect(await readPmsWork(link, now + 30 * MIN)).toEqual(again);
  });

  it("keeps no code, phone, email or birth date", async () => {
    for (const part of ["work", "buildings", "history"] as const) {
      const got = JSON.stringify((await copyStore()!.read(link.url, "maple-homes", part))?.value ?? null);
      if (part === "work") expect(got).toContain("Ana Ruiz");
      for (const secret of ["4521", "555-0100", "hidden.example", "1990"]) expect(got).not.toContain(secret);
    }
  });

  it("keeps each client apart, and nothing when the console has no copy", async () => {
    expect(await copyStore()!.read(link.url, "cedar-rentals", "work")).toBeNull();
    await readPmsWork(link, Date.now());
    await settle();
    stored = {};
    day = "2026-12-30T10:00:00Z";
    await readPmsWork(link, Date.now() + 20 * MIN);
    await settle();
    expect(await readPmsWork(link, Date.now() + 21 * MIN)).toBeNull();
    expect(await copyStore()!.read(link.url, "maple-homes", "work")).toBeNull();
  });

  it("with nothing kept and the console down, says it could not be read and does not ask at every page", async () => {
    down = true;
    const other = { ...link, org: "birch-lane" };
    const now = Date.now();
    expect(await readPmsWork(other, now)).toBe(NOT_READ);
    const n = asked.length;
    expect(await readPmsWork(other, now + 1000)).toBe(NOT_READ);
    expect(asked.length).toBe(n);
    down = false;
    expect(await readPmsWork(other, now + 31_000)).not.toBe(NOT_READ);
  });
});
