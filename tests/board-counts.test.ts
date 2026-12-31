import { describe, expect, it, vi } from "vitest";
import { alertsByBuilding, hazards, looseNeeds } from "@/components/world/board/alerts";
import { buildingsFromPms } from "@/lib/world/console/pms";
import { realPositions, realShapes } from "@/lib/world/geo/positions";
import { checkMove } from "@/lib/world/leasing-moves";
import { whose, type NeedItem } from "@/lib/world/model";
import { Journal, needOf, parseEvent } from "@/lib/world/requests/intake";

// Bugs a big company showed: a flood with no building found raised no alarm, the board waited for the same slow map
// service on every visit, and "# 5" was read out as "Unit # 5".

const NOW = Date.parse("2026-12-30T18:00:00Z");

describe("an emergency with no building found", () => {
  const j = new Journal();
  const p = parseEvent({ event_id: "e1", request_id: "r1", at: new Date(NOW - 60_000).toISOString(), step: "received", channel: "call", kind: "emergency", from: { name: "Ana Ruiz", role: "resident" }, about: "Flooding in the kitchen" }, NOW);
  if (!p.ok) throw new Error(p.problem);
  j.add(p.event, null);
  const need = needOf(j.get("r1")!, null, null, NOW)!;

  it("is still an emergency, and says the building is to be found", () => {
    expect(need.kind).toBe("emergency");
    expect(need.buildingId).toBeNull();
    expect(need.what).toContain("Find the building in the console.");
  });

  it("shows on the board, which never says nothing is waiting while something is", () => {
    const other: NeedItem = { ...need, id: "x", kind: "noBuilding", what: "Asked for a call back." };
    expect(hazards([need, other], new Set(["b1"]))).toMatchObject([{ hazard: "flood", buildingId: null }]);
    expect(looseNeeds([need, other])).toEqual({ emergency: 1, needsYou: 1 });
    expect(alertsByBuilding([need, other]).size).toBe(0);
  });
});

describe("addresses the map services do not answer for", () => {
  const env = {} as NodeJS.ProcessEnv;
  const b = (id: string, address: string) => ({ id, address, place: { city: "Springfield", state: "CA", zip: "90001", lat: null, lng: null } });

  it("are asked for once, then left alone for a while, so the page does not wait again", async () => {
    const lookup = vi.fn(async () => ({ result: { ok: false as const, reason: "failed" as const }, by: "test" }));
    const list = [b("r1", "1 Resting Way"), b("r2", "2 Resting Way")];
    await realPositions("console-rest-co", list, { env, lookup: lookup as never });
    expect(lookup).toHaveBeenCalledTimes(2);
    const again = await realPositions("console-rest-co", list, { env, lookup: lookup as never });
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(again.r1).toEqual({ at: null, why: "later" });
    // A person asking for one building (a tap on the map) is always answered.
    await realPositions("console-rest-co", list.slice(0, 1), { env, lookup: lookup as never, restMs: 0 });
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it("do the same for a building's outline", async () => {
    const read = vi.fn(async () => "failed" as const);
    const at = [{ ...b("s1", "3 Resting Way"), place: { city: "Springfield", state: "CA", zip: "90001", lat: 34, lng: -118 } }];
    await realShapes("console-rest-co", at, { env, read });
    await realShapes("console-rest-co", at, { env, read });
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("a home's number", () => {
  it("is said without the number sign or the word the copy puts before it", () => {
    const unit = (Id: number, UnitNumber: string) => ({ data: { Id, PropertyId: 1, UnitNumber, IsUnitOccupied: true } });
    const [one] = buildingsFromPms([{ data: { Id: 1, IsActive: true, Address: { AddressLine1: "10 Birch St" } } }], [unit(1, "# 5"), unit(2, "Unit 4B"), unit(3, "Garage Studio")]);
    expect(one.units.map((u) => u.number).sort()).toEqual(["4B", "5", "Garage Studio"]);
  });
});

describe("a leasing note", () => {
  it("may hold a day and an hour, and never a card or bank number", () => {
    for (const ok of ["Tour on 12-30-2026 4 pm", "Come back 2026-12-30 10 30", "Wants 2 beds from 1/5/27, call 415 555 0134"]) expect(checkMove("note", ok).ok, ok).toBe(true);
    for (const bad of ["4111 1111 1111 1111", "12-30-2026 4111 1111 1111 1111", "123-45-6789", "paid 12-30-2026-4111-1111"]) expect(checkMove("note", bad).ok, bad).toBe(false);
  });
});

it("says whose it is the way people write it", () => {
  expect([whose("Maple Homes"), whose("Birch Co")]).toEqual(["Maple Homes'", "Birch Co's"]);
});
