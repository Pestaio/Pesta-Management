import { describe, expect, it } from "vitest";
import { floorsOf, matchBuilding, partsOf, shapeOf, topOf, withFloors, type MapOutline, type Poly } from "@/lib/world/geo/find-building";
import { realShell, townScale } from "@/components/world/board/geometry";
import type { LaidBuilding } from "@/lib/world/layout";

// A made-up block: two buildings side by side, about 20 m square each.
const D = 0.00018;
const box = (x: number, y: number): Poly => [[[x, y], [x + D, y], [x + D, y + D], [x, y + D], [x, y]]];
const west = box(-118.0, 34.0);
const east = box(-118.0 + D * 1.2, 34.0);
const outlines: MapOutline[] = [
  { polys: [west], height: 9, base: 0 },
  { polys: [east], height: 30, base: 0 },
];

describe("finding our building on the map", () => {
  it("goes by the house number nearest the address", () => {
    const m = matchBuilding({ lat: 33.9999, lng: -118.0 + D * 1.7, on: "street", address: "1500 Maple Way, Springfield, CA 90000" }, [
      { n: "1498", at: [-118.0 + D / 2, 34.0 + D / 2] },
      { n: "1500", at: [-118.0 + D * 1.7, 34.0 + D / 2] },
    ], outlines);
    expect(m.poly).toBe(east);
    expect(m.height).toBe(30);
  });

  it("takes a number range of the same side of the street", () => {
    const m = matchBuilding({ lat: 34.0, lng: -118.0, on: "street", address: "1500 Maple Way" }, [{ n: "1498-1502", at: [-118.0 + D / 2, 34.0 + D / 2] }], outlines);
    expect(m.poly).toBe(west);
  });

  it("never guesses the nearest building from a street position", () => {
    const m = matchBuilding({ lat: 34.0 + D / 2, lng: -118.0 + D / 2, on: "street", address: "1500 Maple Way" }, [], outlines);
    expect(m.poly).toBeNull();
  });

  it("uses a position on the roof itself", () => {
    const m = matchBuilding({ lat: 34.0 + D / 2, lng: -118.0 + D / 2, on: "roof", address: "Maple Way" }, [], outlines);
    expect(m.poly).toBe(west);
    expect(m.height).toBe(9);
  });

  it("keeps the outline in meters around its middle, every corner", () => {
    const ring = shapeOf(west, 9).ring;
    expect(ring).toHaveLength(4);
    const xs = ring.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(15);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(18);
    expect(xs.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 0);
    // A round building with many corners keeps them all.
    const round: Poly = [Array.from({ length: 201 }, (_, i) => [-118 + Math.cos((i / 200) * 2 * Math.PI) * D, 34 + Math.sin((i / 200) * 2 * Math.PI) * D] as [number, number])];
    expect(shapeOf(round, 9).ring).toHaveLength(200);
  });

  it("keeps courtyards", () => {
    const yard: Poly = [west[0]!, [[-118 + D / 3, 34 + D / 3], [-118 + (2 * D) / 3, 34 + D / 3], [-118 + (2 * D) / 3, 34 + (2 * D) / 3], [-118 + D / 3, 34 + (2 * D) / 3], [-118 + D / 3, 34 + D / 3]]];
    const shape = shapeOf(yard, 12);
    expect(shape.holes).toHaveLength(1);
    expect(shape.holes![0]).toHaveLength(4);
  });

  it("finds the parts inside a building, each with its own height", () => {
    const half = (x0: number, x1: number): Poly => [[[x0, 34], [x1, 34], [x1, 34 + D], [x0, 34 + D], [x0, 34]]];
    const low = half(-118, -118 + D / 2);
    const tower = half(-118 + D / 2, -118 + D);
    const map: MapOutline[] = [{ polys: [west], height: 5, base: 0 }, { polys: [low], height: 7.32, base: 0 }, { polys: [tower], height: 36.6, base: 0 }, { polys: [east], height: 30, base: 0 }];
    const parts = partsOf(west, map);
    expect(parts.map((p) => p.height).sort((a, b) => a - b)).toEqual([7.32, 36.6]);
    const shape = shapeOf(west, 5, parts);
    expect(shape.partsOnly).toBe(true);
    expect(shape.parts!.map((p) => p.floors).sort()).toEqual([10, 2]);
    expect(topOf(shape)).toBe(36.6);
  });

  it("takes the map's floor count only when the height came from one", () => {
    expect(floorsOf(3 * 3.66)).toBe(3);
    expect(floorsOf(5)).toBeUndefined();
    expect(floorsOf(12.5)).toBeUndefined();
  });
});

describe("drawing the real shape on the board", () => {
  const b = { id: "b1", x: 4, y: 4, w: 1.6, d: 1.6, lots: 1 } as LaidBuilding;

  it("shows the two walls that face the viewer, and floors from the height", () => {
    const shell = realShell(b, { ring: [[-10, -10], [10, -10], [10, 10], [-10, 10]], height: 10 });
    const one = shell.blocks[0]!;
    expect(shell.blocks).toHaveLength(1);
    expect(one.walls).toHaveLength(2);
    expect(new Set(one.walls.map((w) => w.side))).toEqual(new Set(["l", "r"]));
    expect(shell.height).toBeGreaterThanOrEqual(10);
    expect(one.lines.split("M").length - 1).toBe(2 * 2);
    expect(one.winL.length).toBeGreaterThan(0);
    expect(one.winR.length).toBeGreaterThan(0);
  });

  it("draws a big real building on a square of four lots, well above the board's houses, keeping its proportions", () => {
    const sq = (m: number): [number, number][] => [[-m, -m], [m, -m], [m, m], [-m, m]];
    const big = { ...b, w: 3.8, d: 3.8, lots: 4 as const };
    const fiveFloors = { ring: sq(18.5), height: 18.3, floors: 5 };
    const sixFloors = { ring: sq(27.5), height: 22, floors: 6 };
    const per = townScale([{ b: big, shape: fiveFloors }, { b: big, shape: sixFloors }]);
    const five = realShell(big, fiveFloors, per);
    const six = realShell(big, sixFloors, per);
    // A two floor house on the board is about 36 pixels with its roof.
    expect(five.height).toBeGreaterThan(40);
    expect(six.height).toBeGreaterThan(five.height);
    // Wider than tall, as the real block is.
    const width = (37 / per) * Math.hypot(16, 8);
    expect(five.height).toBeLessThan(width);
  });

  it("never lets one huge complex shrink the rest of the town", () => {
    const sq = (m: number): [number, number][] => [[-m, -m], [m, -m], [m, m], [-m, m]];
    const big = { ...b, w: 3.8, d: 3.8, lots: 4 as const };
    const per = townScale([{ b: big, shape: { ring: sq(150), height: 30 } }, { b: big, shape: { ring: sq(15), height: 15 } }]);
    expect(per).toBeLessThanOrEqual(20);
    const small = realShell(big, { ring: sq(15), height: 15 }, per);
    expect(small.height).toBeGreaterThan(25);
  });

  it("draws the same walls whichever way the outline runs", () => {
    const one = realShell(b, { ring: [[-10, -10], [10, -10], [10, 10], [-10, 10]], height: 10 });
    const two = realShell(b, { ring: [[-10, 10], [10, 10], [10, -10], [-10, -10]], height: 10 });
    expect(two.blocks[0]!.walls.map((w) => w.side).sort()).toEqual(one.blocks[0]!.walls.map((w) => w.side).sort());
  });

  it("keeps an L shape's inside corner, and its hand: north is away from the viewer, never mirrored", () => {
    // Its inside corner faces south east, toward the viewer.
    const shell = realShell(b, { ring: [[0, 0], [20, 0], [20, -8], [8, -8], [8, -20], [0, -20]], height: 3 });
    expect(shell.blocks[0]!.walls.length).toBe(4);
    // A wall on the north side faces away and is hidden; one on the south side shows.
    const north = realShell(b, { ring: [[0, 0], [20, 0], [20, 1], [0, 1]], height: 3 });
    const southEdge = north.blocks[0]!.walls.map((w) => w.side);
    expect(southEdge).toContain("l");
  });

  it("shows the courtyard's far walls, and a tower above its podium", () => {
    const yard = realShell(b, { ring: [[-15, -15], [15, -15], [15, 15], [-15, 15]], holes: [[[-5, -5], [5, -5], [5, 5], [-5, 5]]], height: 10 });
    expect(yard.blocks[0]!.walls).toHaveLength(4);
    expect(yard.ground.match(/M/g)).toHaveLength(2);
    const towered = realShell(b, { ring: [[-15, -15], [15, -15], [15, 15], [-15, 15]], height: 7, parts: [{ ring: [[-5, -5], [5, -5], [5, 5], [-5, 5]], height: 40, base: 0 }] });
    expect(towered.blocks).toHaveLength(2);
    expect(towered.height).toBeGreaterThan(realShell(b, { ring: [[-15, -15], [15, -15], [15, 15], [-15, 15]], height: 7 }).height * 4);
  });
});

describe("a Census match in the wrong place", () => {
  it("is no match when the state or ZIP area differs", async () => {
    const { sameArea } = await import("@/lib/world/geo/census");
    const q = { line1: "1500 Maple Way", city: "Springfield", state: null, zip: "90000" };
    expect(sameArea("1500 MAPLE WAY, SPRINGFIELD, FL, 34000", q)).toBe(false);
    expect(sameArea("1500 MAPLE WAY, SPRINGFIELD, CA, 90001", q)).toBe(true);
    expect(sameArea("1500 MAPLE WAY, SPRINGFIELD, OR, 97000", { ...q, zip: null, state: "CA" })).toBe(false);
  });
});

describe("floors the office sets", () => {
  it("makes a building with an unknown height stand that many floors tall", () => {
    const s = withFloors(shapeOf(west, 5), 6);
    expect(s.floors).toBe(6);
    expect(s.height).toBe(22);
    expect(topOf(s)).toBe(22);
  });

  it("keeps a tower taller than its podium", () => {
    const x = -118.0 + D * 0.3, y = 34.0 + D * 0.3, d = D / 3;
    const tower: Poly = [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
    const s = shapeOf(west, 3 * 3.66, [{ poly: tower, height: 6 * 3.66, base: 0 }]);
    const t = withFloors(s, 12);
    expect(topOf(t)).toBeCloseTo(12 * 3.66, 0);
    expect(t.parts![0]!.height).toBeGreaterThan(t.height);
    expect(t.height).toBeCloseTo(6 * 3.66, 0);
  });

  it("keeps the outline and courtyards as they were", () => {
    const s = shapeOf(west, 9);
    const t = withFloors(s, 2);
    expect(t.ring).toEqual(s.ring);
    expect(t.holes).toEqual(s.holes);
  });
});
