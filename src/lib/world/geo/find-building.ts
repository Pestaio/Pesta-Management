import { houseNumber, numberMatches } from "./house-number";

// Which building on the map is ours: the one with our house number, nearest our address's position. Used by the real
// map in the browser and by the server for the game board, so both draw the same building. Nothing is guessed: with no
// number to go by, only a position on the roof itself picks a building, never the nearest one on the street.

export type LngLat = [number, number];
export type Ring = LngLat[];
export type Poly = Ring[];

export interface MapNumber {
  n: string;
  at: LngLat;
}

export interface MapOutline {
  polys: Poly[];
  /** Meters, as OpenStreetMap gives them (from floors when no height is written). */
  height: number;
  base: number;
}

export interface Match {
  /** The building's outline, or null when the map has none for it. */
  poly: Poly | null;
  height: number;
  base: number;
  /** Where the pin and the name go. */
  at: LngLat;
}

/** How far from the address a house number may stand and still be the building (meters). */
const NEAR_NUMBER = 140;
/** How far a roof position may be from the building's outline (meters). */
const NEAR_ROOF = 12;

/** Meters between two positions, flat earth: right for the few hundred meters this looks at. */
export function meters(a: LngLat, b: LngLat): number {
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * 111_320 * k, (a[1] - b[1]) * 110_540);
}

function inRing(p: LngLat, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function inPoly(p: LngLat, poly: Poly): boolean {
  return inRing(p, poly[0]!) && !poly.slice(1).some((hole) => inRing(p, hole));
}

/** Meters from a position to the nearest corner or edge middle of an outline: enough to tell touching from next door. */
export function nearOutline(p: LngLat, poly: Poly): number {
  let best = Infinity;
  const r = poly[0]!;
  for (let i = 0; i < r.length - 1; i++) {
    best = Math.min(best, meters(p, r[i]!), meters(p, [(r[i]![0] + r[i + 1]![0]) / 2, (r[i]![1] + r[i + 1]![1]) / 2]));
  }
  return best;
}

export function centerOf(poly: Poly): LngLat {
  let r = poly[0]!;
  // A closed ring repeats its first corner at the end: count it once.
  if (r.length > 1 && r[0]![0] === r.at(-1)![0] && r[0]![1] === r.at(-1)![1]) r = r.slice(0, -1);
  let x = 0, y = 0;
  for (const p of r) {
    x += p[0];
    y += p[1];
  }
  return [x / r.length, y / r.length];
}

/** Whether the map data around a position is there at all: any building within 400 meters. */
export function covers(here: LngLat, outlines: MapOutline[]): boolean {
  return outlines.some((o) => o.polys.some((poly) => nearOutline(here, poly) < 400));
}

export function matchBuilding(p: { lat: number; lng: number; on: "street" | "roof"; address: string }, numbers: MapNumber[], outlines: MapOutline[]): Match {
  const here: LngLat = [p.lng, p.lat];
  let anchor: LngLat | null = null;
  const ours = houseNumber(p.address);
  if (ours) {
    let best = NEAR_NUMBER;
    for (const m of numbers) {
      if (!m.n || !numberMatches(m.n, ours)) continue;
      const d = meters(here, m.at);
      if (d < best) {
        best = d;
        anchor = m.at;
      }
    }
  }
  if (!anchor && p.on === "roof") anchor = here;
  if (!anchor) return { poly: null, height: 0, base: 0, at: here };

  let pick: { poly: Poly; o: MapOutline } | null = null;
  let near = NEAR_ROOF;
  for (const o of outlines) {
    for (const poly of o.polys) {
      if (inPoly(anchor, poly)) {
        pick = { poly, o };
        near = 0;
        break;
      }
      const d = nearOutline(anchor, poly);
      if (d < near) {
        near = d;
        pick = { poly, o };
      }
    }
    if (near === 0) break;
  }
  if (!pick) return { poly: null, height: 0, base: 0, at: anchor };
  return { poly: pick.poly, height: pick.o.height > 0 ? pick.o.height : 6, base: pick.o.base, at: centerOf(pick.poly) };
}

/**
 * The outline in meters around its own middle, for the game board: x to the east, y to the south. Rounded to 10 cm and
 * trimmed to 80 corners, so it stays small to keep and to send.
 */
export function localShape(poly: Poly): [number, number][] {
  const [cx, cy] = centerOf(poly);
  const k = Math.cos(cy * (Math.PI / 180));
  let ring = poly[0]!.map(([x, y]) => [Math.round((x - cx) * 111_320 * k * 10) / 10, Math.round(-(y - cy) * 110_540 * 10) / 10] as [number, number]);
  if (ring.length > 1 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1]) ring = ring.slice(0, -1);
  if (ring.length > 80) {
    const step = ring.length / 80;
    ring = Array.from({ length: 80 }, (_, i) => ring[Math.floor(i * step)]!);
  }
  return ring;
}
