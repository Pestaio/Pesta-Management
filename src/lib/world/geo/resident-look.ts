import "server-only";
import type { RealPoint, RealSettings } from "@/components/world/map/RealMap";
import type { ResidentBuilding } from "../model";
import { topOf, type RealShape } from "./find-building";
import { locate } from "./locate";
import { realPositions, realShapes } from "./positions";
import { OPEN_STYLES, satelliteConfig, streetMapConfig } from "./street-map";

// What a resident's portal draws of their building, beyond what the data gives: its real shape and height, and where it
// stands on the real map. Both come from the same map lookups the office board uses, so the resident sees the building
// the office sees. Either can be missing (a made-up demo address, or one the map does not have): the portal then draws
// what it knows and says nothing it does not.

/** The real map's styles and satellite photos, as Pesta set them. */
export function realMapSettings(): RealSettings {
  const street = streetMapConfig();
  const styles = street?.kind === "open" ? street.styles : OPEN_STYLES;
  return { styles: { light: styles.light, dark: styles.dark }, satellite: satelliteConfig() };
}

export interface ResidentLook {
  shape: RealShape | null;
  /** area: only the neighborhood is shown, because the demo's address is made up ("demo") or the map does not have
   *  this address ("zip"): the point is the ZIP code's center and no building is marked. */
  real: { settings: RealSettings; point: RealPoint; area?: "demo" | "zip" } | null;
}

export async function residentLook(orgId: string, b: ResidentBuilding): Promise<ResidentLook> {
  const one = [{ id: b.id, name: b.name, address: b.address, place: b.place }];
  const [found, shapes] = await Promise.all([realPositions(orgId, one, { waitMs: 1500 }), realShapes(orgId, one, { waitMs: 1500 })]);
  const shape = shapes[b.id] ?? null;
  const at = found[b.id]?.at;
  if (!at) {
    // The ZIP code's center is a public fact, never a stranger's roof: the map shows the neighborhood around it.
    const z = locate(b.place);
    if (!z) return { shape, real: null };
    const point: RealPoint = { id: b.id, name: b.name, address: b.address, lat: z.lat, lng: z.lng, on: "street", area: true };
    return { shape, real: { settings: realMapSettings(), point, area: orgId === "demo-org" ? "demo" : "zip" } };
  }
  const tall = shape ? { shaped: true, roof: shape.roofShape ?? ("flat" as const), ...(shape.floors ? { floors: shape.floors, top: topOf(shape) } : {}) } : {};
  return { shape, real: { settings: realMapSettings(), point: { id: b.id, name: b.name, address: b.address, lat: at.lat, lng: at.lng, on: at.on, ...tall } } };
}
