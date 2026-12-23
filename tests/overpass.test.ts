import { describe, expect, it } from "vitest";
import { heightOf, matchOsm, matchOsmAt, osmShape, overpassQuery, overpassUrl, streetKey, streetOf, type OsmElement } from "@/lib/world/geo/overpass";
import { bestShape } from "@/lib/world/geo/positions";

// A made-up block on Maple Way, Springfield: two buildings side by side, about 20 m square each.
const D = 0.00018;
const sq = (x: number, y: number, s = D) => [
  { lat: y, lon: x },
  { lat: y, lon: x + s },
  { lat: y + s, lon: x + s },
  { lat: y + s, lon: x },
  { lat: y, lon: x },
];
const at = { lat: 33.9999, lng: -118.0 + D, on: "street" as const };
const west: OsmElement = { type: "way", id: 1, tags: { building: "apartments", "addr:housenumber": "1500", "addr:street": "Maple Way", "building:levels": "4" }, geometry: sq(-118.0, 34.0) };
const east: OsmElement = { type: "way", id: 2, tags: { building: "yes", "building:levels": "2" }, geometry: sq(-118.0 + D * 1.2, 34.0) };
const eastDoor: OsmElement = { type: "node", id: 3, lat: 34.0 + D / 2, lon: -118.0 + D * 1.7, tags: { "addr:housenumber": "1502", "addr:street": "Maple Wy" } };
const elsewhere: OsmElement = { type: "way", id: 4, tags: { building: "house", "addr:housenumber": "1502", "addr:street": "Oak Street" }, geometry: sq(-118.0 + D * 3, 34.0) };

describe("streets", () => {
  it("folds kinds, sides and abbreviations", () => {
    expect(streetKey("W. Maple Avenue")).toBe(streetKey("West Maple Ave"));
    expect(streetKey("Maple Way")).toBe(streetKey("Maple Wy"));
    expect(streetKey("North Street")).toBe("n st");
    expect(streetKey("02ND ST")).toBe(streetKey("2nd Street"));
    expect(streetKey("06TH AVE")).toBe(streetKey("6th Avenue"));
    expect(streetKey("10th Avenue")).toBe(streetKey("10TH AVE"));
    expect(streetKey("Maple Way")).not.toBe(streetKey("Oak Street"));
  });
  it("reads the street of an address", () => {
    expect(streetOf("1500 Maple Way Apt 3, Springfield")).toBe("Maple Way");
    expect(streetOf("12-14 Bay St")).toBe("Bay St");
    expect(streetOf("Maple Way")).toBeNull();
  });
});

describe("finding a building in OpenStreetMap", () => {
  it("takes the building that carries the number and the street", () => {
    const s = matchOsm([west, east, elsewhere], "1500 Maple Way", at);
    expect(s?.floors).toBe(4);
    expect(s?.ring.length).toBe(4);
  });

  it("takes the building around an address point", () => {
    const s = matchOsm([west, east, eastDoor, elsewhere], "1502 Maple Way", at);
    expect(s?.floors).toBe(2);
  });

  it("never takes the same number on another street", () => {
    expect(matchOsm([west, east, elsewhere], "1502 Maple Way", at)).toBeNull();
    expect(matchOsm([west, east, elsewhere], "1500 Oak Street", at)).toBeNull();
  });

  it("never takes a building far from the address", () => {
    expect(matchOsm([west], "1500 Maple Way", { lat: 34.05, lng: -118.0 })).toBeNull();
  });

  it("keeps courtyards and parts", () => {
    const court: OsmElement = {
      type: "relation",
      id: 9,
      tags: { type: "multipolygon", building: "apartments", "addr:housenumber": "1500", "addr:street": "Maple Way", height: "30" },
      members: [
        { type: "way", role: "outer", geometry: sq(-118.0, 34.0) },
        { type: "way", role: "inner", geometry: sq(-118.0 + D * 0.4, 34.0 + D * 0.4, D * 0.2) },
      ],
    };
    const tower: OsmElement = { type: "way", id: 10, tags: { "building:part": "yes", "building:levels": "12", "building:min_level": "2" }, geometry: sq(-118.0 + D * 0.05, 34.0 + D * 0.05, D * 0.3) };
    const s = matchOsm([court, tower], "1500 Maple Way", at);
    expect(s?.holes?.length).toBe(1);
    expect(s?.parts?.length).toBe(1);
    expect(s?.parts?.[0]?.base).toBeCloseTo(7.3, 0);
  });

  it("reads heights and floors", () => {
    expect(heightOf({ height: "12 m" }).height).toBe(12);
    expect(heightOf({ "building:levels": "3" }).height).toBeCloseTo(10.98);
    expect(heightOf({}).height).toBe(5);
    expect(heightOf({ height: "40'" }).height).toBe(5);
  });

  it("asks a spare copy when the main service is busy", async () => {
    await new Promise((r) => setTimeout(r, 10));
    const seen: string[] = [];
    const first = async (url: string) => (seen.push(url), url.includes("overpass-api.de") ? new Response("", { status: 429 }) : Response.json({ elements: [west] }));
    expect((await osmShape("1500 Maple Way", at, { fetch: first, restMs: 5 })) as { floors?: number }).toMatchObject({ floors: 4 });
    expect(seen.length).toBe(2);
    await new Promise((r) => setTimeout(r, 10));
  });

  it("asks around the address, at the public service unless Pesta set its own", () => {
    expect(overpassQuery({ lat: 34, lng: -118 })).toContain("around:250,34.000000,-118.000000");
    expect(overpassUrl({} as unknown as NodeJS.ProcessEnv)).toBe("https://overpass-api.de/api/interpreter");
    expect(overpassUrl({ OVERPASS_URL: "https://osm.example.org/api/interpreter" } as unknown as NodeJS.ProcessEnv)).toBe("https://osm.example.org/api/interpreter");
    expect(overpassUrl({ OVERPASS_URL: "http://plain.example.org" } as unknown as NodeJS.ProcessEnv)).toBe("https://overpass-api.de/api/interpreter");
  });

  it("says failed when the service is busy, so it is asked again later", async () => {
    const busy = async () => new Response("", { status: 503 });
    let asked = 0;
    const busyCount = async () => (asked++, new Response("", { status: 429 }));
    expect(await osmShape("1500 Maple Way", at, { fetch: busyCount, restMs: 5 })).toBe("failed");
    // Each public copy is asked in each of the three rounds, then the building waits for the next load.
    expect(asked).toBe(9);
    expect(await osmShape("1500 Maple Way", at, { fetch: busy, restMs: 5 })).toBe("failed");
    await new Promise((r) => setTimeout(r, 10));
    const ok = async () => Response.json({ elements: [west] });
    expect((await osmShape("1500 Maple Way", at, { fetch: ok })) as { floors?: number }).toMatchObject({ floors: 4 });
  });
});

describe("a building someone tapped", () => {
  it("takes the building standing on the spot, every corner kept, and never the one next to it", () => {
    const lShape: OsmElement = {
      type: "way",
      id: 20,
      tags: { building: "apartments", "building:levels": "5" },
      geometry: [
        { lat: 34.0, lon: -118.0 },
        { lat: 34.0, lon: -118.0 + D },
        { lat: 34.0 + D / 3, lon: -118.0 + D },
        { lat: 34.0 + D / 3, lon: -118.0 + D / 3 },
        { lat: 34.0 + D, lon: -118.0 + D / 3 },
        { lat: 34.0 + D, lon: -118.0 },
        { lat: 34.0, lon: -118.0 },
      ],
    };
    const s = matchOsmAt([lShape, east], { lat: 34.0 + D / 6, lng: -118.0 + D / 6 });
    expect(s?.ring.length).toBe(6);
    expect(s?.osm).toBe(true);
    expect(s?.floors).toBe(5);
    // The L's open corner holds no building: nothing there is taken.
    expect(matchOsmAt([lShape, east], { lat: 34.0 + D * 0.8, lng: -118.0 + D * 0.8 })).toBeNull();
  });
});

describe("the best shape", () => {
  const shape = matchOsm([west], "1500 Maple Way", at)!;
  it("takes OpenStreetMap first, the tiles when it has nothing", async () => {
    expect(await bestShape("1500 Maple Way", at, { osm: async () => shape, point: async () => null, tiles: async () => null })).toBe(shape);
    expect(await bestShape("1500 Maple Way", at, { osm: async () => null, point: async () => null, tiles: async () => shape })).toBe(shape);
    expect(await bestShape("1500 Maple Way", at, { osm: async () => null, point: async () => null, tiles: async () => null })).toBeNull();
    expect(await bestShape("1500 Maple Way", at, { osm: async () => "failed", point: async () => null, tiles: async () => null })).toBe("failed");
  });
});

describe("refining tapped buildings", () => {
  it("keeps the office's floor count on the shape with every corner", async () => {
    const { withFloors } = await import("@/lib/world/geo/find-building");
    const full = matchOsm([west], "1500 Maple Way", at)!;
    const kept = withFloors(full, 6);
    expect(kept.floors).toBe(6);
    expect(kept.osm).toBe(true);
    expect(kept.ring).toEqual(full.ring);
  });
});
