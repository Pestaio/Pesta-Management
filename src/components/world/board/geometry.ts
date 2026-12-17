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

export function windowPaths(b: LaidBuilding, windows: string): WindowPaths {
  const out: Record<string, string[]> = {};
  const push = (k: string, s: string) => (out[k] ??= []).push(s);
  const per = b.cols * 2;
  const cell = b.foot / b.cols;
  const X = b.x + b.foot;
  const Y = b.y + b.foot;
  const drawn = Math.min(windows.length, b.floors * per);
  for (let i = 0; i < drawn; i++) {
    const floor = Math.floor(i / per);
    const p = i % per;
    const onLeft = p < b.cols;
    const c = onLeft ? p : p - b.cols;
    const u0 = (onLeft ? b.x : b.y) + c * cell + cell * 0.22;
    const u1 = u0 + cell * 0.56;
    const z0 = 4 + floor * FLOOR;
    const z1 = z0 + 6.5;
    const at = (u: number, z: number): Pt => (onLeft ? iso(u, Y, z) : iso(X, u, z));
    const state = CODE_WINDOW[windows[i]] ?? "unknown";
    push(state, sub(at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)));
    if (state === "movingIn") push("ribbon", sub(at(u0 - cell * 0.06, z0 - 1), at(u1 + cell * 0.06, z0 - 1), at(u1 + cell * 0.06, z0 + 1.6), at(u0 - cell * 0.06, z0 + 1.6)));
    if (state === "down") {
      const [a, bb, cc, d] = [at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)];
      push("boards", `M${f(a[0])} ${f(a[1])}L${f(cc[0])} ${f(cc[1])}M${f(bb[0])} ${f(bb[1])}L${f(d[0])} ${f(d[1])}`);
    }
  }
  const res: WindowPaths = {};
  for (const k of Object.keys(out)) res[k as keyof WindowPaths] = out[k].join("");
  return res;
}
