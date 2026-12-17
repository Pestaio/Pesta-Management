import "server-only";
import zips from "us-zips";
import type { Place } from "../model";

/**
 * Where a building sits on the map, and how sure we are.
 *   address: the data has an exact position (a stored geocode).
 *   zip:     only the ZIP code is known, so the dot sits at the ZIP code's center. The card says so.
 * No position and no known ZIP code means no dot: the building is counted as having no location. Never a guess.
 */
export interface GeoPoint {
  lat: number;
  lng: number;
  precision: "address" | "zip";
}

const ZIP_TABLE = zips as Record<string, { latitude: number; longitude: number } | undefined>;

/** "92109", "92109-1234" and "2108" (a lost leading zero) all read as a five digit ZIP code. */
export function zip5(raw: string | null): string | null {
  if (!raw) return null;
  const m = /^\s*(\d{3,5})(?:-\d{4})?\s*$/.exec(raw);
  return m ? m[1].padStart(5, "0") : null;
}

export function locate(place: Place): GeoPoint | null {
  if (place.lat != null && place.lng != null && Number.isFinite(place.lat) && Number.isFinite(place.lng)) {
    if (Math.abs(place.lat) <= 90 && Math.abs(place.lng) <= 180) return { lat: place.lat, lng: place.lng, precision: "address" };
  }
  const z = zip5(place.zip);
  const hit = z ? ZIP_TABLE[z] : undefined;
  return hit ? { lat: hit.latitude, lng: hit.longitude, precision: "zip" } : null;
}
