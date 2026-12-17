import { describe, expect, it } from "vitest";
import { iso, layoutTown, LOT, shapeFor, SpatialIndex, type Box } from "@/lib/world/layout";
import { countWindows, sizeOf } from "@/lib/world/model";
import { testTown } from "@/lib/world/dev/synthetic";

const town = testTown("test-pm-1", 760, 20);
const L = layoutTown(town);

describe("Board Town layout", () => {
  it("places every building exactly once, in its own landlord's parcel", () => {
    expect(L.buildings).toHaveLength(town.buildings.length);
    expect(new Set(L.buildings.map((b) => b.id)).size).toBe(town.buildings.length);
    const districtOf = new Map(town.buildings.map((b) => [b.id, b.districtId]));
    for (const b of L.buildings) {
      const d = L.districts[b.district];
      expect(districtOf.get(b.id)).toBe(d.id);
      expect(b.x).toBeGreaterThanOrEqual(d.x);
      expect(b.y).toBeGreaterThanOrEqual(d.y);
      expect(b.x + b.foot).toBeLessThanOrEqual(d.x + d.w);
      expect(b.y + b.foot).toBeLessThanOrEqual(d.y + d.d);
    }
  });

  it("never overlaps two parcels or two buildings", () => {
    const parcels = L.districts.map((d) => ({ x0: d.x, y0: d.y, x1: d.x + d.w, y1: d.y + d.d }));
    parcels.push({ x0: L.hall.x, y0: L.hall.y, x1: L.hall.x + L.hall.w, y1: L.hall.y + L.hall.d });
    const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    for (let i = 0; i < parcels.length; i++) for (let j = i + 1; j < parcels.length; j++) expect(hit(parcels[i], parcels[j])).toBe(false);
    const lots = L.buildings.map((b) => ({ x0: b.x, y0: b.y, x1: b.x + b.foot, y1: b.y + b.foot }));
    for (let i = 0; i < lots.length; i++) for (let j = i + 1; j < lots.length; j++) expect(hit(lots[i], lots[j])).toBe(false);
  });

  it("keeps every parcel on the board", () => {
    for (const d of L.districts) {
      expect(d.x + d.w).toBeLessThanOrEqual(L.width);
      expect(d.y + d.d).toBeLessThanOrEqual(L.depth);
    }
  });

  it("gives each district the window totals of its own buildings", () => {
    for (const d of L.districts) {
      const src = town.districts.find((x) => x.id === d.id)!;
      const total = src.buildingIds.reduce((s, id) => s + town.buildings.find((b) => b.id === id)!.windows.length, 0);
      expect(d.counts.total).toBe(total);
    }
  });

  it("draws one window per home, and tags any home that does not fit", () => {
    for (const b of L.buildings) {
      const drawn = Math.min(b.counts.total, b.floors * b.cols * 2);
      expect(drawn + b.overflow).toBe(b.counts.total);
    }
  });

  it("is the same every time", () => {
    expect(layoutTown(town)).toEqual(L);
  });

  it("paints back to front", () => {
    for (let i = 1; i < L.paintOrder.length; i++) {
      const a = L.buildings[L.paintOrder[i - 1]];
      const b = L.buildings[L.paintOrder[i]];
      expect(a.x + a.y).toBeLessThanOrEqual(b.x + b.y);
    }
  });

  it("finds exactly the buildings in view", () => {
    const idx = new SpatialIndex(L.buildings.map((b) => b.box));
    const [cx, cy] = iso(L.width / 2, L.depth / 2);
    const v = { x0: cx - 300, y0: cy - 200, x1: cx + 300, y1: cy + 200 };
    const brute = L.buildings.map((b, i) => [b, i] as const).filter(([b]) => b.box.x1 >= v.x0 && b.box.x0 <= v.x1 && b.box.y1 >= v.y0 && b.box.y0 <= v.y1).map(([, i]) => i);
    expect([...idx.query(v)].sort((a, b) => a - b)).toEqual(brute);
    expect(brute.length).toBeGreaterThan(0);
  });

  it("lays out 760 buildings fast enough for a phone", () => {
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) layoutTown(town);
    expect((performance.now() - t0) / 10).toBeLessThan(25);
  });
});

describe("building sizes", () => {
  it("follows the unit count", () => {
    expect(sizeOf(1)).toBe("house");
    expect(sizeOf(4)).toBe("house");
    expect(sizeOf(5)).toBe("block");
    expect(sizeOf(49)).toBe("block");
    expect(sizeOf(50)).toBe("tower");
    expect(shapeFor(2).floors).toBe(1);
    expect(shapeFor(4).floors).toBe(2);
    expect(shapeFor(300).overflow).toBe(0);
    expect(LOT).toBe(2);
  });

  it("counts windows by state", () => {
    expect(countWindows("oorrmdu")).toEqual({ occupied: 2, forRent: 2, movingIn: 1, down: 1, unknown: 1, total: 7 });
    expect(countWindows("?").unknown).toBe(1);
  });
});
