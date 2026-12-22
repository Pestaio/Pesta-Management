import { describe, expect, it } from "vitest";
import { iso, layoutTown } from "@/lib/world/layout";
import { turnLayout, turnOf, turnPoint, turnShape, unIso } from "@/lib/world/turn";
import { testTown } from "@/lib/world/dev/synthetic";

describe("turning the board", () => {
  const town = testTown("test-pm-3", 120, 6);
  const L = layoutTown(town);

  it("counts quarter turns both ways", () => {
    expect(turnOf(4)).toBe(0);
    expect(turnOf(-1)).toBe(3);
    expect(turnOf(5)).toBe(1);
  });

  it("comes back to the same town after four turns", () => {
    let p: [number, number] = [3, 7];
    for (let i = 0; i < 4; i++) p = turnPoint(p[0], p[1], 1);
    expect(p).toEqual([3, 7]);
  });

  it("keeps every building, its size and its windows, sides swapped on a quarter", () => {
    const T = turnLayout(L, 1);
    expect(T.buildings.length).toBe(L.buildings.length);
    T.buildings.forEach((b, i) => {
      const a = L.buildings[i]!;
      expect([b.w, b.d]).toEqual([a.d, a.w]);
      expect([b.colsL, b.colsR]).toEqual([a.colsR, a.colsL]);
      expect(b.id).toBe(a.id);
    });
    expect(T.avenues.length).toBe(L.streets.length);
    expect(T.streets.length).toBe(L.avenues.length);
    expect(new Set(T.paintOrder).size).toBe(T.buildings.length);
  });

  it("paints back to front from the new corner", () => {
    const T = turnLayout(L, 2);
    const depth = (i: number) => T.buildings[i]!.x + T.buildings[i]!.w / 2 + T.buildings[i]!.y + T.buildings[i]!.d / 2;
    for (let n = 1; n < T.paintOrder.length; n++) expect(depth(T.paintOrder[n]!)).toBeGreaterThanOrEqual(depth(T.paintOrder[n - 1]!));
  });

  it("keeps every building inside the board's edges", () => {
    for (const k of [1, 2, 3] as const) {
      const T = turnLayout(L, k);
      for (const b of T.buildings) {
        expect(b.box.x0).toBeGreaterThanOrEqual(T.bounds.x0);
        expect(b.box.x1).toBeLessThanOrEqual(T.bounds.x1);
        expect(b.box.y0).toBeGreaterThanOrEqual(T.bounds.y0);
      }
    }
  });

  it("gives a big real outline a square of four lots of its own", () => {
    const one = testTown("test-pm-3", 20, 2);
    const id = one.buildings[0]!.id;
    const shaped = { ...one, buildings: one.buildings.map((b) => (b.id === id ? { ...b, realShape: { ring: [[-20, -20], [20, -20], [20, 20], [-20, 20]] as [number, number][], height: 18 } } : b)) };
    const S = layoutTown(shaped);
    const big = S.buildings.find((b) => b.id === id)!;
    expect(big.lots).toBe(4);
    expect(big.w).toBeCloseTo(3.8);
    for (const o of S.buildings)
      if (o.id !== id) expect(o.x + o.w <= big.x + 1e-6 || o.x >= big.x + big.w - 1e-6 || o.y + o.d <= big.y + 1e-6 || o.y >= big.y + big.d - 1e-6).toBe(true);
  });

  it("finds the ground spot under a screen point", () => {
    const [sx, sy] = iso(12.5, 4.25);
    const [x, y] = unIso(sx, sy);
    expect(x).toBeCloseTo(12.5);
    expect(y).toBeCloseTo(4.25);
  });

  it("turns a real shape with the town", () => {
    const t = turnShape({ v: 2, ring: [[0, 0], [10, 0], [10, 4], [0, 4]], height: 10 }, 1);
    // East on the board turns toward the viewer's right; in meters that is a quarter turn the other way.
    expect(t.ring[1]![0]).toBeCloseTo(0);
    expect(t.ring[1]![1]).toBe(-10);
    expect(t.height).toBe(10);
  });
});
