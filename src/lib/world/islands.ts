// The land a town stands on: one island in the shape of each state its buildings are in, placed like on a map of the
// United States, with water between them. Pure and the same every time, like the rest of the layout.
import type { Place } from "./model";
import { STATE_SHAPES } from "./states-shapes";

export type Pt = [number, number];
export type Ring = Pt[];

// The first three digits of a ZIP code say the state. Each entry starts a range that runs to the next entry; null is a
// range with no state on the board (military mail, Puerto Rico and the other territories, unused numbers).
const ZIP3: [number, string | null][] = [
  [0, null], [5, "NY"], [6, null], [10, "MA"], [28, "RI"], [30, "NH"], [39, "ME"], [50, "VT"], [60, "CT"], [70, "NJ"],
  [90, null], [100, "NY"], [150, "PA"], [197, "DE"], [200, "DC"], [206, "MD"], [220, "VA"], [247, "WV"], [270, "NC"],
  [290, "SC"], [300, "GA"], [320, "FL"], [350, "AL"], [370, "TN"], [386, "MS"], [398, "GA"], [400, "KY"], [428, null],
  [430, "OH"], [459, null], [460, "IN"], [480, "MI"], [500, "IA"], [529, null], [530, "WI"], [550, "MN"], [568, null],
  [570, "SD"], [578, null], [580, "ND"], [589, null], [590, "MT"], [600, "IL"], [630, "MO"], [659, null], [660, "KS"],
  [680, "NE"], [694, null], [700, "LA"], [715, null], [716, "AR"], [730, "OK"], [750, "TX"], [800, "CO"], [817, null],
  [820, "WY"], [832, "ID"], [839, null], [840, "UT"], [848, null], [850, "AZ"], [866, null], [870, "NM"], [885, "TX"],
  [886, null], [889, "NV"], [899, null], [900, "CA"], [962, null], [967, "HI"], [969, null], [970, "OR"], [980, "WA"],
  [995, "AK"],
];

/** The state a building is in, from its state, or else from its ZIP code. Null when neither says. */
export function stateOf(place: Pick<Place, "state" | "zip">): string | null {
  const s = place.state?.trim().toUpperCase();
  if (s && STATE_SHAPES[s]) return s;
  const m = place.zip ? /^\s*(\d{3,5})(?:-\d{4})?\s*$/.exec(place.zip) : null;
  if (!m) return null;
  const p = Number(m[1].padStart(5, "0").slice(0, 3));
  let found: string | null = null;
  for (const [start, st] of ZIP3) {
    if (start > p) break;
    found = st;
  }
  return found;
}

/** Where on the map the island for buildings with no known state sits: out in the Atlantic, east of the Carolinas. */
const NOWHERE: Pt = [955, 430];

/** The outline, in map pixels, for a state, or a round island for buildings whose state is not known. */
export function shapeOf(state: string | null): { name: string | null; rings: Ring[] } {
  const s = state ? STATE_SHAPES[state] : undefined;
  if (s) return { name: s.name, rings: s.rings };
  const ring: Ring = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const r = 18 * (1 + 0.12 * Math.sin(a * 3));
    return [NOWHERE[0] + Math.cos(a) * r, NOWHERE[1] + Math.sin(a) * r * 0.8];
  });
  return { name: null, rings: [ring] };
}

const ringArea = (r: Ring) => Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2);

/** The middle of the shape's bounding box, in map pixels: the point the island grows from. */
export function middleOf(rings: Ring[]): Pt {
  const main = rings[0];
  const xs = main.map((p) => p[0]);
  const ys = main.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/**
 * Map pixels (x east, y south) to board tiles, so north stays at the top of the screen on the isometric board:
 * a tile step along x goes right and down, along y left and down.
 */
export const toTiles = ([e, s]: Pt, k: number): Pt => [((e + s) / 2) * k, ((s - e) / 2) * k];

export interface IslandGrid {
  /** Board tiles per map pixel. */
  scale: number;
  /** The outline in tiles, around the shape's middle. */
  rings: Ring[];
  /** Grid cells the town uses, in the order its blocks are handed out: [column, row]. */
  cells: Pt[];
  /** Cells on the land the town does not need: countryside. */
  spare: Pt[];
}

interface Land {
  rings: Ring[];
  /** Every grid cell on land. */
  all: Pt[];
  /** The biggest set of land cells in one piece. */
  best: Pt[];
}

/** The grid cells (cellW by cellD tiles, padW and padD of road on the far sides) that are on land at scale k. */
function landAt(shape: Ring[], k: number, cellW: number, cellD: number, padW: number, padD: number): Land {
  const mid = middleOf(shape);
  const rings = shape.map((r) => r.map(([x, y]) => toTiles([x - mid[0], y - mid[1]], k)));
  const xs = rings.flat().map((p) => p[0]);
  const ys = rings.flat().map((p) => p[1]);
  const [i0, i1] = [Math.floor(Math.min(...xs) / cellW) - 1, Math.ceil(Math.max(...xs) / cellW)];
  const [j0, j1] = [Math.floor(Math.min(...ys) / cellD) - 1, Math.ceil(Math.max(...ys) / cellD)];
  const ok = new Set<string>();
  const all: Pt[] = [];
  // A cell is on land when its corners, edge middles and center all are, with a little beach to spare. Each line of
  // sample points is checked against the shore crossings on that line, found once per line.
  const beach = 0.8;
  const edges = rings.flatMap((r) => r.map((p, n) => [p, r[(n + 1) % r.length]] as const));
  const crossings = (y: number) =>
    edges
      .filter(([[, ya], [, yb]]) => ya > y !== yb > y)
      .map(([[xa, ya], [xb, yb]]) => ((xb - xa) * (y - ya)) / (yb - ya) + xa)
      .sort((p, q) => p - q);
  const onLand = (line: number[], x: number) => {
    let n = 0;
    while (n < line.length && line[n] < x) n++;
    return n % 2 === 1;
  };
  for (let j = j0; j <= j1; j++) {
    const y0 = j * cellD - beach;
    const y1 = (j + 1) * cellD + padD + beach;
    const lines = [crossings(y0), crossings((y0 + y1) / 2), crossings(y1)];
    if (lines.every((l) => !l.length)) continue;
    for (let i = i0; i <= i1; i++) {
      const x0 = i * cellW - beach;
      const x1 = (i + 1) * cellW + padW + beach;
      const xm = (x0 + x1) / 2;
      if (lines.every((l) => onLand(l, x0) && onLand(l, xm) && onLand(l, x1))) {
        ok.add(`${i},${j}`);
        all.push([i, j]);
      }
    }
  }
  // The biggest piece of land in one piece, so every block is reachable by road.
  const seen = new Set<string>();
  let best: Pt[] = [];
  for (const start of all) {
    const key = `${start[0]},${start[1]}`;
    if (seen.has(key)) continue;
    const piece: Pt[] = [];
    const stack = [start];
    seen.add(key);
    while (stack.length) {
      const [i, j] = stack.pop()!;
      piece.push([i, j]);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = `${i + di},${j + dj}`;
        if (ok.has(n) && !seen.has(n)) {
          seen.add(n);
          stack.push([i + di, j + dj]);
        }
      }
    }
    if (piece.length > best.length) best = piece;
  }
  return { rings, all, best };
}

/** The town's cells: grown from the cell nearest the middle of its piece of land, always the nearest free cell next to it. */
function pickCells(land: Land, need: number, k: number, cellW: number, cellD: number): IslandGrid {
  const { best, all, rings } = land;
  const cx = best.reduce((s, p) => s + p[0], 0) / Math.max(1, best.length);
  const cy = best.reduce((s, p) => s + p[1], 0) / Math.max(1, best.length);
  const dist = ([i, j]: Pt) => ((i - cx) * cellW) ** 2 + ((j - cy) * cellD) ** 2;
  const inBest = new Set(best.map(([i, j]) => `${i},${j}`));
  const seed = [...best].sort((a, b) => dist(a) - dist(b) || a[0] - b[0] || a[1] - b[1])[0];
  const taken = new Set<string>();
  const front: Pt[] = seed ? [seed] : [];
  const picked: Pt[] = [];
  while (picked.length < need && front.length) {
    front.sort((a, b) => dist(a) - dist(b) || a[0] - b[0] || a[1] - b[1]);
    const c = front.shift()!;
    const key = `${c[0]},${c[1]}`;
    if (taken.has(key)) continue;
    taken.add(key);
    picked.push(c);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n: Pt = [c[0] + di, c[1] + dj];
      const nk = `${n[0]},${n[1]}`;
      if (inBest.has(nk) && !taken.has(nk)) front.push(n);
    }
  }
  // Blocks are handed out column by column, down one and up the next, so a landlord's blocks stay side by side.
  picked.sort((a, b) => a[0] - b[0] || (a[0] % 2 === 0 ? a[1] - b[1] : b[1] - a[1]));
  return { scale: k, rings, cells: picked, spare: all.filter(([i, j]) => !taken.has(`${i},${j}`)) };
}

const wantFor = (need: number, least: number, roomy: number) => Math.max(need + 2, Math.ceil(need * roomy), least);

/**
 * Scales the shape up until it holds `need` grid cells all in one piece, plus some land around them (`roomy` times
 * the cells needed, at least `least` cells), so the town has countryside around it. The shore is the state's outline.
 */
export function gridIn(shape: Ring[], need: number, cellW: number, cellD: number, padW: number, padD: number, least = 6, roomy = 1.25): IslandGrid {
  const want = wantFor(need, least, roomy);
  const area = ringArea(shape[0]) / 2;
  let k = Math.sqrt((want * cellW * cellD) / Math.max(area, 1)) * 0.95;
  for (let tries = 0; ; tries++) {
    const land = landAt(shape, k, cellW, cellD, padW, padD);
    if ((land.all.length >= want && land.best.length >= need) || tries > 80) return pickCells(land, need, k, cellW, cellD);
    k *= 1.07;
  }
}

/** The same at a given scale, for states drawn at the map's one scale. Null when the town does not fit there. */
export function gridAt(shape: Ring[], k: number, need: number, cellW: number, cellD: number, padW: number, padD: number): IslandGrid | null {
  const land = landAt(shape, k, cellW, cellD, padW, padD);
  return land.best.length >= need ? pickCells(land, need, k, cellW, cellD) : null;
}

/** Order along a Hilbert curve over the map, so places next to each other in the order are next to each other on the map. */
export function hilbert([x, y]: Pt): number {
  const n = 1024;
  let px = Math.max(0, Math.min(n - 1, Math.floor(x)));
  let py = Math.max(0, Math.min(n - 1, Math.floor(y)));
  let d = 0;
  for (let s = n / 2; s > 0; s = Math.floor(s / 2)) {
    const rx = (px & s) > 0 ? 1 : 0;
    const ry = (py & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        px = s - 1 - px;
        py = s - 1 - py;
      }
      [px, py] = [py, px];
    }
  }
  return d;
}

/**
 * Gives each block the free land cell closest to where its buildings really are (targets in island tiles). Blocks on
 * their own go first, so a lone building keeps its true spot; crowded places then grow around their middle. Blocks
 * with no known spot take the free cells closest to the others.
 */
export function placeNear(land: Pt[], targets: (Pt | null)[], cellW: number, cellD: number, padW: number, padD: number): Pt[] {
  const center = ([i, j]: Pt): Pt => [i * cellW + (cellW + padW) / 2, j * cellD + (cellD + padD) / 2];
  const free = new Map(land.map((c) => [`${c[0]},${c[1]}`, c]));
  const out: Pt[] = new Array(targets.length);
  const known = targets.map((t, n) => [t, n] as const).filter((x): x is readonly [Pt, number] => x[0] !== null);
  const near = (cellW + cellD) * 1.5;
  const crowd = known.map(([t]) => known.filter(([u]) => Math.hypot(u[0] - t[0], u[1] - t[1]) < near).length);
  const order = known.map((k, n) => ({ k, c: crowd[n] })).sort((a, b) => a.c - b.c || a.k[1] - b.k[1]);
  const take = (t: Pt, n: number) => {
    let best: Pt | null = null;
    let bestD = Infinity;
    for (const c of free.values()) {
      const [cx, cy] = center(c);
      const d = (cx - t[0]) ** 2 + (cy - t[1]) ** 2;
      if (d < bestD || (d === bestD && best && (c[0] < best[0] || (c[0] === best[0] && c[1] < best[1])))) [best, bestD] = [c, d];
    }
    if (!best) best = out.find(Boolean) ?? [0, 0];
    free.delete(`${best[0]},${best[1]}`);
    out[n] = best;
  };
  for (const { k } of order) take(k[0], k[1]);
  const placed = out.filter(Boolean).map(center);
  const hub: Pt = placed.length ? [placed.reduce((a, p) => a + p[0], 0) / placed.length, placed.reduce((a, p) => a + p[1], 0) / placed.length] : [0, 0];
  targets.forEach((t, n) => {
    if (t === null) take(hub, n);
  });
  return out;
}
