import { describe, expect, it } from "vitest";
import type { FileMetaData } from "hyparquet";
import { AT_THE_DOOR, outlineAt, toWall, type Poly } from "@/lib/world/geo/find-building";
import { boxAround, indexOf, matchOverture, matchOvertureBuilding, newestRelease, overturePoint, partsIn, readListing, type AddressPoint, type OvertureBuilding } from "@/lib/world/geo/overture";
import { bestShape } from "@/lib/world/geo/positions";

// A made-up block on Maple Way, Springfield.
const near = { lat: 39.8, lng: -89.65 };
const M_LAT = 1 / 110_540;
const M_LNG = 1 / (111_320 * Math.cos((near.lat * Math.PI) / 180));
const pt = (number: string, street: string, east: number, north: number): AddressPoint => ({ number, street, lng: near.lng + east * M_LNG, lat: near.lat + north * M_LAT });
const square = (east: number, north: number, size: number): Poly => [
  [
    [near.lng + east * M_LNG, near.lat + north * M_LAT],
    [near.lng + (east + size) * M_LNG, near.lat + north * M_LAT],
    [near.lng + (east + size) * M_LNG, near.lat + (north + size) * M_LAT],
    [near.lng + east * M_LNG, near.lat + (north + size) * M_LAT],
    [near.lng + east * M_LNG, near.lat + north * M_LAT],
  ],
];

describe("the address's own point", () => {
  const points = [pt("1500", "South Maple Way", 20, 0), pt("1500", "Oak Street", 5, 0), pt("1502", "South Maple Way", 40, 0)];

  it("takes the point with the same number and street, a direction after the number included", () => {
    const got = matchOverture(points, "1500 S Maple Way", near);
    expect(got?.lng).toBeCloseTo(points[0]!.lng, 9);
  });

  it("finds nothing for a number Overture does not have, or a point too far away", () => {
    expect(matchOverture(points, "1504 S Maple Way", near)).toBeNull();
    expect(matchOverture([pt("1500", "Maple Way", 900, 0)], "1500 Maple Way", near)).toBeNull();
    expect(matchOverture(points, "Maple Way", near)).toBeNull();
  });

  it("picks nothing when one address stands in two places far apart", () => {
    expect(matchOverture([pt("1500", "Maple Way", 0, 0), pt("1500", "Maple Way", 300, 0)], "1500 Maple Way", near)).toBeNull();
    // Units of one building sit close together: that is one place.
    expect(matchOverture([pt("1500", "Maple Way", 0, 0), pt("1500", "Maple Way", 12, 0)], "1500 Maple Way", near)).not.toBeNull();
  });

  it("is never asked when it is turned off or the address has no number", async () => {
    const fetch = async () => {
      throw new Error("no network in tests");
    };
    expect(await overturePoint("1500 Maple Way", near, { env: { WORLD_OVERTURE: "off" } as unknown as NodeJS.ProcessEnv, fetch })).toBeNull();
    expect(await overturePoint("Maple Way", near, { env: {} as NodeJS.ProcessEnv, fetch })).toBeNull();
  });
});

describe("reading Overture's files", () => {
  it("reads a bucket listing, its folders and the next page", () => {
    const xml = `<ListBucketResult><IsTruncated>true</IsTruncated><Contents><Key>release/2026-01-01.0/theme=addresses/type=address/part-0.parquet</Key><LastModified>x</LastModified><Size>1234</Size></Contents><CommonPrefixes><Prefix>release/2026-01-01.0/</Prefix></CommonPrefixes><NextContinuationToken>abc&amp;d</NextContinuationToken></ListBucketResult>`;
    const got = readListing(xml);
    expect(got.keys).toEqual([{ key: "release/2026-01-01.0/theme=addresses/type=address/part-0.parquet", size: 1234 }]);
    expect(got.folders).toEqual(["release/2026-01-01.0/"]);
    expect(got.next).toBe("abc&d");
  });

  it("takes the newest release first, by its date and number", () => {
    expect(newestRelease(["release/2026-01-01.2/", "release/2026-01-01.10/", "release/2025-12-30.0/", "release/notes/"])).toEqual(["release/2026-01-01.10/", "release/2026-01-01.2/", "release/2025-12-30.0/"]);
  });

  it("knows the area of each part of a file, and reads only the parts around the address", () => {
    const stat = (min: number, max: number) => ({ min_value: min, max_value: max });
    const group = (x: [number, number], y: [number, number], rows: number) => ({
      num_rows: BigInt(rows),
      columns: [
        { meta_data: { path_in_schema: ["bbox", "xmin"], statistics: stat(...x) } },
        { meta_data: { path_in_schema: ["bbox", "ymin"], statistics: stat(...y) } },
      ],
    });
    const md = { row_groups: [group([-90, -89.6], [39.7, 39.9], 10), group([-80, -79], [30, 31], 5), { num_rows: BigInt(7), columns: [] }] } as unknown as FileMetaData;
    const parts = indexOf(md);
    expect(parts[0]).toEqual([-90, -89.6, 39.7, 39.9, 0, 10]);
    expect(parts[1]!.slice(4)).toEqual([10, 5]);
    // A part with no area of its own may hold anything.
    expect(parts[2]).toEqual([-180, 180, -90, 90, 15, 7]);
    const hit = partsIn([{ key: "k", size: 1, parts: parts.slice(0, 2) }], boxAround(near));
    expect(hit.map((h) => h.part[4])).toEqual([0]);
  });
});

describe("the building standing on an address point", () => {
  const big = square(0, 0, 30);
  const next = square(34, 0, 20);

  it("takes the building holding the point, or whose front wall is a few meters away", () => {
    expect(outlineAt([near.lng + 10 * M_LNG, near.lat + 10 * M_LAT], [next, big], AT_THE_DOOR)).toBe(1);
    const door: [number, number] = [near.lng + 10 * M_LNG, near.lat - 2 * M_LAT];
    expect(toWall(door, big)).toBeCloseTo(2, 0);
    expect(outlineAt(door, [next, big], AT_THE_DOOR)).toBe(1);
    // Without a reach, as for a tap, only a building holding the spot counts.
    expect(outlineAt(door, [next, big])).toBeNull();
  });

  it("takes nothing in the gap between two buildings, or farther than the door", () => {
    expect(outlineAt([near.lng + 32 * M_LNG, near.lat + 10 * M_LAT], [big, next], AT_THE_DOOR)).toBeNull();
    expect(outlineAt([near.lng + 10 * M_LNG, near.lat - 12 * M_LAT], [big, next], AT_THE_DOOR)).toBeNull();
  });
});

describe("the order of the lookups", () => {
  const at = { ...near, on: "street" as const };
  const shape = { ring: [[0, 0], [1, 0], [1, 1]] as [number, number][], height: 10 };
  const point = { lat: near.lat, lng: near.lng };
  const none = async () => null;

  it("uses the address point's building when OpenStreetMap has no building with the address", async () => {
    expect(await bestShape("1500 Maple Way", at, { osm: none, point: async () => point, osmAt: async () => shape, buildingAt: none, tilesAt: none, tiles: none })).toBe(shape);
    expect(await bestShape("1500 Maple Way", at, { osm: none, point: async () => point, osmAt: none, buildingAt: none, tilesAt: async () => shape, tiles: none })).toBe(shape);
    expect(await bestShape("1500 Maple Way", at, { osm: none, point: none, osmAt: async () => shape, buildingAt: none, tilesAt: none, tiles: none })).toBeNull();
  });

  it("uses Overture's outline on the point while OpenStreetMap's own service is away", async () => {
    expect(await bestShape("1500 Maple Way", at, { osm: async () => "failed", point: async () => point, osmAt: async () => "failed", buildingAt: async () => shape, tilesAt: none, tiles: none })).toBe(shape);
    expect(await bestShape("1500 Maple Way", at, { osm: none, point: async () => point, osmAt: async () => shape, buildingAt: async () => ({ ...shape, height: 3 }), tilesAt: none, tiles: none })).toBe(shape);
  });

  it("asks again later when Overture's outlines could not be read and nothing else found it", async () => {
    expect(await bestShape("1500 Maple Way", at, { osm: none, point: async () => point, osmAt: none, buildingAt: async () => "failed", tilesAt: none, tiles: none })).toBe("failed");
  });

  it("asks again later when the address points could not be read", async () => {
    expect(await bestShape("1500 Maple Way", at, { osm: none, point: async () => "failed", osmAt: none, buildingAt: none, tilesAt: none, tiles: none })).toBe("failed");
  });
});

describe("addresses as offices write them", () => {
  const place = { city: "Springfield", state: "IL", zip: "62701", lat: null, lng: null };

  it("drops notes after the street, keeping hyphens inside a number", async () => {
    const { cleanLine } = await import("@/lib/world/geo/positions");
    expect(cleanLine("1500 Maple Way (New)")).toBe("1500 Maple Way");
    expect(cleanLine("1500 Maple Way- Garage")).toBe("1500 Maple Way");
    expect(cleanLine("1500 Maple Way - Garage, Springfield")).toBe("1500 Maple Way");
    expect(cleanLine("63-67 Maple Way #4")).toBe("63-67 Maple Way");
    expect(cleanLine("1500 Wilkes-Barre Way")).toBe("1500 Wilkes-Barre Way");
  });

  it("takes the house number from the building's name only when the name is on the same street", async () => {
    const { queryOf } = await import("@/lib/world/geo/positions");
    expect(queryOf({ address: "Maple Way", name: "112-114 Maple Way", place })?.line1).toBe("112-114 Maple Way");
    expect(queryOf({ address: "Maple Way", name: "112 Oak Street", place })).toBeNull();
    expect(queryOf({ address: "Maple Way", name: "The Linden", place })).toBeNull();
    expect(queryOf({ address: "1500 Maple Way (New)", name: "1400 Maple Way", place })?.line1).toBe("1500 Maple Way");
  });

  it("tries the number without its letter when the lettered one is not found", async () => {
    const { withoutLetter } = await import("@/lib/world/geo/positions");
    expect(withoutLetter("331A Maple Way")).toBe("331 Maple Way");
    expect(withoutLetter("331 Maple Way")).toBeNull();
    const shape = { ring: [[0, 0], [1, 0], [1, 1]] as [number, number][], height: 10 };
    const asked: string[] = [];
    const got = await bestShape("331A Maple Way", { ...near, on: "street" }, {
      osm: async (a) => (asked.push(a), a.startsWith("331 ") ? shape : null),
      point: async () => null,
      tiles: async () => null,
    });
    expect(got).toBe(shape);
    expect(asked).toEqual(["331A Maple Way", "331 Maple Way"]);
  });
});

describe("Overture's building outlines on an address point", () => {
  const row = (poly: Poly, more: Partial<OvertureBuilding> = {}): OvertureBuilding => {
    const xs = poly[0]!.map((p) => p[0]), ys = poly[0]!.map((p) => p[1]);
    return { bbox: { xmin: Math.min(...xs), xmax: Math.max(...xs), ymin: Math.min(...ys), ymax: Math.max(...ys) }, geometry: { type: "Polygon", coordinates: poly }, ...more };
  };
  const door = (east: number, north: number) => ({ lat: near.lat + north * M_LAT, lng: near.lng + east * M_LNG });

  it("takes the outline holding the point, with its height and look", () => {
    const got = matchOvertureBuilding([row(square(0, 0, 20), { height: 12.4, roof_shape: "gabled", roof_color: "#aa3322" }), row(square(30, 0, 10))], door(10, 10));
    expect(got).not.toBeNull();
    expect(got!.height).toBe(12.4);
    expect(got!.roofShape).toBe("pitched");
    expect(got!.roof).toBe("#aa3322");
    expect(got!.ring).toHaveLength(4);
  });

  it("takes the outline whose wall is at the front door, and nothing farther", () => {
    expect(matchOvertureBuilding([row(square(0, 0, 20))], door(10, -3))).not.toBeNull();
    expect(matchOvertureBuilding([row(square(0, 0, 20))], door(10, -12))).toBeNull();
  });

  it("guesses nothing between two buildings equally near", () => {
    expect(matchOvertureBuilding([row(square(0, 0, 20)), row(square(24, 0, 20))], door(22, 10))).toBeNull();
  });

  it("reads floors when the height is not known, and leaves underground outlines out", () => {
    expect(matchOvertureBuilding([row(square(0, 0, 20), { num_floors: 4 })], door(10, 10))!.floors).toBe(4);
    expect(matchOvertureBuilding([row(square(0, 0, 20), { is_underground: true })], door(10, 10))).toBeNull();
  });

  it("finds the point in either polygon of a multipolygon", () => {
    const multi: OvertureBuilding = { ...row(square(0, 0, 50)), geometry: { type: "MultiPolygon", coordinates: [square(0, 0, 10), square(40, 40, 10)] } };
    expect(matchOvertureBuilding([multi], door(45, 45))).not.toBeNull();
  });
});
