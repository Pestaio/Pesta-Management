import { describe, expect, it } from "vitest";
import { DEMO_MANAGERS } from "@/lib/world/demo/portfolio";
import { demoResidents, residentHere, residentPortal } from "@/lib/world/demo/resident";
import { streetOf } from "@/lib/world/street";

// The resident portal draws the resident's own building: its size and which home is theirs, nothing about the others.

describe("a resident's building", () => {
  const now = Date.now();
  const ids = DEMO_MANAGERS.flatMap((m) => demoResidents(m.id, now).map((r) => r.id));

  it("is there for every demo resident, with their home among its homes", () => {
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const p = residentPortal(residentHere(id)!, now)!;
      expect(p.building).not.toBeNull();
      const b = p.building!;
      expect(b.homes).toBeGreaterThan(0);
      expect(b.mine).not.toBeNull();
      expect(b.mine!).toBeLessThan(b.homes);
      expect(b.address).toBe(p.home.address);
    }
  });

  it("carries no other home's state", () => {
    const p = residentPortal(residentHere(ids[0]!)!, now)!;
    expect(Object.keys(p.building!).sort()).toEqual(["address", "homes", "id", "kind", "mine", "name", "place"]);
  });
});

describe("the street on a resident's street map", () => {
  it("is the street from their own address, without the number, the unit or the city", () => {
    expect(streetOf("3697 Highland Ct, Irvine")).toBe("Highland Ct");
    expect(streetOf("12B Sample Street #4")).toBe("Sample Street");
    expect(streetOf("40-42 Example Ave Unit 3, Springfield")).toBe("Example Ave");
    expect(streetOf("Sample Road")).toBe("Sample Road");
    expect(streetOf("123")).toBeNull();
    expect(streetOf("")).toBeNull();
  });
});
