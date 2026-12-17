// Pure layout for Board Town. Places every district as a parcel on an isometric board and every building on a lot.
// Same input, same output: a town never reshuffles between visits. No React, no DOM, so it runs in tests and on the server.
import { DISTRICT_SLOTS } from "./palette";
import { addCounts, countWindows, EMPTY_COUNTS, sizeOf, type BuildingSize, type WindowCounts, type WorldTown } from "./model";

/** Half the width of one tile, in board pixels at zoom 1. */
export const TILE = 16;
/** A lot is LOT x LOT tiles. One building per lot. */
export const LOT = 2;
/** Height of one floor in board pixels. */
export const FLOOR = 11;

const SHAPE: Record<BuildingSize, { foot: number; cols: number; maxFloors: number }> = {
  house: { foot: 1.0, cols: 1, maxFloors: 2 },
  block: { foot: 1.3, cols: 3, maxFloors: 12 },
  tower: { foot: 1.45, cols: 4, maxFloors: 40 },
};

export interface Box { x0: number; y0: number; x1: number; y1: number }

export interface LaidBuilding {
  id: string;
  district: number;
  size: BuildingSize;
  /** Footprint origin and size, in tiles. */
  x: number;
  y: number;
  foot: number;
  /** Windows per visible face, per floor. Each floor shows cols windows on the left face and cols on the right. */
  cols: number;
  floors: number;
  /** Walls height in board pixels. */
  height: number;
  /** Homes that do not fit on the drawn floors. Shown as a tag, never dropped. */
  overflow: number;
  counts: WindowCounts;
  /** Screen box at zoom 1, roof and sign included. */
  box: Box;
}

export interface LaidDistrict {
  id: string;
  name: string;
  /** Color slot. Stable for a landlord within a town. */
  color: number;
  x: number;
  y: number;
  w: number;
  d: number;
  counts: WindowCounts;
  buildings: number[];
  /** Tree spots on lots no building uses, in tiles. Decoration only. */
  trees: [number, number][];
  box: Box;
}

export interface TownLayout {
  buildings: LaidBuilding[];
  districts: LaidDistrict[];
  hall: { x: number; y: number; w: number; d: number };
  /** Board size in tiles. */
  width: number;
  depth: number;
  bounds: Box;
  /** Building indexes in back to front order, for painting. */
  paintOrder: number[];
}

/** Isometric projection: tiles and height in pixels to screen pixels at zoom 1. */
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

export function shapeFor(units: number) {
  const size = sizeOf(units);
  const s = SHAPE[size];
  const perFloor = s.cols * 2;
  const floors = Math.min(s.maxFloors, Math.max(1, Math.ceil(units / perFloor)));
  const overflow = Math.max(0, units - floors * perFloor);
  const height = 6 + floors * FLOOR;
  return { size, foot: s.foot, cols: s.cols, floors, overflow, height };
}

export function layoutTown(town: Pick<WorldTown, "districts" | "buildings">): TownLayout {
  const byId = new Map(town.buildings.map((b) => [b.id, b]));
  const districts = [...town.districts].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  // Parcel sizes first.
  const parcels = districts.map((d) => {
    const ids = d.buildingIds.filter((id) => byId.has(id));
    // Tall buildings at the back so they hide less of the street.
    ids.sort((a, b) => byId.get(b)!.windows.length - byId.get(a)!.windows.length || a.localeCompare(b));
    const n = Math.max(1, ids.length);
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    return { d, ids, cols, rows, w: cols * LOT + 1, dd: rows * LOT + 1 };
  });

  // Shelf packing with one tile of road between parcels. Town Hall takes the first spot.
  const hall = { x: 1, y: 1, w: 3, d: 3 };
  const area = parcels.reduce((s, p) => s + (p.w + 1) * (p.dd + 1), (hall.w + 1) * (hall.d + 1));
  const rowWidth = Math.max(Math.ceil(Math.sqrt(area * 1.08)), ...parcels.map((p) => p.w + 2));
  let cx = hall.x + hall.w + 1;
  let cy = 1;
  let shelf = hall.d;
  let width = cx;
  const placed = parcels.map((p) => {
    if (cx + p.w > rowWidth && cx > 1) {
      cx = 1;
      cy += shelf + 1;
      shelf = 0;
    }
    const at = { x: cx, y: cy };
    cx += p.w + 1;
    shelf = Math.max(shelf, p.dd);
    width = Math.max(width, cx);
    return { ...p, ...at };
  });
  const depth = cy + shelf + 1;

  const buildings: LaidBuilding[] = [];
  const laidDistricts: LaidDistrict[] = placed.map((p, di) => {
    let counts = EMPTY_COUNTS;
    const own: number[] = [];
    p.ids.forEach((id, i) => {
      const b = byId.get(id)!;
      const s = shapeFor(b.windows.length);
      const lx = p.x + 0.5 + (i % p.cols) * LOT + (LOT - s.foot) / 2;
      const ly = p.y + 0.5 + Math.floor(i / p.cols) * LOT + (LOT - s.foot) / 2;
      const c = countWindows(b.windows);
      counts = addCounts(counts, c);
      own.push(buildings.length);
      buildings.push({
        id,
        district: di,
        size: s.size,
        x: lx,
        y: ly,
        foot: s.foot,
        cols: s.cols,
        floors: s.floors,
        height: s.height,
        overflow: s.overflow,
        counts: c,
        box: footBox(lx, ly, s.foot, s.foot, s.height + (s.size === "house" ? 12 : 4)),
      });
    });
    const trees: [number, number][] = [];
    for (let i = p.ids.length; i < p.cols * p.rows; i++) {
      const tx = p.x + 0.5 + (i % p.cols) * LOT;
      const ty = p.y + 0.5 + Math.floor(i / p.cols) * LOT;
      // Same depth, side by side on screen.
      trees.push([tx + 0.45, ty + 1.35], [tx + 1.35, ty + 0.45]);
    }
    return {
      id: p.d.id,
      name: p.d.name,
      color: di % DISTRICT_SLOTS,
      trees,
      x: p.x,
      y: p.y,
      w: p.w,
      d: p.dd,
      counts,
      buildings: own,
      box: footBox(p.x, p.y, p.w, p.dd, 40),
    };
  });

  const paintOrder = buildings
    .map((_, i) => i)
    .sort((a, b) => {
      const A = buildings[a];
      const B = buildings[b];
      return A.x + A.y - (B.x + B.y) || A.x - B.x;
    });

  const bounds = footBox(0, 0, width, depth, 60);
  return { buildings, districts: laidDistricts, hall, width, depth, bounds, paintOrder };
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
