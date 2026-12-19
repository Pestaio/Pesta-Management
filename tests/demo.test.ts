import { describe, expect, it } from "vitest";
import { demoDetail } from "@/lib/world/demo/detail";
import { DEMO_COMPANY, DEMO_MANAGERS, demoProperty, demoTown } from "@/lib/world/demo/portfolio";
import { CODE_WINDOW } from "@/lib/world/model";

const WORD: Record<string, string | null> = { occupied: "Occupied", forRent: "For rent", movingIn: "Moving in", down: "Down", unknown: null };

describe("demo data", () => {
  it("gives Pesta Property Management 10 landlords with 3 buildings of 200 homes, and a friend with one house", () => {
    const t = demoTown("pm-1")!.town;
    expect(DEMO_MANAGERS[0].name).toBe(DEMO_COMPANY);
    expect(t.districts).toHaveLength(11);
    expect(t.buildings).toHaveLength(31);
    expect(t.buildings.reduce((n, b) => n + b.windows.length, 0)).toBe(6001);
    for (const d of t.districts.slice(0, 10)) {
      const bs = d.buildingIds.map((id) => t.buildings.find((b) => b.id === id)!);
      expect(bs.map((b) => [b.kind, b.windows.length])).toEqual([["multifamily", 200], ["multifamily", 200], ["multifamily", 200]]);
    }
    expect(t.districts[10].buildingIds).toHaveLength(1);
    expect(t.buildings.find((b) => b.id === t.districts[10].buildingIds[0])!.kind).toBe("singleFamily");
  });

  it("keeps the other four managers at 20 landlords, 762 properties and 5,000 homes each", () => {
    for (const m of DEMO_MANAGERS.slice(1)) {
      const t = demoTown(m.id)!.town;
      expect(t.districts).toHaveLength(20);
      expect(t.buildings).toHaveLength(762);
      expect(t.buildings.reduce((n, b) => n + b.windows.length, 0)).toBe(5000);
    }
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
    expect(text).toMatch(/(Joy|Sarah|Mike), agent/);
  });

  it("tells every work order and emergency as a request with its whole log, from the first word to the close", () => {
    let requests = 0;
    for (const b of demoTown("pm-1")!.town.buildings.slice(0, 300)) {
      const d = demoDetail(demoProperty(b.id)!, "America/New_York");
      const open = d.requests!.filter((q) => q.kind === "maintenance" && q.status !== "done");
      expect(open.length).toBe(d.sections.find((s) => s.key === "workOrders")!.rows.length);
      expect(d.requests!.filter((q) => q.kind === "emergency").length).toBe(d.sections.find((s) => s.key === "emergencies")!.rows.length);
      for (const q of d.requests!) {
        requests++;
        expect(q.log.length).toBeGreaterThanOrEqual(3);
        expect(q.log[1].who).toMatch(/^(Joy|Sarah|Mike), agent$|in house|,/);
        if (q.status === "done" && q.kind !== "leasing") {
          // Closed for the resident; the vendor's bill can carry the log on after that.
          const close = q.log.findIndex((e) => e.what === "Closed the request.");
          expect(close).toBeGreaterThan(0);
          for (const e of q.log.slice(close + 1)) expect(e.what).toMatch(/bill/);
        }
        for (const e of q.log) expect(`${e.who} ${e.what}`).not.toMatch(/ - |\bbots?\b/i);
      }
      expect(d.team!.agents.map((a) => a.name)).toEqual(["Joy", "Sarah", "Mike"]);
      expect(d.team!.vendors.every((v) => v.buildings >= 1 && v.landlords >= 1)).toBe(true);
    }
    expect(requests).toBeGreaterThan(300);
  });

  it("gives a building someone added no made-up requests", () => {
    const b = demoTown("pm-1")!.town.buildings[0];
    const p = { ...demoProperty(b.id)!, added: { at: 0, by: "Ana" } };
    expect(demoDetail(p, null).requests).toEqual([]);
  });
});
