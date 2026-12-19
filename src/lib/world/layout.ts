// Pure layout for Board Town. Places every district as a parcel on an isometric board and every building on a lot.
// Same input, same output: a town never reshuffles between visits. No React, no DOM, so it runs in tests and on the server.
import { DISTRICT_SLOTS } from "./palette";
import { addCounts, countWindows, EMPTY_COUNTS, type Archetype, type PropertyKind, type WindowCounts, type WorldTown } from "./model";

/** Half the width of one tile, in board pixels at zoom 1. */
export const TILE = 16;
/** A lot is LOT x LOT tiles. One building per lot. */
export const LOT = 2;
/** Height of one floor in board pixels. */
export const FLOOR = 11;

export interface Box { x0: number; y0: number; x1: number; y1: number }

export interface LaidBuilding {
  id: string;
  district: number;
  /** How it is drawn. See Archetype in model.ts. */
  arch: Archetype;
  kind: PropertyKind | null;
  /** Footprint origin and size, in tiles. w runs along x (the left face), d along y (the right face). */
  x: number;
  y: number;
  w: number;
  d: number;
  /** Lots used on the block: 1, or 2 for the biggest buildings. */
  lots: 1 | 2;
  /** Window columns on the left face and on the right face, per floor. */
  colsL: number;
  colsR: number;
  floors: number;
  /** Wall height in board pixels. */
  height: number;
  /** Pitched roof height in board pixels, 0 for a flat roof. */
  roof: number;
  /** Homes drawn as windows. */
  shown: number;
  /** Homes that do not fit on the drawn floors. Shown as a tag, never dropped. shown + overflow = homes. */
  overflow: number;
  counts: WindowCounts;
  /** Screen box at zoom 1, roof and tag included. */
  box: Box;
}

/** A city block, in tiles. A park has district -2. */
export interface CityBlock {
  x: number;
  y: number;
  w: number;
  d: number;
  district: number;
}

export interface LaidDistrict {
  id: string;
  name: string;
  /** Color slot. Stable for a landlord within a town. */
  color: number;
  /** The blocks this landlord holds, in order along the avenue. */
  blocks: number[];
  /** Middle of the landlord's middle block, in tiles: where the far view card sits. */
  center: [number, number];
  /** Room for the far view card, in tiles across the screen. */
  room: number;
  counts: WindowCounts;
  buildings: number[];
  /** Tree spots on lots no building uses (small parks), in tiles. */
  trees: [number, number][];
  /** A small town's fountain: the middle of a square of four free lots right in front of its buildings, in tiles. */
  fountain: [number, number] | null;
  box: Box;
}

export interface TownLayout {
  buildings: LaidBuilding[];
  districts: LaidDistrict[];
  blocks: CityBlock[];
  /** Parks: one between each landlord and the next, so every landlord has room around them. */
  parks: CityBlock[];
  /** Avenue strips (run along y) and street strips (run along x), in tiles. */
  avenues: { x: number; w: number }[];
  streets: { y: number; d: number }[];
  /** Board size in tiles. */
  width: number;
  depth: number;
  bounds: Box;
  /** Building indexes in back to front order, for painting. */
  paintOrder: number[];
}

/** Iso projection: tiles and height in pixels to screen pixels at zoom 1. */
export function iso(x: number, y: number, z = 0): [number, number] {
  return [(x - y) * TILE, ((x + y) * TILE) / 2 - z];
}

function footBox(x: number, y: number, w: number, d: number, top: number): Box {
  const a = iso(x, y, top);
  const b = iso(x + w, y, 0);
  const c = iso(x + w, y + d, 0);
  const e = iso(x, y + d, 0);
  return { x0: e[0], y0: a[1], x1: b[0], y1: c[1] };
}

export interface Shape {
  arch: Archetype;
  w: number;
  d: number;
  lots: 1 | 2;
  colsL: number;
  colsR: number;
  floors: number;
  height: number;
  roof: number;
  shown: number;
  overflow: number;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const wall = (floors: number) => 4 + floors * FLOOR;
/** Biggest footprint on one lot, and on two lots in a row along the avenue. */
const ONE = LOT - 0.2;
const TWO = LOT * 2 - 0.2;

/**
 * The building's shape from its kind and its door count, so its size on the board matches its doors.
 * One window is one home. A house or a plex repeats a home's windows; every other shape gives each home one window.
 */
export function shapeFor(doors: number, kind: PropertyKind | null = null): Shape {
  const n = Math.max(0, doors);
  if (kind === "townhomes" && n > 0) {
    // A row of attached two floor homes, one column of windows each, along the long face.
    if (n <= 5) return { arch: "row", w: ONE, d: 1.05, lots: 1, colsL: n, colsR: 1, floors: 2, height: wall(2), roof: 7, shown: n, overflow: 0 };
    const along = Math.min(n, 12);
    return { arch: "row", w: 1.05, d: TWO, lots: 2, colsL: 1, colsR: along, floors: 2, height: wall(2), roof: 7, shown: along, overflow: n - along };
  }
  if (n <= 1) return { arch: "house", w: 1.15, d: 1.35, lots: 1, colsL: 2, colsR: 2, floors: 2, height: wall(2) - 2, roof: 10, shown: n, overflow: 0 };
  if (n <= 4) return { arch: "plex", w: 1.45, d: 1.15, lots: 1, colsL: n, colsR: 1, floors: 2, height: wall(2), roof: 9, shown: n, overflow: 0 };
  // Apartments: more doors make the building both wider and taller, like a real block.
  const lots = n >= 150 ? 2 : 1;
  const perFloor = clamp(Math.round(2 * Math.sqrt(n)), 4, lots === 2 ? 24 : 14);
  const floors = Math.min(40, Math.ceil(n / perFloor));
  const shown = Math.min(n, floors * perFloor);
  const arch: Archetype = floors <= 4 ? "walkup" : floors <= 12 ? "midrise" : "highrise";
  if (lots === 2) {
    const colsL = Math.max(2, Math.round((perFloor * ONE) / (ONE + TWO)));
    return { arch, w: ONE, d: TWO, lots, colsL, colsR: perFloor - colsL, floors, height: wall(floors), roof: 0, shown, overflow: n - shown };
  }
  const colsL = Math.ceil(perFloor / 2);
  const side = clamp(0.55 + 0.17 * colsL, 1.25, ONE);
  return { arch, w: side, d: side, lots, colsL, colsR: perFloor - colsL, floors, height: wall(floors), roof: 0, shown, overflow: n - shown };
}

// The city grid. Blocks are long, like a Manhattan grid: 2 lots across, LOTS_Y lots along the avenue.
export const LOTS_X = 2;
export const LOTS_Y = 5;
export const SIDEWALK = 0.45;
export const BLOCK_W = LOTS_X * LOT + SIDEWALK * 2;
export const BLOCK_D = LOTS_Y * LOT + SIDEWALK * 2;
export const AVENUE = 2.2;
export const STREET = 1.3;
/** A town with at most this many buildings gets a fountain in front of them, on lots nobody uses. */
export const FOUNTAIN_TOWN = 12;
const PER_BLOCK = LOTS_X * LOTS_Y;

export function layoutTown(town: Pick<WorldTown, "districts" | "buildings">): TownLayout {
  const byId = new Map(town.buildings.map((b) => [b.id, b]));
  const districts = [...town.districts].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const plans = districts.map((d) => {
    const items = d.buildingIds
      .filter((id) => byId.has(id))
      .map((id) => ({ id, b: byId.get(id)!, s: shapeFor(byId.get(id)!.windows.length, byId.get(id)!.kind) }));
    // Big buildings first, so they take the back of each block and hide less of the street.
    items.sort((a, b) => b.s.lots - a.s.lots || b.s.height - a.s.height || b.b.windows.length - a.b.windows.length || a.id.localeCompare(b.id));
    return { d, items };
  });

  // Blocks are handed out one after another: each landlord's blocks side by side.
  const cellX = BLOCK_W + AVENUE;
  const cellY = BLOCK_D + STREET;
  const lotsNeeded = plans.reduce((sum, p) => sum + p.items.reduce((a, it) => a + it.s.lots, 0), 0);
  // Pick rows and columns so the board is about square: columns are narrow, rows are long. A little room for gaps.
  const estimate = Math.ceil((lotsNeeded * 1.1) / PER_BLOCK) + plans.length * 2;
  const rows = Math.max(1, Math.round(Math.sqrt((estimate * cellX) / cellY)));
  const blockAt = (k: number): CityBlock => {
    const col = Math.floor(k / rows);
    // Snake down one avenue and up the next, so a landlord's blocks stay side by side.
    const r = k % rows;
    const row = col % 2 === 0 ? r : rows - 1 - r;
    return { x: AVENUE + col * cellX, y: STREET + row * cellY, w: BLOCK_W, d: BLOCK_D, district: -1 };
  };

  const blocks: CityBlock[] = [];
  const parks: CityBlock[] = [];
  // Slots on the grid, in order: each landlord's blocks, with a park before every landlord but the first.
  let slot = 0;
  const buildings: LaidBuilding[] = [];
  const laid: LaidDistrict[] = plans.map((p, di) => {
    const own: number[] = [];
    const mine: number[] = [];
    const used: boolean[][] = [];
    let counts = EMPTY_COUNTS;
    if (di > 0) parks.push({ ...blockAt(slot++), district: -2 });
    const newBlock = () => {
      mine.push(blocks.length);
      blocks.push({ ...blockAt(slot++), district: di });
      used.push(Array.from({ length: PER_BLOCK }, () => false));
    };
    newBlock();
    const at = (c: number, r: number) => r * LOTS_X + c;
    const find = (lots: 1 | 2): [number, number, number] | null => {
      for (let k = 0; k < used.length; k++)
        for (let r = 0; r + lots <= LOTS_Y; r++)
          for (let c = 0; c < LOTS_X; c++) if (!used[k][at(c, r)] && (lots === 1 || !used[k][at(c, r + 1)])) return [k, c, r];
      return null;
    };
    for (const it of p.items) {
      let spot = find(it.s.lots);
      if (!spot) {
        newBlock();
        spot = find(it.s.lots)!;
      }
      const [k, c, r] = spot;
      used[k][at(c, r)] = true;
      if (it.s.lots === 2) used[k][at(c, r + 1)] = true;
      const blk = blocks[mine[k]];
      const s = it.s;
      const lx = blk.x + SIDEWALK + c * LOT + (LOT - s.w) / 2;
      const ly = blk.y + SIDEWALK + r * LOT + (LOT * s.lots - s.d) / 2;
      const cnt = countWindows(it.b.windows);
      counts = addCounts(counts, cnt);
      own.push(buildings.length);
      buildings.push({
        id: it.id,
        district: di,
        arch: s.arch,
        kind: it.b.kind,
        x: lx,
        y: ly,
        w: s.w,
        d: s.d,
        lots: s.lots,
        colsL: s.colsL,
        colsR: s.colsR,
        floors: s.floors,
        height: s.height,
        roof: s.roof,
        shown: s.shown,
        overflow: s.overflow,
        counts: cnt,
        box: footBox(lx, ly, s.w, s.d, s.height + s.roof + 12),
      });
    }
    // A small town gets a fountain on four free lots (two rows of both columns), as close in front of its buildings as
    // they allow: in front means further down the block, toward the viewer.
    let fountain: [number, number] | null = null;
    const plaza = new Set<string>();
    if (town.buildings.length <= FOUNTAIN_TOWN) {
      const free = (k: number, r: number) => [0, 1].every((c) => !used[k][at(c, r)] && !used[k][at(c, r + 1)]);
      const look = () => {
        const spots: [number, number][] = [];
        used.forEach((u, k) => {
          const last = Math.max(-1, ...u.map((taken, lot) => (taken ? Math.floor(lot / LOTS_X) : -1)));
          for (let r = 0; r + 1 < LOTS_Y; r++) if (free(k, r)) spots.push([k, r < last ? r + 100 : r]);
        });
        return spots;
      };
      let spots = look();
      // Every lot taken: the landlord gets one more block, their plaza.
      if (!spots.length) {
        newBlock();
        spots = look();
      }
      spots.sort((a, b) => a[1] - b[1]);
      if (spots.length) {
        const [k, rank] = spots[0];
        const r = rank >= 100 ? rank - 100 : rank;
        const blk = blocks[mine[k]];
        fountain = [blk.x + SIDEWALK + LOT, blk.y + SIDEWALK + (r + 1) * LOT];
        for (const c of [0, 1]) for (const rr of [r, r + 1]) plaza.add(`${k}:${at(c, rr)}`);
      }
    }
    // Lots nobody uses become small parks.
    const trees: [number, number][] = [];
    used.forEach((u, k) => {
      const blk = blocks[mine[k]];
      u.forEach((taken, lot) => {
        if (taken || plaza.has(`${k}:${lot}`)) return;
        const tx = blk.x + SIDEWALK + (lot % LOTS_X) * LOT;
        const ty = blk.y + SIDEWALK + Math.floor(lot / LOTS_X) * LOT;
        trees.push([tx + 0.55, ty + 1.45], [tx + 1.45, ty + 0.55]);
      });
    });
    const mid = blocks[mine[Math.floor(mine.length / 2)]];
    const boxes = mine.map((k) => footBox(blocks[k].x, blocks[k].y, blocks[k].w, blocks[k].d, 40));
    return {
      id: p.d.id,
      name: p.d.name,
      color: di % DISTRICT_SLOTS,
      blocks: mine,
      center: [mid.x + mid.w / 2, mid.y + mid.d / 2],
      room: BLOCK_W + BLOCK_D,
      counts,
      buildings: own,
      trees,
      fountain,
      box: {
        x0: Math.min(...boxes.map((b) => b.x0)),
        y0: Math.min(...boxes.map((b) => b.y0)),
        x1: Math.max(...boxes.map((b) => b.x1)),
        y1: Math.max(...boxes.map((b) => b.y1)),
      },
    };
  });

  const cols = Math.ceil(slot / rows);
  const width = AVENUE + cols * cellX;
  const depth = STREET + rows * cellY;
  const avenues = Array.from({ length: cols + 1 }, (_, c) => ({ x: c * cellX, w: AVENUE }));
  const streets = Array.from({ length: rows + 1 }, (_, r) => ({ y: r * cellY, d: STREET }));

  const paintOrder = buildings
    .map((_, i) => i)
    .sort((a, b) => {
      const A = buildings[a];
      const B = buildings[b];
      return A.x + A.w / 2 + A.y + A.d / 2 - (B.x + B.w / 2 + B.y + B.d / 2) || A.x - B.x;
    });

  return { buildings, districts: laid, blocks, parks, avenues, streets, width, depth, bounds: footBox(0, 0, width, depth, 60), paintOrder };
}

/** A grid of screen cells, so the board only looks at buildings near the camera. */
export class SpatialIndex {
  private cells = new Map<string, number[]>();
  constructor(
    private boxes: Box[],
    private cell = 384,
  ) {
    boxes.forEach((b, i) => {
      for (let gx = Math.floor(b.x0 / cell); gx <= Math.floor(b.x1 / cell); gx++)
        for (let gy = Math.floor(b.y0 / cell); gy <= Math.floor(b.y1 / cell); gy++) {
          const k = `${gx},${gy}`;
          const list = this.cells.get(k);
          if (list) list.push(i);
          else this.cells.set(k, [i]);
        }
    });
  }

  /** Indexes of boxes that touch the view, each once. */
  query(v: Box): Set<number> {
    const out = new Set<number>();
    const c = this.cell;
    for (let gx = Math.floor(v.x0 / c); gx <= Math.floor(v.x1 / c); gx++)
      for (let gy = Math.floor(v.y0 / c); gy <= Math.floor(v.y1 / c); gy++)
        for (const i of this.cells.get(`${gx},${gy}`) ?? []) {
          const b = this.boxes[i];
          if (b.x1 >= v.x0 && b.x0 <= v.x1 && b.y1 >= v.y0 && b.y0 <= v.y1) out.add(i);
        }
    return out;
  }
}
