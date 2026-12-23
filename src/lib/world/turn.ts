import { footBox, iso, nearness, type Box, type CityBlock, type LaidBuilding, type Road, type TownLayout } from "./layout";
import type { RealShape, ShapePart, XY } from "./geo/find-building";

// Turning the board: the whole town turned a quarter at a time around its corner, before it is drawn. The board is
// always drawn from the same corner, so turning the town shows its other sides. Four turns go all the way around.
// Any angle in between is a quarter turn here plus a little more in the look (layout.ts), at most an eighth.

/** A quarter turn count, 0 to 3. */
export type Turn = 0 | 1 | 2 | 3;

export const turnOf = (n: number): Turn => ((((Math.round(n) % 4) + 4) % 4) as Turn);

/** Any angle in degrees as the nearest quarter turn and what is left, from -45 to 45 degrees. */
export function splitAngle(deg: number): { k: Turn; spin: number } {
  const q = Math.round(deg / 90);
  return { k: turnOf(q), spin: deg - q * 90 };
}

/** A point in tiles, turned k quarters around the origin. */
export function turnPoint(x: number, y: number, k: Turn): [number, number] {
  switch (k) {
    case 1:
      return [-y, x];
    case 2:
      return [-x, -y];
    case 3:
      return [y, -x];
    default:
      return [x, y];
  }
}

function turnRect<T extends { x: number; y: number; w: number; d: number }>(r: T, k: Turn): T {
  const a = turnPoint(r.x, r.y, k);
  const b = turnPoint(r.x + r.w, r.y + r.d, k);
  const odd = k % 2 === 1;
  return { ...r, x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: odd ? r.d : r.w, d: odd ? r.w : r.d };
}

const screenBox = (pts: [number, number][]): Box => ({
  x0: Math.min(...pts.map((p) => p[0])),
  y0: Math.min(...pts.map((p) => p[1])),
  x1: Math.max(...pts.map((p) => p[0])),
  y1: Math.max(...pts.map((p) => p[1])),
});

/** The whole town turned k quarters: every place, road, tree and shore, with screen boxes and paint order made anew
 *  for the look in use, so a turn of no quarters still gives a new town to draw. */
export function turnLayout(t: TownLayout, k: Turn): TownLayout {
  const odd = k % 2 === 1;
  const pt = ([x, y]: [number, number]): [number, number] => turnPoint(x, y, k);
  const buildings: LaidBuilding[] = t.buildings.map((b) => {
    const r = turnRect(b, k);
    return { ...r, colsL: odd ? b.colsR : b.colsL, colsR: odd ? b.colsL : b.colsR, box: footBox(r.x, r.y, r.w, r.d, b.top) };
  });
  const blocks: CityBlock[] = t.blocks.map((b) => turnRect(b, k));
  const districts = t.districts.map((d) => {
    const boxes = d.blocks.map((i) => footBox(blocks[i]!.x, blocks[i]!.y, blocks[i]!.w, blocks[i]!.d, 40));
    const center = pt(d.center);
    return {
      ...d,
      center,
      trees: d.trees.map(pt),
      fountain: d.fountain ? pt(d.fountain) : null,
      box: boxes.length ? screenBox(boxes.flatMap((b) => [[b.x0, b.y0], [b.x1, b.y1]] as [number, number][])) : footBox(center[0], center[1], 0, 0, 0),
    };
  });
  const islands = t.islands.map((isl) => {
    const rings = isl.rings.map((r) => r.map(pt));
    const screen = rings.flat().map(([x, y]) => iso(x, y));
    const south = screen.reduce((p, q) => (q[1] > p[1] ? q : p), screen[0] ?? [0, 0]);
    return { ...isl, rings, roads: isl.roads.map((r) => turnRect(r, k)), label: [south[0], south[1] + 22] as [number, number], box: screen.length ? screenBox(screen) : isl.box };
  });
  // An avenue runs along y and a street along x: a quarter turn makes each the other.
  const av: Road[] = t.avenues.map((r) => turnRect(r, k));
  const st: Road[] = t.streets.map((r) => turnRect(r, k));
  const paintOrder = buildings
    .map((_, i) => i)
    .sort((a, b) => {
      const A = buildings[a]!;
      const B = buildings[b]!;
      return nearness(A.x + A.w / 2, A.y + A.d / 2) - nearness(B.x + B.w / 2, B.y + B.d / 2) || A.x - B.x;
    });
  const boxes = [...islands.map((i) => i.box), ...buildings.map((b) => b.box)];
  const bounds = boxes.length
    ? { x0: Math.min(...boxes.map((b) => b.x0)) - 30, y0: Math.min(...boxes.map((b) => b.y0)) - 30, x1: Math.max(...boxes.map((b) => b.x1)) + 30, y1: Math.max(...boxes.map((b) => b.y1)) + 50 }
    : t.bounds;
  return {
    buildings,
    districts,
    blocks,
    parks: t.parks.map((p) => turnRect(p, k)),
    islands,
    wild: t.wild.map(pt),
    avenues: odd ? st : av,
    streets: odd ? av : st,
    width: odd ? t.depth : t.width,
    depth: odd ? t.width : t.depth,
    bounds,
    paintOrder,
  };
}

/** A real building's shape turned with the town, so it stays the right way round on its lot. */
export function turnShape(s: RealShape, k: Turn): RealShape {
  if (k === 0) return s;
  // Outlines are in meters east and north, and north is the board's -y: the same turn on the board is the opposite
  // turn in meters.
  const back = turnOf(4 - k);
  const ring = (r: XY[]): XY[] => r.map(([x, y]) => turnPoint(x, y, back));
  const part = (p: ShapePart): ShapePart => ({ ...p, ring: ring(p.ring), ...(p.holes ? { holes: p.holes.map(ring) } : {}) });
  return { ...s, ring: ring(s.ring), ...(s.holes ? { holes: s.holes.map(ring) } : {}), ...(s.parts ? { parts: s.parts.map(part) } : {}) };
}

export { unIso } from "./layout";
