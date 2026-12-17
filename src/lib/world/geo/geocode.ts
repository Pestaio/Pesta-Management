import "server-only";

// Exact positions for buildings, from their address, through Mapbox Geocoding (v6). Server only: the token is a
// secret and never reaches the browser. Results are stored with the building, so every request asks for permanent
// results ("permanent=true"), which Mapbox requires for anything that is kept.
//
//   MAPBOX_GEOCODING_TOKEN   A secret token (starts with "sk.") with geocoding access, kept on the server.
//
// Only a confident match on the address itself is accepted. A street, a ZIP code or a city is not a position for a
// building: the answer is then "not found", and the map keeps the dot at the ZIP code's center and says so.

export interface AddressQuery {
  /** "4120 Mission Blvd", the street line only. */
  line1: string;
  city: string | null;
  state: string | null;
  zip: string | null;
}

export interface Position {
  lat: number;
  lng: number;
  /** How Mapbox placed it: on the roof or parcel, or between house numbers on the street. */
  accuracy: "rooftop" | "parcel" | "point" | "interpolated";
}

export type GeocodeResult = { ok: true; position: Position } | { ok: false; reason: "not-found" | "not-set-up" | "failed" };

const API = "https://api.mapbox.com/search/geocode/v6";
const GOOD_CONFIDENCE = new Set(["exact", "high"]);
const GOOD_ACCURACY = new Set(["rooftop", "parcel", "point", "interpolated"]);
/** Mapbox takes up to 1,000 queries in one batch request. */
export const BATCH_MAX = 1000;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

interface V6Feature {
  properties?: {
    feature_type?: string;
    coordinates?: { latitude?: number; longitude?: number; accuracy?: string };
    match_code?: { confidence?: string };
  };
}

export function geocodingToken(env: Record<string, string | undefined> = process.env): string | null {
  const t = env.MAPBOX_GEOCODING_TOKEN?.trim();
  return t ? t : null;
}

/** The structured query Mapbox reads, always limited to the United States and to street addresses. */
export function queryParams(q: AddressQuery): Record<string, string> {
  const p: Record<string, string> = { address_line1: q.line1.trim(), country: "us", types: "address", limit: "1" };
  if (q.city?.trim()) p.place = q.city.trim();
  if (q.state?.trim()) p.region = q.state.trim();
  if (q.zip?.trim()) p.postcode = q.zip.trim();
  return p;
}

/** One Mapbox answer to a position we can store, or null when it is not a confident match on the address. */
export function readFeature(f: V6Feature | undefined): Position | null {
  const p = f?.properties;
  if (!p || p.feature_type !== "address") return null;
  if (!GOOD_CONFIDENCE.has(p.match_code?.confidence ?? "")) return null;
  const c = p.coordinates;
  const lat = c?.latitude;
  const lng = c?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!GOOD_ACCURACY.has(c?.accuracy ?? "")) return null;
  return { lat: round6(lat), lng: round6(lng), accuracy: c!.accuracy as Position["accuracy"] };
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

function usable(q: AddressQuery) {
  return q.line1.trim().length > 0 && Boolean(q.zip?.trim() || (q.city?.trim() && q.state?.trim()));
}

export async function geocodeAddress(q: AddressQuery, opts: { token?: string | null; fetch?: Fetch } = {}): Promise<GeocodeResult> {
  const token = opts.token === undefined ? geocodingToken() : opts.token;
  if (!token) return { ok: false, reason: "not-set-up" };
  if (!usable(q)) return { ok: false, reason: "not-found" };
  const url = new URL(`${API}/forward`);
  for (const [k, v] of Object.entries(queryParams(q))) url.searchParams.set(k, v);
  url.searchParams.set("permanent", "true");
  url.searchParams.set("access_token", token);
  try {
    const res = await (opts.fetch ?? fetch)(url.toString(), { cache: "no-store" });
    if (!res.ok) return { ok: false, reason: "failed" };
    const body = (await res.json()) as { features?: V6Feature[] };
    const pos = readFeature(body.features?.[0]);
    return pos ? { ok: true, position: pos } : { ok: false, reason: "not-found" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Many addresses in as few requests as possible (1,000 a request). The answer lines up with the input: one result
 * per address, in the same order.
 */
export async function geocodeMany(qs: AddressQuery[], opts: { token?: string | null; fetch?: Fetch } = {}): Promise<GeocodeResult[]> {
  const token = opts.token === undefined ? geocodingToken() : opts.token;
  if (!token) return qs.map(() => ({ ok: false, reason: "not-set-up" }));
  const out: GeocodeResult[] = qs.map(() => ({ ok: false, reason: "not-found" }));
  const todo = qs.map((q, i) => ({ q, i })).filter(({ q }) => usable(q));
  for (let at = 0; at < todo.length; at += BATCH_MAX) {
    const chunk = todo.slice(at, at + BATCH_MAX);
    const url = new URL(`${API}/batch`);
    url.searchParams.set("permanent", "true");
    url.searchParams.set("access_token", token);
    try {
      const res = await (opts.fetch ?? fetch)(url.toString(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(chunk.map(({ q }) => queryParams(q))),
        cache: "no-store",
      });
      if (!res.ok) {
        for (const { i } of chunk) out[i] = { ok: false, reason: "failed" };
        continue;
      }
      const body = (await res.json()) as { batch?: { features?: V6Feature[] }[] };
      chunk.forEach(({ i }, j) => {
        const pos = readFeature(body.batch?.[j]?.features?.[0]);
        out[i] = pos ? { ok: true, position: pos } : { ok: false, reason: "not-found" };
      });
    } catch {
      for (const { i } of chunk) out[i] = { ok: false, reason: "failed" };
    }
  }
  return out;
}
