// Draws the United States for the Map view from the Census outlines in us-atlas. It is real work (about a third of a
// second on a small server), and the country does not change, so scripts/gen-us-shapes.ts does it once and writes the
// result to us-shapes.json. The app reads that file; it comes here only to find the state a loose point falls in.

import { geoAlbersUsa, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Geometry, MultiLineString } from "geojson";
import { feature, mesh } from "topojson-client";
import { presimplify, quantile, simplify } from "topojson-simplify";
import type { GeometryCollection, Topology } from "topojson-specification";
import states10m from "us-atlas/states-10m.json";

export const MAP_W = 975;
export const MAP_H = 610;

export const USPS: Record<string, string> = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL",
  "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME",
  "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH",
  "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI",
  "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI",
  "56": "WY", "60": "AS", "66": "GU", "69": "MP", "72": "PR", "78": "VI",
};

export const projection = geoAlbersUsa().scale(1300).translate([MAP_W / 2, MAP_H / 2]);

export interface StateShape {
  code: string;
  name: string;
  d: string;
  /** Label point, and the shape's box [x0, y0, x1, y1], in map pixels. */
  at: [number, number];
  box: [number, number, number, number];
}

export interface UsShapes {
  states: StateShape[];
  /** Borders between states, drawn once as one path. */
  borders: string;
  nation: string;
}

type Topo = Topology<{ states: GeometryCollection<{ name: string }>; nation: GeometryCollection }>;
export type StateFeature = Feature<Geometry, { name: string }>;

function outlines(): { topo: Topo; features: StateFeature[] } {
  // Keep about a third of the outline points: still crisp when zoomed into one state, a third of the bytes.
  const pre = presimplify(structuredClone(states10m) as unknown as Topo);
  const topo = simplify(pre, quantile(pre, 0.35)) as Topo;
  return { topo, features: (feature(topo, topo.objects.states) as FeatureCollection<Geometry, { name: string }>).features };
}

let kept: StateFeature[] | null = null;
/** The states as areas on the globe, to find which one a point is in. */
export const stateFeatures = (): StateFeature[] => (kept ??= outlines().features);

export function drawUsShapes(): UsShapes {
  const path = geoPath(projection).digits(1);
  const { topo, features } = outlines();
  const borderMesh = mesh(topo, topo.objects.states, (a, b) => a !== b) as MultiLineString;
  const nation = feature(topo, topo.objects.nation) as FeatureCollection;
  const r = (n: number) => Math.round(n);
  const states: StateShape[] = [];
  for (const f of features) {
    const d = path(f);
    if (!d) continue;
    const [cx, cy] = path.centroid(f);
    const [[x0, y0], [x1, y1]] = path.bounds(f);
    states.push({ code: USPS[String(f.id)] ?? "", name: f.properties.name, d, at: [r(cx), r(cy)], box: [r(x0), r(y0), r(x1), r(y1)] });
  }
  return { states, borders: path(borderMesh) ?? "", nation: path(nation) ?? "" };
}
