import "server-only";
import { buildingLabel } from "../building-name";
import { geoContains } from "d3-geo";
import { countWindows, KIND_LABEL, type WorldTown } from "../model";
import { locate } from "./locate";
import shapesJson from "./us-shapes.json";
import { MAP_H, MAP_W, projection, stateFeatures, USPS, type StateShape, type UsShapes } from "./us-shapes-draw";

// The United States map for the Map view. Built on the server: the state shapes are drawn ahead (us-shapes.json) and every building
// becomes a point in the same projection, so the browser only draws and zooms. Alaska and Hawaii sit in their usual
// insets (Albers USA). Places outside it, such as Puerto Rico, are counted, never dropped silently.

export { MAP_H, MAP_W };

export interface MapState extends StateShape {
  buildings: number;
  homes: number;
  /** Buildings here whose number of homes is not known: then homes is no full count. */
  unsure: number;
}

export interface MapPoint {
  id: string;
  x: number;
  y: number;
  lat: number;
  lng: number;
  homes: number;
  /** False when the data has no count of this building's homes: homes is then 0 and must not be shown as a number. */
  homesKnown: boolean;
  occupied: number;
  forRent: number;
  address: string;
  /** "San Diego, CA 92109", from the data. Empty when the data has none of it. */
  where: string;
  kind: string | null;
  landlord: string;
  manager: string;
  /** "zip" means the dot sits at the ZIP code's center, not the exact address. */
  precision: "address" | "zip";
}

export interface PortfolioMap {
  states: MapState[];
  /** Borders between states, drawn once as one path. */
  borders: string;
  nation: string;
  points: MapPoint[];
  /** Buildings the map cannot place: no position and no known ZIP code in the data. */
  noLocation: { id: string; address: string; landlord: string; manager: string }[];
  /** Buildings with a position the map has no room for (outside the 50 states and DC). */
  outside: { id: string; address: string; where: string }[];
}

const SHAPES = shapesJson as unknown as UsShapes;
const CODES = new Set(SHAPES.states.map((x) => x.code));

function where(b: WorldTown["buildings"][number]): string {
  const p = b.place;
  const cityState = [p.city, p.state].filter(Boolean).join(", ");
  return [cityState, p.zip].filter(Boolean).join(" ");
}

/** One or many towns (the company view) on one map. */
export function portfolioMap(towns: WorldTown[]): PortfolioMap {
  const points: MapPoint[] = [];
  const noLocation: PortfolioMap["noLocation"] = [];
  const outside: PortfolioMap["outside"] = [];
  const perState = new Map<string, { buildings: number; homes: number; unsure: number }>();

  for (const town of towns) {
    const landlordOf = new Map<string, string>();
    for (const d of town.districts) for (const id of d.buildingIds) landlordOf.set(id, d.name);
    for (const b of town.buildings) {
      const landlord = landlordOf.get(b.id) ?? "";
      const g = locate(b.place);
      if (!g) {
        noLocation.push({ id: b.id, address: buildingLabel(b), landlord, manager: town.manager.name });
        continue;
      }
      const xy = projection([g.lng, g.lat]);
      if (!xy) {
        outside.push({ id: b.id, address: buildingLabel(b), where: where(b) });
        continue;
      }
      const c = countWindows(b.windows);
      // The state comes from the data when it names one the map knows, otherwise from where the point falls.
      let code = b.place.state?.toUpperCase() ?? "";
      if (!CODES.has(code)) code = USPS[String(stateFeatures().find((f) => geoContains(f, [g.lng, g.lat]))?.id)] ?? "";
      if (code) {
        const s = perState.get(code) ?? { buildings: 0, homes: 0, unsure: 0 };
        s.buildings++;
        s.homes += c.total;
        s.unsure += c.unsure;
        perState.set(code, s);
      }
      points.push({
        id: b.id,
        x: Math.round(xy[0] * 10) / 10,
        y: Math.round(xy[1] * 10) / 10,
        lat: g.lat,
        lng: g.lng,
        homes: c.total,
        homesKnown: c.unsure === 0,
        occupied: c.occupied,
        forRent: c.forRent,
        address: buildingLabel(b),
        where: where(b),
        kind: b.kind ? KIND_LABEL[b.kind] : null,
        landlord,
        manager: town.manager.name,
        precision: g.precision,
      });
    }
  }

  const states: MapState[] = SHAPES.states.map((shape) => {
    const n = perState.get(shape.code);
    return { ...shape, buildings: n?.buildings ?? 0, homes: n?.homes ?? 0, unsure: n?.unsure ?? 0 };
  });

  // Big homes last, so small dots are not hidden under them.
  points.sort((a, b) => b.homes - a.homes);
  return { states, borders: SHAPES.borders, nation: SHAPES.nation, points, noLocation, outside };
}

/**
 * The points packed into columns for the browser: numbers in arrays, repeated words (cities, landlords, managers,
 * kinds) as indexes into short tables. A 3,800 building company map is about a fifth of the size of plain objects.
 */
export interface PackedPoints {
  x: number[];
  y: number[];
  homes: number[];
  occupied: number[];
  forRent: number[];
  address: string[];
  where: number[];
  kind: number[];
  landlord: number[];
  manager: number[];
  /** "1" where the dot sits at the ZIP code's center, "0" where the data has the exact position. */
  zip: string;
  /** "1" where the data has no count of the building's homes. */
  unsure: string;
  tables: { where: string[]; kind: string[]; landlord: string[]; manager: string[] };
  /** Latitude and longitude, to 5 decimals (about a meter), only when the street map is on. */
  geo?: { lat: number[]; lng: number[] };
}

export function packPoints(points: MapPoint[], opts: { geo?: boolean } = {}): PackedPoints {
  const tables = { where: [] as string[], kind: [] as string[], landlord: [] as string[], manager: [] as string[] };
  const idx = (t: keyof typeof tables, v: string | null) => {
    if (v == null) return -1;
    const list = tables[t];
    let i = list.indexOf(v);
    if (i < 0) i = list.push(v) - 1;
    return i;
  };
  const out: PackedPoints = { x: [], y: [], homes: [], occupied: [], forRent: [], address: [], where: [], kind: [], landlord: [], manager: [], zip: "", unsure: "", tables };
  const geo = opts.geo ? { lat: [] as number[], lng: [] as number[] } : undefined;
  const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
  for (const p of points) {
    if (geo) {
      geo.lat.push(r5(p.lat));
      geo.lng.push(r5(p.lng));
    }
    out.x.push(p.x);
    out.y.push(p.y);
    out.homes.push(p.homes);
    out.occupied.push(p.occupied);
    out.forRent.push(p.forRent);
    out.address.push(p.address);
    out.where.push(idx("where", p.where || null));
    out.kind.push(idx("kind", p.kind));
    out.landlord.push(idx("landlord", p.landlord || null));
    out.manager.push(idx("manager", p.manager || null));
    out.zip += p.precision === "zip" ? "1" : "0";
    out.unsure += p.homesKnown ? "0" : "1";
  }
  if (geo) out.geo = geo;
  return out;
}
