import "server-only";

// Settings for the street map (Mapbox). Read on the server only, from the environment, never from the code.
//
//   MAPBOX_PUBLIC_TOKEN   A public token (starts with "pk."), restricted in the Mapbox account to Pesta's own web
//                         addresses. The browser needs it to draw map tiles, so it is sent to the page. It can only
//                         read map styles and tiles.
//   MAPBOX_STYLE_LIGHT    Optional. A Mapbox style for the light theme, for example a Pesta style made in Mapbox Studio.
//   MAPBOX_STYLE_DARK     Optional. The same for the dark theme.
//
// A secret token (starts with "sk.") is never sent to the browser: given one here, the street map stays off.
// Geocoding uses its own server only token, see geocode.ts.

export interface StreetMapConfig {
  token: string;
  styles: { light: string; dark: string };
}

const STYLE_URL = /^mapbox:\/\/styles\/[\w.-]+\/[\w-]+$/;

export function streetMapConfig(env: Record<string, string | undefined> = process.env): StreetMapConfig | null {
  const token = env.MAPBOX_PUBLIC_TOKEN?.trim();
  if (!token || !token.startsWith("pk.")) return null;
  const style = (v: string | undefined, fallback: string) => (v && STYLE_URL.test(v.trim()) ? v.trim() : fallback);
  return {
    token,
    styles: {
      light: style(env.MAPBOX_STYLE_LIGHT, "mapbox://styles/mapbox/light-v11"),
      dark: style(env.MAPBOX_STYLE_DARK, "mapbox://styles/mapbox/dark-v11"),
    },
  };
}
