import { describe, expect, it } from "vitest";
import { demoDetail } from "@/lib/world/demo/detail";
import { demoProperty, demoTown } from "@/lib/world/demo/portfolio";
import { addOwner, addProperty, nextId } from "@/lib/world/demo/store";
import { checkBuilding, checkLandlordName } from "@/lib/world/validate";

const good = { address: "120 Main St", city: "San Diego", state: "CA", zip: "92101", kind: "multifamily", homes: 12, rented: 9, yearBuilt: 1998 };

describe("checks before saving", () => {
  it("passes a good building and cleans the words", () => {
    const r = checkBuilding({ ...good, address: "  120   Main St ", state: "ca" });
    expect(r).toEqual({ ok: true, value: { ...good, state: "CA" } });
  });
  it("says what to fix, one thing at a time", () => {
    expect(checkBuilding({ ...good, address: "Main St" })).toMatchObject({ ok: false, field: "address" });
    expect(checkBuilding({ ...good, state: "XX" })).toMatchObject({ ok: false, field: "state" });
    expect(checkBuilding({ ...good, zip: "9210" })).toMatchObject({ ok: false, field: "zip" });
    expect(checkBuilding({ ...good, kind: "castle" })).toMatchObject({ ok: false, field: "kind" });
    expect(checkBuilding({ ...good, kind: "singleFamily", homes: 2 })).toMatchObject({ ok: false, field: "homes" });
    expect(checkBuilding({ ...good, kind: "multifamily", homes: 3 })).toMatchObject({ ok: false, field: "homes" });
    expect(checkBuilding({ ...good, rented: 13 })).toMatchObject({ ok: false, field: "rented" });
    expect(checkBuilding({ ...good, yearBuilt: 1700 })).toMatchObject({ ok: false, field: "yearBuilt" });
    expect(checkBuilding({ ...good, yearBuilt: null })).toMatchObject({ ok: true });
  });
  it("needs a landlord name", () => {
    expect(checkLandlordName(" ")).toMatchObject({ ok: false });
    expect(checkLandlordName(" Oak  Lane Homes ")).toEqual({ ok: true, value: "Oak Lane Homes" });
  });
});

describe("adding to the demo town", () => {
  it("adds a landlord and a building, with new IDs and nothing made up", () => {
    const before = demoTown("pm-2")!.town;
    const nB = before.buildings.length;
    const owner = addOwner({ managerId: "pm-2", name: "Oak Lane Homes" });
    expect(owner.ok).toBe(true);
    if (!owner.ok) return;
    expect(addOwner({ managerId: "pm-2", name: "oak lane homes" })).toMatchObject({ ok: false });
    const saved = addProperty({ managerId: "pm-2", ownerId: owner.value.id, ...good, kind: "multifamily", state: "TX", city: "Dallas", zip: "75201" }, "Test person", Date.UTC(2026, 11, 17, 15));
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const t = demoTown("pm-2")!.town;
    expect(t.buildings.length).toBe(nB + 1);
    const b = t.buildings.find((x) => x.id === saved.value.id)!;
    expect(b.windows).toBe("ooooooooorrr");
    expect(t.districts.find((d) => d.id === owner.value.id)!.buildingIds).toEqual([b.id]);
    const d = demoDetail(demoProperty(b.id)!, "America/Chicago");
    expect(d.sections.find((s) => s.key === "units")!.rows[0].cells).toEqual(["101", "Occupied", "Not entered yet"]);
    expect(d.sections.find((s) => s.key === "rent")!.rows).toEqual([]);
    expect(d.sections.find((s) => s.key === "activity")!.rows[0].cells[1]).toBe("Added to the town by Test person.");
    // The same address twice is refused.
    expect(addProperty({ managerId: "pm-2", ownerId: owner.value.id, ...good, kind: "multifamily", state: "TX", city: "Dallas", zip: "75201" }, "Test person")).toMatchObject({ ok: false });
  });
  it("never reuses an ID", () => {
    const a = nextId("properties");
    const b = nextId("properties");
    expect(a).not.toBe(b);
  });
});
