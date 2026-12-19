"use client";

import type { GeoJSONSource, LngLatBoundsLike, Map as GlMap, MapLayerMouseEvent, MapOptions } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "mapbox-gl/dist/mapbox-gl.css";
import { useEffect, useRef, useState } from "react";
import type { PackedPoints } from "@/lib/world/geo/us-map";

// The street level map. Loaded only when someone opens it, so the first screen never pays for it.
// It draws OpenStreetMap streets from OpenFreeMap with MapLibre (no key), or Mapbox when Pesta has set a Mapbox key.
// It shows the same buildings as the states map: one dot per building, grouped when they are close, sized by homes.
// A ring instead of a filled dot means the data has only the ZIP code, so the building sits at the ZIP code's center.

export type StreetSettings =
  | { kind: "open"; styles: { light: string; dark: string } }
  | { kind: "mapbox"; token: string; styles: { light: string; dark: string } };

/** MapLibre's shape. Mapbox has the same one for everything used here, apart from how cluster answers come back. */
type Lib = typeof import("maplibre-gl");

async function loadLib(kind: StreetSettings["kind"]): Promise<Lib> {
  if (kind === "mapbox") return (await import("mapbox-gl")).default as unknown as Lib;
  const m = await import("maplibre-gl");
  // The bundle may hand the library over as the module or as its default.
  return ((m as unknown as { default?: Lib }).default ?? m) as Lib;
}

/** MapLibre answers cluster questions with a promise, Mapbox with a callback. Take either. */
function either<T>(call: (cb: (err: unknown, v: T) => void) => unknown): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const r = call((err, v) => resolve(err ? null : v));
      if (r && typeof (r as Promise<T>).then === "function") (r as Promise<T>).then(resolve, () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

const SRC = "wg-buildings";
const CLUSTER_MAX = 14;

interface Colors { dot: string; halo: string; text: string; sel: string }
const LIGHT: Colors = { dot: "#134294", halo: "#ffffff", text: "#ffffff", sel: "#FDAC0F" };
const DARK: Colors = { dot: "#ffbe3d", halo: "#0a1530", text: "#0a1530", sel: "#ffffff" };

function isDark(el: Element | null): boolean {
  const t = el?.closest(".world")?.getAttribute("data-theme");
  if (t === "dark") return true;
  if (t === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function collection(P: PackedPoints): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const g = P.geo!;
  const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
  for (let i = 0; i < P.x.length; i++) {
    features.push({ type: "Feature", geometry: { type: "Point", coordinates: [g.lng[i], g.lat[i]] }, properties: { i, homes: P.homes[i], zip: P.zip[i] === "1" ? 1 : 0 } });
  }
  return { type: "FeatureCollection", features };
}

function boundsOf(P: PackedPoints, ids: number[]): LngLatBoundsLike | null {
  const g = P.geo!;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const i of ids) {
    w = Math.min(w, g.lng[i]);
    e = Math.max(e, g.lng[i]);
    s = Math.min(s, g.lat[i]);
    n = Math.max(n, g.lat[i]);
  }
  return Number.isFinite(w) ? [[w, s], [e, n]] : null;
}

/** Calm the stock Mapbox styles toward Pesta's map: soft blue water, near white land. Other styles are left alone. */
function brandStock(map: GlMap, dark: boolean, styleUrl: string) {
  if (!styleUrl.startsWith("mapbox://styles/mapbox/")) return;
  const set = (layer: string, prop: string, value: string) => {
    if (map.getLayer(layer)) {
      try {
        map.setPaintProperty(layer, prop, value);
      } catch {
        // A stock layer without that paint property; keep Mapbox's own color.
      }
    }
  };
  set("water", "fill-color", dark ? "#0b1a3d" : "#dbe5f3");
  set("land", "background-color", dark ? "#13234a" : "#f6f7fa");
}

function addBuildings(map: GlMap, P: PackedPoints, c: Colors, picked: number[], font: string[]) {
  if (map.getSource(SRC)) return;
  map.addSource(SRC, {
    type: "geojson",
    data: collection(P),
    cluster: true,
    clusterMaxZoom: CLUSTER_MAX,
    clusterRadius: 38,
    clusterProperties: { homes: ["+", ["get", "homes"]] },
  });
  map.addLayer({
    id: "wg-groups",
    type: "circle",
    source: SRC,
    filter: ["has", "point_count"],
    paint: {
      "circle-color": c.dot,
      "circle-opacity": 0.9,
      "circle-stroke-color": c.halo,
      "circle-stroke-width": 2.5,
      "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "homes"]], 0, 10, 10, 13, 40, 19, 140, 26],
    },
  });
  map.addLayer({
    id: "wg-groups-n",
    type: "symbol",
    source: SRC,
    filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": font, "text-size": 11.5, "text-allow-overlap": true },
    paint: { "text-color": c.text },
  });
  map.addLayer({
    id: "wg-one",
    type: "circle",
    source: SRC,
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": c.dot,
      // A ring for a building placed by ZIP code only, a filled dot for an exact position.
      "circle-opacity": ["case", ["==", ["get", "zip"], 1], 0.14, 0.92],
      "circle-stroke-color": ["case", ["==", ["get", "zip"], 1], c.dot, c.halo],
      "circle-stroke-width": ["case", ["==", ["get", "zip"], 1], 2, 2.5],
      "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "homes"]], 1, 6, 4, 8, 12, 13, 22, 17],
    },
  });
  map.addLayer({
    id: "wg-picked",
    type: "circle",
    source: SRC,
    filter: ["all", ["!", ["has", "point_count"]], ["in", ["get", "i"], ["literal", picked]]],
    paint: {
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": c.sel,
      "circle-stroke-width": 3.5,
      "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "homes"]], 1, 10, 4, 12, 12, 17, 22, 21],
    },
  });
}

export default function StreetMap({ settings, points: P, fitTo, picked, onPick, label }: { settings: StreetSettings; points: PackedPoints; fitTo: number[]; picked: number[]; onPick: (ids: number[]) => void; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GlMap | null>(null);
  const pickRef = useRef(onPick);
  const pickedRef = useRef(picked);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let undo = () => {};

    loadLib(settings.kind).then(
      (gl) => {
        if (gone) return;
        let dark = isDark(el);
        const style = () => (dark ? settings.styles.dark : settings.styles.light);
        // Place names in the open styles use Noto Sans; Mapbox styles carry DIN Pro.
        const font = settings.kind === "mapbox" ? ["DIN Pro Medium", "Arial Unicode MS Bold"] : ["Noto Sans Bold"];
        const b = boundsOf(P, fitTo.length ? fitTo : P.x.map((_, i) => i));
        const extra: Record<string, unknown> = settings.kind === "mapbox" ? { accessToken: settings.token, projection: "mercator" } : {};
        const map = new gl.Map({
          container: el,
          style: style(),
          // Leave out what is not set: a present but empty center reads as "nowhere".
          ...(b ? { bounds: b, fitBoundsOptions: { padding: 60, maxZoom: 16 } } : { center: [-98.5, 39.5] as [number, number], zoom: 3.2 }),
          attributionControl: false,
          maxPitch: 0,
          pitchWithRotate: false,
          dragRotate: false,
          ...extra,
        } as MapOptions);
        mapRef.current = map;
        map.touchZoomRotate.disableRotation();
        map.addControl(new gl.AttributionControl({ compact: true }), "bottom-left");
        map.addControl(new gl.NavigationControl({ showCompass: false }), "bottom-right");
        map.getCanvas().setAttribute("aria-label", `${label}. Street map. Arrow keys move, plus and minus zoom.`);

        let loaded = false;
        map.on("style.load", () => {
          brandStock(map, dark, style());
          addBuildings(map, P, dark ? DARK : LIGHT, pickedRef.current, font);
        });
        map.on("load", () => {
          loaded = true;
          setState("ready");
        });
        map.on("error", () => {
          // Before the first load an error means the map itself could not start (no access, no network).
          if (!loaded) setState("failed");
        });

        map.on("click", "wg-groups", async (e: MapLayerMouseEvent) => {
          const f = e.features?.[0];
          if (!f) return;
          const id = f.properties?.cluster_id as number;
          const count = f.properties?.point_count as number;
          const src = map.getSource(SRC) as GeoJSONSource;
          const center = (f.geometry as GeoJSON.Point).coordinates as [number, number];
          const zoom = await either<number>((cb) => (src.getClusterExpansionZoom as (id: number, cb: unknown) => unknown)(id, cb));
          if (zoom == null) return;
          if (zoom <= CLUSTER_MAX && zoom > map.getZoom() + 0.2) {
            map.easeTo({ center, zoom });
            return;
          }
          // Everything in the group sits on one spot: show the list instead of zooming forever.
          const leaves = await either<GeoJSON.Feature[]>((cb) => (src.getClusterLeaves as (id: number, n: number, o: number, cb: unknown) => unknown)(id, count, 0, cb));
          if (leaves) pickRef.current(leaves.map((l) => l.properties?.i as number));
        });
        map.on("click", "wg-one", (e: MapLayerMouseEvent) => {
          const ids = [...new Set((e.features ?? []).map((f) => f.properties?.i as number))];
          if (ids.length) pickRef.current(ids);
        });
        for (const layer of ["wg-groups", "wg-one"]) {
          map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
        }

        // Follow the app's theme: the Light, Dark and Auto button, and the device setting under Auto.
        const restyle = () => {
          const d = isDark(el);
          if (d === dark) return;
          dark = d;
          map.setStyle(style());
        };
        const mo = new MutationObserver(restyle);
        const world = el.closest(".world");
        if (world) mo.observe(world, { attributes: true, attributeFilter: ["data-theme"] });
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        mq.addEventListener("change", restyle);

        undo = () => {
          mo.disconnect();
          mq.removeEventListener("change", restyle);
          map.remove();
          mapRef.current = null;
        };
      },
      () => {
        if (!gone) setState("failed");
      },
    );

    return () => {
      gone = true;
      undo();
    };
    // The map is made once per opening; picks and fits after that move it, they do not rebuild it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, P]);

  // Outline what is picked.
  useEffect(() => {
    pickedRef.current = picked;
    const map = mapRef.current;
    if (map?.getLayer("wg-picked")) map.setFilter("wg-picked", ["all", ["!", ["has", "point_count"]], ["in", ["get", "i"], ["literal", picked]]]);
  }, [picked]);

  return (
    <div className="wg-street">
      <div ref={box} className="wg-street-map" />
      {state === "loading" && <p className="wg-street-msg" role="status">Loading the street map</p>}
      {state === "failed" && (
        <p className="wg-street-msg" role="alert">
          The street map could not load. Check the connection and try again.
        </p>
      )}
    </div>
  );
}
