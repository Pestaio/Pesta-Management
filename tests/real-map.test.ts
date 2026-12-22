import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { censusUrl, readCensus } = await import("@/lib/world/geo/census");
const { addressKey, queryOf, realPositions } = await import("@/lib/world/geo/positions");
const { houseNumber, numberMatches } = await import("@/lib/world/geo/house-number");
const { satelliteConfig, USGS_SATELLITE } = await import("@/lib/world/geo/street-map");

const place = (zip: string | null, city: string | null = "Springfield", state: string | null = "CA") => ({ city, state, zip, lat: null, lng: null });

describe("real map: addresses", () => {
  it("asks the Census geocoder for the street line, city, state and ZIP code", () => {
    const u = new URL(censusUrl({ line1: "12 Maple Way", city: "Springfield", state: "CA", zip: "90001" })!);
    expect(u.host).toBe("geocoding.geo.census.gov");
    expect(u.searchParams.get("street")).toBe("12 Maple Way");
    expect(u.searchParams.get("zip")).toBe("90001");
    expect(u.searchParams.get("format")).toBe("json");
    expect(censusUrl({ line1: "12 Maple Way", city: null, state: null, zip: null })).toBeNull();
  });

  it("keeps only a match on the address", () => {
    expect(readCensus({ result: { addressMatches: [{ coordinates: { x: -118.1234567, y: 34.7654321 }, matchedAddress: "12 MAPLE WAY" }] } })).toEqual({ lat: 34.765432, lng: -118.123457, matched: "12 MAPLE WAY" });
    expect(readCensus({ result: { addressMatches: [] } })).toBeNull();
    expect(readCensus({})).toBeNull();
    expect(readCensus({ result: { addressMatches: [{ coordinates: { x: "a", y: 1 } }] } })).toBeNull();
  });

  it("folds the same address to the same key and drops the unit", () => {
    expect(addressKey({ line1: "12  Maple Way.", city: "Springfield", state: "CA", zip: "90001-1234" })).toBe(addressKey({ line1: "12 maple way", city: "SPRINGFIELD", state: "ca", zip: "90001" }));
    expect(queryOf({ address: "12 Maple Way Apt 4, Springfield", place: place("90001") })?.line1).toBe("12 Maple Way");
    expect(queryOf({ address: "Maple Court", place: place("90001") })).toBeNull();
    expect(queryOf({ address: "12 Maple Way", place: place(null, null, null) })).toBeNull();
  });

  it("never looks up the demo company's made up addresses", async () => {
    const lookup = vi.fn();
    const r = await realPositions("demo-org", [{ id: "b1", address: "12 Maple Way", place: place("90001") }], { env: {} as NodeJS.ProcessEnv, lookup });
    expect(lookup).not.toHaveBeenCalled();
    expect(r.b1).toEqual({ at: null, why: "no-address" });
  });

  it("looks a client's address up once, and keeps a miss", async () => {
    const lookup = vi.fn(async (q: { line1: string }) =>
      q.line1.startsWith("12")
        ? { result: { ok: true as const, position: { lat: 34.1, lng: -118.2, accuracy: "interpolated" as const } }, by: "census" }
        : { result: { ok: false as const, reason: "not-found" as const }, by: "census" },
    );
    const buildings = [
      { id: "a", address: "12 Maple Way", place: place("90001") },
      { id: "b", address: "12 Maple Way", place: place("90001") },
      { id: "c", address: "99 Nowhere Rd", place: place("90001") },
      { id: "d", address: "5 Oak St", place: { ...place("90001"), lat: 34.2, lng: -118.3 } },
    ];
    const r = await realPositions("console-test-co", buildings, { env: {} as NodeJS.ProcessEnv, lookup });
    expect(r.a).toEqual({ at: { lat: 34.1, lng: -118.2, on: "street" } });
    expect(r.b).toEqual(r.a);
    expect(r.c).toEqual({ at: null, why: "not-found" });
    expect(r.d).toEqual({ at: { lat: 34.2, lng: -118.3, on: "roof" } });
    expect(lookup).toHaveBeenCalledTimes(2);
    await realPositions("console-test-co", buildings, { env: {} as NodeJS.ProcessEnv, lookup });
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("says later when the lookup is slow, and asks again next time", async () => {
    const lookup = vi.fn(() => new Promise<never>(() => undefined));
    const r = await realPositions("console-slow-co", [{ id: "s", address: "7 Elm St", place: place("90002") }], { env: {} as NodeJS.ProcessEnv, lookup, waitMs: 20 });
    expect(r.s).toEqual({ at: null, why: "later" });
  });
});

describe("real map: house numbers and photos", () => {
  it("reads the house number and matches the map's numbers", () => {
    expect(houseNumber("1500 Maple Way")).toBe("1500");
    expect(houseNumber("12b Oak St")).toBe("12B");
    // A direction after the number is part of the street, not of the number.
    expect(houseNumber("1500 S Maple Way")).toBe("1500");
    expect(houseNumber("1500 N. Maple Way")).toBe("1500");
    expect(houseNumber("Maple Court")).toBeNull();
    expect(numberMatches("1500", "1500")).toBe(true);
    expect(numberMatches("1498-1502", "1500")).toBe(true);
    expect(numberMatches("1499-1503", "1500")).toBe(false);
    expect(numberMatches("1500;1502", "1502")).toBe(true);
    expect(numberMatches("150", "1500")).toBe(false);
  });

  it("uses free public photos unless Pesta set its own", () => {
    expect(satelliteConfig({})).toEqual(USGS_SATELLITE);
    expect(satelliteConfig({ SATELLITE_TILES: "https://photos.example.com/{z}/{x}/{y}.jpg", SATELLITE_MAXZOOM: "20" }).maxzoom).toBe(20);
    expect(satelliteConfig({ SATELLITE_TILES: "javascript:alert(1)" })).toEqual(USGS_SATELLITE);
    expect(satelliteConfig({ MAPBOX_PUBLIC_TOKEN: "pk.abc" }).tiles).toContain("mapbox.satellite");
  });
});
