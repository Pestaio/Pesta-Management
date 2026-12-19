import { describe, expect, it, vi } from "vitest";
import { testTown } from "@/lib/world/dev/synthetic";
import { geocodeAddress, geocodeMany, queryParams, readFeature, type AddressQuery } from "@/lib/world/geo/geocode";
import { OPEN_STYLES, streetMapConfig } from "@/lib/world/geo/street-map";
import { packPoints, portfolioMap } from "@/lib/world/geo/us-map";

const ADDRESS: AddressQuery = { line1: "4120 Mission Blvd", city: "San Diego", state: "CA", zip: "92109" };

function feature(over: { type?: string; confidence?: string; accuracy?: string; lat?: number; lng?: number } = {}) {
  return {
    properties: {
      feature_type: over.type ?? "address",
      coordinates: { latitude: over.lat ?? 32.7891234567, longitude: over.lng ?? -117.2531234567, accuracy: over.accuracy ?? "rooftop" },
      match_code: { confidence: over.confidence ?? "exact" },
    },
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("street map settings", () => {
  it("is on without any key, with the open street styles", () => {
    expect(streetMapConfig({})).toEqual({ kind: "open", styles: OPEN_STYLES });
    expect(streetMapConfig({ MAPBOX_PUBLIC_TOKEN: "  " })?.kind).toBe("open");
  });

  it("can be turned off", () => {
    expect(streetMapConfig({ STREET_MAP: "off" })).toBeNull();
    expect(streetMapConfig({ STREET_MAP: " OFF ", MAPBOX_PUBLIC_TOKEN: "pk.abc" })).toBeNull();
  });

  it("takes another open style only from an https address", () => {
    const c = streetMapConfig({ STREET_MAP_STYLE_LIGHT: "https://maps.example.com/styles/pesta.json", STREET_MAP_STYLE_DARK: "javascript:alert(1)" });
    expect(c).toEqual({ kind: "open", styles: { light: "https://maps.example.com/styles/pesta.json", dark: OPEN_STYLES.dark } });
    expect(streetMapConfig({ STREET_MAP_STYLE_LIGHT: "http://maps.example.com/s" })?.styles.light).toBe(OPEN_STYLES.light);
  });

  it("never sends a secret token to the browser", () => {
    expect(streetMapConfig({ MAPBOX_PUBLIC_TOKEN: "sk.secret" })).toEqual({ kind: "open", styles: OPEN_STYLES });
  });

  it("uses Mapbox with a public token, with the stock styles unless a valid style is given", () => {
    const c = streetMapConfig({ MAPBOX_PUBLIC_TOKEN: "pk.abc", MAPBOX_STYLE_DARK: "mapbox://styles/pesta/night1", MAPBOX_STYLE_LIGHT: "javascript:alert(1)" });
    expect(c).toEqual({ kind: "mapbox", token: "pk.abc", styles: { light: "mapbox://styles/mapbox/light-v11", dark: "mapbox://styles/pesta/night1" } });
  });
});

describe("points for the street map", () => {
  it("carries latitude and longitude only when asked", () => {
    const map = portfolioMap([testTown("test-pm-1", 300)]);
    expect(packPoints(map.points).geo).toBeUndefined();
    const packed = packPoints(map.points, { geo: true });
    expect(packed.geo!.lat).toHaveLength(map.points.length);
    map.points.forEach((p, i) => {
      expect(Math.abs(packed.geo!.lat[i] - p.lat)).toBeLessThan(1e-5);
      expect(Math.abs(packed.geo!.lng[i] - p.lng)).toBeLessThan(1e-5);
    });
  });
});

describe("geocoding an address", () => {
  it("asks for a United States street address with the parts it has", () => {
    expect(queryParams(ADDRESS)).toEqual({ address_line1: "4120 Mission Blvd", place: "San Diego", region: "CA", postcode: "92109", country: "us", types: "address", limit: "1" });
    expect(queryParams({ line1: "1 Main St", city: null, state: null, zip: "02108" })).not.toHaveProperty("place");
  });

  it("accepts only a confident match on the address itself", () => {
    expect(readFeature(feature())).toEqual({ lat: 32.789123, lng: -117.253123, accuracy: "rooftop" });
    expect(readFeature(feature({ confidence: "high", accuracy: "interpolated" }))?.accuracy).toBe("interpolated");
    expect(readFeature(feature({ confidence: "medium" }))).toBeNull();
    expect(readFeature(feature({ type: "street" }))).toBeNull();
    expect(readFeature(feature({ type: "postcode" }))).toBeNull();
    expect(readFeature(feature({ accuracy: "approximate" }))).toBeNull();
    expect(readFeature(feature({ lat: Number.NaN }))).toBeNull();
    expect(readFeature(undefined)).toBeNull();
  });

  it("says it is not set up without a token, and calls nobody", async () => {
    const f = vi.fn();
    expect(await geocodeAddress(ADDRESS, { token: null, fetch: f })).toEqual({ ok: false, reason: "not-set-up" });
    expect(f).not.toHaveBeenCalled();
  });

  it("asks for permanent results, which Mapbox requires for stored positions", async () => {
    const f = vi.fn(async (url: string) => (url ? json({ features: [feature()] }) : json({}, 400)));
    const r = await geocodeAddress(ADDRESS, { token: "sk.test", fetch: f });
    expect(r).toEqual({ ok: true, position: { lat: 32.789123, lng: -117.253123, accuracy: "rooftop" } });
    const url = new URL(f.mock.calls[0][0]);
    expect(url.pathname).toBe("/search/geocode/v6/forward");
    expect(url.searchParams.get("permanent")).toBe("true");
    expect(url.searchParams.get("country")).toBe("us");
  });

  it("does not ask about an address with no street line, or no ZIP code and no city and state", async () => {
    const f = vi.fn();
    expect((await geocodeAddress({ ...ADDRESS, line1: " " }, { token: "sk.test", fetch: f })).ok).toBe(false);
    expect((await geocodeAddress({ line1: "1 Main St", city: "Austin", state: null, zip: null }, { token: "sk.test", fetch: f })).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it("reports a failed request as failed, not as not found", async () => {
    expect(await geocodeAddress(ADDRESS, { token: "sk.test", fetch: async () => json({}, 401) })).toEqual({ ok: false, reason: "failed" });
    expect(
      await geocodeAddress(ADDRESS, {
        token: "sk.test",
        fetch: async () => {
          throw new Error("offline");
        },
      }),
    ).toEqual({ ok: false, reason: "failed" });
  });
});

describe("geocoding many addresses", () => {
  it("keeps the answers in the same order, skipping addresses it cannot ask about", async () => {
    const qs: AddressQuery[] = [ADDRESS, { line1: "", city: null, state: null, zip: null }, { ...ADDRESS, line1: "9 Nowhere Ln" }];
    const f = vi.fn(async (_url: string, init?: RequestInit) => {
      const sent = JSON.parse(String(init!.body)) as unknown[];
      expect(sent).toHaveLength(2);
      return json({ batch: [{ features: [feature()] }, { features: [feature({ confidence: "low" })] }] });
    });
    const r = await geocodeMany(qs, { token: "sk.test", fetch: f });
    expect(r.map((x) => (x.ok ? "ok" : x.reason))).toEqual(["ok", "not-found", "not-found"]);
    expect(new URL(f.mock.calls[0][0]).searchParams.get("permanent")).toBe("true");
  });

  it("splits into requests of at most 1,000 addresses", async () => {
    const qs = Array.from({ length: 2300 }, (_, i) => ({ ...ADDRESS, line1: `${i + 1} Main St` }));
    const sizes: number[] = [];
    const f = vi.fn(async (_url: string, init?: RequestInit) => {
      const sent = JSON.parse(String(init!.body)) as unknown[];
      sizes.push(sent.length);
      return json({ batch: sent.map(() => ({ features: [feature()] })) });
    });
    const r = await geocodeMany(qs, { token: "sk.test", fetch: f });
    expect(sizes).toEqual([1000, 1000, 300]);
    expect(r.every((x) => x.ok)).toBe(true);
  });
});
