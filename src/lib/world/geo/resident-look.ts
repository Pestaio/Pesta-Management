import "server-only";
import type { RealPoint, RealSettings } from "@/components/world/map/RealMap";
import type { ResidentBuilding } from "../model";
import { topOf, type RealShape } from "./find-building";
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
  real: { settings: RealSettings; point: RealPoint } | null;
}

export async function residentLook(orgId: string, b: ResidentBuilding): Promise<ResidentLook> {
  const one = [{ id: b.id, name: b.name, address: b.address, place: b.place }];
  const [found, shapes] = await Promise.all([realPositions(orgId, one, { waitMs: 1500 }), realShapes(orgId, one, { waitMs: 1500 })]);
  const shape = shapes[b.id] ?? null;
  const at = found[b.id]?.at;
  if (!at) return { shape, real: null };
  const tall = shape ? { shaped: true, roof: shape.roofShape ?? ("flat" as const), ...(shape.floors ? { floors: shape.floors, top: topOf(shape) } : {}) } : {};
  return { shape, real: { settings: realMapSettings(), point: { id: b.id, name: b.name, address: b.address, lat: at.lat, lng: at.lng, on: at.on, ...tall } } };
}
