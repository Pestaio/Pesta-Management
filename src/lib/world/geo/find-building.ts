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

/** Meters from a position to an outline's nearest wall (0 inside it). */
export function toWall(p: LngLat, poly: Poly): number {
  if (inPoly(p, poly)) return 0;
  const k = Math.cos(p[1] * (Math.PI / 180)) * 111_320;
  let best = Infinity;
  for (const ring of poly) {
    for (let i = 0; i < ring.length - 1; i++) {
      const ax = (ring[i]![0] - p[0]) * k, ay = (ring[i]![1] - p[1]) * 110_540;
      const bx = (ring[i + 1]![0] - p[0]) * k, by = (ring[i + 1]![1] - p[1]) * 110_540;
      const dx = bx - ax, dy = by - ay;
      const t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

/** How far an address point may stand from its building's wall: address points sit at the front door (meters). */
export const AT_THE_DOOR = 5;

/**
 * Which outline stands on a spot: the smallest one holding it, else the one whose wall is within reach (an address
 * point at the front door). null when none is, or when two walls are equally near, so nothing is guessed.
 */
export function outlineAt(spot: LngLat, polys: Poly[], reach = 0): number | null {
  const area = (poly: Poly) => {
    const r = poly[0]!;
    let a = 0;
    for (let i = 0; i < r.length - 1; i++) a += r[i]![0] * r[i + 1]![1] - r[i + 1]![0] * r[i]![1];
    return Math.abs(a);
  };
  const holding = polys.map((poly, i) => ({ i, poly })).filter((x) => inPoly(spot, x.poly)).sort((a, b) => area(a.poly) - area(b.poly));
  if (holding.length) return holding[0]!.i;
  if (reach <= 0) return null;
  const near = polys.map((poly, i) => ({ i, d: toWall(spot, poly) })).filter((x) => x.d <= reach).sort((a, b) => a.d - b.d);
  if (!near.length) return null;
  if (near.length > 1 && near[1]!.d - near[0]!.d < 1.5) return null;
  return near[0]!.i;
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

/** A point in meters around the building's middle: x to the east, y to the south. */
export type XY = [number, number];

/** One part of a building with its own height: a tower on a podium, a lower wing. */
export interface ShapePart {
  ring: XY[];
  /** Courtyards and light wells inside it. */
  holes?: XY[][];
  /** Roof and bottom above the ground, in meters. */
  height: number;
  base: number;
  /** Floors, when the map gives them. */
  floors?: number;
}

/** A building as the map draws it: its outline on the ground, its courtyards, its height, and its parts. */
export interface RealShape {
  ring: XY[];
  holes?: XY[][];
  /** Height of the outline's own roof, in meters. */
  height: number;
  floors?: number;
  /** Parts with their own heights, in the same meters. */
  parts?: ShapePart[];
  /** The parts make up the whole building: the outline itself is not drawn as a block. */
  partsOnly?: boolean;
  /** 2: read with courtyards and parts. Older shapes from the map are read again. */
  v?: 2;
  /** From OpenStreetMap's own data, every corner kept (the map tiles drop small corners). */
  osm?: true;
  /** A tapped building that OpenStreetMap's own data was asked about and did not have. */
  osmTried?: true;
  /** The middle of the outline, [lng, lat]: where the satellite photo is read for the roof's color. */
  at?: [number, number];
  /** Wall color as the map records it ("#rrggbb"). Absent: not recorded, drawn plain. */
  wall?: string;
  /** Roof color ("#rrggbb"), from the map's record or read from the satellite photo (roofFrom). */
  roof?: string;
  roofFrom?: "map" | "photo";
  /** The roof's form when the map records one that is not flat. */
  roofShape?: RoofShape;
  /** Height of a sloped roof in meters, when the map records it. */
  roofHeight?: number;
  /** The satellite photo was read for this roof (found or not), so it is not read again. */
  looked?: true;
  /** The office chose the roof's form: the map's record never replaces it. */
  roofBy?: "office";
}

/** Roof forms drawn on the board. Everything else is drawn flat. */
export type RoofShape = "pitched" | "sawtooth";

/** OpenStreetMap heights from a floor count are floors times 3.66 m; 5 m means the map does not know. */
const LEVEL = 3.66;
export function floorsOf(height: number): number | undefined {
  if (!(height > 0) || height === 5) return undefined;
  const n = height / LEVEL;
  return Math.abs(n - Math.round(n)) < 0.02 && Math.round(n) >= 1 ? Math.round(n) : undefined;
}

function ringArea(r: Ring): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j]![0] - r[i]![0]) * (r[j]![1] + r[i]![1]);
  return Math.abs(a / 2);
}

const sig = (r: Ring) => `${r.length}:${r[0]![0].toFixed(6)},${r[0]![1].toFixed(6)}:${ringArea(r).toExponential(3)}`;

/**
 * The parts inside a building: smaller outlines whose middle stands inside it, each with its own height. Tiles repeat
 * features along their edges, so a part seen twice is kept once.
 */
export function partsOf(pick: Poly, outlines: MapOutline[]): { poly: Poly; height: number; base: number }[] {
  const big = ringArea(pick[0]!);
  const seen = new Set([sig(pick[0]!)]);
  const out: { poly: Poly; height: number; base: number }[] = [];
  for (const o of outlines) {
    for (const q of o.polys) {
      if (!q[0] || q[0].length < 4) continue;
      const k = sig(q[0]);
      if (seen.has(k)) continue;
      const a = ringArea(q[0]);
      if (a >= big * 0.98 || a < big * 0.005) continue;
      if (!inPoly(centerOf(q), pick)) continue;
      seen.add(k);
      out.push({ poly: q, height: o.height, base: o.base });
      if (out.length >= 40) return out;
    }
  }
  return out;
}

/** Whether the parts cover most of the outline, so the outline itself is no block of its own. */
export function partsCover(pick: Poly, parts: { poly: Poly; base: number }[]): boolean {
  const ground = parts.filter((p) => p.base <= 0.5).reduce((t, p) => t + ringArea(p.poly[0]!), 0);
  return parts.length > 0 && ground >= ringArea(pick[0]!) * 0.6;
}

/** At most this many corners on one ring: more than any real building, so nothing is cut but a broken outline. */
const MAX_CORNERS = 1500;

/** The building in meters around its own middle, rounded to 10 cm: kept as it is on the map, every corner. */
export function shapeOf(pick: Poly, height: number, parts: { poly: Poly; height: number; base: number }[] = []): RealShape {
  const [cx, cy] = centerOf(pick);
  const k = Math.cos(cy * (Math.PI / 180));
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const loc = (r: Ring): XY[] => {
    let ring = r.map(([x, y]) => [r1((x - cx) * 111_320 * k), r1(-(y - cy) * 110_540)] as XY);
    if (ring.length > 1 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1]) ring = ring.slice(0, -1);
    return ring.length > MAX_CORNERS ? [] : ring;
  };
  const holesOf = (poly: Poly) => poly.slice(1).map(loc).filter((h) => h.length >= 3);
  const h = r1(Math.max(3, height || 0));
  const shape: RealShape = { v: 2, ring: loc(pick[0]!), height: h, at: [Math.round(cx * 1e6) / 1e6, Math.round(cy * 1e6) / 1e6] };
  const holes = holesOf(pick);
  if (holes.length) shape.holes = holes;
  const f = floorsOf(height);
  if (f) shape.floors = f;
  const ps: ShapePart[] = [];
  for (const p of parts) {
    const ring = loc(p.poly[0]!);
    const top = r1(p.height > 0 ? p.height : h);
    const base = r1(Math.max(0, p.base));
    if (ring.length < 3 || top <= base) continue;
    const part: ShapePart = { ring, height: top, base };
    const ph = holesOf(p.poly);
    if (ph.length) part.holes = ph;
    const pf = floorsOf(p.height);
    if (pf) part.floors = pf;
    ps.push(part);
  }
  if (ps.length) {
    shape.parts = ps;
    if (partsCover(pick, parts)) shape.partsOnly = true;
  }
  return shape;
}

/** The tallest roof of a shape, in meters. */
export function topOf(shape: Pick<RealShape, "height" | "parts" | "partsOnly">): number {
  const parts = shape.parts?.map((p) => p.height) ?? [];
  return Math.max(shape.partsOnly && parts.length ? 0 : shape.height, ...parts);
}

/** At most this many floors: taller than any building World manages. */
export const MAX_FLOORS = 150;

/**
 * The same shape with the floor count a person gave it. Parts keep their heights relative to the whole building when
 * the map knew them; when it did not, every part stands as tall as the building.
 */
export function withFloors(shape: RealShape, floors: number): RealShape {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const h = r1(floors * LEVEL);
  const top = topOf(shape);
  const known = top > 0 && floorsOf(top) !== undefined;
  const k = known ? h / top : 1;
  const out: RealShape = { ...shape, height: known && !(shape.partsOnly && shape.parts?.length) ? r1(shape.height * k) : h, floors };
  if (shape.parts?.length) {
    out.parts = shape.parts.map((p) => {
      const height = known ? r1(p.height * k) : h;
      const base = known ? r1(p.base * k) : 0;
      const part: ShapePart = { ...p, height, base };
      const f = Math.round(height / LEVEL);
      if (known && f >= 1) part.floors = f;
      else delete part.floors;
      return part;
    });
  }
  if (known) {
    const f = Math.round(out.height / LEVEL);
    out.floors = f >= 1 ? f : floors;
  }
  return out;
}

/** Color names OpenStreetMap mappers use most, as hex. Anything else that is not hex is left unread. */
const NAMED: Record<string, string> = {
  white: "#ffffff", black: "#222222", grey: "#8a8a8a", gray: "#8a8a8a", silver: "#c0c0c0", lightgrey: "#d3d3d3",
  lightgray: "#d3d3d3", darkgrey: "#5a5a5a", darkgray: "#5a5a5a", red: "#b5432f", darkred: "#7f2a1f", brown: "#7b5236",
  maroon: "#6e2b24", beige: "#e6dcc3", tan: "#d2b48c", cream: "#f3ead2", ivory: "#f6f1e1", yellow: "#e9c85b",
  orange: "#d98a3d", green: "#5f8a52", darkgreen: "#3c5a34", blue: "#4f6fa8", lightblue: "#a9c3de", navy: "#26365c",
  terracotta: "#c0643f", sand: "#d9c59a", sandybrown: "#d9a066",
};

/** A map color ("#abc", "#aabbcc" or a common name) as "#rrggbb"; null when it cannot be read. */
export function colorOf(v: string | undefined): string | null {
  const t = (v ?? "").trim().toLowerCase().replace(/[\s_-]/g, "");
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return "#" + [...t.slice(1)].map((c) => c + c).join("");
  return NAMED[t] ?? null;
}

const PITCHED = new Set(["gabled", "hipped", "pyramidal", "half-hipped", "side_hipped", "gambrel", "mansard", "saltbox", "cross_gabled", "side_half-hipped", "round", "dome", "onion", "cone"]);

/** A building's look from its map tags: wall and roof colors, and the roof's form. Only what the tags say. */
export function lookOf(tags: Record<string, string> = {}): Pick<RealShape, "wall" | "roof" | "roofFrom" | "roofShape" | "roofHeight"> {
  const out: Pick<RealShape, "wall" | "roof" | "roofFrom" | "roofShape" | "roofHeight"> = {};
  const wall = colorOf(tags["building:colour"] ?? tags["building:color"]);
  if (wall) out.wall = wall;
  const roof = colorOf(tags["roof:colour"] ?? tags["roof:color"]);
  if (roof) {
    out.roof = roof;
    out.roofFrom = "map";
  }
  const form = (tags["roof:shape"] ?? "").trim().toLowerCase();
  if (form === "sawtooth") out.roofShape = "sawtooth";
  else if (PITCHED.has(form) || form === "skillion") out.roofShape = "pitched";
  const rh = Number.parseFloat(tags["roof:height"] ?? "");
  if (out.roofShape && rh > 0 && rh < 30) out.roofHeight = Math.round(rh * 10) / 10;
  return out;
}

/** Roof forms the office can choose. */
export const ROOF_FORMS = ["flat", "pitched", "sawtooth"] as const;
export type RoofForm = (typeof ROOF_FORMS)[number];

/** The same shape with the roof form the office chose. */
export function withRoof(shape: RealShape, form: RoofForm): RealShape {
  const { roofShape: _was, roofHeight: _tall, ...rest } = shape;
  void _was;
  void _tall;
  return form === "flat" ? { ...rest, roofBy: "office" } : { ...rest, roofShape: form, roofBy: "office" };
}

/** The roof form a shape is drawn with. */
export function roofFormOf(shape: Pick<RealShape, "roofShape">): RoofForm {
  return shape.roofShape ?? "flat";
}
