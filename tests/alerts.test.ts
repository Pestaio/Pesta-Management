import { describe, expect, it } from "vitest";
import { alertsByBuilding, alertTotals, freshEmergencies } from "@/components/world/board/alerts";
import type { NeedItem } from "@/lib/world/model";

const need = (kind: NeedItem["kind"], buildingId: string | null, what = kind, weight = 1): NeedItem => ({ id: `${kind}-${buildingId}-${what}`, kind, buildingId, address: null, what, since: "", weight });

describe("board alerts", () => {
  it("groups needs by building, keeps the most urgent sentence, and adds up rent owed", () => {
    const a = alertsByBuilding([need("emergency", "b1", "Water in the hall"), need("nobodyOnIt", "b1"), need("billToPay", "b1"), need("rentOwed", "b1", "rent", 1200), need("rentOwed", "b2", "rent", 300), need("noBuilding", null)]);
    expect(a.get("b1")).toEqual({ emergency: 1, needsYou: 2, rent: 1200, first: "Water in the hall" });
    expect(a.get("b2")?.rent).toBe(300);
    expect(a.size).toBe(2);
    expect(alertTotals(a)).toEqual({ emergency: 1, needsYou: 2, rent: 1500, rentBuildings: 2 });
    expect(alertTotals(a, new Set(["b2"]))).toEqual({ emergency: 0, needsYou: 0, rent: 300, rentBuildings: 1 });
  });

  it("marks a building whose emergencies went up since the last look", () => {
    const before = alertsByBuilding([need("emergency", "b1")]);
    const now = alertsByBuilding([need("emergency", "b1"), need("emergency", "b2"), need("emergency", "b1", "again")]);
    expect([...freshEmergencies(before, now)].sort()).toEqual(["b1", "b2"]);
    expect(freshEmergencies(null, now).size).toBe(0);
  });
});
