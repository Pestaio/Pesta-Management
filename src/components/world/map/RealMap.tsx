"use client";

import type { GeoJSONFeature, GeoJSONSource, Map as GlMap, MapLayerMouseEvent, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openBuilding } from "../card/url";
import { useRouter } from "next/navigation";
import { pickRealBuilding, setRealFloors, setRealRoof } from "@/lib/world/actions";
import { centerOf, covers, MAX_FLOORS, inPoly, matchBuilding, meters, partsCover, partsOf, type LngLat, type MapNumber, type MapOutline, type Match, type Poly } from "@/lib/world/geo/find-building";

// The real map: each building at its real address, as its real shape and height, on satellite photos or on the
// street map, on a globe that you can turn. Loaded only when someone opens it, so the board never pays for it.
//
// Shapes and heights are OpenStreetMap's (from OpenFreeMap's tiles). A building is found by its house number on its
// street, near the position its address gave, and drawn in gold. When the map has no outline for it, a pin stands at
// its address and the list says so. Nothing is guessed: no outline is borrowed from a neighbor.

export interface RealPoint {
  id: string;
  name: string | null;
  address: string;
  lat: number;
  lng: number;
  /** "street": the position is on the street in front of the number. "roof": it is on the building. */
  on: "street" | "roof";
  /** Floors, when World knows them (from the map or from the office), and the roof that gives, in meters. */
  floors?: number;
  top?: number;
  /** World keeps this building's shape, so its floors can be set before the map is zoomed in. */
  shaped?: boolean;
  /** The roof's form as World draws it on the board. */
  roof?: "flat" | "pitched" | "sawtooth";
  /** Only the area is known (a ZIP code's center): the map shows the neighborhood and never marks a building. */
  area?: boolean;
}

export interface RealSettings {
  styles: { light: string; dark: string };
  satellite: { tiles: string; attribution: string; maxzoom: number; tileSize: 256 | 512 };
}

type Lib = typeof import("maplibre-gl");

const OMT = "openmaptiles";
const GOLD = "#FDAC0F";
const GOLD_DARK = "#b87700";

async function loadLib(): Promise<Lib> {
  const m = await import("maplibre-gl");
  return ((m as unknown as { default?: Lib }).default ?? m) as Lib;
}

function isDark(el: Element | null): boolean {
  const t = el?.closest(".world")?.getAttribute("data-theme");
  if (t === "dark") return true;
  if (t === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The outline a little wider, so the gold walls stand just outside the plain ones and never flicker against them. */
function widen(poly: Poly, by: number): Poly {
  const r = poly[0]!;
  let cx = 0, cy = 0;
  for (const [x, y] of r) {
    cx += x;
    cy += y;
  }
  cx /= r.length;
  cy /= r.length;
  return poly.map((ring) =>
    ring.map(([x, y]) => {
      const d = meters([x, y], [cx, cy]) || 1;
      const s = 1 + by / d;
      return [cx + (x - cx) * s, cy + (y - cy) * s] as [number, number];
    }),
  );
}

type Part = { poly: Poly; height: number; base: number };
/** A building found on the map, with the parts inside it that have their own heights. */
type Found = Match & { parts: Part[]; partsOnly: boolean };

function outlinesOf(map: GlMap): MapOutline[] {
  return map.querySourceFeatures(OMT, { sourceLayer: "building" }).map((f) => ({
    polys: polysOf(f),
    height: Number(f.properties?.render_height) || 0,
    base: Number(f.properties?.render_min_height) || 0,
  }));
}

function withParts(m: Match, outlines: MapOutline[]): Found {
  const parts = m.poly ? partsOf(m.poly, outlines) : [];
  return { ...m, parts, partsOnly: !!m.poly && partsCover(m.poly, parts) };
}

/** The corners of a box around an outline, to tell a whole building from one of its parts. */
function spanOf(poly: Poly): [LngLat, LngLat] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of poly[0]!) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return [[w, s], [e, n]];
}

function polysOf(f: GeoJSONFeature): Poly[] {
  const g = f.geometry;
  if (g.type === "Polygon") return [g.coordinates as Poly];
  if (g.type === "MultiPolygon") return g.coordinates as Poly[];
  return [];
}

/** Find a building's outline among the map's tiles. null: its tiles are not loaded yet, look again later. */
function findBuilding(map: GlMap, p: RealPoint): Found | null {
  const outlines = outlinesOf(map);
  if (!covers([p.lng, p.lat], outlines)) return null;
  const numbers: MapNumber[] = [];
  for (const f of map.querySourceFeatures(OMT, { sourceLayer: "housenumber" })) {
    if (f.geometry.type === "Point") numbers.push({ n: String(f.properties?.housenumber ?? ""), at: f.geometry.coordinates as LngLat });
  }
  return withParts(matchBuilding(p, numbers, outlines), outlines);
}

function label(p: { name: string | null; address: string }) {
  return p.name ?? p.address;
}

const notSaved = () => ({ ok: false as const, problem: "That did not save. Check your internet and try again." });

type Unplaced = { id: string; name: string | null; address: string };

/** compact: one building in a small frame (the resident portal): no Earth view and no list of buildings.
 *  you: the words on that building's pin in place of its name ("You live here"), with a button back to it. */
export default function RealMap({ settings: givenSettings, points: givenPoints, title, missing, unplaced = [], canPick = false, compact = false, you }: { settings: RealSettings; points: RealPoint[]; title: string; missing: string | null; unplaced?: Unplaced[]; canPick?: boolean; compact?: boolean; you?: string }) {
  const router = useRouter();
  // A page refresh sends the same buildings as new objects. The map is made again only when a building or its place
  // really changed, so saving floors or a roof never throws the person back to the start.
  const placesKey = JSON.stringify(givenPoints.map((p) => [p.id, p.name, p.address, p.lat, p.lng, p.on, p.area, p.shaped]));
  const settingsKey = JSON.stringify(givenSettings);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const points = useMemo(() => givenPoints, [placesKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const settings = useMemo(() => givenSettings, [settingsKey]);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GlMap | null>(null);
  const found = useRef(new Map<string, Found>());
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [photo, setPhoto] = useState(true);
  const [earth, setEarth] = useState(false);
  const [shown, setShown] = useState<Record<string, "outline" | "pin">>({});
  const photoRef = useRef(photo);
  // Tap your building: the building being picked, and what happened.
  const [picking, setPicking] = useState<(Unplaced & { at: boolean }) | null>(null);
  const [pickSay, setPickSay] = useState<{ text: string; bad: boolean } | null>(null);
  const pickingRef = useRef<(Unplaced & { at: boolean }) | null>(null);
  const redraw = useRef<() => void>(() => undefined);
  // Floors the office set: the gold building is drawn this tall, whatever height the map tiles give.
  const [floors, setFloors] = useState<Record<string, number>>(() => Object.fromEntries(points.flatMap((p) => (p.floors ? [[p.id, p.floors]] : []))));
  const [roofs, setRoofs] = useState<Record<string, "flat" | "pitched" | "sawtooth">>(() => Object.fromEntries(points.flatMap((p) => (p.roof ? [[p.id, p.roof]] : []))));
  const tops = useRef<Record<string, number>>(Object.fromEntries(points.flatMap((p) => (p.top ? [[p.id, p.top]] : []))));

  const home = useCallback((map: GlMap, animate: boolean) => {
    const move = animate && !still() ? "flyTo" : "jumpTo";
    if (points.length === 0) {
      map[move]({ center: [-98.5, 39.5], zoom: 2.2, pitch: 0, bearing: 0 });
      return;
    }
    if (points.length === 1) {
      const f = found.current.get(points[0]!.id);
      const area = !!points[0]!.area;
      map[move]({ center: f?.at ?? [points[0]!.lng, points[0]!.lat], zoom: area ? 14 : 17.6, pitch: area ? 45 : 62, bearing: -24, ...(animate && compact && !still() ? { duration: 5000 } : {}) });
      return;
    }
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const p of points) {
      w = Math.min(w, p.lng);
      e = Math.max(e, p.lng);
      s = Math.min(s, p.lat);
      n = Math.max(n, p.lat);
    }
    // Worked out here, not by the library: on the globe its fit can land far out.
    const lat = (s + n) / 2;
    const span = Math.max(60, meters([w, lat], [e, lat]), meters([w, s], [w, n]));
    const c = map.getContainer();
    const px = Math.max(200, Math.min(c.clientWidth, c.clientHeight) - 160);
    const zoom = Math.min(17.2, Math.log2((px * 156_543 * Math.cos((lat * Math.PI) / 180)) / span) - 0.9);
    map[move]({ center: [(w + e) / 2, lat], zoom, pitch: 55, bearing: -20 });
  }, [points, compact]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let undo = () => {};

    loadLib().then(
      (gl) => {
        if (gone) return;
        let dark = isDark(el);
        const map = new gl.Map({
          container: el,
          style: dark ? settings.styles.dark : settings.styles.light,
          center: points[0] ? [points[0].lng, points[0].lat] : [-98.5, 39.5],
          zoom: points[0] ? 16 : 2.2,
          maxPitch: 80,
          attributionControl: false,
        });
        mapRef.current = map;
        map.addControl(new gl.AttributionControl({ compact: true, customAttribution: settings.satellite.attribution }), "bottom-left");
        map.addControl(new gl.NavigationControl({ visualizePitch: true }), "bottom-right");
        map.getCanvas().setAttribute("aria-label", `${title}. Real map. Arrow keys move, plus and minus zoom, shift and arrows turn and tilt.`);

        const pins: GeoJSON.FeatureCollection<GeoJSON.Point> = { type: "FeatureCollection", features: [] };
        const shapes: GeoJSON.FeatureCollection<GeoJSON.Polygon> = { type: "FeatureCollection", features: [] };

        const paintMode = () => {
          const on = photoRef.current;
          const style = map.getStyle() as StyleSpecification;
          for (const l of style.layers) {
            if (l.id.startsWith("wr-")) continue;
            // On photos: the photo is the ground, so the drawn ground, parks and roads step aside; names stay.
            const ground = l.type === "background" || l.type === "fill" || l.type === "line" || l.type === "raster";
            if (ground) map.setLayoutProperty(l.id, "visibility", on ? "none" : "visible");
          }
          if (map.getLayer("wr-sat")) map.setLayoutProperty("wr-sat", "visibility", on ? "visible" : "none");
          if (map.getLayer("building-3d")) {
            map.setPaintProperty("building-3d", "fill-extrusion-opacity", on ? 0.55 : 0.85);
            if (on) map.setPaintProperty("building-3d", "fill-extrusion-color", "#f3efe6");
          }
        };

        const add = () => {
          try {
            map.setProjection({ type: "globe" });
          } catch {
            // An older library without the globe: the flat map still works.
          }
          if (!map.getSource("wr-sat")) {
            map.addSource("wr-sat", { type: "raster", tiles: [settings.satellite.tiles], tileSize: settings.satellite.tileSize, maxzoom: settings.satellite.maxzoom });
            const first = (map.getStyle() as StyleSpecification).layers.find((l) => l.type !== "background")?.id;
            map.addLayer({ id: "wr-sat", type: "raster", source: "wr-sat", paint: { "raster-fade-duration": 150 } }, first);
          }
          // House numbers are not drawn, but they must be in the tiles the map keeps, to find each building by them.
          if (!map.getLayer("wr-numbers")) map.addLayer({ id: "wr-numbers", type: "circle", source: OMT, "source-layer": "housenumber", minzoom: 14, paint: { "circle-radius": 0, "circle-opacity": 0 } });
          map.addSource("wr-shapes", { type: "geojson", data: shapes });
          map.addLayer({
            id: "wr-shapes",
            type: "fill-extrusion",
            source: "wr-shapes",
            paint: {
              "fill-extrusion-color": ["case", ["boolean", ["feature-state", "hover"], false], GOLD_DARK, GOLD],
              "fill-extrusion-height": ["get", "h"],
              "fill-extrusion-base": ["get", "b"],
              "fill-extrusion-opacity": 0.95,
              "fill-extrusion-vertical-gradient": true,
            },
          });
          map.addSource("wr-pins", { type: "geojson", data: pins });
          map.addLayer({
            id: "wr-pins",
            type: "circle",
            source: "wr-pins",
            paint: { "circle-radius": ["case", ["==", ["get", "pin"], 1], 9, 6], "circle-color": GOLD, "circle-stroke-color": "#134294", "circle-stroke-width": 3 },
          });
          map.addLayer({
            id: "wr-names",
            type: "symbol",
            source: "wr-pins",
            layout: {
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Bold"],
              "text-size": 14,
              "text-anchor": "left",
              "text-offset": [1.1, 0],
              "text-max-width": 14,
              "text-allow-overlap": false,
            },
            paint: { "text-color": "#ffffff", "text-halo-color": "#134294", "text-halo-width": 2.2 },
          });
          paintMode();
          refresh(true);
        };

        // Find outlines for the buildings whose tiles are on screen, and draw what is known.
        const refresh = (force = false) => {
          let changed = force;
          for (const p of points) {
            if (found.current.has(p.id) || p.area) continue;
            if (map.getZoom() < 14.5) continue;
            const f = findBuilding(map, p);
            if (f) {
              found.current.set(p.id, f);
              changed = true;
            }
          }
          if (!changed) return;
          pins.features = points.map((p) => {
            const f = found.current.get(p.id);
            return { type: "Feature", geometry: { type: "Point", coordinates: f?.at ?? [p.lng, p.lat] }, properties: { id: p.id, name: you ?? label(p), pin: f && !f.poly ? 1 : 0 } };
          });
          shapes.features = [];
          for (const p of points) {
            const f = found.current.get(p.id);
            if (!f?.poly) continue;
            // The whole building, then each part at its own height: a tower stands up out of its podium.
            const blocks = f.partsOnly ? f.parts : [{ poly: f.poly, height: f.height, base: f.base }, ...f.parts];
            const top = Math.max(...blocks.map((k) => k.height));
            const want = tops.current[p.id];
            const k0 = want && top > 0 ? want / top : 1;
            for (const k of blocks) shapes.features.push({ type: "Feature", id: shapes.features.length + 1, geometry: { type: "Polygon", coordinates: widen(k.poly, 0.4) }, properties: { id: p.id, h: k.height * k0 + 0.6, b: k.base * k0 } });
          }
          (map.getSource("wr-pins") as GeoJSONSource | undefined)?.setData(pins);
          (map.getSource("wr-shapes") as GeoJSONSource | undefined)?.setData(shapes);
          const now: Record<string, "outline" | "pin"> = {};
          for (const [id, f] of found.current) now[id] = f.poly ? "outline" : "pin";
          setShown(now);
        };

        let loaded = false;
        map.on("style.load", add);
        map.on("load", () => {
          loaded = true;
          setState("ready");
          // The resident's map starts from the whole Earth and flies down to their home, once the map has loaded.
          if (compact && !still()) {
            map.jumpTo({ zoom: 1.6, pitch: 0, bearing: 0 });
            home(map, true);
          } else home(map, false);
        });
        map.on("idle", () => refresh());
        redraw.current = () => refresh(true);
        // Picking: the building under the finger, with its outline and height, is kept for this address.
        map.on("click", async (e) => {
          const p = pickingRef.current;
          if (!p) return;
          const hits = map.queryRenderedFeatures(e.point).filter((f) => f.source === OMT && f.sourceLayer === "building");
          if (!hits.length) {
            setPickSay({ text: "No building there. Tap right on the building's roof.", bad: true });
            return;
          }
          // The whole building under the finger: the biggest outline there, even when the tap lands on one of its parts.
          const tap: LngLat = [e.lngLat.lng, e.lngLat.lat];
          const outlines = outlinesOf(map);
          let best: { poly: Poly; height: number; base: number; size: number } | null = null;
          for (const o of [...hits.map((f) => ({ polys: polysOf(f), height: Number(f.properties?.render_height) || 0, base: Number(f.properties?.render_min_height) || 0 })), ...outlines]) {
            for (const q of o.polys) {
              if (!q[0] || !inPoly(tap, q)) continue;
              const size = meters(...spanOf(q));
              if (!best || size > best.size) best = { poly: q, height: o.height, base: o.base, size };
            }
          }
          if (!best) {
            setPickSay({ text: "No building there. Tap right on the building's roof.", bad: true });
            return;
          }
          const poly = best.poly;
          const height = best.height || 6;
          const one = withParts({ poly, height, base: best.base, at: centerOf(poly) }, outlines);
          setPickSay({ text: "Keeping it", bad: false });
          const r = await pickRealBuilding(p.id, poly, height, one.parts).catch(notSaved);
          if (!r.ok) {
            setPickSay({ text: r.problem, bad: true });
            return;
          }
          pickingRef.current = null;
          setPicking(null);
          setPickSay({ text: r.value.done, bad: false });
          // A building that was not on the map yet comes back with its new place from the server.
          if (!p.at) {
            router.refresh();
            return;
          }
          found.current.set(p.id, one);
          refresh(true);
        });
        map.on("error", () => {
          if (!loaded) setState("failed");
        });
        for (const layer of ["wr-shapes", "wr-pins", "wr-names"]) {
          map.on("click", layer, (e: MapLayerMouseEvent) => {
            if (pickingRef.current) return;
            const id = e.features?.[0]?.properties?.id as string | undefined;
            if (id) openBuilding(id);
          });
          map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
        }

        const restyle = () => {
          const d = isDark(el);
          if (d === dark) return;
          dark = d;
          map.setStyle(d ? settings.styles.dark : settings.styles.light);
        };
        const mo = new MutationObserver(restyle);
        const world = el.closest(".world");
        if (world) mo.observe(world, { attributes: true, attributeFilter: ["data-theme"] });
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        mq.addEventListener("change", restyle);
        (map as GlMap & { __wrPaint?: () => void }).__wrPaint = paintMode;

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
    // Made once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, points]);

  useEffect(() => {
    photoRef.current = photo;
    (mapRef.current as (GlMap & { __wrPaint?: () => void }) | null)?.__wrPaint?.();
  }, [photo]);

  const goTo = (p: RealPoint) => {
    const map = mapRef.current;
    if (!map) return;
    setEarth(false);
    const f = found.current.get(p.id);
    const move = still() ? "jumpTo" : "flyTo";
    map[move]({ center: f?.at ?? [p.lng, p.lat], zoom: p.area ? 14 : 18, pitch: p.area ? 45 : 62, bearing: map.getBearing() || -24 });
  };

  const startPick = (p: RealPoint | Unplaced) => {
    const at = "lat" in p;
    const one = { id: p.id, name: p.name, address: p.address, at };
    pickingRef.current = one;
    setPicking(one);
    setPickSay(null);
    setPhoto(true);
    if (at) goTo(p);
  };

  const stopPick = () => {
    pickingRef.current = null;
    setPicking(null);
    setPickSay(null);
  };

  const changeFloors = async (p: RealPoint, n: number) => {
    setPickSay({ text: "Keeping it", bad: false });
    const r = await setRealFloors(p.id, n).catch(notSaved);
    if (!r.ok) {
      setPickSay({ text: r.problem, bad: true });
      return;
    }
    setFloors((was) => ({ ...was, [p.id]: n }));
    tops.current[p.id] = n * 3.66;
    setPickSay({ text: `${label(p)}: ${r.value.done}`, bad: false });
    redraw.current();
    router.refresh();
  };

  const changeRoof = async (p: RealPoint, form: "flat" | "pitched" | "sawtooth") => {
    setPickSay({ text: "Keeping it", bad: false });
    const r = await setRealRoof(p.id, form).catch(notSaved);
    if (!r.ok) {
      setPickSay({ text: r.problem, bad: true });
      return;
    }
    setRoofs((was) => ({ ...was, [p.id]: form }));
    setPickSay({ text: `${label(p)}: ${r.value.done}`, bad: false });
    router.refresh();
  };

  const toggleEarth = () => {
    const map = mapRef.current;
    if (!map) return;
    if (earth) {
      setEarth(false);
      home(map, true);
    } else {
      setEarth(true);
      map[still() ? "jumpTo" : "flyTo"]({ zoom: 1.6, pitch: 0, bearing: 0, ...(still() ? {} : { duration: 3500 }) });
    }
  };

  return (
    <div className={compact ? "wr is-compact" : "wr"}>
      <div className="wr-bar" role="group" aria-label="How the map looks">
        <div className="wr-seg">
          <button type="button" aria-pressed={photo} onClick={() => setPhoto(true)}>Satellite</button>
          <button type="button" aria-pressed={!photo} onClick={() => setPhoto(false)}>Map</button>
        </div>
        {you && points[0] && (
          <button type="button" className="wr-earth" onClick={() => goTo(points[0]!)} disabled={state !== "ready"}>
            Back to my home
          </button>
        )}
        {!compact && (
          <button type="button" className="wr-earth" onClick={toggleEarth} disabled={state !== "ready"}>
            {earth ? "Back to my buildings" : "See the whole Earth"}
          </button>
        )}
      </div>
      <div className="wr-stage">
        <div ref={box} className="wr-map" />
        {state === "loading" && <p className="wr-msg" role="status">Loading the real map</p>}
        {state === "failed" && <p className="wr-msg" role="alert">The real map could not load. Check the connection and try again.</p>}
        {picking && (
          <div className="wrm-pick" role="status">
            <b>{picking.at ? `Tap ${label(picking)} on the map.` : `Find ${label(picking)} on the map and tap it.`}</b>
            <span>{picking.at ? "Tap right on its roof." : "Move and zoom the map to it, then tap right on its roof."} World keeps its real shape and height.</span>
            <button type="button" onClick={stopPick}>Cancel</button>
          </div>
        )}
      </div>
      {pickSay && (
        <p className={`wrm-said${pickSay.bad ? " is-bad" : ""}`} role={pickSay.bad ? "alert" : "status"}>
          {pickSay.text}
        </p>
      )}
      {!compact && points.length > 0 && (
        <ul className="wr-list" aria-label="Buildings on the map">
          {points.map((p) => (
            <li key={p.id}>
              <button type="button" className="wr-go" onClick={() => goTo(p)}>
                <b>{label(p)}</b>
                {p.name && <span>{p.address}</span>}
                <small>{shown[p.id] === "outline" ? "Real shape and height" : shown[p.id] === "pin" ? "At its address. The map has no outline for it yet." : "Zoom in to see its shape"}</small>
              </button>
              {canPick && (
                <button type="button" className={shown[p.id] === "outline" ? "wr-open" : "wr-open wrm-pick-go"} onClick={() => startPick(p)} aria-pressed={picking?.id === p.id}>
                  {shown[p.id] === "outline" ? "Wrong building?" : "Tap it on the map"}
                </button>
              )}
              {canPick && (p.shaped || shown[p.id] === "outline") && (
                <label className="wr-floors">
                  <span>Floors</span>
                  <select value={floors[p.id] ?? ""} onChange={(e) => changeFloors(p, Number(e.target.value))}>
                    {!floors[p.id] && <option value="">Not known</option>}
                    {Array.from({ length: MAX_FLOORS }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {canPick && (p.shaped || shown[p.id] === "outline") && (
                <label className="wr-floors">
                  <span>Roof</span>
                  <select value={roofs[p.id] ?? "flat"} onChange={(e) => changeRoof(p, e.target.value as "flat" | "pitched" | "sawtooth")}>
                    <option value="flat">Flat</option>
                    <option value="pitched">Sloped</option>
                    <option value="sawtooth">Sawtooth</option>
                  </select>
                </label>
              )}
              <button type="button" className="wr-open" onClick={() => openBuilding(p.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      )}
      {canPick && unplaced.length > 0 && (
        <ul className="wr-list" aria-label="Buildings not on the map yet">
          {unplaced.map((p) => (
            <li key={p.id}>
              <div className="wr-go">
                <b>{label(p)}</b>
                {p.name && <span>{p.address}</span>}
                <small>Not on the map yet: the address was not found.</small>
              </div>
              <button type="button" className="wr-open wrm-pick-go" onClick={() => startPick(p)} aria-pressed={picking?.id === p.id}>
                Find it on the map
              </button>
              <button type="button" className="wr-open" onClick={() => openBuilding(p.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      )}
      {missing && <p className="wr-missing">{missing}</p>}
    </div>
  );
}
