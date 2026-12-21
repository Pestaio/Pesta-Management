import { describe, expect, it } from "vitest";
import { localShape, matchBuilding, type MapOutline, type Poly } from "@/lib/world/geo/find-building";
import { realScale, realShell } from "@/components/world/board/geometry";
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

  it("keeps the outline in meters around its middle", () => {
    const ring = localShape(west);
    expect(ring).toHaveLength(4);
    const xs = ring.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(15);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(18);
    expect(xs.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 0);
  });
});

describe("drawing the real shape on the board", () => {
  const b = { id: "b1", x: 4, y: 4, w: 1.6, d: 1.6, lots: 1 } as LaidBuilding;

  it("shows the two walls that face the viewer, and floors from the height", () => {
    const shell = realShell(b, { ring: [[-10, -10], [10, -10], [10, 10], [-10, 10]], height: 10 });
    expect(shell.walls).toHaveLength(2);
    expect(new Set(shell.walls.map((w) => w.side))).toEqual(new Set(["l", "r"]));
    expect(shell.height).toBeGreaterThan(10);
    expect(shell.lines.split("M").length - 1).toBe(2 * 2);
    expect(shell.winL.length).toBeGreaterThan(0);
    expect(shell.winR.length).toBeGreaterThan(0);
  });

  it("keeps buildings' true size against each other with one town scale", () => {
    const small = { ring: [[-5, -5], [5, -5], [5, 5], [-5, 5]] as [number, number][], height: 12 };
    const big = { ring: [[-15, -8], [15, -8], [15, 8], [-15, 8]] as [number, number][], height: 24 };
    const per = realScale([{ b, shape: small }, { b, shape: big }]);
    expect(per).toBeGreaterThan(12);
    const tall = realShell(b, big, per);
    const low = realShell(b, small, per);
    expect(tall.height / low.height).toBeCloseTo(2, 1);
  });

  it("draws the same walls whichever way the outline runs", () => {
    const one = realShell(b, { ring: [[-10, -10], [10, -10], [10, 10], [-10, 10]], height: 10 });
    const two = realShell(b, { ring: [[-10, 10], [10, 10], [10, -10], [-10, -10]], height: 10 });
    expect(two.walls.map((w) => w.side).sort()).toEqual(one.walls.map((w) => w.side).sort());
  });

  it("keeps an L shape's inside corner", () => {
    const shell = realShell(b, { ring: [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]], height: 3 });
    expect(shell.walls.length).toBe(4);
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
