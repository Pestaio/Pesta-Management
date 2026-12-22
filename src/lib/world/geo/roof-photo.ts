import "server-only";
import jpeg from "jpeg-js";
import type { RealShape } from "./find-building";
import { USGS_SATELLITE } from "./street-map";

/**
 * A roof's color, read from the same public satellite photo the real map shows (USGS, The National Map): the middle
 * color of the photo's pixels that fall on the roof, a little in from its edges so walls, shadows and the street stay
 * out. Only the roof's own pixels are read; nothing is guessed from the neighbors.
 */

/** The deepest zoom the photo has everywhere: about 2 meters a pixel. */
const ZOOM = USGS_SATELLITE.maxzoom;
const SIZE = 256;
/** Pixels this close to a wall are left out, in meters. */
const EDGE_M = 1.5;
/** Fewer roof pixels than this is too small a sample to call a color. */
const FEWEST = 3;

type Px = [number, number];

/** A point as world pixels at the photo's zoom. */
export function worldPx(lng: number, lat: number, z = ZOOM): Px {
  const n = 2 ** z * SIZE;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

/** Meters on the ground in one photo pixel at this latitude. */
export function metersPerPx(lat: number, z = ZOOM): number {
  return (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (2 ** z * SIZE);
}

function inside(p: Px, ring: Px[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function toEdge(p: Px, ring: Px[]): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j]!;
    const [bx, by] = ring[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy))) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}

const hex = (rgb: number[]) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/**
 * The roof color from photo pixels: the middle value of each channel over the pixels on the roof, a little in from
 * the walls when the roof is big enough. ring: the outline in world pixels. pixel(x, y): the photo's color there, or
 * null where no photo was read. null when too few pixels fall on the roof.
 */
export function roofFromPixels(ring: Px[], pixel: (x: number, y: number) => [number, number, number] | null, edgePx: number): string | null {
  let w = Infinity, n = Infinity, e = -Infinity, s = -Infinity;
  for (const [x, y] of ring) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    n = Math.min(n, y);
    s = Math.max(s, y);
  }
  const all: { c: [number, number, number]; d: number }[] = [];
  for (let y = Math.floor(n); y <= Math.ceil(s); y++)
    for (let x = Math.floor(w); x <= Math.ceil(e); x++) {
      const p: Px = [x + 0.5, y + 0.5];
      if (!inside(p, ring)) continue;
      const c = pixel(x, y);
      if (c) all.push({ c, d: toEdge(p, ring) });
    }
  const inner = all.filter((a) => a.d >= edgePx);
  const use = inner.length >= FEWEST ? inner : all;
  if (use.length < FEWEST) return null;
  const mid = (k: 0 | 1 | 2) => use.map((a) => a.c[k]).sort((a, b) => a - b)[use.length >> 1]!;
  return hex([mid(0), mid(1), mid(2)]);
}

const shared = globalThis as typeof globalThis & { __pestaWorldRoofPhoto?: Map<string, Promise<Uint8Array | null>> };
/** A few photo tiles kept in memory: buildings on the same block share them. */
const KEEP = 24;

function tile(x: number, y: number, get: typeof fetch): Promise<Uint8Array | null> {
  const cache = (shared.__pestaWorldRoofPhoto ??= new Map());
  const key = `${x}/${y}`;
  const had = cache.get(key);
  if (had) return had;
  const url = USGS_SATELLITE.tiles.replace("{z}", String(ZOOM)).replace("{x}", String(x)).replace("{y}", String(y));
  const p = (async () => {
    const res = await get(url, { signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`photo ${res.status}`);
    // Where there is no photo (open water, the edge of the survey), the service answers with a blank picture.
    if (!/jpe?g/i.test(res.headers.get("content-type") ?? "")) return null;
    return jpeg.decode(new Uint8Array(await res.arrayBuffer()), { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 64 }).data as Uint8Array;
  })();
  p.catch(() => cache.delete(key));
  cache.set(key, p);
  while (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return p;
}

/**
 * The roof color of a shape, from the satellite photo at its place. null: no photo there, or too small a roof to read.
 * "failed": the photo could not be read just now.
 */
export async function photoRoof(shape: Pick<RealShape, "ring">, at: [number, number], opts: { fetch?: typeof fetch } = {}): Promise<string | null | "failed"> {
  const [lng, lat] = at;
  const per = metersPerPx(lat);
  const [cx, cy] = worldPx(lng, lat);
  // The ring is in meters east and north of its middle; photo pixels run east and south.
  const ring: Px[] = shape.ring.map(([x, y]) => [cx + x / per, cy - y / per]);
  if (ring.length < 3) return null;
  const tiles = new Map<string, Uint8Array | null>();
  const xs = ring.map((p) => Math.floor(p[0] / SIZE));
  const ys = ring.map((p) => Math.floor(p[1] / SIZE));
  try {
    for (let tx = Math.min(...xs); tx <= Math.max(...xs); tx++)
      for (let ty = Math.min(...ys); ty <= Math.max(...ys); ty++) tiles.set(`${tx}/${ty}`, await tile(tx, ty, opts.fetch ?? fetch));
  } catch {
    return "failed";
  }
  return roofFromPixels(
    ring,
    (x, y) => {
      const data = tiles.get(`${Math.floor(x / SIZE)}/${Math.floor(y / SIZE)}`);
      if (!data) return null;
      const k = ((y % SIZE) * SIZE + (x % SIZE)) * 4;
      return [data[k]!, data[k + 1]!, data[k + 2]!];
    },
    EDGE_M / per,
  );
}
