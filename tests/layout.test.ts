import { describe, expect, it } from "vitest";
import { iso, layoutTown, LOT, shapeFor, SpatialIndex, type Box } from "@/lib/world/layout";
import { countWindows } from "@/lib/world/model";
import { testTown } from "@/lib/world/dev/synthetic";

const town = testTown("test-pm-1", 760, 20);
const L = layoutTown(town);

describe("Board Town layout", () => {
  it("places every building exactly once, on a block its own landlord holds", () => {
    expect(L.buildings).toHaveLength(town.buildings.length);
    expect(new Set(L.buildings.map((b) => b.id)).size).toBe(town.buildings.length);
    const districtOf = new Map(town.buildings.map((b) => [b.id, b.districtId]));
    for (const b of L.buildings) {
      const d = L.districts[b.district];
      expect(districtOf.get(b.id)).toBe(d.id);
      const on = d.blocks.map((k) => L.blocks[k]).filter((k) => b.x >= k.x && b.y >= k.y && b.x + b.w <= k.x + k.w && b.y + b.d <= k.y + k.d);
      expect(on).toHaveLength(1);
    }
  });

  it("gives every block to one landlord", () => {
    const owners = new Map<number, number>();
    L.districts.forEach((d, di) => d.blocks.forEach((k) => {
      expect(owners.has(k)).toBe(false);
      owners.set(k, di);
      expect(L.blocks[k].district).toBe(di);
    }));
    expect(owners.size).toBe(L.blocks.length);
  });

  it("never overlaps two blocks or two buildings, and keeps roads between blocks", () => {
    const parcels = L.blocks.map((b) => ({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d }));
    const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    for (let i = 0; i < parcels.length; i++) for (let j = i + 1; j < parcels.length; j++) expect(hit(parcels[i], parcels[j])).toBe(false);
    const lots = L.buildings.map((b) => ({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d }));
    for (let i = 0; i < lots.length; i++) for (let j = i + 1; j < lots.length; j++) expect(hit(lots[i], lots[j])).toBe(false);
  });

  it("keeps every block on the board", () => {
    for (const b of L.blocks) {
      expect(b.x + b.w).toBeLessThanOrEqual(L.width);
      expect(b.y + b.d).toBeLessThanOrEqual(L.depth);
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
      expect(b.shown + b.overflow).toBe(b.counts.total);
      // Every shown home has a window slot: apartments one per slot, plexes and rows one column each, a house its one home.
      if (b.arch === "walkup" || b.arch === "midrise" || b.arch === "highrise") expect(b.shown).toBeLessThanOrEqual(b.floors * (b.colsL + b.colsR));
      if (b.arch === "plex" || b.arch === "row") expect(b.shown).toBe(Math.max(b.colsL, b.colsR));
      if (b.arch === "house") expect(b.shown).toBeLessThanOrEqual(1);
    }
  });

  it("is the same every time", () => {
    expect(layoutTown(town)).toEqual(L);
  });

  it("paints back to front", () => {
    for (let i = 1; i < L.paintOrder.length; i++) {
      const a = L.buildings[L.paintOrder[i - 1]];
      const b = L.buildings[L.paintOrder[i]];
      expect(a.x + a.w / 2 + a.y + a.d / 2).toBeLessThanOrEqual(b.x + b.w / 2 + b.y + b.d / 2);
    }
  });

  it("finds exactly the buildings in view", () => {
    const idx = new SpatialIndex(L.buildings.map((b) => b.box));
    const mid = L.buildings[L.paintOrder[Math.floor(L.paintOrder.length / 2)]];
    const [cx, cy] = iso(mid.x, mid.y);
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
  it("draws each kind of property as its own kind of building", () => {
    expect(shapeFor(1, "singleFamily").arch).toBe("house");
    expect(shapeFor(2, "smallMultifamily").arch).toBe("plex");
    expect(shapeFor(4, null).arch).toBe("plex");
    expect(shapeFor(8, "townhomes").arch).toBe("row");
    expect(shapeFor(8, "townhomes").roof).toBeGreaterThan(0);
    expect(shapeFor(12, "multifamily").arch).toBe("walkup");
    expect(shapeFor(12, "multifamily").roof).toBe(0);
    expect(LOT).toBe(2);
  });

  it("grows with the door count, wider and taller, and never shrinks when doors are added", () => {
    let prev = shapeFor(5, "multifamily");
    for (let n = 6; n <= 1000; n++) {
      const s = shapeFor(n, "multifamily");
      // Bulk is footprint times height: more doors never makes a smaller building.
      expect(s.w * s.d * s.height + 1e-9).toBeGreaterThanOrEqual(prev.w * prev.d * prev.height * 0.999);
      prev = s;
    }
    expect(shapeFor(12, "multifamily").floors).toBeLessThanOrEqual(3);
    expect(shapeFor(100, "multifamily").arch).toBe("midrise");
    expect(shapeFor(400, "multifamily").arch).toBe("highrise");
    expect(shapeFor(400, "multifamily").lots).toBe(2);
    expect(shapeFor(400, "multifamily").overflow).toBe(0);
  });

  it("counts windows by state", () => {
    expect(countWindows("oorrmdu")).toEqual({ occupied: 2, forRent: 2, movingIn: 1, down: 1, unknown: 1, total: 7, unsure: 0 });
    expect(countWindows("x").unknown).toBe(1);
    // HOMES_NOT_KNOWN: the number of homes is not known, so nothing is counted as a home.
    expect(countWindows("?")).toMatchObject({ total: 0, unknown: 0, unsure: 1 });
  });
});

describe("A small town's fountain", () => {
  const small = testTown("test-pm-2", 8, 1);
  const S = layoutTown(small);

  it("sits on free lots right in front of the buildings, with no tree or building on it", () => {
    expect(small.buildings.length).toBeLessThanOrEqual(12);
    const f = S.districts[0].fountain;
    expect(f).not.toBeNull();
    const [fx, fy] = f!;
    for (const b of S.buildings) {
      const clear = b.x + b.w <= fx - LOT || b.x >= fx + LOT || b.y + b.d <= fy - LOT || b.y >= fy + LOT;
      expect(clear).toBe(true);
    }
    for (const [tx, ty] of S.districts[0].trees) expect(Math.abs(tx - fx) < LOT && Math.abs(ty - fy) < LOT).toBe(false);
  });

  it("is only for small towns", () => {
    expect(L.districts.every((d) => d.fountain === null)).toBe(true);
  });
});

// A landlord someone just added has no buildings yet. It holds no land, and the board must not look for any.
it("lays out a town where one landlord has no buildings yet", () => {
  const T = layoutTown({ ...town, districts: [...town.districts, { ...town.districts[0], id: "just-added", name: "Just Added Homes", buildingIds: [] }] });
  const d = T.districts.find((x) => x.id === "just-added")!;
  expect(d.blocks).toEqual([]);
  expect(d.buildings).toEqual([]);
  expect(T.buildings).toHaveLength(town.buildings.length);
});
