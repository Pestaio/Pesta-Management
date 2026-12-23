import "server-only";
import { centerOf, inPoly, lookOf, meters, outlineAt, partsOf, shapeOf, type LngLat, type MapOutline, type Poly, type RealShape, type Ring } from "./find-building";
import { houseNumber, numberMatches } from "./house-number";
import type { RealPosition } from "./positions";

// A building's real outline, height and parts from OpenStreetMap's own database, through its free Overpass service
// (no key). Better than the map tiles: OpenStreetMap keeps each address with its street name, so a building is found by
// its house number AND its street, and the outline comes whole, with its courtyards, parts and floor counts.
//
// Nothing is guessed: only a building that carries the address, or holds the address point inside it, is taken.
// Data © OpenStreetMap contributors, ODbL (the real map shows the attribution).

const DEFAULT_URL = "https://overpass-api.de/api/interpreter";
/** Other public copies of the same service, asked when the main one is busy. */
const SPARE_URLS = ["https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
/** How long a busy service is left alone. */
const REST_MS = 60_000;
/** How many times a building waits for a busy service before it is left for the next load. */
const ROUNDS = 3;
/** How far around the address position its building is looked for, in meters. */
const AROUND = 250;
/** Overpass asks each user to keep to a few requests at a time. */
const AT_ONCE = 2;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

interface OsmPoint {
  lat: number;
  lon: number;
}
interface OsmMember {
  type: string;
  role?: string;
  geometry?: OsmPoint[];
}
export interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: OsmPoint[];
  members?: OsmMember[];
}

/** Where Overpass is: OVERPASS_URL when Pesta runs its own, else the public one. Only https. */
export function overpassUrl(env: NodeJS.ProcessEnv = process.env): string {
  return overpassUrls(env)[0]!;
}

/** Every Overpass service to ask, in order: Pesta's own alone when set, else the public one and its spare copies. */
export function overpassUrls(env: NodeJS.ProcessEnv = process.env): string[] {
  const own = (env.OVERPASS_URL ?? "").trim();
  return /^https:\/\/[^\s]+$/.test(own) ? [own] : [DEFAULT_URL, ...SPARE_URLS];
}

export function overpassQuery(at: { lat: number; lng: number }): string {
  const p = `${at.lat.toFixed(6)},${at.lng.toFixed(6)}`;
  return `[out:json][timeout:25];(nwr["addr:housenumber"](around:${AROUND},${p});way["building"](around:${AROUND},${p});way["building:part"](around:${AROUND},${p});relation["building"](around:${AROUND},${p}););out tags geom;`;
}

const WORDS: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", boulevard: "blvd", drive: "dr", road: "rd", place: "pl", court: "ct", lane: "ln",
  terrace: "ter", parkway: "pkwy", highway: "hwy", circle: "cir", square: "sq", trail: "trl", way: "way", wy: "way", alley: "aly",
  north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw",
  first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th", sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th",
};
const KINDS = new Set(["st", "ave", "blvd", "dr", "rd", "pl", "ct", "ln", "ter", "pkwy", "hwy", "cir", "sq", "trl", "way", "aly"]);
const SIDES = new Set(["n", "s", "e", "w", "ne", "nw", "se", "sw"]);

/** A street name folded so "W. Maple Avenue" and "West Maple Ave" are the same: its own words, without kind and side. */
export function streetKey(name: string): string {
  // Numbered streets lose a leading zero: Overture writes "02ND ST" for 2nd Street.
  const words = name.toLowerCase().replace(/[.,#']/g, " ").split(/\s+/).filter(Boolean).map((w) => w.replace(/^0+(?=\d)/, "")).map((w) => WORDS[w] ?? w);
  const core = words.filter((w, i) => !(KINDS.has(w) && i > 0) && !SIDES.has(w));
  return (core.length ? core : words).join(" ");
}

/** The street of an address's first line: "1500 Maple Way Apt 3" is "Maple Way". */
export function streetOf(address: string): string | null {
  const line = address.split(",")[0]!.replace(/\s+(apt|unit|ste|suite|#)\s*\S+$/i, "");
  const m = /^\s*\d+[a-z]?(?:\s*-\s*\d+[a-z]?)?\s+(.+)$/i.exec(line);
  return m ? m[1]!.trim() : null;
}

/** A closed ring of an OpenStreetMap way. null: open or too short. */
const ring = (pts: OsmPoint[] | undefined): Ring | null => {
  if (!pts || pts.length < 4) return null;
  const r = pts.map((p) => [p.lon, p.lat] as LngLat);
  const a = r[0]!, b = r.at(-1)!;
  return a[0] === b[0] && a[1] === b[1] ? r : null;
};

/** The outline of a building way or multipolygon: its biggest outer ring, with the inner rings inside it as courtyards. */
function polyOf(e: OsmElement): Poly | null {
  if (e.type === "way") {
    const r = ring(e.geometry);
    return r ? [r] : null;
  }
  if (e.type !== "relation" || !e.members) return null;
  const outers = e.members.filter((m) => m.type === "way" && m.role !== "inner").map((m) => ring(m.geometry)).filter((r): r is Ring => !!r);
  const inners = e.members.filter((m) => m.type === "way" && m.role === "inner").map((m) => ring(m.geometry)).filter((r): r is Ring => !!r);
  if (!outers.length) return null;
  const area = (r: Ring) => Math.abs(r.reduce((t, p, i) => t + (r[(i + 1) % r.length]![0] - p[0]) * (r[(i + 1) % r.length]![1] + p[1]), 0));
  const big = outers.sort((x, y) => area(y) - area(x))[0]!;
  return [big, ...inners.filter((h) => inPoly(centerOf([h]), [big]))];
}

/** A length in meters from an OpenStreetMap tag: "12", "12 m", "12.5m". Feet and other units are not read. */
function metersOf(v: string | undefined): number | undefined {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(m)?\s*$/i.exec(v ?? "");
  return m ? Number(m[1]) : undefined;
}
const LEVEL = 3.66;

/** Height and bottom of a building or part, the way the map tiles give them: 5 m means the map does not know. */
export function heightOf(tags: Record<string, string> = {}): { height: number; base: number } {
  const levels = metersOf(tags["building:levels"]);
  const minLevel = metersOf(tags["building:min_level"]);
  const height = metersOf(tags.height) ?? (levels !== undefined && levels > 0 ? levels * LEVEL : 5);
  const base = metersOf(tags.min_height) ?? (minLevel !== undefined ? minLevel * LEVEL : 0);
  return { height: Math.round(height * 100) / 100, base: Math.round(base * 100) / 100 };
}

const isBuilding = (e: OsmElement) => !!e.tags?.building && e.tags.building !== "no";

/**
 * The building at this address in an Overpass answer: the building that carries the house number and street, or the
 * building around the point that carries them. The nearest such one to the address position wins. null: none.
 */
export function matchOsm(elements: OsmElement[], address: string, at: { lat: number; lng: number }): RealShape | null {
  const number = houseNumber(address);
  const street = streetOf(address);
  if (!number || !street) return null;
  const want = streetKey(street);
  const here: LngLat = [at.lng, at.lat];
  const buildings = elements.filter(isBuilding).map((e) => ({ e, poly: polyOf(e) })).filter((b): b is { e: OsmElement; poly: Poly } => !!b.poly);
  let best: { poly: Poly; tags: Record<string, string>; far: number } | null = null;
  for (const e of elements) {
    const t = e.tags ?? {};
    if (!t["addr:housenumber"] || !t["addr:street"]) continue;
    if (!numberMatches(t["addr:housenumber"], number) || streetKey(t["addr:street"]) !== want) continue;
    let hit: { poly: Poly; tags: Record<string, string> } | null = null;
    if (isBuilding(e)) {
      const poly = polyOf(e);
      if (poly) hit = { poly, tags: t };
    } else {
      // An address point (or a lot) inside a building: that building. The smallest one, when buildings nest.
      const p: LngLat | null = e.type === "node" && e.lat !== undefined && e.lon !== undefined ? [e.lon, e.lat] : (() => { const poly = polyOf(e); return poly ? centerOf(poly) : null; })();
      if (!p) continue;
      const around = buildings.filter((b) => inPoly(p, b.poly));
      const small = around.sort((x, y) => meters(...span(x.poly)) - meters(...span(y.poly)))[0];
      if (small) hit = { poly: small.poly, tags: small.e.tags ?? {} };
    }
    if (!hit) continue;
    const far = meters(centerOf(hit.poly), here);
    if (far > AROUND + 50) continue;
    if (!best || far < best.far) best = { ...hit, far };
  }
  if (!best) return null;
  return shapeFrom(best, elements);
}

/** The building's whole shape: its outline, courtyards, height and the parts inside it, every corner kept. */
function shapeFrom(best: { poly: Poly; tags: Record<string, string> }, elements: OsmElement[]): RealShape | null {
  const { height } = heightOf(best.tags);
  const outlines: MapOutline[] = elements
    .filter((e) => e.tags?.["building:part"] && e.tags["building:part"] !== "no")
    .map((e) => ({ e, poly: polyOf(e) }))
    .filter((p): p is { e: OsmElement; poly: Poly } => !!p.poly)
    .map(({ e, poly }) => ({ polys: [poly], ...heightOf(e.tags) }));
  const shape = shapeOf(best.poly, height, partsOf(best.poly, outlines));
  return shape.ring.length >= 3 ? { ...shape, ...lookOf(best.tags), osm: true } : null;
}

/**
 * The building standing on this spot (a spot a person tapped, or an address point), from OpenStreetMap's own data: the
 * smallest building whose outline holds the spot, else, given a reach, the one whose wall is that close. null when none
 * is, or two are equally close. Nothing farther is guessed.
 */
export function matchOsmAt(elements: OsmElement[], spot: { lat: number; lng: number }, reach = 0): RealShape | null {
  const buildings = elements.filter(isBuilding).map((e) => ({ e, poly: polyOf(e) })).filter((b): b is { e: OsmElement; poly: Poly } => !!b.poly);
  const i = outlineAt([spot.lng, spot.lat], buildings.map((b) => b.poly), reach);
  const best = i === null ? null : buildings[i]!;
  return best ? shapeFrom({ poly: best.poly, tags: best.e.tags ?? {} }, elements) : null;
}

function span(poly: Poly): [LngLat, LngLat] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of poly[0]!) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return [[w, s], [e, n]];
}

const shared = globalThis as typeof globalThis & { __pestaWorldOverpass?: { busy: number; queue: (() => void)[]; restUntil: Record<string, number> } };
const state = () => (shared.__pestaWorldOverpass ??= { busy: 0, queue: [], restUntil: {} });

/** A few requests at a time, so World never asks more than its share. */
async function turn<T>(work: () => Promise<T>): Promise<T> {
  const s = state();
  while (s.busy >= AT_ONCE) await new Promise<void>((r) => s.queue.push(r));
  s.busy++;
  try {
    return await work();
  } finally {
    s.busy--;
    s.queue.shift()?.();
  }
}

type Asked = { elements: OsmElement[] } | "busy" | "failed";

async function ask(url: string, at: { lat: number; lng: number }, get: Fetch): Promise<Asked> {
  try {
    const res = await get(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "PestaWorld/1.0 (building shapes for a property map)" },
      body: new URLSearchParams({ data: overpassQuery(at) }).toString(),
      signal: AbortSignal.timeout(40_000),
    });
    if (res.status === 429 || res.status === 503 || res.status === 504) return "busy";
    if (!res.ok) return "failed";
    const json = (await res.json()) as { elements?: OsmElement[]; remark?: string };
    if (!Array.isArray(json.elements)) return "failed";
    // A query cut short by the service answers with a remark: the list may be partial, so it is not used.
    if (json.remark && /error|timed out|runtime/i.test(json.remark)) return "busy";
    return { elements: json.elements };
  } catch {
    return "failed";
  }
}

/** Everything OpenStreetMap has around a spot. "failed": no Overpass service could answer just now. */
async function osmElements(at: { lat: number; lng: number }, opts: { fetch?: Fetch; env?: NodeJS.ProcessEnv; restMs?: number }): Promise<OsmElement[] | "failed"> {
  const s = state();
  const get = opts.fetch ?? fetch;
  const urls = overpassUrls(opts.env);
  const rest = opts.restMs ?? REST_MS;
  for (let round = 0; round < ROUNDS; ) {
    const ready = urls.filter((u) => (s.restUntil[u] ?? 0) <= Date.now());
    if (ready.length === 0) {
      // Every service is resting: wait for the first to be ready. Waiting is not one of the building's tries.
      const soonest = Math.min(...urls.map((u) => s.restUntil[u] ?? 0));
      await new Promise((r) => setTimeout(r, Math.max(0, soonest - Date.now()) + 50));
      continue;
    }
    round++;
    for (const url of ready) {
      const got = await turn(() => ask(url, at, get));
      if (got === "busy" || got === "failed") {
        s.restUntil[url] = Date.now() + (got === "busy" ? rest : rest / 4);
        continue;
      }
      return got.elements;
    }
  }
  return "failed";
}

/**
 * The building at this address from OpenStreetMap. null: OpenStreetMap has no building with this address.
 * "failed": no Overpass service could answer just now (busy or away), so it is asked again later.
 * A busy service is left alone for a minute and the next one is asked; when all are resting, the building waits.
 */
export async function osmShape(address: string, at: RealPosition, opts: { fetch?: Fetch; env?: NodeJS.ProcessEnv; restMs?: number } = {}): Promise<RealShape | null | "failed"> {
  const got = await osmElements(at, opts);
  return got === "failed" ? "failed" : matchOsm(got, address, at);
}

/** The building on a spot a person tapped, every corner kept. null: OpenStreetMap has no building there. */
export async function osmShapeAt(spot: { lat: number; lng: number }, opts: { fetch?: Fetch; env?: NodeJS.ProcessEnv; restMs?: number; reach?: number } = {}): Promise<RealShape | null | "failed"> {
  const got = await osmElements(spot, opts);
  return got === "failed" ? "failed" : matchOsmAt(got, spot, opts.reach ?? 0);
}
