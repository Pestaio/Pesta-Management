import { describe, expect, it } from "vitest";
import { demoDetail } from "@/lib/world/demo/detail";
import { DEMO_COMPANY, DEMO_MANAGERS, demoProperty, demoTown } from "@/lib/world/demo/portfolio";
import { CODE_WINDOW } from "@/lib/world/model";

const WORD: Record<string, string | null> = { occupied: "Occupied", forRent: "For rent", movingIn: "Moving in", down: "Down", unknown: null };

describe("demo data", () => {
  it("has the brief's size: 5 managers, 100 landlords, 3,811 properties, 25,000 homes", () => {
    const towns = DEMO_MANAGERS.map((m) => demoTown(m.id)!.town);
    expect(DEMO_MANAGERS[0].name).toBe(DEMO_COMPANY);
    expect(towns.reduce((a, t) => a + t.districts.length, 0)).toBe(100);
    expect(towns.reduce((a, t) => a + t.buildings.length, 0)).toBe(3811);
    expect(towns.reduce((a, t) => a + t.buildings.reduce((n, b) => n + b.windows.length, 0), 0)).toBe(25000);
  });

  it("is the same every time", () => {
    const a = demoTown("pm-1")!.town.buildings.slice(0, 50);
    const b = demoProperty(a[7].id)!;
    expect(b.building).toEqual(a[7]);
    expect(demoDetail(b, null, 0)).toEqual(demoDetail(b, null, 0));
  });

  it("keeps each landlord's buildings in their own district, and every building in exactly one", () => {
    const t = demoTown("pm-1")!.town;
    const seen = new Set<string>();
    for (const d of t.districts) for (const id of d.buildingIds) {
      expect(seen.has(id)).toBe(false);
      seen.add(id);
      expect(t.buildings.find((b) => b.id === id)!.districtId).toBe(d.id);
    }
    expect(seen.size).toBe(t.buildings.length);
  });

  it("shows on the card the same homes the board shows as windows", () => {
    for (const b of demoTown("pm-1")!.town.buildings.slice(0, 200)) {
      const units = demoDetail(demoProperty(b.id)!, "America/Los_Angeles").sections.find((s) => s.key === "units")!;
      expect(units.rows.length).toBe(b.windows.length);
      units.rows.forEach((row, i) => expect(row.cells[1]).toBe(WORD[CODE_WINDOW[b.windows[i]]]));
    }
  });

  it("balances add up and the agents are called agents", () => {
    const words: string[] = [];
    for (const b of demoTown("pm-1")!.town.buildings.slice(0, 300)) {
      const d = demoDetail(demoProperty(b.id)!, "America/Los_Angeles");
      const rent = d.sections.find((s) => s.key === "rent")!;
      const n = (v: string | null) => Number((v ?? "").replace(/[$,]/g, ""));
      for (const r of rent.rows) expect(n(r.cells[2]) - n(r.cells[3])).toBe(n(r.cells[4]));
      for (const s of d.sections) for (const r of s.rows) words.push(...r.cells.filter((c): c is string => c !== null));
    }
    const text = words.join("\n");
    expect(text).not.toMatch(/\bbots?\b/i);
    expect(text).not.toMatch(/ [-–—] /);
    expect(text).toMatch(/Joy, agent/);
  });
});
