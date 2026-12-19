import "server-only";
import { geoAlbersUsa } from "d3-geo";
import type { WorldBuilding } from "../model";
import { locate } from "./locate";
import { MAP_H, MAP_W } from "./us-map";

// Where each building is on the map of the United States, for the town board: from its stored position, else the
// center of its ZIP code. Same projection as the state outlines the board draws (Albers USA, 975 by 610). A building
// with neither, or outside the 50 states and DC, has no point and the board places it without one.

const projection = geoAlbersUsa().scale(1300).translate([MAP_W / 2, MAP_H / 2]);

export function boardPoints(buildings: Pick<WorldBuilding, "id" | "place">[]): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const b of buildings) {
    const g = locate(b.place);
    const xy = g ? projection([g.lng, g.lat]) : null;
    if (xy) out[b.id] = [Math.round(xy[0] * 10) / 10, Math.round(xy[1] * 10) / 10];
  }
  return out;
}
