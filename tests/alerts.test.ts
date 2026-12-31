import { describe, expect, it } from "vitest";
import { alertsByBuilding, alertTotals, freshEmergencies, hazardOf, hazards } from "@/components/world/board/alerts";
import { healthOf, tally, worst } from "@/components/world/board/health";
import type { NeedItem } from "@/lib/world/model";

const need = (kind: NeedItem["kind"], buildingId: string | null, what: string = kind, weight = 1): NeedItem => ({ id: `${kind}-${buildingId}-${what}`, kind, buildingId, address: null, what, since: "", weight });

describe("board alerts", () => {
  it("groups needs by building, keeps the most urgent sentence, and adds up rent owed", () => {
    const a = alertsByBuilding([need("emergency", "b1", "Water in the hall"), need("nobodyOnIt", "b1"), need("billToPay", "b1"), need("rentOwed", "b1", "rent", 1200), need("rentOwed", "b2", "rent", 300), need("noBuilding", null)]);
    expect(a.get("b1")).toEqual({ emergency: 1, hazard: null, needsYou: 2, rent: 1200, first: "Water in the hall" });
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

  it("knows a fire, a flood and a gas smell from the words of the report", () => {
    expect(hazardOf("Fire in the kitchen in Unit 1609. Mike is on it")).toBe("fire");
    expect(hazardOf("Smoke coming from the laundry room")).toBe("fire");
    expect(hazardOf("Smoke detector chirping")).toBeNull();
    expect(hazardOf("Burst pipe in Unit 1001")).toBe("flood");
    expect(hazardOf("Flooding in the hallway")).toBe("flood");
    expect(hazardOf("Gas smell in Unit 307")).toBe("gas");
    expect(hazardOf("No power to the home")).toBeNull();
  });

  it("knows a resident locked out, and that a fire still comes first", () => {
    expect(hazardOf("Locked out of the home in Unit 4. Mike is on it")).toBe("lockout");
    expect(hazardOf("Caller is locked out and lost her keys")).toBe("lockout");
    expect(hazardOf("Lockout at the side door")).toBe("lockout");
    expect(hazardOf("I can't get into my apartment")).toBe("lockout");
    expect(hazardOf("Front door will not lock")).toBeNull();
    expect(hazardOf("Smoke in the hall and I am locked out")).toBe("fire");
    const needs = [need("emergency", "b1", "Burst pipe in Unit 2"), need("emergency", "b1", "Fire in the kitchen"), need("emergency", "b2", "No heat")];
    expect(alertsByBuilding(needs).get("b1")).toMatchObject({ hazard: "fire", first: "Fire in the kitchen", emergency: 2 });
    expect(hazards(needs).map((h) => h.hazard)).toEqual(["fire", "flood", null]);
  });
});

describe("the board and Needs you now agree", () => {
  it("counts every kind that has a building, so the numbers add up", () => {
    const kinds = ["emergency", "nobodyOnIt", "noNews", "showing", "landlordOk", "billToOk", "billToPay"] as const;
    const needs = [...kinds.map((k, i) => need(k, `b${i}`)), need("emergency", "b9", "No heat")];
    const t = alertTotals(alertsByBuilding(needs));
    expect(t.emergency + t.needsYou).toBe(needs.length);
    expect(hazards(needs)).toHaveLength(t.emergency);
  });
});

describe("building health", () => {
  const counts = (total: number, down = 0) => ({ occupied: total - down, forRent: 0, movingIn: 0, down, unknown: 0, total, unsure: 0 });
  const alert = (emergency: number, needsYou: number) => ({ emergency, hazard: null, needsYou, rent: 0, first: "" });
  it("is Good with nothing open, and says why otherwise", () => {
    expect(healthOf(undefined, counts(200))).toEqual({ level: "good", why: [] });
    expect(healthOf(alert(0, 2), counts(200)).level).toBe("care");
    expect(healthOf(alert(0, 10), counts(200))).toEqual({ level: "behind", why: ["10 things wait on you"] });
    expect(healthOf(alert(0, 3), counts(4)).level).toBe("behind");
    expect(healthOf(alert(0, 0), counts(100, 6))).toEqual({ level: "behind", why: ["6 homes down"] });
    expect(healthOf(alert(1, 0), counts(1)).level).toBe("emergency");
    expect(worst(tally(["good", "care", "behind"]))).toBe("behind");
  });
});
