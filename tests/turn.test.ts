import { afterEach, describe, expect, it } from "vitest";
import { facing, iso, layoutTown, nearness, PLAIN_TILT, setLook } from "@/lib/world/layout";
import { splitAngle, turnLayout, turnOf, turnPoint, turnShape, unIso } from "@/lib/world/turn";
import { realShell } from "@/components/world/board/geometry";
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
    for (let n = 1; n < T.paintOrder.length; n++) expect(depth(T.paintOrder[n]!)).toBeGreaterThanOrEqual(depth(T.paintOrder[n - 1]!) - 1e-9);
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

describe("turning the board to any angle and tilting it", () => {
  const L = layoutTown(testTown("test-pm-3", 120, 6));
  afterEach(() => setLook({ spin: 0, tilt: PLAIN_TILT }));

  it("splits any angle into quarter turns and the rest", () => {
    expect(splitAngle(0)).toEqual({ k: 0, spin: 0 });
    expect(splitAngle(100)).toEqual({ k: 1, spin: 10 });
    expect(splitAngle(-100)).toEqual({ k: 3, spin: -10 });
    expect(splitAngle(400)).toEqual({ k: 0, spin: 40 });
  });

  it("draws the same place at an eighth turn, from either side of it", () => {
    const at = (deg: number) => {
      const { k, spin } = splitAngle(deg);
      setLook({ spin, tilt: PLAIN_TILT });
      const [x, y] = turnPoint(6, 2, k);
      return iso(x, y, 5);
    };
    const a = at(44.999);
    const b = at(45.001);
    expect(a[0]).toBeCloseTo(b[0], 1);
    expect(a[1]).toBeCloseTo(b[1], 1);
  });

  it("finds the ground spot under a screen point when turned and tilted", () => {
    setLook({ spin: 23, tilt: 55 });
    const [sx, sy] = iso(12.5, 4.25);
    const [x, y] = unIso(sx, sy);
    expect(x).toBeCloseTo(12.5);
    expect(y).toBeCloseTo(4.25);
  });

  it("shows the same two sides of a square building while turned less than an eighth", () => {
    for (const spin of [-40, 0, 40]) {
      setLook({ spin, tilt: PLAIN_TILT });
      expect(facing(1, 0)).toBe("r");
      expect(facing(0, 1)).toBe("l");
      expect(facing(-1, 0)).toBeNull();
      expect(facing(0, -1)).toBeNull();
    }
  });

  it("tilts: looking down from higher shows less of a wall", () => {
    setLook({ spin: 0, tilt: 30 });
    const low = iso(0, 0, 0)[1] - iso(0, 0, 10)[1];
    setLook({ spin: 0, tilt: 70 });
    const high = iso(0, 0, 0)[1] - iso(0, 0, 10)[1];
    expect(high).toBeLessThan(low);
    expect(high).toBeGreaterThan(0);
  });

  it("paints back to front for the angle in use", () => {
    setLook({ spin: 30, tilt: PLAIN_TILT });
    const T = turnLayout(L, 0);
    const depth = (i: number) => nearness(T.buildings[i]!.x + T.buildings[i]!.w / 2, T.buildings[i]!.y + T.buildings[i]!.d / 2);
    for (let n = 1; n < T.paintOrder.length; n++) expect(depth(T.paintOrder[n]!)).toBeGreaterThanOrEqual(depth(T.paintOrder[n - 1]!) - 1e-9);
    // Boxes are drawn again for the angle, so a building turned a little is still found where it stands.
    for (const b of T.buildings) {
      const [sx, sy] = iso(b.x + b.w / 2, b.y + b.d / 2);
      expect(sx).toBeGreaterThanOrEqual(b.box.x0 - 1e-6);
      expect(sx).toBeLessThanOrEqual(b.box.x1 + 1e-6);
      expect(sy).toBeLessThanOrEqual(b.box.y1 + 1e-6);
    }
  });

  it("shows a real building's walls that face the viewer at any angle", () => {
    const b = L.buildings[0]!;
    const shape = { v: 2 as const, ring: [[0, 0], [10, 0], [10, 6], [0, 6]] as [number, number][], height: 9 };
    for (const spin of [-44, -20, 0, 20, 44]) {
      setLook({ spin, tilt: PLAIN_TILT });
      expect(realShell(b, shape).blocks[0]!.walls.length).toBe(2);
    }
  });
});
