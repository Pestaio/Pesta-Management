import { FLOOR, iso, LOT, type LaidBuilding } from "@/lib/world/layout";
import { CODE_WINDOW, type WindowState } from "@/lib/world/model";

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

/** A building drawn from its real outline and height (geo/footprint.ts), in place of the generic shape. */
export interface RealShell {
  /** Walls that face the viewer, farthest first. l: lit like the left face, r: like the right face. */
  walls: { pts: string; side: "l" | "r" }[];
  /** The roof edge all round, and the roof inside it, a little lower. */
  rim: string;
  top: string;
  /** Floor bands on the walls that show. */
  lines: string;
  /** Windows on the walls that show, left lit and right lit. Only the look of a wall: homes are not drawn here. */
  winL: string;
  winR: string;
  /** Wall height in board pixels. */
  height: number;
  /** The outline on the ground, for the shadow and the picked outline. */
  ground: string;
}

type Shape = { ring: [number, number][]; height: number };

/** Meters in one tile, at least: a house keeps a house's size beside an apartment block. */
const METERS_PER_TILE = 12;
/** Meters in one floor. */
const METERS_PER_FLOOR = 3.3;
/** Board pixels along one tile's edge, to keep height and ground at the same scale. */
const TILE_EDGE = Math.hypot(16, 8);
/** A little taller than true, so low buildings still read as buildings from above. */
const LIFT = 1.35;

function spans(r: [number, number][]) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of r) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return { w, s, e, n };
}

/**
 * Meters per tile for a whole town: the one that fits its biggest real building on its lot. Every real building uses
 * it, so they keep their true size against each other.
 */
export function realScale(items: { b: LaidBuilding; shape: Shape }[]): number {
  let per = METERS_PER_TILE;
  for (const { b, shape } of items) {
    const { w, s, e, n } = spans(shape.ring);
    const room = (b.lots === 2 ? LOT * 2 : LOT) - 0.2;
    per = Math.max(per, (e - w) / (LOT - 0.2), (n - s) / room);
  }
  return per;
}

export function realShell(b: LaidBuilding, shape: Shape, per = realScale([{ b, shape }])): RealShell {
  const r = shape.ring;
  const { w, s, e, n } = spans(r);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.d / 2;
  const mx = (w + e) / 2;
  const my = (s + n) / 2;
  const pts: Pt[] = r.map(([x, y]) => [cx + (x - mx) / per, cy + (y - my) / per]);
  const meter = TILE_EDGE / per;
  const floors = Math.max(1, Math.min(60, Math.round(shape.height / METERS_PER_FLOOR)));
  const h = Math.max(10, shape.height * meter * LIFT);
  const fh = h / floors;
  // Which way the outline runs, to know which side of each wall is outside.
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[(i + 1) % pts.length]!;
    area += x0 * y1 - x1 * y0;
  }
  const walls: { pts: string; side: "l" | "r"; depth: number }[] = [];
  const lines: string[] = [];
  const win = { l: [] as string[], r: [] as string[] };
  const quad = (a: Pt, c: Pt, t0: number, t1: number, z0: number, z1: number) => {
    const at = (t: number, z: number) => iso(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, z);
    return sub(at(t0, z0), at(t1, z0), at(t1, z1), at(t0, z1));
  };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const c = pts[(i + 1) % pts.length]!;
    const dx = c[0] - a[0];
    const dy = c[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) continue;
    const nx = area > 0 ? dy : -dy;
    const ny = area > 0 ? -dx : dx;
    // The viewer looks from +x and +y: a wall shows when it faces them.
    if (nx + ny <= 0) continue;
    const side = nx > ny ? "r" : "l";
    walls.push({ pts: poly(iso(a[0], a[1], 0), iso(c[0], c[1], 0), iso(c[0], c[1], h), iso(a[0], a[1], h)), side, depth: a[0] + a[1] + c[0] + c[1] });
    for (let f = 1; f < floors; f++) {
      const p0 = iso(a[0], a[1], f * fh);
      const p1 = iso(c[0], c[1], f * fh);
      lines.push(`M${p0[0].toFixed(1)} ${p0[1].toFixed(1)}L${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`);
    }
    // Windows about every 3.2 meters along the wall, 1.3 meters wide, when they are big enough to see.
    const meters = len * per;
    const slots = Math.floor(meters / 3.2);
    const wide = 1.3 / meters;
    if (slots < 1 || fh < 1.5 || 1.3 * meter < 0.3) continue;
    for (let f = 0; f < floors; f++) {
      const z0 = f * fh + fh * 0.3;
      const z1 = f * fh + fh * 0.78;
      for (let k = 0; k < slots; k++) {
        const t = (k + 0.5) / slots;
        win[side].push(quad(a, c, t - wide / 2, t + wide / 2, z0, z1));
      }
    }
  }
  walls.sort((p, q) => p.depth - q.depth);
  // The roof sits inside a low edge, about a meter in.
  let rad = 0;
  const [ox, oy] = [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length];
  for (const [x, y] of pts) rad += Math.hypot(x - ox, y - oy) / pts.length;
  const k = Math.max(0.7, 1 - 1 / per / Math.max(rad, 1e-6));
  const inner: Pt[] = pts.map(([x, y]) => [ox + (x - ox) * k, oy + (y - oy) * k]);
  return {
    walls: walls.map(({ pts: p, side }) => ({ pts: p, side })),
    rim: poly(...pts.map(([x, y]) => iso(x, y, h))),
    top: poly(...inner.map(([x, y]) => iso(x, y, h - Math.min(2, h * 0.04)))),
    lines: lines.join(""),
    winL: win.l.join(""),
    winR: win.r.join(""),
    height: h,
    ground: poly(...pts.map(([x, y]) => iso(x, y, 0))),
  };
}
