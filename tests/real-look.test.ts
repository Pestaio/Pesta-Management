import { describe, expect, it } from "vitest";
import { colorOf, lookOf, shapeOf, withRoof, type Poly } from "@/lib/world/geo/find-building";
import { realShell, roofForm } from "@/components/world/board/geometry";
import { roofFromPixels } from "@/lib/world/geo/roof-photo";
import type { LaidBuilding } from "@/lib/world/layout";

describe("a building's own look from the map", () => {
  it("reads hex and common color names, and nothing else", () => {
    expect(colorOf("#ABC")).toBe("#aabbcc");
    expect(colorOf("#7b5236")).toBe("#7b5236");
    expect(colorOf("Light Grey")).toBe("#d3d3d3");
    expect(colorOf("sort of blue")).toBeNull();
    expect(colorOf(undefined)).toBeNull();
  });

  it("keeps only what the tags say: colors, a sloped or sawtooth roof and its height", () => {
    expect(lookOf({ "building:colour": "brown", "roof:colour": "#333333", "roof:shape": "hipped", "roof:height": "3.5" })).toEqual({
      wall: "#7b5236",
      roof: "#333333",
      roofFrom: "map",
      roofShape: "pitched",
      roofHeight: 3.5,
    });
    expect(lookOf({ "roof:shape": "sawtooth" })).toEqual({ roofShape: "sawtooth" });
    expect(lookOf({ "roof:shape": "flat" })).toEqual({});
    expect(lookOf({})).toEqual({});
  });

  it("remembers where the outline stands, for reading its roof in the photo", () => {
    const D = 0.0002;
    const p: Poly = [[[-118, 34], [-118 + D, 34], [-118 + D, 34 + D], [-118, 34 + D], [-118, 34]]];
    expect(shapeOf(p, 10).at).toEqual([-117.9999, 34.0001]);
  });
});

describe("the roof's color in the satellite photo", () => {
  // A made-up 10 by 10 pixel roof: grey inside, a dark street all round it.
  const ring: [number, number][] = [[2, 2], [12, 2], [12, 12], [2, 12]];
  const photo = (x: number, y: number): [number, number, number] => (x >= 2 && x < 12 && y >= 2 && y < 12 ? (x === 2 || y === 2 ? [10, 10, 10] : [140, 140, 130]) : [30, 30, 30]);

  it("takes the middle color of the roof's own pixels, away from the walls", () => {
    expect(roofFromPixels(ring, photo, 1.2)).toBe("#8c8c82");
  });

  it("calls no color where no photo was read, or the roof is too small", () => {
    expect(roofFromPixels(ring, () => null, 1)).toBeNull();
    expect(roofFromPixels([[0, 0], [1, 0], [1, 1], [0, 1]], photo, 0)).toBeNull();
  });
});

describe("drawing the roof the map records", () => {
  const b = { id: "b1", x: 4, y: 4, w: 1.6, d: 1.6, lots: 1 } as LaidBuilding;
  const square = { ring: [[-10, -10], [10, -10], [10, 10], [-10, 10]] as [number, number][], height: 10 };

  it("rises from every wall to a ridge for a sloped roof", () => {
    const shell = realShell(b, { ...square, roofShape: "pitched" });
    expect(shell.blocks[0]!.slopes).toHaveLength(4);
    expect(shell.blocks[0]!.rim).toBe("");
  });

  it("draws sawtooth teeth only on a square cornered outline", () => {
    const teeth = roofForm("sawtooth", [[0, 0], [4, 0], [4, 2], [0, 2]], 50, 3);
    expect(teeth?.faces.length).toBeGreaterThanOrEqual(6);
    expect(roofForm("sawtooth", [[0, 0], [4, 0], [0, 2]], 50, 3)).toBeNull();
  });

  it("runs sawtooth teeth along a building that stands at an angle to the street grid", () => {
    const c = Math.cos(0.35);
    const n = Math.sin(0.35);
    const turned = ([[0, 0], [4, 0], [4, 2], [0, 2]] as [number, number][]).map(([x, y]) => [x * c - y * n, x * n + y * c] as [number, number]);
    expect(roofForm("sawtooth", turned, 50, 3)?.faces.length).toBeGreaterThanOrEqual(6);
  });

  it("keeps the roof the office chose, and flat takes the map's form away", () => {
    const sloped = withRoof({ ...square, roofShape: "pitched", roofHeight: 3 }, "sawtooth");
    expect(sloped).toMatchObject({ roofShape: "sawtooth", roofBy: "office" });
    expect(sloped.roofHeight).toBeUndefined();
    const flat = withRoof(sloped, "flat");
    expect(flat.roofShape).toBeUndefined();
    expect(flat.roofBy).toBe("office");
  });

  it("keeps a flat roof when the map records none", () => {
    expect(realShell(b, square).blocks[0]!.slopes).toBeUndefined();
  });
});
