import "server-only";
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { covers, matchBuilding, outlineAt, partsOf, shapeOf, type LngLat, type MapNumber, type MapOutline, type Poly, type RealShape } from "./find-building";
import type { RealPosition } from "./positions";

// A building's real outline and height, for the game board: read on the server from the same OpenStreetMap tiles the
// real map draws (OpenFreeMap, no key), so the board and the real map show the same building.

export type { RealShape };

const TILEJSON = "https://tiles.openfreemap.org/planet";
const Z = 14;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const shared = globalThis as typeof globalThis & { __pestaWorldTiles?: { url: string; at: number } };

/** The current tile address. OpenFreeMap names each weekly build, so it is read again twice a day. */
async function tileTemplate(get: Fetch): Promise<string | null> {
  const c = shared.__pestaWorldTiles;
  if (c && Date.now() - c.at < 12 * 3_600_000) return c.url;
  try {
    const res = await get(TILEJSON, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const url = ((await res.json()) as { tiles?: string[] }).tiles?.[0];
    if (!url || !/^https:\/\/tiles\.openfreemap\.org\/.+\{z\}\/\{x\}\/\{y\}\.pbf$/.test(url)) return null;
    shared.__pestaWorldTiles = { url, at: Date.now() };
    return url;
  } catch {
    return null;
  }
}

export function tileOf(lng: number, lat: number, z = Z): { x: number; y: number } {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return { x: Math.floor(((lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) };
}

/** Buildings and house numbers of one tile, in longitude and latitude. */
export function readTile(buf: ArrayBuffer | Uint8Array, x: number, y: number, z = Z): { outlines: MapOutline[]; numbers: MapNumber[] } {
  const tile = new VectorTile(new Pbf(buf instanceof Uint8Array ? buf : new Uint8Array(buf)));
  const outlines: MapOutline[] = [];
  const numbers: MapNumber[] = [];
  const b = tile.layers.building;
  if (b) {
    for (let i = 0; i < b.length; i++) {
      const f = b.feature(i).toGeoJSON(x, y, z);
      const g = f.geometry;
      const polys = g.type === "Polygon" ? [g.coordinates as Poly] : g.type === "MultiPolygon" ? (g.coordinates as Poly[]) : [];
      if (polys.length) outlines.push({ polys, height: Number(f.properties?.render_height) || 0, base: Number(f.properties?.render_min_height) || 0 });
    }
  }
  const h = tile.layers.housenumber;
  if (h) {
    for (let i = 0; i < h.length; i++) {
      const f = h.feature(i).toGeoJSON(x, y, z);
      if (f.geometry.type === "Point") numbers.push({ n: String(f.properties?.housenumber ?? ""), at: f.geometry.coordinates as LngLat });
    }
  }
  return { outlines, numbers };
}

/**
 * The building's outline, courtyards, height and parts, found by its house number near its address. null: the map has no outline for it.
 * "failed": the tiles could not be read just now.
 */
export async function realShape(address: string, at: RealPosition, opts: { fetch?: Fetch } = {}): Promise<RealShape | null | "failed"> {
  const got = await readAround(at, opts.fetch ?? fetch);
  if (got === "failed") return "failed";
  const { outlines, numbers } = got;
  if (!covers([at.lng, at.lat], outlines)) return null;
  const m = matchBuilding({ ...at, address }, numbers, outlines);
  if (!m.poly) return null;
  const shape = shapeOf(m.poly, m.height, partsOf(m.poly, outlines));
  return shape.ring.length >= 3 ? shape : null;
}

/**
 * The building standing on a spot (an address point), from the map tiles: the outline holding it, else the one whose
 * wall is within reach. null: none is. "failed": the tiles could not be read just now.
 */
export async function tilesShapeAt(spot: { lat: number; lng: number }, reach: number, opts: { fetch?: Fetch } = {}): Promise<RealShape | null | "failed"> {
  const got = await readAround({ ...spot, on: "roof" }, opts.fetch ?? fetch);
  if (got === "failed") return "failed";
  const polys = got.outlines.flatMap((o) => o.polys.map((poly) => ({ poly, o })));
  const i = outlineAt([spot.lng, spot.lat], polys.map((p) => p.poly), reach);
  if (i === null) return null;
  const { poly, o } = polys[i]!;
  const shape = shapeOf(poly, o.height > 0 ? o.height : 6, partsOf(poly, got.outlines));
  return shape.ring.length >= 3 ? shape : null;
}

/** The outlines and house numbers on the address's tile, and on a neighbor tile when the address is near its edge. */
async function readAround(at: RealPosition, get: Fetch): Promise<{ outlines: MapOutline[]; numbers: MapNumber[] } | "failed"> {
  const url = await tileTemplate(get);
  if (!url) return "failed";
  const { x, y } = tileOf(at.lng, at.lat);
  const outlines: MapOutline[] = [];
  const numbers: MapNumber[] = [];
  try {
    const tiles = [];
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) tiles.push({ x: x + dx, y: y + dy });
    const near = tiles.filter((t) => (t.x === x && t.y === y) || closeToEdge(at, x, y, t));
    const bufs = await Promise.all(
      near.map(async (t) => {
        const res = await get(url.replace("{z}", String(Z)).replace("{x}", String(t.x)).replace("{y}", String(t.y)), { signal: AbortSignal.timeout(8000) });
        if (!res.ok && res.status !== 404) throw new Error("tile");
        return res.ok ? { t, buf: new Uint8Array(await res.arrayBuffer()) } : null;
      }),
    );
    for (const r of bufs) {
      if (!r) continue;
      const one = readTile(r.buf, r.t.x, r.t.y);
      outlines.push(...one.outlines);
      numbers.push(...one.numbers);
    }
  } catch {
    return "failed";
  }
  return { outlines, numbers };
}

/** A neighbor tile is read only when the address is within 150 meters of the edge it shares. */
function closeToEdge(at: RealPosition, x: number, y: number, t: { x: number; y: number }): boolean {
  const n = 2 ** Z;
  const fx = ((at.lng + 180) / 360) * n - x;
  const r = (at.lat * Math.PI) / 180;
  const fy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - y;
  const edge = 150 / ((40_075_000 * Math.cos(r)) / n);
  const okX = t.x === x || (t.x < x ? fx < edge : fx > 1 - edge);
  const okY = t.y === y || (t.y < y ? fy < edge : fy > 1 - edge);
  return okX && okY;
}
