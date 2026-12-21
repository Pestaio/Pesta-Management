import "server-only";

// Settings for the street map. Read on the server only, from the environment, never from the code.
//
// With nothing set, the street map is on: it draws OpenStreetMap streets from OpenFreeMap, which needs no key and no
// account. Streets, parks, water and place names, not satellite photos.
//
//   STREET_MAP_STYLE_LIGHT  Optional. Another map style for the light theme (an https address of a MapLibre style).
//   STREET_MAP_STYLE_DARK   Optional. The same for the dark theme.
//   STREET_MAP              Optional. "off" turns the street map off.
//
// Mapbox, when Pesta has an account for it:
//   MAPBOX_PUBLIC_TOKEN   A public token (starts with "pk."), restricted in the Mapbox account to Pesta's own web
//                         addresses. The browser needs it to draw map tiles, so it is sent to the page. It can only
//                         read map styles and tiles. With it set, the street map uses Mapbox instead.
//   MAPBOX_STYLE_LIGHT    Optional. A Mapbox style for the light theme, for example a Pesta style made in Mapbox Studio.
//   MAPBOX_STYLE_DARK     Optional. The same for the dark theme.
//
// A secret token (starts with "sk.") is never sent to the browser: given one here, it is ignored.
// Geocoding uses its own server only token, see geocode.ts.

export type StreetMapConfig =
  | { kind: "open"; styles: { light: string; dark: string } }
  | { kind: "mapbox"; token: string; styles: { light: string; dark: string } };

const MAPBOX_STYLE = /^mapbox:\/\/styles\/[\w.-]+\/[\w-]+$/;
const OPEN_STYLE = /^https:\/\/[\w.-]+(:\d+)?\/[\w./%-]*(\?[\w.=&%-]*)?$/;

export const OPEN_STYLES = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

export function streetMapConfig(env: Record<string, string | undefined> = process.env): StreetMapConfig | null {
  if (env.STREET_MAP?.trim().toLowerCase() === "off") return null;
  const token = env.MAPBOX_PUBLIC_TOKEN?.trim();
  if (token && token.startsWith("pk.")) {
    const style = (v: string | undefined, fallback: string) => (v && MAPBOX_STYLE.test(v.trim()) ? v.trim() : fallback);
    return {
      kind: "mapbox",
      token,
      styles: {
        light: style(env.MAPBOX_STYLE_LIGHT, "mapbox://styles/mapbox/light-v11"),
        dark: style(env.MAPBOX_STYLE_DARK, "mapbox://styles/mapbox/dark-v11"),
      },
    };
  }
  const style = (v: string | undefined, fallback: string) => (v && OPEN_STYLE.test(v.trim()) ? v.trim() : fallback);
  return { kind: "open", styles: { light: style(env.STREET_MAP_STYLE_LIGHT, OPEN_STYLES.light), dark: style(env.STREET_MAP_STYLE_DARK, OPEN_STYLES.dark) } };
}

// Satellite photos for the real map (RealMap.tsx). With nothing set, the US Geological Survey's aerial photos from
// The National Map: public domain, no key, no account, the whole United States.
//
//   SATELLITE_TILES        Optional. Another photo source: an https address with {z}, {x} and {y} in it.
//   SATELLITE_ATTRIBUTION  Optional. The credit line that source asks for.
//   SATELLITE_MAXZOOM      Optional. The closest zoom that source has photos for (the map enlarges past it).
// With a Mapbox public token set (above), Mapbox's own satellite photos are used instead.

export interface SatelliteConfig {
  tiles: string;
  attribution: string;
  maxzoom: number;
  tileSize: 256 | 512;
}

export const USGS_SATELLITE: SatelliteConfig = {
  tiles: "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
  attribution: "Photos: USDA, USGS The National Map",
  maxzoom: 16,
  tileSize: 256,
};

const TILE_URL = /^https:\/\/[\w.-]+(:\d+)?\/[\w./%{}@-]*(\?[\w.=&%{}-]*)?$/;

export function satelliteConfig(env: Record<string, string | undefined> = process.env): SatelliteConfig {
  const own = env.SATELLITE_TILES?.trim();
  if (own && TILE_URL.test(own) && own.includes("{z}") && own.includes("{x}") && own.includes("{y}")) {
    const z = Number(env.SATELLITE_MAXZOOM);
    return { tiles: own, attribution: (env.SATELLITE_ATTRIBUTION ?? "").trim().slice(0, 120) || "Satellite photos", maxzoom: Number.isInteger(z) && z >= 10 && z <= 22 ? z : 19, tileSize: 256 };
  }
  const token = env.MAPBOX_PUBLIC_TOKEN?.trim();
  if (token && token.startsWith("pk.")) {
    return { tiles: `https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token=${encodeURIComponent(token)}`, attribution: "© Mapbox © Maxar", maxzoom: 22, tileSize: 512 };
  }
  return USGS_SATELLITE;
}
