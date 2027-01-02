import { describe, expect, it } from "vitest";
import { testTown } from "@/lib/world/dev/synthetic";
import { locate, zip5 } from "@/lib/world/geo/locate";
import { portfolioMap } from "@/lib/world/geo/us-map";
import shapes from "@/lib/world/geo/us-shapes.json";
import { drawUsShapes } from "@/lib/world/geo/us-shapes-draw";
import { NO_PLACE } from "@/lib/world/model";

describe("locating a building", () => {
  it("reads ZIP codes the way people write them", () => {
    expect(zip5("92109")).toBe("92109");
    expect(zip5("92109-1234")).toBe("92109");
    expect(zip5("2108")).toBe("02108");
    expect(zip5("")).toBeNull();
    expect(zip5("San Diego")).toBeNull();
  });

  it("uses an exact position first, then the ZIP code, and otherwise gives no location", () => {
    expect(locate({ ...NO_PLACE, lat: 32.7, lng: -117.2, zip: "10001" })).toEqual({ lat: 32.7, lng: -117.2, precision: "address" });
    expect(locate({ ...NO_PLACE, zip: "92109" })?.precision).toBe("zip");
    expect(locate({ ...NO_PLACE, zip: "00000" })).toBeNull();
    expect(locate(NO_PLACE)).toBeNull();
  });
});

describe("the portfolio map", () => {
  const towns = [testTown("test-pm-1", 300), testTown("test-pm-5", 300)];
  const map = portfolioMap(towns);
  const all = towns.flatMap((t) => t.buildings);

  it("accounts for every building: on the map, without a location, or outside it", () => {
    expect(map.points.length + map.noLocation.length + map.outside.length).toBe(all.length);
    const ids = new Set([...map.points.map((p) => p.id), ...map.noLocation.map((b) => b.id), ...map.outside.map((b) => b.id)]);
    expect(ids.size).toBe(all.length);
  });

  it("lists exactly the buildings whose data has no usable location", () => {
    const expected = all.filter((b) => !locate(b.place)).map((b) => b.id).sort();
    expect(map.noLocation.map((b) => b.id).sort()).toEqual(expected);
  });

  it("shows the outline drawn ahead, as it would be drawn now", () => {
    expect(shapes).toEqual(JSON.parse(JSON.stringify(drawUsShapes())));
    expect(map.states.length).toBeGreaterThanOrEqual(51);
  });

  it("adds up homes per state from the buildings on the map", () => {
    const homes = map.states.reduce((s, x) => s + x.homes, 0);
    expect(homes).toBe(map.points.reduce((s, p) => s + p.homes, 0));
    expect(map.states.find((s) => s.code === "CA")!.buildings).toBeGreaterThan(0);
    expect(map.states.find((s) => s.code === "NY")!.buildings).toBeGreaterThan(0);
    expect(map.states.find((s) => s.code === "TX")!.buildings).toBe(0);
  });

  it("keeps every point on the drawn map", () => {
    for (const p of map.points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(975);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(610);
    }
  });
});
