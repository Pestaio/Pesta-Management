import { facing, FLOOR, iso, LOT, nearness, type LaidBuilding } from "@/lib/world/layout";
import { CODE_WINDOW, type WindowState } from "@/lib/world/model";
import { topOf, type RealShape } from "@/lib/world/geo/find-building";

type Pt = [number, number];
const f = (n: number) => Math.round(n * 10) / 10;
export const poly = (...p: Pt[]) => p.map(([a, b]) => `${f(a)},${f(b)}`).join(" ");
const sub = (...p: Pt[]) => `M${p.map(([a, b]) => `${f(a)} ${f(b)}`).join("L")}Z`;

export interface BoxFaces {
  top: string;
  left: string;
  right: string;
  /** Roof for houses: two triangles. Empty for flat roofs. */
  roofL: string;
  roofR: string;
}

export function boxFaces(x: number, y: number, w: number, d: number, h: number, pitched: boolean): BoxFaces {
  const X = x + w;
  const Y = y + d;
  const apex = iso(x + w / 2, y + d / 2, h + 12);
  return {
    top: poly(iso(x, y, h), iso(X, y, h), iso(X, Y, h), iso(x, Y, h)),
    left: poly(iso(x, Y, 0), iso(X, Y, 0), iso(X, Y, h), iso(x, Y, h)),
    right: poly(iso(X, y, 0), iso(X, Y, 0), iso(X, Y, h), iso(X, y, h)),
    roofL: pitched ? poly(iso(x, Y, h), iso(X, Y, h), apex) : "",
    roofR: pitched ? poly(iso(X, y, h), iso(X, Y, h), apex) : "",
  };
}

/** One path per window state, so a 300 home tower is 5 elements, not 300. */
export type WindowPaths = Partial<Record<WindowState | "ribbon" | "boards", string>>;

/**
 * Which home a window shows. Apartments give every home its own window, floor by floor. A house repeats its one home on
 * every window. A plex or a row gives each home a column on the long face; the short face shows the home on the corner.
 */
function unitAt(b: LaidBuilding, left: boolean, col: number, floor: number): number {
  switch (b.arch) {
    case "house":
      return 0;
    case "plex":
    case "row": {
      const longLeft = b.w >= b.d;
      if (left === longLeft) return col;
      return (longLeft ? b.colsL : b.colsR) - 1;
    }
    default:
      return floor * (b.colsL + b.colsR) + (left ? col : b.colsL + col);
  }
}

export function windowPaths(b: LaidBuilding, windows: string): WindowPaths {
  const out: Record<string, string[]> = {};
  const push = (k: string, s: string) => (out[k] ??= []).push(s);
  const X = b.x + b.w;
  const Y = b.y + b.d;
  const tall = b.arch === "house" || b.arch === "plex" || b.arch === "row";
  // Glass towers read as bands of glazing; walk-ups and houses as punched windows.
  const wFrac = b.arch === "highrise" ? 0.62 : b.arch === "house" ? 0.34 : tall ? 0.4 : 0.48;
  const hWin = b.arch === "highrise" ? 7 : tall ? 5 : 6;
  const face = (left: boolean) => {
    const cols = left ? b.colsL : b.colsR;
    if (cols <= 0) return;
    const len = left ? b.w : b.d;
    const cell = len / cols;
    for (let floor = 0; floor < b.floors; floor++)
      for (let c = 0; c < cols; c++) {
        const u = unitAt(b, left, c, floor);
        if (u >= Math.min(windows.length, b.shown)) continue;
        const u0 = (left ? b.x : b.y) + c * cell + (cell * (1 - wFrac)) / 2;
        const u1 = u0 + cell * wFrac;
        const z0 = 4 + floor * FLOOR + (b.arch === "highrise" ? 2 : 2.5);
        const z1 = z0 + hWin;
        const at = (q: number, z: number): Pt => (left ? iso(q, Y, z) : iso(X, q, z));
        const state = CODE_WINDOW[windows[u]] ?? "unknown";
        push(state, sub(at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)));
        if (state === "movingIn") push("ribbon", sub(at(u0, z0 - 1.2), at(u1, z0 - 1.2), at(u1, z0 + 0.6), at(u0, z0 + 0.6)));
        if (state === "down") {
          const [a, bb, cc, d] = [at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)];
          push("boards", `M${f(a[0])} ${f(a[1])}L${f(cc[0])} ${f(cc[1])}M${f(bb[0])} ${f(bb[1])}L${f(d[0])} ${f(d[1])}`);
        }
      }
  };
  face(true);
  face(false);
  const res: WindowPaths = {};
  for (const k of Object.keys(out)) res[k as keyof WindowPaths] = out[k].join("");
  return res;
}

export interface Shell {
  left: string;
  right: string;
  /** Flat roof, or the back slope of a pitched roof. */
  top: string;
  /** Pitched roof: the front slope and the gable end. Empty for flat roofs. */
  slope: string;
  gable: string;
  /** Floor lines and a cornice band: the detail that makes a block read as architecture. */
  lines: string;
  cornice: string;
  /** Rooftop plant box on apartments, the front door on houses. */
  extra: string;
  extraSide: string;
}

export function shell(b: LaidBuilding): Shell {
  const { x, y, w, d, height: h, roof: r } = b;
  const X = x + w;
  const Y = y + d;
  const left = poly(iso(x, Y, 0), iso(X, Y, 0), iso(X, Y, h), iso(x, Y, h));
  const right = poly(iso(X, y, 0), iso(X, Y, 0), iso(X, Y, h), iso(X, y, h));
  let top = poly(iso(x, y, h), iso(X, y, h), iso(X, Y, h), iso(x, Y, h));
  let slope = "";
  let gable = "";
  let cornice = "";
  let extra = "";
  let extraSide = "";
  const lines: string[] = [];
  if (r > 0) {
    if (w >= d) {
      // Ridge along x: the gable end faces right.
      const m = y + d / 2;
      top = poly(iso(x, y, h), iso(X, y, h), iso(X, m, h + r), iso(x, m, h + r));
      slope = poly(iso(x, Y, h), iso(X, Y, h), iso(X, m, h + r), iso(x, m, h + r));
      gable = poly(iso(X, y, h), iso(X, Y, h), iso(X, m, h + r));
    } else {
      const m = x + w / 2;
      top = poly(iso(x, y, h), iso(x, Y, h), iso(m, Y, h + r), iso(m, y, h + r));
      slope = poly(iso(X, y, h), iso(X, Y, h), iso(m, Y, h + r), iso(m, y, h + r));
      gable = poly(iso(x, Y, h), iso(X, Y, h), iso(m, Y, h + r));
    }
    if (b.arch === "house") {
      // Front door on the left face.
      const dx = x + w * 0.5;
      extra = sub(iso(dx - 0.12, Y, 0), iso(dx + 0.12, Y, 0), iso(dx + 0.12, Y, 9), iso(dx - 0.12, Y, 9));
    }
    if (b.arch === "row") {
      // Party walls between the homes.
      const longLeft = w >= d;
      const n = longLeft ? b.colsL : b.colsR;
      for (let i = 1; i < n; i++) {
        const q = (longLeft ? x : y) + ((longLeft ? w : d) * i) / n;
        const [a, c] = longLeft ? [iso(q, Y, 0), iso(q, Y, h)] : [iso(X, q, 0), iso(X, q, h)];
        lines.push(`M${f(a[0])} ${f(a[1])}L${f(c[0])} ${f(c[1])}`);
      }
    }
  } else {
    // A parapet band at the top, a base band at the street, and fine floor lines on bigger blocks.
    const c0 = h - 3;
    cornice = sub(iso(x, Y, c0), iso(X, Y, c0), iso(X, Y, h), iso(x, Y, h)) + sub(iso(X, y, c0), iso(X, Y, c0), iso(X, Y, h), iso(X, y, h));
    if (b.arch !== "highrise")
      for (let fl = 1; fl < b.floors; fl++) {
        const z = 4 + fl * FLOOR;
        const [a, c, e] = [iso(x, Y, z), iso(X, Y, z), iso(X, y, z)];
        lines.push(`M${f(a[0])} ${f(a[1])}L${f(c[0])} ${f(c[1])}L${f(e[0])} ${f(e[1])}`);
      }
    if (b.floors >= 4) {
      // Rooftop plant: a small box set back from the edges.
      const pw = Math.min(0.6, w * 0.35);
      const pd = Math.min(0.6, d * 0.35);
      const px = x + w * 0.22;
      const py = y + d * 0.22;
      const ph = b.arch === "highrise" ? 7 : 4;
      const box = boxFaces(px, py, pw, pd, ph, false);
      const lift = (pts: string) => pts.split(" ").map((p) => { const [a, c] = p.split(",").map(Number); return `${f(a)},${f(c - h)}`; }).join(" ");
      extra = lift(box.top);
      extraSide = lift(box.left) + "|" + lift(box.right);
    }
  }
  return { left, right, top, slope, gable, lines: lines.join(""), cornice, extra, extraSide };
}

/** One block of a real building: walls, windows and roof, drawn back to front. */
export interface RealBlock {
  /** Walls that face the viewer, farthest first. l: lit like the left face, r: like the right face. */
  walls: { pts: string; side: "l" | "r" }[];
  /** Floor bands on the walls that show. */
  lines: string;
  /** Windows on the walls that show, left lit and right lit. Only the look of a wall: homes are not drawn here. */
  winL: string;
  winR: string;
  /** The roof edge all round, and the roof inside it, a little lower. Paths, so courtyards stay open. */
  rim: string;
  top: string;
  /** A sloped or sawtooth roof's faces, back to front: l and r lit like the walls, t facing up, g the sawtooth's glass. */
  slopes?: { pts: string; side: "l" | "r" | "t" | "g" }[];
}

/** A building drawn from its real outline, courtyards, parts and heights (geo/footprint.ts), in place of the generic shape. */
export interface RealShell {
  blocks: RealBlock[];
  /** Height of the tallest roof in board pixels. */
  height: number;
  /** The outline on the ground, with its courtyards, for the shadow and the picked outline. */
  ground: string;
}

type XY = [number, number];
type Shape = RealShape;

/** Meters in one tile, at least: a house keeps a house's size beside an apartment block. */
const METERS_PER_TILE = 12;
/** The most meters per tile one town scale may use. */
const TOWN_SCALE_MOST = 20;
/** Heights are drawn this much taller than true, so a five floor building stands well above the board's houses. */
const LIFT = 2;
/** Meters in one floor, when the map gives no floor count. */
const METERS_PER_FLOOR = 3.3;
/** Board pixels along one tile's edge, to keep height and ground at the same scale. */
const TILE_EDGE = Math.hypot(16, 8);

function spans(r: XY[]) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of r) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return { w, s, e, n };
}

/** Every corner of the building, parts included, for its size on the ground. */
const allCorners = (shape: Shape): XY[] => [...shape.ring, ...(shape.parts ?? []).flatMap((p) => p.ring)];

/** Meters per tile that fit these real buildings on their lots, never less than a house's. */
export function realScale(items: { b: LaidBuilding; shape: Shape }[]): number {
  let per = METERS_PER_TILE;
  for (const { b, shape } of items) {
    const { w, s, e, n } = spans(allCorners(shape));
    const across = (b.lots === 4 ? LOT * 2 : LOT) - 0.2;
    const along = (b.lots === 1 ? LOT : LOT * 2) - 0.2;
    per = Math.max(per, (e - w) / across, (n - s) / along);
  }
  return per;
}

/**
 * One scale for a whole town's real buildings, so they keep their true size against each other, but never so small
 * that one huge complex shrinks every other building: past that, a building is fitted on its own lots.
 */
export function townScale(items: { b: LaidBuilding; shape: Shape }[]): number {
  return Math.min(realScale(items), TOWN_SCALE_MOST);
}

const signedArea = (pts: Pt[]) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[(i + 1) % pts.length]!;
    a += x0 * y1 - x1 * y0;
  }
  return a;
};

const ringPath = (pts: Pt[], z: number) => sub(...pts.map(([x, y]) => iso(x, y, z)));

export function realShell(b: LaidBuilding, shape: Shape, town = METERS_PER_TILE): RealShell {
  const per = Math.max(town, realScale([{ b, shape }]));
  const { w, s, e, n } = spans(allCorners(shape));
  const cx = b.x + b.w / 2;
  const cy = b.y + b.d / 2;
  const mx = (w + e) / 2;
  const my = (s + n) / 2;
  // Outlines are in meters east (x) and north (y). On the board, north runs away from the viewer (toward -y), so the
  // building is turned, never mirrored: an L shape keeps its hand, as on the street.
  const at = (r: XY[]): Pt[] => r.map(([x, y]) => [cx + (x - mx) / per, cy - (y - my) / per]);
  const top = topOf(shape);
  const meter = TILE_EDGE / per;
  // Twice as tall as true, so a five floor building stands well above a two floor house, as it does on the street,
  // and still keeps its real proportions: a wide, low block stays wide and low.
  const lift = meter * LIFT;

  // The roof form the map records sits on top of the walls; without its height recorded, a quarter of the building's
  // narrow side, at most 4 meters, as most pitched roofs are.
  const form = shape.roofShape;
  const volumes: { ring: XY[]; holes: XY[][]; height: number; base: number; floors?: number }[] = [];
  if (!(shape.partsOnly && shape.parts?.length)) volumes.push({ ring: shape.ring, holes: shape.holes ?? [], height: shape.height, base: 0, floors: shape.floors });
  for (const p of shape.parts ?? []) volumes.push({ ring: p.ring, holes: p.holes ?? [], height: p.height, base: p.base, floors: p.floors });

  const blocks = volumes.map((v) => {
    const outer = at(v.ring);
    const holes = v.holes.map(at);
    const z0 = v.base * lift;
    const z1 = Math.max(z0 + 2, v.height * lift);
    const levels = v.floors ? Math.max(1, Math.round((v.floors * (v.height - v.base)) / Math.max(v.height, 0.1))) : Math.max(1, Math.round((v.height - v.base) / METERS_PER_FLOOR));
    const fh = (z1 - z0) / levels;
    const walls: { pts: string; side: "l" | "r"; depth: number }[] = [];
    const lines: string[] = [];
    const win = { l: [] as string[], r: [] as string[] };
    const quad = (a: Pt, c: Pt, t0: number, t1: number, za: number, zb: number) => {
      const p = (t: number, z: number) => iso(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, z);
      return sub(p(t0, za), p(t1, za), p(t1, zb), p(t0, zb));
    };
    for (const [pts, hole] of [[outer, false], ...holes.map((h) => [h, true] as const)] as [Pt[], boolean][]) {
      // The side of each wall that is outside the building: away from the ring for the outline, into it for a courtyard.
      const turn = (signedArea(pts) > 0 ? 1 : -1) * (hole ? -1 : 1);
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!;
        const c = pts[(i + 1) % pts.length]!;
        const dx = c[0] - a[0];
        const dy = c[1] - a[1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-4) continue;
        const nx = turn * dy;
        const ny = -turn * dx;
        // A wall shows when it faces the viewer, from wherever the board is turned.
        const side = facing(nx, ny);
        if (!side) continue;
        walls.push({ pts: poly(iso(a[0], a[1], z0), iso(c[0], c[1], z0), iso(c[0], c[1], z1), iso(a[0], a[1], z1)), side, depth: nearness(a[0] + c[0], a[1] + c[1]) });
        for (let f = 1; f < levels; f++) {
          const p0 = iso(a[0], a[1], z0 + f * fh);
          const p1 = iso(c[0], c[1], z0 + f * fh);
          lines.push(`M${p0[0].toFixed(1)} ${p0[1].toFixed(1)}L${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`);
        }
        // Windows about every 3.2 meters along the wall, 1.3 meters wide, when they are big enough to see.
        const m = len * per;
        const slots = Math.floor(m / 3.2);
        const wide = 1.3 / m;
        if (slots < 1 || fh < 1.5 || 1.3 * meter < 0.3) continue;
        for (let f = 0; f < levels; f++) {
          const za = z0 + f * fh + fh * 0.3;
          const zb = z0 + f * fh + fh * 0.78;
          for (let k = 0; k < slots; k++) {
            const t = (k + 0.5) / slots;
            win[side].push(quad(a, c, t - wide / 2, t + wide / 2, za, zb));
          }
        }
      }
    }
    walls.sort((p, q) => p.depth - q.depth);
    // The roof sits inside a low edge, about a meter in. With courtyards it is drawn flat, so they stay open.
    let rim = ringPath(outer, z1) + holes.map((h) => ringPath(h, z1)).join("");
    let roof = rim;
    if (!holes.length) {
      const ox = outer.reduce((t, p) => t + p[0], 0) / outer.length;
      const oy = outer.reduce((t, p) => t + p[1], 0) / outer.length;
      let rad = 0;
      for (const [x, y] of outer) rad += Math.hypot(x - ox, y - oy) / outer.length;
      const k = Math.max(0.7, 1 - 1 / per / Math.max(rad, 1e-6));
      roof = ringPath(outer.map(([x, y]) => [ox + (x - ox) * k, oy + (y - oy) * k] as Pt), z1 - Math.min(2, (z1 - z0) * 0.04));
    } else rim = "";
    const slopes = form && !holes.length ? roofForm(form, outer, z1, meter * LIFT, shape.roofHeight) : null;
    if (slopes) {
      rim = "";
      roof = slopes.cap;
    }
    const mid = outer.reduce((t, p) => t + nearness(p[0], p[1]), 0) / outer.length;
    const block: RealBlock = { walls: walls.map(({ pts: p, side }) => ({ pts: p, side })), lines: lines.join(""), winL: win.l.join(""), winR: win.r.join(""), rim, top: roof };
    if (slopes) block.slopes = slopes.faces;
    return { block, depth: mid, z0 };
  });
  // Back to front; at the same place, the lower block first, so a tower stands on its podium.
  blocks.sort((p, q) => p.depth - q.depth || p.z0 - q.z0);
  const ground = ringPath(at(shape.ring), 0) + (shape.holes ?? []).map((h) => ringPath(at(h), 0)).join("");
  return { blocks: blocks.map((x) => x.block), height: top * lift, ground };
}

/**
 * A sloped or sawtooth roof over an outline (board points), from the top of its walls (z1). lift: board pixels in a
 * meter of height. A sloped roof rises from every wall to a ridge in the middle, so it fits any outline. Sawtooth
 * teeth are drawn only on a nearly square cornered outline, along its longer side; on any other it stays flat (null).
 */
export function roofForm(form: "pitched" | "sawtooth", outer: Pt[], z1: number, lift: number, metersTall?: number): { faces: { pts: string; side: "l" | "r" | "t" | "g" }[]; cap: string } | null {
  let w = Infinity, n = Infinity, e = -Infinity, s = -Infinity;
  for (const [x, y] of outer) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    n = Math.min(n, y);
    s = Math.max(s, y);
  }
  const short = Math.min(e - w, s - n);
  // Board units to meters: lift is pixels a meter tall, and a tile edge is TILE_EDGE pixels long.
  const mPerUnit = TILE_EDGE / Math.max(lift / LIFT, 1e-6);
  const tall = (metersTall ?? Math.min(4, (short * mPerUnit) / 4)) * lift;
  if (!(tall > 0.5)) return null;
  if (form === "pitched") {
    const cx = outer.reduce((t, p) => t + p[0], 0) / outer.length;
    const cy = outer.reduce((t, p) => t + p[1], 0) / outer.length;
    const k = 0.3;
    const inner = outer.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k] as Pt);
    const zt = z1 + tall;
    const turn = signedArea(outer) > 0 ? 1 : -1;
    const faces = outer.map((a, i) => {
      const c = outer[(i + 1) % outer.length]!;
      const nx = turn * (c[1] - a[1]);
      const ny = -turn * (c[0] - a[0]);
      const side: "l" | "r" | "t" = facing(nx, ny) ?? "t";
      const ia = inner[i]!;
      const ic = inner[(i + 1) % outer.length]!;
      return { pts: poly(iso(a[0], a[1], z1), iso(c[0], c[1], z1), iso(ic[0], ic[1], zt), iso(ia[0], ia[1], zt)), side, depth: nearness(a[0] + c[0], a[1] + c[1]) };
    });
    faces.sort((p, q) => p.depth - q.depth);
    return { faces: faces.map(({ pts, side }) => ({ pts, side })), cap: ringPath(inner, zt) };
  }
  // Sawtooth: teeth run along the building's own longest wall, only where the outline fills its box along those walls,
  // so the teeth stay inside them.
  let best = 0;
  let ang = 0;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!;
    const c = outer[(i + 1) % outer.length]!;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (l > best) {
      best = l;
      ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
    }
  }
  let U: Pt = [Math.cos(ang), Math.sin(ang)];
  let V: Pt = [-U[1], U[0]];
  const span = (d: Pt) => {
    const t = outer.map(([x, y]) => x * d[0] + y * d[1]);
    return [Math.min(...t), Math.max(...t)] as const;
  };
  if (span(U)[1] - span(U)[0] < span(V)[1] - span(V)[0]) [U, V] = [V, U];
  // The glass faces the viewer, wherever the board is turned, and so does the side the teeth show.
  if (nearness(U[0], U[1]) < 0) U = [-U[0], -U[1]];
  if (nearness(V[0], V[1]) < 0) V = [-V[0], -V[1]];
  const [u0s, u1s] = span(U);
  const [v0s, v1s] = span(V);
  const len = u1s - u0s;
  const across = v1s - v0s;
  if (Math.abs(signedArea(outer)) / 2 < 0.85 * len * across) return null;
  const teeth = Math.max(2, Math.round((len * mPerUnit) / 8));
  const step = len / teeth;
  const zt = z1 + Math.min(tall, 3 * lift);
  const P = (u: number, v: number, z: number) => {
    const uu = u0s + u;
    const vv = v0s + v;
    return iso(uu * U[0] + vv * V[0], uu * U[1] + vv * V[1], z);
  };
  const end: "l" | "r" = facing(V[0], V[1]) ?? "l";
  const faces: { pts: string; side: "l" | "r" | "t" | "g" }[] = [];
  for (let t = 0; t < teeth; t++) {
    const a = t * step;
    const c = a + step;
    // The slope rises toward the viewer; the glass stands at its high end.
    faces.push({ pts: poly(P(a, 0, z1), P(c, 0, zt), P(c, across, zt), P(a, across, z1)), side: "t" });
    faces.push({ pts: poly(P(a, across, z1), P(c, across, z1), P(c, across, zt)), side: end });
    faces.push({ pts: poly(P(c, 0, z1), P(c, across, z1), P(c, across, zt), P(c, 0, zt)), side: "g" });
  }
  return { faces, cap: "" };
}
