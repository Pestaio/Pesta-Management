// Pure layout for Board Town. Places every district as a parcel on an isometric board and every building on a lot.
// Same input, same output: a town never reshuffles between visits. No React, no DOM, so it runs in tests and on the server.
import { DISTRICT_SLOTS } from "./palette";
import { gridIn, hilbert, middleOf, placeNear, shapeOf, stateOf, toTiles, type Pt } from "./islands";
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
  /** Lots used on the block: 1, 2 in a row for the biggest buildings, or 4 (a square of 2 by 2) for a big real outline. */
  lots: 1 | 2 | 4;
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
  /** How far the box stands above the ground, roof and tag included, in board pixels before any tilt. */
  top: number;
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

/** A stretch of one road, in tiles: x and w across, y and d along for an avenue; the other way for a street. */
export interface Road {
  island: number;
  x: number;
  w: number;
  y: number;
  d: number;
}

/** The land under a state's part of the town, in the shape of the state. */
export interface LaidIsland {
  /** Two letter state code, or null for buildings whose state is not known. */
  state: string | null;
  /** "California", or null. */
  name: string | null;
  /** The shore, in tiles: the state's outline and its big islands. */
  rings: [number, number][][];
  /** Road under and around each city block on this island, in tiles. */
  roads: CityBlock[];
  /** Where the island's name sits, in board pixels: just below its southern shore. */
  label: [number, number];
  box: Box;
}

export interface TownLayout {
  buildings: LaidBuilding[];
  districts: LaidDistrict[];
  blocks: CityBlock[];
  /** Parks: one between each landlord and the next, so every landlord has room around them. */
  parks: CityBlock[];
  /** The land: one island per state. */
  islands: LaidIsland[];
  /** Countryside trees on land the town does not use, in tiles. Scenery only. */
  wild: [number, number][];
  /** Avenue runs (along y) and street runs (along x), in tiles, each on one island. */
  avenues: Road[];
  streets: Road[];
  /** Board size in tiles. */
  width: number;
  depth: number;
  bounds: Box;
  /** Building indexes in back to front order, for painting. */
  paintOrder: number[];
}

/**
 * How the board is looked at, past its quarter turns (turn.ts): a little more turn, up to an eighth either way, and
 * the tilt, how high above the ground the eye is. Turned no more than an eighth, the same two sides of a square
 * building face the viewer, so every drawing that picks its faces for the plain view still holds.
 */
export interface Look {
  /** Turn past the quarter turns, in degrees, from -45 to 45. */
  spin: number;
  /** Degrees above the ground: 30 is the plain board view, 90 straight down. */
  tilt: number;
}

export const PLAIN_TILT = 30;
export const TILT_MIN = 15;
export const TILT_MAX = 75;

/** The look every drawing uses right now. The board sets it before it draws (setLook); nothing else changes it. */
const now = { c: 1, s: 0, gy: 1, hz: 1, spin: 0, tilt: PLAIN_TILT, n: 0 };

/** Look at the board this way from now on. Returns true when anything changed. */
export function setLook(l: Look): boolean {
  const spin = Math.max(-45, Math.min(45, l.spin));
  const tilt = Math.max(TILT_MIN, Math.min(TILT_MAX, l.tilt));
  if (spin === now.spin && tilt === now.tilt) return false;
  const a = (spin * Math.PI) / 180;
  const e = (tilt * Math.PI) / 180;
  now.c = Math.cos(a);
  now.s = Math.sin(a);
  // The plain view is 30 degrees up: ground half as deep as it is wide, heights at their full size.
  now.gy = Math.sin(e) / 0.5;
  now.hz = Math.cos(e) / Math.cos(Math.PI / 6);
  now.spin = spin;
  now.tilt = tilt;
  now.n++;
  return true;
}

/** The look in use, and a number that changes whenever it does, for caches drawn with it. */
export const look = (): Look & { n: number } => ({ spin: now.spin, tilt: now.tilt, n: now.n });

/** Iso projection: tiles and height in pixels to screen pixels at zoom 1, as the board is looked at now. */
export function iso(x: number, y: number, z = 0): [number, number] {
  const X = x * now.c - y * now.s;
  const Y = x * now.s + y * now.c;
  return [(X - Y) * TILE, ((X + Y) * TILE * now.gy) / 2 - z * now.hz];
}

/** How far back a ground point is, as seen now: bigger is nearer the viewer. For paint order. */
export const nearness = (x: number, y: number) => x * (now.c + now.s) + y * (now.c - now.s);

/**
 * Whether a wall with this outward direction (in tiles) faces the viewer now, and which way it is lit: r like the
 * right face of a square building, l like the left.
 */
export function facing(nx: number, ny: number): "l" | "r" | null {
  const X = nx * now.c - ny * now.s;
  const Y = nx * now.s + ny * now.c;
  if (X + Y <= 0) return null;
  return X > Y ? "r" : "l";
}

/** A screen point at zoom 1, on the ground, back to tiles, as the board is looked at now. */
export function unIso(sx: number, sy: number): [number, number] {
  const a = sx / TILE;
  const b = (2 * sy) / (TILE * now.gy);
  const X = (a + b) / 2;
  const Y = (b - a) / 2;
  return [X * now.c + Y * now.s, -X * now.s + Y * now.c];
}

export function footBox(x: number, y: number, w: number, d: number, top: number): Box {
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
  lots: 1 | 2 | 4;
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

/** A real outline wider than this, in meters, gets a square of four lots, so it keeps its real proportions. */
export const BIG_OUTLINE_M = 24;

/** The widest a building's real outline is, parts included, in meters. 0 with no real outline. */
export function outlineSpan(shape: WorldTown["buildings"][number]["realShape"]): number {
  if (!shape) return 0;
  const pts = [...shape.ring, ...(shape.parts ?? []).flatMap((p) => p.ring)];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

/** A building with a big real outline takes a square of four lots. Its real shape is drawn there in place of the box. */
function roomFor(b: WorldTown["buildings"][number], s: Shape): Shape {
  if (outlineSpan(b.realShape) <= BIG_OUTLINE_M) return s;
  return { ...s, lots: 4, w: TWO, d: TWO };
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

interface Item { id: string; b: WorldTown["buildings"][number]; s: Shape }

/** One landlord's part of one island: their blocks as slots on the island, and each building's lot. */
interface Holding {
  di: number;
  park: number;
  slots: number[];
  used: boolean[][];
  placed: { it: Item; k: number; c: number; r: number }[];
  plaza: { k: number; r: number } | null;
}

/** Room left around the islands, in tiles. */
const SEA = 6;

/**
 * at: where each building is on the map of the United States (map pixels, the same projection as the state outlines),
 * from its address or its ZIP code. With it, a landlord's blocks are filled with buildings that are near each other, and
 * each block stands on the land closest to where its buildings really are. Without it, the town grows from the middle.
 */
export function layoutTown(town: Pick<WorldTown, "districts" | "buildings">, at: Record<string, [number, number]> | null = null): TownLayout {
  const byId = new Map(town.buildings.map((b) => [b.id, b]));
  const districts = [...town.districts].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const plans = districts.map((d) => {
    const items: Item[] = d.buildingIds
      .filter((id) => byId.has(id))
      .map((id) => ({ id, b: byId.get(id)!, s: roomFor(byId.get(id)!, shapeFor(byId.get(id)!.windows.length, byId.get(id)!.kind)) }));
    // Big buildings first, so they take the back of each block and hide less of the street.
    items.sort((a, b) => b.s.lots - a.s.lots || b.s.height - a.s.height || b.b.windows.length - a.b.windows.length || a.id.localeCompare(b.id));
    return { d, items };
  });
  const small = town.buildings.length <= FOUNTAIN_TOWN;
  const lotAt = (c: number, r: number) => r * LOTS_X + c;

  // One island per state, the state's buildings on it. Buildings with no known state share a round island.
  const keyOf = (it: Item) => stateOf(it.b.place) ?? "";
  const keys = [...new Set(plans.flatMap((p) => p.items.map(keyOf)))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
  const cellX = BLOCK_W + AVENUE;
  const cellY = BLOCK_D + STREET;
  const fountainDone = new Set<number>();

  // First, on each island: which landlord gets which blocks and which lots, as numbered slots.
  const plannedIslands = keys.map((key) => {
    let slot = 0;
    const holdings: Holding[] = [];
    // Where each block wants to be on the map, by slot, when the board knows where its buildings are.
    const aims: (Pt | null)[] = [];
    const mapped = !!at && plans.some((p) => p.items.some((it) => keyOf(it) === key && at[it.id]));
    for (const [di, p] of plans.entries()) {
      const items = p.items.filter((it) => keyOf(it) === key);
      if (!items.length) continue;
      // A park between each landlord and the next, so every landlord has room around them. When the board knows where
      // buildings are, the land between places gives that room instead.
      const h: Holding = { di, park: holdings.length && !mapped ? slot++ : -1, slots: [], used: [], placed: [], plaza: null };
      let from = 0;
      const newBlock = () => {
        aims[slot] = h.slots.length ? aims[h.slots[h.slots.length - 1]] : null;
        h.slots.push(slot++);
        h.used.push(Array.from({ length: PER_BLOCK }, () => false));
      };
      newBlock();
      // The lots a building takes from (c, r): one, two in a row along the avenue, or a square of four.
      const takes = (lots: 1 | 2 | 4, c: number, r: number) =>
        lots === 1 ? [lotAt(c, r)] : lots === 2 ? [lotAt(c, r), lotAt(c, r + 1)] : [lotAt(0, r), lotAt(1, r), lotAt(0, r + 1), lotAt(1, r + 1)];
      const find = (lots: 1 | 2 | 4): [number, number, number] | null => {
        for (let k = from; k < h.used.length; k++)
          for (let r = 0; r + (lots === 1 ? 1 : 2) <= LOTS_Y; r++)
            for (let c = 0; c < (lots === 4 ? 1 : LOTS_X); c++) if (takes(lots, c, r).every((l) => !h.used[k][l])) return [k, c, r];
        return null;
      };
      // Known places: buildings near each other on the map share blocks. Each group fills fresh blocks, biggest first.
      const groups: Item[][] = [];
      if (mapped) {
        const near = [...items].sort((a, b) => (at?.[a.id] ? hilbert(at[a.id]) : Infinity) - (at?.[b.id] ? hilbert(at[b.id]) : Infinity) || items.indexOf(a) - items.indexOf(b));
        let group: Item[] = [];
        let lots = 0;
        for (const it of near) {
          if (group.length && lots + it.s.lots > PER_BLOCK - 2) {
            groups.push(group);
            group = [];
            lots = 0;
          }
          group.push(it);
          lots += it.s.lots;
        }
        if (group.length) groups.push(group);
        groups.forEach((g) => g.sort((a, b) => items.indexOf(a) - items.indexOf(b)));
      } else groups.push(items);
      for (const [gi, group] of groups.entries()) {
        if (gi > 0) {
          from = h.used.length;
          newBlock();
        }
        const first = h.slots.length - 1;
        for (const it of group) {
          let spot = find(it.s.lots);
          if (!spot) {
            newBlock();
            spot = find(it.s.lots)!;
          }
          const [k, c, r] = spot;
          for (const l of takes(it.s.lots, c, r)) h.used[k][l] = true;
          h.placed.push({ it, k, c, r });
        }
        // The group's blocks aim at the middle of its buildings on the map.
        const pts = group.map((it) => at?.[it.id]).filter((p): p is [number, number] => !!p);
        const aim: Pt | null = pts.length ? [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] : null;
        for (let k = first; k < h.slots.length; k++) aims[h.slots[k]] = aim;
      }
      // A small town gets a fountain on four free lots (two rows of both columns), as close in front of its buildings
      // as they allow: in front means further down the block, toward the viewer. One per landlord.
      if (small && !fountainDone.has(di)) {
        const free = (k: number, r: number) => [0, 1].every((c) => !h.used[k][lotAt(c, r)] && !h.used[k][lotAt(c, r + 1)]);
        const look = () => {
          const spots: [number, number][] = [];
          h.used.forEach((u, k) => {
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
          h.plaza = { k, r: rank >= 100 ? rank - 100 : rank };
          fountainDone.add(di);
        }
      }
      holdings.push(h);
    }
    const shape = shapeOf(key || null);
    // The island for buildings with no known state is just big enough for them.
    const mid = middleOf(shape.rings);
    // With known places the island gets more land, so a town can sit near its real spot, not just at the middle.
    const grid = gridIn(shape.rings, slot, cellX, cellY, AVENUE, STREET, key ? 6 : 1, mapped ? 1.8 : 1.25);
    let cells = grid.cells;
    let spare = grid.spare;
    if (mapped) {
      const land = [...grid.cells, ...grid.spare];
      const targets = Array.from({ length: slot }, (_, n) => {
        const aim = aims[n];
        return aim ? toTiles([aim[0] - mid[0], aim[1] - mid[1]], grid.scale) : null;
      });
      cells = placeNear(land, targets, cellX, cellY, AVENUE, STREET);
      const used = new Set(cells.map(([i, j]) => `${i},${j}`));
      spare = land.filter(([i, j]) => !used.has(`${i},${j}`));
    }
    return { key, name: shape.name, mid, holdings, grid: { ...grid, cells, spare } };
  });

  // Then the islands on the map: each starts at its state's place, then neighbors that would touch are nudged apart,
  // so the map keeps its shape with a strait of water between states.
  const G = Math.max(1, ...plannedIslands.map((i) => i.grid.scale));
  const extent = plannedIslands.map((i) => {
    // The island's reach from its middle, back in map pixels at map scale G, with water around.
    const pts = i.grid.rings.flat().map(([x, y]) => [(x - y) / G, (x + y) / G]);
    const m = (SEA * 1.2) / G;
    return { x0: Math.min(...pts.map((p) => p[0])) - m, x1: Math.max(...pts.map((p) => p[0])) + m, y0: Math.min(...pts.map((p) => p[1])) - m, y1: Math.max(...pts.map((p) => p[1])) + m };
  });
  // A state whose town is small gets a small island, so the map is drawn closer together around its middle, by as much
  // as the smallest island is shrunk; the nudging below then opens just enough water between neighbors.
  const squeeze = Math.min(...plannedIslands.map((i) => i.grid.scale)) / G;
  const hub: Pt = [plannedIslands.reduce((s, i) => s + i.mid[0], 0) / Math.max(1, plannedIslands.length), plannedIslands.reduce((s, i) => s + i.mid[1], 0) / Math.max(1, plannedIslands.length)];
  const pos = plannedIslands.map((i) => [hub[0] + (i.mid[0] - hub[0]) * squeeze, hub[1] + (i.mid[1] - hub[1]) * squeeze] as [number, number]);
  const box = (n: number) => ({ x0: pos[n][0] + extent[n].x0, x1: pos[n][0] + extent[n].x1, y0: pos[n][1] + extent[n].y0, y1: pos[n][1] + extent[n].y1 });
  // Buildings with no known state: their island floats just off the lower right of the others.
  const lost = plannedIslands.findIndex((i) => !i.key);
  const known = plannedIslands.map((_, n) => n).filter((n) => n !== lost);
  for (let round = 0; round < 400; round++) {
    let moved = false;
    for (const a of known)
      for (const b of known) {
        if (b <= a) continue;
        const A = box(a);
        const B = box(b);
        const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
        const oy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        // Push along the shorter overlap, each island half the way, away from the other.
        if (ox < oy) {
          const dir = pos[b][0] > pos[a][0] || (pos[b][0] === pos[a][0] && b > a) ? 1 : -1;
          pos[a][0] -= (dir * (ox + 0.01)) / 2;
          pos[b][0] += (dir * (ox + 0.01)) / 2;
        } else {
          const dir = pos[b][1] > pos[a][1] || (pos[b][1] === pos[a][1] && b > a) ? 1 : -1;
          pos[a][1] -= (dir * (oy + 0.01)) / 2;
          pos[b][1] += (dir * (oy + 0.01)) / 2;
        }
      }
    if (!moved) break;
  }
  if (lost >= 0 && known.length) {
    const right = Math.max(...known.map((n) => box(n).x1));
    const bottom = Math.max(...known.map((n) => box(n).y1));
    pos[lost] = [right - extent[lost].x0, bottom - extent[lost].y1];
  }
  const origin = pos.map((p) => toTiles(p, G));
  // Shift everything so the board starts at (0, 0) with some sea on every side.
  const allPts = plannedIslands.flatMap((i, n) => i.grid.rings.flat().map(([x, y]) => [x + origin[n][0], y + origin[n][1]]));
  const minX = allPts.length ? Math.min(...allPts.map((p) => p[0])) : 0;
  const minY = allPts.length ? Math.min(...allPts.map((p) => p[1])) : 0;
  const maxX = allPts.length ? Math.max(...allPts.map((p) => p[0])) : 0;
  const maxY = allPts.length ? Math.max(...allPts.map((p) => p[1])) : 0;
  const shiftX = SEA - minX;
  const shiftY = SEA - minY;
  const width = maxX - minX + SEA * 2;
  const depth = maxY - minY + SEA * 2;

  const blocks: CityBlock[] = [];
  const parks: CityBlock[] = [];
  const buildings: LaidBuilding[] = [];
  const islands: LaidIsland[] = [];
  const avenues: Road[] = [];
  const streets: Road[] = [];
  const wild: [number, number][] = [];
  const acc = plans.map(() => ({ mine: [] as number[], own: [] as number[], trees: [] as [number, number][], fountain: null as [number, number] | null, counts: EMPTY_COUNTS }));

  plannedIslands.forEach((isl, n) => {
    const ox = origin[n][0] + shiftX;
    const oy = origin[n][1] + shiftY;
    const cellAt = (slot: number) => {
      const [i, j] = isl.grid.cells[slot] ?? isl.grid.cells[isl.grid.cells.length - 1] ?? [0, 0];
      return { x: ox + i * cellX + AVENUE, y: oy + j * cellY + STREET, w: BLOCK_W, d: BLOCK_D };
    };
    for (const h of isl.holdings) {
      const a = acc[h.di];
      if (h.park >= 0) parks.push({ ...cellAt(h.park), district: -2 });
      const mine = h.slots.map((slot) => {
        a.mine.push(blocks.length);
        blocks.push({ ...cellAt(slot), district: h.di });
        return blocks[blocks.length - 1];
      });
      for (const { it, k, c, r } of h.placed) {
        const blk = mine[k];
        const s = it.s;
        const lx = blk.x + SIDEWALK + c * LOT + (LOT * (s.lots === 4 ? 2 : 1) - s.w) / 2;
        const ly = blk.y + SIDEWALK + r * LOT + (LOT * (s.lots === 1 ? 1 : 2) - s.d) / 2;
        const cnt = countWindows(it.b.windows);
        a.counts = addCounts(a.counts, cnt);
        a.own.push(buildings.length);
        buildings.push({
          id: it.id,
          district: h.di,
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
          top: (it.b.realShape ? Math.max(s.height + s.roof, 160) : s.height + s.roof) + 12,
          box: footBox(lx, ly, s.w, s.d, (it.b.realShape ? Math.max(s.height + s.roof, 160) : s.height + s.roof) + 12),
        });
      }
      const plaza = new Set<string>();
      if (h.plaza) {
        const blk = mine[h.plaza.k];
        a.fountain = [blk.x + SIDEWALK + LOT, blk.y + SIDEWALK + (h.plaza.r + 1) * LOT];
        for (const c of [0, 1]) for (const rr of [h.plaza.r, h.plaza.r + 1]) plaza.add(`${h.plaza.k}:${lotAt(c, rr)}`);
      }
      // Lots nobody uses become small parks.
      h.used.forEach((u, k) => {
        const blk = mine[k];
        u.forEach((taken, lot) => {
          if (taken || plaza.has(`${k}:${lot}`)) return;
          const tx = blk.x + SIDEWALK + (lot % LOTS_X) * LOT;
          const ty = blk.y + SIDEWALK + Math.floor(lot / LOTS_X) * LOT;
          a.trees.push([tx + 0.55, ty + 1.45], [tx + 1.45, ty + 0.55]);
        });
      });
    }
    // Roads: around every cell the town uses. Each road line is kept as runs, merged where cells touch.
    const used = isl.grid.cells.slice(0, Math.max(0, ...isl.holdings.flatMap((h) => [...h.slots, h.park])) + 1);
    const runs = (lines: Map<number, number[]>, make: (line: number, from: number, to: number) => void) => {
      for (const [line, spots] of [...lines.entries()].sort((p, q) => p[0] - q[0])) {
        const sorted = [...new Set(spots)].sort((p, q) => p - q);
        let from = sorted[0];
        for (let t = 1; t <= sorted.length; t++)
          if (t === sorted.length || sorted[t] !== sorted[t - 1] + 1) {
            make(line, from, sorted[t - 1]);
            from = sorted[t];
          }
      }
    };
    const aLines = new Map<number, number[]>();
    const sLines = new Map<number, number[]>();
    for (const [i, j] of used) {
      for (const li of [i, i + 1]) aLines.set(li, [...(aLines.get(li) ?? []), j]);
      for (const lj of [j, j + 1]) sLines.set(lj, [...(sLines.get(lj) ?? []), i]);
    }
    runs(aLines, (i, j0, j1) => avenues.push({ island: n, x: ox + i * cellX, w: AVENUE, y: oy + j0 * cellY, d: (j1 - j0 + 1) * cellY + STREET }));
    runs(sLines, (j, i0, i1) => streets.push({ island: n, x: ox + i0 * cellX, w: (i1 - i0 + 1) * cellX + AVENUE, y: oy + j * cellY, d: STREET }));
    // Countryside: a few trees on the land the town does not use, the same ones every time.
    for (const [i, j] of isl.grid.spare.slice(0, 240)) {
      const x = ox + i * cellX + AVENUE;
      const y = oy + j * cellY + STREET;
      const h = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      wild.push([x + 1 + h * 2.5, y + 2 + h * 6], [x + 3.4 - h * 1.5, y + 6.5 - h * 3]);
      if (h > 0.5) wild.push([x + 2.2, y + 9 - h * 2]);
    }
    const rings = isl.grid.rings.map((r) => r.map(([x, y]) => [x + ox, y + oy] as [number, number]));
    const screen = rings.flat().map(([x, y]) => iso(x, y));
    const south = screen.reduce((p, q) => (q[1] > p[1] ? q : p), screen[0]);
    islands.push({
      state: isl.key || null,
      name: isl.name,
      rings,
      roads: used.map(([i, j]) => ({ x: ox + i * cellX, y: oy + j * cellY, w: cellX + AVENUE, d: cellY + STREET, district: -1 })),
      label: [south[0], south[1] + 22],
      box: { x0: Math.min(...screen.map((p) => p[0])), y0: Math.min(...screen.map((p) => p[1])), x1: Math.max(...screen.map((p) => p[0])), y1: Math.max(...screen.map((p) => p[1])) },
    });
  });

  const laid: LaidDistrict[] = plans.map((p, di) => {
    const a = acc[di];
    const mid = a.mine.length ? blocks[a.mine[Math.floor(a.mine.length / 2)]] : { x: SEA, y: SEA, w: 0, d: 0 };
    const boxes = a.mine.map((k) => footBox(blocks[k].x, blocks[k].y, blocks[k].w, blocks[k].d, 40));
    return {
      id: p.d.id,
      name: p.d.name,
      color: di % DISTRICT_SLOTS,
      blocks: a.mine,
      center: [mid.x + mid.w / 2, mid.y + mid.d / 2],
      room: BLOCK_W + BLOCK_D,
      counts: a.counts,
      buildings: a.own,
      trees: a.trees,
      fountain: a.fountain,
      box: boxes.length
        ? { x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)), x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)) }
        : footBox(mid.x, mid.y, 0, 0, 0),
    };
  });

  const paintOrder = buildings
    .map((_, i) => i)
    .sort((a, b) => {
      const A = buildings[a];
      const B = buildings[b];
      return A.x + A.w / 2 + A.y + A.d / 2 - (B.x + B.w / 2 + B.y + B.d / 2) || A.x - B.x;
    });

  // What the camera fits: every island and every building, with a little sea around.
  const boxes = [...islands.map((i) => i.box), ...buildings.map((b) => b.box)];
  const bounds = boxes.length
    ? { x0: Math.min(...boxes.map((b) => b.x0)) - 30, y0: Math.min(...boxes.map((b) => b.y0)) - 30, x1: Math.max(...boxes.map((b) => b.x1)) + 30, y1: Math.max(...boxes.map((b) => b.y1)) + 50 }
    : footBox(0, 0, width, depth, 60);

  return { buildings, districts: laid, blocks, parks, islands, wild, avenues, streets, width, depth, bounds, paintOrder };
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
