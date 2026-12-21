import "server-only";
import type { AddressQuery, GeocodeResult } from "./geocode";

// Positions from the US Census Bureau's geocoder: free, no key, no account, and its answers are public data that may
// be kept. Used when Pesta has no Mapbox geocoding token. It places an address on its side of the street, between the
// house numbers of that block, so the real map then looks for the building itself by its house number
// (RealMap.tsx). Only a match on the address itself is kept, never a street, a ZIP code or a city.

const API = "https://geocoding.geo.census.gov/geocoder/locations/address";

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

interface CensusMatch {
  coordinates?: { x?: number; y?: number };
  matchedAddress?: string;
}

export function censusUrl(q: AddressQuery): string | null {
  const street = q.line1.trim();
  const zip = q.zip?.trim() ?? "";
  const city = q.city?.trim() ?? "";
  const state = q.state?.trim() ?? "";
  if (!street || !(zip || (city && state))) return null;
  const u = new URL(API);
  u.searchParams.set("street", street);
  if (city) u.searchParams.set("city", city);
  if (state) u.searchParams.set("state", state);
  if (zip) u.searchParams.set("zip", zip);
  u.searchParams.set("benchmark", "Public_AR_Current");
  u.searchParams.set("format", "json");
  return u.toString();
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** One Census answer to a position, or null when it is not a match on the address. */
export function readCensus(body: unknown): { lat: number; lng: number; matched: string } | null {
  const matches = (body as { result?: { addressMatches?: CensusMatch[] } })?.result?.addressMatches;
  if (!Array.isArray(matches) || matches.length === 0) return null;
  const m = matches[0];
  const lng = m.coordinates?.x;
  const lat = m.coordinates?.y;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: round6(lat), lng: round6(lng), matched: String(m.matchedAddress ?? "").slice(0, 200) };
}

/**
 * Whether Census's match is in the same place as our address. Census answers the best street of that name it knows, even
 * in another state (a "Springfield" with no state can land in another state), so a match in another state or ZIP area is no match.
 */
export function sameArea(matched: string, q: AddressQuery): boolean {
  const m = /,\s*([A-Z]{2}),\s*(\d{5})\s*$/.exec(matched.trim().toUpperCase());
  if (!m) return true;
  const state = q.state?.trim().toUpperCase() ?? "";
  if (/^[A-Z]{2}$/.test(state) && state !== m[1]) return false;
  const zip = /^\d{5}/.exec(q.zip?.trim() ?? "")?.[0];
  if (zip && zip.slice(0, 3) !== m[2]!.slice(0, 3)) return false;
  return true;
}

export async function censusGeocode(q: AddressQuery, opts: { fetch?: Fetch; timeoutMs?: number } = {}): Promise<GeocodeResult & { matched?: string }> {
  const url = censusUrl(q);
  if (!url) return { ok: false, reason: "not-found" };
  try {
    const res = await (opts.fetch ?? fetch)(url, { cache: "no-store", signal: AbortSignal.timeout(opts.timeoutMs ?? 8000) });
    if (!res.ok) return { ok: false, reason: "failed" };
    const read = readCensus(await res.json());
    const hit = read && sameArea(read.matched, q) ? read : null;
    return hit ? { ok: true, position: { lat: hit.lat, lng: hit.lng, accuracy: "interpolated" }, matched: hit.matched } : { ok: false, reason: "not-found" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
