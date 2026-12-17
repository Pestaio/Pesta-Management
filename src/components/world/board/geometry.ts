import { FLOOR, iso, type LaidBuilding } from "@/lib/world/layout";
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
