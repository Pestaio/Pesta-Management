import "server-only";
import type { Pool } from "pg";
import { worldPool } from "../db";
import type { WorldBuilding } from "../model";
import { censusGeocode } from "./census";
import { AT_THE_DOOR, centerOf, MAX_FLOORS, meters, ROOF_FORMS, roofFormOf, shapeOf, withFloors, withRoof, type Poly, type RoofForm } from "./find-building";
import { realShape, tilesShapeAt, type RealShape } from "./footprint";
import { osmShape, osmShapeAt, streetKey, streetOf } from "./overpass";
import { photoRoof } from "./roof-photo";
import { overtureBuildingAt, overturePoint } from "./overture";
import { geocodeAddress, geocodingToken, type AddressQuery, type GeocodeResult } from "./geocode";

// Where each real client building is, for the real map: from its address, looked up once and kept in World's
// database, so a building is never looked up twice. Mapbox when Pesta has a geocoding token, else the US Census
// Bureau's free geocoder (census.ts).
//
// Never for the demo company: its addresses are made up, and a made up address on a real street would point at
// somebody's real home.
//
// What is kept: the address as the lookup was asked, and where it is. Building addresses only, never a person.

export interface RealPosition {
  lat: number;
  lng: number;
  /** "street": on the street in front of the house number (Census), so the map looks for the building by its number.
   *  "roof":  on the building itself (Mapbox rooftop or parcel). */
  on: "street" | "roof";
}

export type PositionAnswer = { at: RealPosition } | { at: null; why: "not-found" | "later" | "no-address" };

const TABLE = `
CREATE TABLE IF NOT EXISTS world_addresses (
  key text PRIMARY KEY,
  lat double precision,
  lng double precision,
  on_what text,
  by_whom text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE world_addresses ADD COLUMN IF NOT EXISTS shape jsonb;
ALTER TABLE world_addresses ADD COLUMN IF NOT EXISTS shaped_at timestamptz;
ALTER TABLE world_addresses ADD COLUMN IF NOT EXISTS shape_by text;
`;

/** A miss is looked up again after this long, in case the address was new or misspelled and fixed since. */
const RETRY_MISS_MS = 30 * 86_400_000;
/** New lookups in one page load: enough for a whole small company at once, the rest on the next load. */
const NEW_PER_LOAD = 60;
const AT_ONCE = 6;
const WAIT_MS = 7000;
/** An address just asked for, or whose map service did not answer, is left alone this long: the pages show at once in
 *  the meantime instead of waiting for it again on every visit, and the next addresses get their turn. */
const REST_MS = 5 * 60_000;

type Row = { key: string; lat: number | null; lng: number | null; on_what: string | null; checked_at: Date; shape?: RealShape | null; shaped_at?: Date | null; shape_by?: string | null };

/** The street line, city, state and ZIP code, folded so the same address always gives the same key. */
export function addressKey(q: AddressQuery): string {
  const f = (s: string | null) => (s ?? "").toLowerCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim();
  return [f(q.line1), f(q.city), f(q.state), f(q.zip?.slice(0, 5) ?? null)].join("|");
}

/**
 * An address's first line, cleaned for a lookup: apartment numbers and notes such as "(New)" or "- Garage" dropped.
 * "1500 Maple Way (New)" and "1500 Maple Way- Garage" are both "1500 Maple Way".
 */
export function cleanLine(address: string): string {
  let line = address.split(",")[0]!.replace(/\s*\([^)]*\)/g, " ").replace(/\s+(apt|unit|ste|suite|#)\s*\S+$/i, "").replace(/\s+/g, " ").trim();
  const m = /^(\d+[a-z]?(?:\s*-\s*\d+[a-z]?)*\s+)(.+)$/i.exec(line);
  if (m) line = m[1]! + m[2]!.split(/\s+-\s*|\s*-\s+/)[0]!.trim();
  return line.replace(/\s+(apt|unit|ste|suite|#)\s*\S+$/i, "").trim();
}

/**
 * A building's address as a lookup. When the address has no house number but the building's name is a full street
 * address on the same street ("112-114 Maple Way" for "Maple Way"), the name gives the number.
 */
export function queryOf(b: Pick<WorldBuilding, "address" | "place"> & { name?: string | null }): AddressQuery | null {
  let line1 = cleanLine(b.address);
  if (!/^\d/.test(line1) && b.name) {
    const named = cleanLine(b.name);
    const street = streetOf(named);
    if (/^\d/.test(named) && street && streetKey(street) === streetKey(line1)) line1 = named;
  }
  if (!/^\d/.test(line1)) return null;
  const q = { line1, city: b.place.city, state: b.place.state, zip: b.place.zip };
  return q.zip || (q.city && q.state) ? q : null;
}

const shared = globalThis as typeof globalThis & { __pestaWorldAddr?: { pool: Pool | null; ready: Promise<void> | null; mem: Map<string, Row>; rest: Map<string, number> } };

function store(env: NodeJS.ProcessEnv) {
  const pool = worldPool(env);
  if (!shared.__pestaWorldAddr || shared.__pestaWorldAddr.pool !== pool) shared.__pestaWorldAddr = { pool, ready: null, mem: new Map(), rest: new Map() };
  return shared.__pestaWorldAddr;
}

/** The ones not asked for lately, now marked as asked. what: which lookup (one address has several). */
function rested(s: ReturnType<typeof store>, what: string, keys: string[], restMs = REST_MS): string[] {
  const now = Date.now();
  const go = keys.filter((k) => now - (s.rest.get(`${what} ${k}`) ?? -Infinity) >= restMs);
  for (const k of go) s.rest.set(`${what} ${k}`, now);
  return go;
}

async function table(s: ReturnType<typeof store>) {
  if (!s.pool) return;
  s.ready ??= s.pool.query(TABLE).then(
    () => undefined,
    (e) => {
      s.ready = null;
      throw e;
    },
  );
  return s.ready;
}

async function readRows(s: ReturnType<typeof store>, keys: string[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  for (const k of keys) {
    const m = s.mem.get(k);
    if (m) out.set(k, m);
  }
  if (!s.pool) return out;
  try {
    await table(s);
    const r = await s.pool.query<Row>("SELECT key, lat, lng, on_what, checked_at, shape, shaped_at, shape_by FROM world_addresses WHERE key = ANY($1)", [keys]);
    for (const row of r.rows) out.set(row.key, { ...s.mem.get(row.key), ...row, ...(row.shaped_at == null && s.mem.get(row.key)?.shaped_at ? { shape: s.mem.get(row.key)!.shape, shaped_at: s.mem.get(row.key)!.shaped_at } : {}) });
  } catch {
    // The database is busy or away: what is in memory is used, and nothing is lost but a lookup.
  }
  return out;
}

async function keep(s: ReturnType<typeof store>, row: Row & { by: string }) {
  s.mem.set(row.key, row);
  if (!s.pool) return;
  try {
    await table(s);
    await s.pool.query(
      `INSERT INTO world_addresses (key, lat, lng, on_what, by_whom, checked_at) VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (key) DO UPDATE SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, on_what = EXCLUDED.on_what, by_whom = EXCLUDED.by_whom, checked_at = now()`,
      [row.key, row.lat, row.lng, row.on_what, row.by],
    );
  } catch {
    // Kept in memory for now; it is written on a later lookup.
  }
}

type Lookup = (q: AddressQuery) => Promise<{ result: GeocodeResult; by: string }>;

function defaultLookup(env: NodeJS.ProcessEnv): Lookup {
  const token = geocodingToken(env);
  if (token) return async (q) => ({ result: await geocodeAddress(q, { token }), by: "mapbox" });
  return async (q) => ({ result: await censusGeocode(q), by: "census" });
}

function answer(row: Row | undefined): PositionAnswer | null {
  if (!row) return null;
  if (row.lat == null || row.lng == null) return Date.now() - row.checked_at.getTime() < RETRY_MISS_MS ? { at: null, why: "not-found" } : null;
  return { at: { lat: row.lat, lng: row.lng, on: row.on_what === "roof" ? "roof" : "street" } };
}

/**
 * Positions for the buildings, by building id. Known ones come from the database at once. New ones are looked up
 * now, a few at a time and for a few seconds at most; what is not ready by then says "later" and is found on the
 * next load. orgId keeps the demo company out.
 */
export async function realPositions(
  orgId: string,
  buildings: (Pick<WorldBuilding, "id" | "address" | "place"> & { name?: string | null })[],
  opts: { env?: NodeJS.ProcessEnv; lookup?: Lookup; waitMs?: number; restMs?: number } = {},
): Promise<Record<string, PositionAnswer>> {
  const out: Record<string, PositionAnswer> = {};
  if (orgId === "demo-org" || !orgId.startsWith("console-")) {
    for (const b of buildings) out[b.id] = { at: null, why: "no-address" };
    return out;
  }
  const env = opts.env ?? process.env;
  const s = store(env);
  const asks = new Map<string, { q: AddressQuery; ids: string[] }>();
  for (const b of buildings) {
    // The data's own exact position wins: nothing to look up.
    if (b.place.lat != null && b.place.lng != null && Number.isFinite(b.place.lat) && Number.isFinite(b.place.lng)) {
      out[b.id] = { at: { lat: b.place.lat, lng: b.place.lng, on: "roof" } };
      continue;
    }
    const q = queryOf(b);
    if (!q) {
      out[b.id] = { at: null, why: "no-address" };
      continue;
    }
    const k = addressKey(q);
    const a = asks.get(k);
    if (a) a.ids.push(b.id);
    else asks.set(k, { q, ids: [b.id] });
  }
  const rows = await readRows(s, [...asks.keys()]);
  const todo: string[] = [];
  for (const [k, a] of asks) {
    const known = answer(rows.get(k));
    if (known) for (const id of a.ids) out[id] = known;
    else todo.push(k);
  }

  const lookup = opts.lookup ?? defaultLookup(env);
  const free = todo.filter((k) => Date.now() - (s.rest.get(`where ${k}`) ?? -Infinity) >= (opts.restMs ?? REST_MS));
  const now = rested(s, "where", free.slice(0, NEW_PER_LOAD), opts.restMs);
  let next = 0;
  const work = async () => {
    while (next < now.length) {
      const k = now[next++]!;
      const a = asks.get(k)!;
      const { result, by } = await lookup(a.q);
      if (result.ok) {
        const on = result.position.accuracy === "rooftop" || result.position.accuracy === "parcel" ? "roof" : "street";
        const row = { key: k, lat: result.position.lat, lng: result.position.lng, on_what: on, checked_at: new Date(), by };
        await keep(s, row);
        for (const id of a.ids) out[id] = answer(row)!;
      } else if (result.reason === "not-found") {
        const row = { key: k, lat: null, lng: null, on_what: null, checked_at: new Date(), by };
        await keep(s, row);
        for (const id of a.ids) out[id] = { at: null, why: "not-found" };
      }
      // "failed" or "not-set-up": nothing kept, asked again next time.
    }
  };
  const all = Promise.all(Array.from({ length: Math.min(AT_ONCE, now.length) }, work));
  await Promise.race([all, new Promise((r) => setTimeout(r, opts.waitMs ?? WAIT_MS))]);
  for (const b of buildings) out[b.id] ??= { at: null, why: "later" };
  return out;
}

/** The outline is read again after this long: OpenStreetMap grows, and a missing outline may be drawn by then. */
const RESHAPE_MS = 90 * 86_400_000;
/** When World last learned a new way to find a building (OpenStreetMap's own data, then Overture's address points,
 * directions after the house number, numbered streets written with a leading zero, then Overture's building outlines):
 * a building not found before then is looked for again. */
// After the deploy that learned it went live: the version before it kept looking buildings up until then.
const OSM_SINCE = Date.parse("2026-12-23T16:00:00Z");

/**
 * A building's shape, by the address only, never by the nearest building:
 * 1. OpenStreetMap's own data: a building tagged with the same house number and street.
 * 2. Overture's open address points (from county and state records): the address's own point, same number and street,
 *    then the building standing on it (holding it, or its wall at most a few meters away: the front door), from
 *    OpenStreetMap's own data, else from Overture's open building outlines (OpenStreetMap's and Microsoft's).
 * 3. The map tiles: a house number near the address.
 * "failed" only when a step that could have found it could not be read, so it is tried again on the next load.
 */
type ShapeSteps = { osm?: typeof osmShape; point?: typeof overturePoint; osmAt?: typeof osmShapeAt; buildingAt?: typeof overtureBuildingAt; tilesAt?: typeof tilesShapeAt; tiles?: typeof realShape };

/** The number without its letter: "331A Maple Way" is "331 Maple Way". null when the number has no letter. */
export function withoutLetter(address: string): string | null {
  const m = /^(\s*\d+)[a-z]\b/i.exec(address);
  return m ? m[1]! + address.slice(m[0].length) : null;
}

export async function bestShape(address: string, at: RealPosition, opts: ShapeSteps = {}): Promise<RealShape | null | "failed"> {
  const got = await shapeSteps(address, at, opts);
  // "331A Maple Way" is often filed as 331 in the records: the building at 331, on the same street.
  const bare = got === null ? withoutLetter(address) : null;
  return bare ? shapeSteps(bare, at, opts) : got;
}

async function shapeSteps(address: string, at: RealPosition, opts: ShapeSteps): Promise<RealShape | null | "failed"> {
  const osm = await (opts.osm ?? osmShape)(address, at);
  if (osm && osm !== "failed") return osm;
  const point = await (opts.point ?? overturePoint)(address, at);
  let onPoint: RealShape | null | "failed" = null;
  if (point && point !== "failed") {
    onPoint = await (opts.osmAt ?? osmShapeAt)(point, { reach: AT_THE_DOOR });
    if (onPoint && onPoint !== "failed") return onPoint;
    // Overture's outlines need no busy service: found even while OpenStreetMap's own is away.
    const outline = await (opts.buildingAt ?? overtureBuildingAt)(point, AT_THE_DOOR);
    if (outline && outline !== "failed") return outline;
    const fromTiles = await (opts.tilesAt ?? tilesShapeAt)(point, AT_THE_DOOR);
    if (fromTiles && fromTiles !== "failed") return fromTiles;
    if (fromTiles === "failed" || outline === "failed") onPoint = "failed";
  }
  const tiles = await (opts.tiles ?? realShape)(address, at);
  if (tiles && tiles !== "failed") return tiles;
  return osm === "failed" || point === "failed" || onPoint === "failed" || tiles === "failed" ? "failed" : null;
}

async function keepShape(s: ReturnType<typeof store>, key: string, shape: RealShape | null) {
  const now = new Date();
  const m = s.mem.get(key);
  if (m) s.mem.set(key, { ...m, shape, shaped_at: now });
  if (!s.pool) return;
  try {
    await table(s);
    await s.pool.query("UPDATE world_addresses SET shape = $2, shaped_at = now() WHERE key = $1", [key, shape ? JSON.stringify(shape) : null]);
  } catch {
    // Kept in memory; read from the tiles again on a later visit.
  }
}

/**
 * Each building's real outline and height, for the game board, by building id. Only for buildings the real map has a
 * position for (realPositions). Known ones come from the database; new ones are read from the map tiles for a few
 * seconds at most, the rest on the next visit. A building with no outline on the map keeps its drawn shape.
 */
export async function realShapes(
  orgId: string,
  buildings: (Pick<WorldBuilding, "id" | "address" | "place"> & { name?: string | null })[],
  opts: { env?: NodeJS.ProcessEnv; waitMs?: number; restMs?: number; read?: typeof bestShape; readAt?: typeof osmShapeAt; look?: typeof photoRoof | null } = {},
): Promise<Record<string, RealShape>> {
  const out: Record<string, RealShape> = {};
  const env = opts.env ?? process.env;
  const where = await realPositions(orgId, buildings, { env, waitMs: opts.waitMs ?? 2500, restMs: opts.restMs });
  const s = store(env);
  const asks = new Map<string, { address: string; at: RealPosition; ids: string[] }>();
  for (const b of buildings) {
    const a = where[b.id];
    const q = queryOf(b);
    if (!a?.at || !q) continue;
    const k = addressKey(q);
    const ask = asks.get(k);
    if (ask) ask.ids.push(b.id);
    else asks.set(k, { address: q.line1, at: a.at, ids: [b.id] });
  }
  if (asks.size === 0) return out;
  const rows = await readRows(s, [...asks.keys()]);
  const asked: string[] = [];
  // Tapped buildings kept from the map tiles, which drop small corners: asked once for every corner OpenStreetMap has.
  let finer: { k: string; spot: { lat: number; lng: number }; was: RealShape }[] = [];
  // Shapes whose roof color was not yet read from the satellite photo.
  let looks: { k: string; at: [number, number]; was: RealShape }[] = [];
  for (const [k, a] of asks) {
    const r = rows.get(k);
    // A building someone picked on the map stays picked: the map is never read again over it.
    // Shapes read from the map before courtyards and parts were kept are read again.
    const at = r?.shaped_at ? new Date(r.shaped_at).getTime() : 0;
    // A building not found is looked for again after 30 days, or now when OpenStreetMap was not yet asked.
    const fresh = r?.shaped_at && (r.shape ? Date.now() - at < RESHAPE_MS && r.shape.v === 2 : Date.now() - at < RETRY_MISS_MS && at >= OSM_SINCE);
    // A picked building's position is the middle of its outline; a found one keeps its middle in the shape (at).
    const middle: [number, number] | null = r?.shape?.at ?? (r?.shape_by === "picked" && r.lat != null && r.lng != null ? [r.lng, r.lat] : null);
    if (r?.shaped_at && (r.shape_by === "picked" || (fresh && (!r.shape || middle || r.shape.looked)))) {
      if (r.shape) for (const id of a.ids) out[id] = r.shape;
      const refining = r.shape_by === "picked" && r.shape && !r.shape.osm && !r.shape.osmTried && r.lat != null && r.lng != null;
      if (refining) finer.push({ k, spot: { lat: r.lat!, lng: r.lng! }, was: r.shape! });
      else if (r.shape && !r.shape.looked && middle) looks.push({ k, at: middle, was: r.shape });
    } else {
      // Read again (older shapes did not keep their middle): the shape already known stays on the board meanwhile.
      if (r?.shape) for (const id of a.ids) out[id] = r.shape;
      asked.push(k);
    }
  }
  const todo = rested(s, "shape", asked, opts.restMs);
  const fine = new Set(rested(s, "corners", finer.map((f) => f.k), opts.restMs));
  finer = finer.filter((f) => fine.has(f.k));
  const roofs = new Set(rested(s, "roof", looks.map((l) => l.k), opts.restMs));
  looks = looks.filter((l) => roofs.has(l.k));
  const read = opts.read ?? bestShape;
  const look = opts.look === undefined ? (opts.read ? null : photoRoof) : opts.look;
  // The roof's color from the satellite photo, unless the map already records it. Kept as it was when the photo could
  // not be read just now, so it is read on a later visit.
  const looked = async (shape: RealShape, at: [number, number] | undefined): Promise<RealShape> => {
    if (!look || shape.looked) return shape;
    if (shape.roofFrom === "map" || !at) return { ...shape, looked: true };
    const roof = await look(shape, at);
    if (roof === "failed") return shape;
    return roof ? { ...shape, roof, roofFrom: "photo", looked: true } : { ...shape, looked: true };
  };
  let next = 0;
  // How the run went, for the service log: counts only, never an address.
  const tally = { found: 0, none: 0, later: 0 };
  const work = async () => {
    while (next < todo.length) {
      const k = todo[next++]!;
      const a = asks.get(k)!;
      const read1 = await read(a.address, a.at);
      if (read1 === "failed") {
        tally.later++;
        continue;
      }
      // A shape read before is never lost to a later miss: it stays, only without a photo color.
      const old = rows.get(k)?.shape;
      const got = read1 ? await looked(read1, read1.at) : old ? { ...old, looked: true as const } : null;
      await keepShape(s, k, got);
      if (got) for (const id of a.ids) out[id] = got;
      tally[got ? "found" : "none"]++;
    }
  };
  const readAt = opts.readAt ?? osmShapeAt;
  const refine = async () => {
    for (const f of finer) {
      const got = await readAt(f.spot);
      // OpenStreetMap busy: its corners are asked for on a later visit, the roof's color is read now all the same.
      if (got === "failed") {
        if (!f.was.looked) looks.push({ k: f.k, at: f.was.at ?? [f.spot.lng, f.spot.lat], was: f.was });
        continue;
      }
      // The office's floor count stays: it was a person's choice.
      // The office's roof form stays too.
      const kept = got && f.was.floors ? withFloors(got, f.was.floors) : got;
      const mine = kept && f.was.roofBy ? withRoof(kept, roofFormOf(f.was)) : kept;
      const shape: RealShape = await looked(mine ?? { ...f.was, osmTried: true }, got ? got.at : [f.spot.lng, f.spot.lat]);
      await keepShape(s, f.k, shape);
      for (const id of asks.get(f.k)!.ids) out[id] = shape;
    }
    for (const l of looks) {
      const shape = await looked(l.was, l.at);
      if (shape === l.was) continue;
      await keepShape(s, l.k, shape);
      for (const id of asks.get(l.k)!.ids) out[id] = shape;
    }
  };
  const all = Promise.all([...Array.from({ length: Math.min(AT_ONCE, todo.length) }, work), refine()]);
  if (todo.length > 0 && !opts.read)
    void all.then(() => console.info(`[real shapes] looked up ${todo.length}: ${tally.found} found, ${tally.none} with no outline, ${tally.later} to try again later`));
  await Promise.race([all, new Promise((r) => setTimeout(r, opts.waitMs ?? 2500))]);
  return { ...out };
}

/**
 * The office tapped its building on the real map: keep that outline and height, and put the building's position on it.
 * The outline must stand near the address (within 250 meters), so a slip of the finger across town is refused.
 */
export interface PickedPart {
  poly: Poly;
  height: number;
  base: number;
}

const isPoly = (p: unknown): p is Poly =>
  Array.isArray(p) &&
  p.length >= 1 &&
  p.length <= 50 &&
  p.every(
    (r) =>
      Array.isArray(r) &&
      r.length >= 4 &&
      r.length <= 1500 &&
      r.every((q) => Array.isArray(q) && q.length === 2 && Number.isFinite(q[0]) && Number.isFinite(q[1]) && Math.abs(q[0]) <= 180 && Math.abs(q[1]) <= 90),
  );
const isHeight = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 600;

export async function keepPicked(
  b: Pick<WorldBuilding, "address" | "place"> & { name?: string | null },
  outline: Poly,
  height: number,
  parts: PickedPart[],
  opts: { env?: NodeJS.ProcessEnv; near?: RealPosition | null } = {},
): Promise<{ ok: true; shape: RealShape } | { ok: false; problem: string }> {
  const q = queryOf(b);
  if (!q) return { ok: false, problem: "This building has no street address to keep it under." };
  if (!isPoly(outline)) return { ok: false, problem: "That is not a building outline. Tap a building on the map." };
  if (!isHeight(height)) return { ok: false, problem: "That building's height is not one World can keep." };
  if (!Array.isArray(parts) || parts.length > 40 || !parts.every((p) => p && isPoly(p.poly) && isHeight(p.height) && isHeight(p.base))) return { ok: false, problem: "That building's parts are not ones World can keep." };
  const middle = centerOf(outline);
  if (opts.near && meters(middle, [opts.near.lng, opts.near.lat]) > 250) return { ok: false, problem: "That building is too far from this address. Tap the building at the address." };
  const shape: RealShape = shapeOf(outline, height, parts);
  const env = opts.env ?? process.env;
  const s = store(env);
  const key = addressKey(q);
  const row: Row = { key, lat: Math.round(middle[1] * 1e6) / 1e6, lng: Math.round(middle[0] * 1e6) / 1e6, on_what: "roof", checked_at: new Date(), shape, shaped_at: new Date(), shape_by: "picked" };
  s.mem.set(key, row);
  if (!s.pool) return { ok: true, shape };
  try {
    await table(s);
    await s.pool.query(
      `INSERT INTO world_addresses (key, lat, lng, on_what, by_whom, checked_at, shape, shaped_at, shape_by) VALUES ($1, $2, $3, 'roof', 'picked', now(), $4, now(), 'picked')
       ON CONFLICT (key) DO UPDATE SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, on_what = 'roof', by_whom = 'picked', checked_at = now(), shape = EXCLUDED.shape, shaped_at = now(), shape_by = 'picked'`,
      [key, row.lat, row.lng, JSON.stringify(shape)],
    );
    return { ok: true, shape };
  } catch {
    return { ok: false, problem: "World could not keep that just now. Try again in a minute." };
  }
}

/**
 * The office says how many floors its building has: kept with the building's shape, as a person's choice, so the map
 * never reads over it. The building needs its shape first, from the map or a tap.
 */
export async function keepFloors(
  b: Pick<WorldBuilding, "address" | "place"> & { name?: string | null },
  floors: number,
  opts: { env?: NodeJS.ProcessEnv } = {},
): Promise<{ ok: true; shape: RealShape } | { ok: false; problem: string }> {
  const q = queryOf(b);
  if (!q) return { ok: false, problem: "This building has no street address to keep it under." };
  if (!Number.isInteger(floors) || floors < 1 || floors > MAX_FLOORS) return { ok: false, problem: `Pick between 1 and ${MAX_FLOORS} floors.` };
  const s = store(opts.env ?? process.env);
  const key = addressKey(q);
  const row = (await readRows(s, [key])).get(key);
  if (!row?.shape) return { ok: false, problem: "Tap the building on the map first, then set its floors." };
  const shape = withFloors(row.shape, floors);
  s.mem.set(key, { ...row, shape, shaped_at: new Date(), shape_by: "picked" });
  if (!s.pool) return { ok: true, shape };
  try {
    await table(s);
    await s.pool.query(`UPDATE world_addresses SET shape = $2, shaped_at = now(), shape_by = 'picked' WHERE key = $1`, [key, JSON.stringify(shape)]);
    return { ok: true, shape };
  } catch {
    return { ok: false, problem: "World could not keep that just now. Try again in a minute." };
  }
}

/** The office sets the form of one of its building's roofs: flat, sloped or sawtooth. Kept like the floors. */
export async function keepRoof(
  b: Pick<WorldBuilding, "address" | "place"> & { name?: string | null },
  form: RoofForm,
  opts: { env?: NodeJS.ProcessEnv } = {},
): Promise<{ ok: true; shape: RealShape } | { ok: false; problem: string }> {
  const q = queryOf(b);
  if (!q) return { ok: false, problem: "This building has no street address to keep it under." };
  if (!(ROOF_FORMS as readonly string[]).includes(form)) return { ok: false, problem: "Pick flat, sloped or sawtooth." };
  const s = store(opts.env ?? process.env);
  const key = addressKey(q);
  const row = (await readRows(s, [key])).get(key);
  if (!row?.shape) return { ok: false, problem: "Tap the building on the map first, then set its roof." };
  const shape = withRoof(row.shape, form);
  s.mem.set(key, { ...row, shape, shaped_at: new Date(), shape_by: "picked" });
  if (!s.pool) return { ok: true, shape };
  try {
    await table(s);
    await s.pool.query(`UPDATE world_addresses SET shape = $2, shaped_at = now(), shape_by = 'picked' WHERE key = $1`, [key, JSON.stringify(shape)]);
    return { ok: true, shape };
  } catch {
    return { ok: false, problem: "World could not keep that just now. Try again in a minute." };
  }
}
