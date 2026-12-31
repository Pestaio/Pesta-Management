"use client";

// Board Town. One SVG, one camera. Pan and zoom move the camera directly (no React render per frame);
// every ~100 ms the view is committed so culling and level of detail catch up.
//   far:  each district is one slab with its totals
//   mid:  buildings, no windows
//   near: windows, only for buildings near the camera
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { layoutTown, SpatialIndex, iso, nearness, setLook, unIso, PLAIN_TILT, TILT_MAX, TILT_MIN, TILE, SIDEWALK, type Box, type CityBlock, type LaidBuilding, type TownLayout } from "@/lib/world/layout";
import { KIND_LABEL, type WindowCounts, type WorldBuilding, type WorldDistrict } from "@/lib/world/model";
import { realShell, townScale, boxFaces, poly, shell, windowPaths } from "./geometry";
import { useSearchParams } from "next/navigation";
import { closeBuilding, closeLandlord, openBuilding, openLandlord } from "../card/url";
import { Traffic } from "./Traffic";
import { ParkGround, parkTrees, Person, Walkers } from "./Parks";
import { loadNeeds, loadNeedsAsHq } from "@/lib/world/actions";
import { alertsByBuilding, alertTotals, freshEmergencies, hazards, hazardWord, looseNeeds, type AlertKind, type BuildingAlert, type Hazard, type HazardReport } from "./alerts";
import { healthOf, HEALTH_ORDER, HEALTH_WORD, tally, worst, type BuildingHealth, type Health, type HealthTally } from "./health";
import { fmt, homeCls, homeCount, homesGap, homesIn, homesShort, noHomes } from "./words";
import { buildingLabel, buildingTag } from "@/lib/world/building-name";
import { splitAngle, turnLayout, turnOf, turnPoint, turnShape } from "@/lib/world/turn";

export interface BoardTown {
  districts: WorldDistrict[];
  buildings: WorldBuilding[];
}

type View = { x: number; y: number; k: number };
type Item = { t: "b"; i: number; depth: number; box: Box } | { t: "t"; x: number; y: number; depth: number; box: Box } | { t: "f"; x: number; y: number; depth: number; box: Box };
// Low enough to see every island of a landlord with buildings from coast to coast on a phone.
const MIN_K = 0.03;
const MAX_K = 5;
const FAR = 0.3;
const NEAR = 1.35;
/**
 * The far view tells landlords apart by colour. A town with one landlord group has nothing to tell apart, so up to this
 * many buildings it is drawn as buildings at every zoom (a client whose landlords are not in the console yet).
 */
const ONE_GROUP_MOST = 600;
const COMMIT_MS = 90;

/** How the board is turned (degrees, any angle) and tilted (degrees above the ground). */
type Orbit = { yaw: number; tilt: number };
const PLAIN: Orbit = { yaw: 0, tilt: PLAIN_TILT };
/** Degrees of turn and tilt for each pixel of a drag. */
const SPIN_PER_PX = 0.4;
const TILT_PER_PX = 0.25;
const clampTilt = (t: number) => Math.max(TILT_MIN, Math.min(TILT_MAX, t));
/** Width of the landlord list beside the board on a wide screen. */
const PANEL_W = 340;

const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

function fitView(b: Box, w: number, h: number, pad = 24): View {
  const k = clampK(Math.min((w - pad * 2) / (b.x1 - b.x0), (h - pad * 2) / (b.y1 - b.y0)));
  return { k, x: w / 2 - ((b.x0 + b.x1) / 2) * k, y: h / 2 - ((b.y0 + b.y1) / 2) * k };
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Cars drive unless the device asks for less motion or the person paused them. The choice is remembered.
const storedTraffic = () => {
  try {
    return window.localStorage.getItem("w-traffic");
  } catch {
    return null; // Storage is off (some private windows): fall back to the motion setting.
  }
};
const trafficMoving = () => (storedTraffic() ?? (reducedMotion() ? "off" : "on")) === "on";
function onTrafficChange(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  window.addEventListener("w-traffic", cb);
  window.addEventListener("storage", cb);
  mq.addEventListener("change", cb);
  return () => {
    window.removeEventListener("w-traffic", cb);
    window.removeEventListener("storage", cb);
    mq.removeEventListener("change", cb);
  };
}

/** How often the board asks again what needs someone, so a new emergency pops up without a reload. */
const ALERT_MS = 20_000;

/** What needs someone, by building, asked again every ALERT_MS while the page is on screen. */
function useAlerts(managerId: string | undefined, hqOrg: string | undefined) {
  const [state, setState] = useState<{ alerts: Map<string, BuildingAlert>; hazards: HazardReport[]; loose: ReturnType<typeof looseNeeds>; fresh: Set<string>; at: number } | null>(null);
  const last = useRef<Map<string, BuildingAlert> | null>(null);
  useEffect(() => {
    if (!managerId) return;
    let stop = false;
    const look = () => {
      if (document.hidden) return;
      (hqOrg !== undefined ? loadNeedsAsHq(hqOrg, managerId) : loadNeeds(managerId)).then(
        (r) => {
          if (stop || !r.ok) return;
          const alerts = alertsByBuilding(r.value);
          const fresh = freshEmergencies(last.current, alerts);
          last.current = alerts;
          setState({ alerts, hazards: hazards(r.value), loose: looseNeeds(r.value), fresh, at: Date.now() });
        },
        () => {},
      );
    };
    look();
    const t = window.setInterval(look, ALERT_MS);
    document.addEventListener("visibilitychange", look);
    // Something was settled elsewhere on the page (a job given, a bill OKed): look again now, so health moves at once.
    window.addEventListener("w-needs", look);
    return () => {
      stop = true;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("w-needs", look);
    };
  }, [managerId, hqOrg]);
  return state;
}

/** rentKnown false: this World has no rent data yet, so the board never says "All rent paid". */
/** at: each building's spot on the US map, from its address or ZIP code, so its block stands in the right part of its state. */
export function Board({ town, label, managerId, hqOrg, rentKnown = true, at = null }: { town: BoardTown; label: string; managerId?: string; hqOrg?: string; rentKnown?: boolean; at?: Record<string, [number, number]> | null }) {
  const laid = useMemo(() => layoutTown(town, at), [town, at]);
  // The board turns to any angle and tilts, like a map: drag with the right mouse button or with Shift, twist or
  // slide two fingers, Shift and the arrow keys, or the buttons. Whole quarter turns turn the town itself; the rest is
  // the look every drawing uses, set here before anything is drawn.
  const [orbit, setOrbit] = useState<Orbit>(PLAIN);
  const { k: turn, spin } = splitAngle(orbit.yaw);
  setLook({ spin, tilt: orbit.tilt });
  const layout = useMemo(() => turnLayout(laid, turn), [laid, turn, spin, orbit.tilt]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = useAlerts(managerId, hqOrg);
  const [show, setShow] = useState<Record<AlertKind, boolean>>({ emergency: true, needsYou: false, rent: false });
  // On a phone the view buttons fold into one small button, so the board keeps the screen (fingers pinch, drag and
  // twist the board anyway). On a bigger screen they are always shown and this does nothing.
  const [toolsOpen, setToolsOpen] = useState(false);
  const onBoard = useMemo(() => new Set(town.buildings.map((b) => b.id)), [town]);
  // The bar counts what has no building yet too: "Nothing waiting on you" is only said when nothing is.
  const totals = useMemo(() => {
    if (!live) return null;
    const t = alertTotals(live.alerts, onBoard);
    return { ...t, emergency: t.emergency + live.loose.emergency, needsYou: t.needsYou + live.loose.needsYou };
  }, [live, onBoard]);
  // Health of every building on this board, and per landlord the tally and the worst.
  const health = useMemo(() => layout.buildings.map((b) => healthOf(live?.alerts.get(b.id), b.counts)), [live, layout]);
  const townHealth = useMemo(() => (live ? tally(health.map((h) => h.level)) : null), [live, health]);
  const landlordHealth = useMemo(() => layout.districts.map((d) => worst(tally(d.buildings.map((i) => health[i].level)))), [layout, health]);
  const onFire = useMemo(() => (live ? live.hazards.filter((h) => !h.buildingId || onBoard.has(h.buildingId)) : []), [live, onBoard]);
  // Per landlord, for the badges on their card at the whole town view.
  const byDistrict = useMemo(() => {
    if (!live) return null;
    return layout.districts.map((d) => alertTotals(live.alerts, new Set(d.buildings.map((i) => layout.buildings[i].id))));
  }, [live, layout]);
  // Real shapes turn with the town, so each stays the right way round on its lot.
  const byId = useMemo(() => new Map(town.buildings.map((b) => [b.id, turn && b.realShape ? { ...b, realShape: turnShape(b.realShape, turn) } : b])), [town, turn]);
  // One scale for the town's real buildings, so they keep their true size against each other.
  const realTown = useMemo(() => {
    const items = layout.buildings.flatMap((b) => {
      const shape = byId.get(b.id)?.realShape;
      return shape ? [{ b, shape }] : [];
    });
    return items.length ? townScale(items) : undefined;
  }, [layout, byId]);
  // Buildings and trees share one back to front paint list, so a tree never draws over a building in front of it.
  const items = useMemo(() => {
    const list: Item[] = layout.buildings.map((b, i) => ({ t: "b", i, depth: nearness(b.x + b.w / 2, b.y + b.d / 2), box: b.box }));
    [...layout.districts.map((d) => d.trees), ...layout.parks.map(parkTrees), layout.wild].forEach((trees) =>
      trees.forEach(([x, y]) => {
        const [sx, sy] = iso(x, y);
        list.push({ t: "t", x, y, depth: nearness(x, y), box: { x0: sx - 10, y0: sy - 26, x1: sx + 10, y1: sy + 4 } });
      }),
    );
    for (const d of layout.districts)
      if (d.fountain) {
        const [x, y] = d.fountain;
        const [sx, sy] = iso(x, y);
        list.push({ t: "f", x, y, depth: nearness(x, y), box: { x0: sx - 40, y0: sy - 50, x1: sx + 40, y1: sy + 30 } });
      }
    list.sort((a, b) => a.depth - b.depth);
    return list;
  }, [layout]);
  const index = useMemo(() => new SpatialIndex(items.map((it) => it.box)), [items]);

  const wrapRef = useRef<HTMLDivElement>(null);
  // Three stacked drawings share one camera: the ground, the cars, and the buildings on top. The cars repaint every
  // frame, so they get their own layer; the town around them is not repainted for them.
  const camRef = useRef<SVGGElement>(null);
  const carCamRef = useRef<SVGGElement>(null);
  const topCamRef = useRef<SVGGElement>(null);
  // The overview's frame shows the part of the town on screen.
  const frameRef = useRef<SVGRectElement>(null);
  // The stage size, for the overview's frame and for deciding when a pan needs a new draw.
  const sizeRef = useRef<{ w: number; h: number } | null>(null);
  const setCamera = useCallback((v: View) => {
    const t = `translate(${v.x} ${v.y}) scale(${v.k})`;
    camRef.current?.setAttribute("transform", t);
    carCamRef.current?.setAttribute("transform", t);
    topCamRef.current?.setAttribute("transform", t);
    const f = frameRef.current;
    const z = sizeRef.current;
    if (f && z) {
      f.setAttribute("x", String(-v.x / v.k));
      f.setAttribute("y", String(-v.y / v.k));
      f.setAttribute("width", String(z.w / v.k));
      f.setAttribute("height", String(z.h / v.k));
    }
  }, []);
  const viewRef = useRef<View>({ x: 0, y: 0, k: 1 });
  const commitRef = useRef<number | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View | null>(null);
  // The open building lives in the address (?b=...), shared with the list and the card. So does the landlord in
  // focus (?landlord=...): their buildings stay in color and every other landlord's fade.
  const params = useSearchParams();
  const openId = params.get("b");
  const focusId = params.get("landlord");
  const focusIdx = useMemo(() => (focusId ? layout.districts.findIndex((d) => d.id === focusId) : -1), [focusId, layout]);
  const moving = useSyncExternalStore(onTrafficChange, trafficMoving, () => false);
  const toggleTraffic = () => {
    try {
      window.localStorage.setItem("w-traffic", moving ? "off" : "on");
    } catch {
      // Storage is off: the choice holds until the page changes.
    }
    window.dispatchEvent(new Event("w-traffic"));
  };

  // The last view React drew, for deciding when a pan needs a new draw.
  const drawnRef = useRef<View | null>(null);

  const commit = useCallback(() => {
    if (commitRef.current != null) window.clearTimeout(commitRef.current);
    commitRef.current = null;
    drawnRef.current = { ...viewRef.current };
    setView(drawnRef.current);
  }, []);

  // While the camera moves, cars hold still for a moment, so panning keeps every frame.
  const cameraBusy = useRef(0);
  const applyCamera = useCallback(
    (v: View) => {
      cameraBusy.current = performance.now() + 180;
      viewRef.current = v;
      setCamera(v);
      // A pan inside the drawn margin needs no new draw: the buildings around the screen are already there.
      const d = drawnRef.current;
      const z = sizeRef.current;
      if (d && z && Math.abs(v.k / d.k - 1) < 0.01 && Math.abs(v.x - d.x) < z.w * 0.3 && Math.abs(v.y - d.y) < z.h * 0.3) return;
      if (commitRef.current == null) commitRef.current = window.setTimeout(commit, COMMIT_MS);
    },
    [commit, setCamera],
  );

  // Measure, and fit the whole town on first sight.
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      const h = Math.round(e.contentRect.height);
      setSize((old) => {
        if (!old) {
          const v = fitView(layout.bounds, w, h);
          viewRef.current = v;
          drawnRef.current = v;
          setView(v);
        }
        sizeRef.current = { w, h };
        return { w, h };
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout]);

  // After every render, the camera shows the newest view, not the committed one.
  useLayoutEffect(() => {
    const v = viewRef.current;
    setCamera(v);
  });

  const zoomAt = useCallback(
    (px: number, py: number, factor: number) => {
      const v = viewRef.current;
      const k = clampK(v.k * factor);
      const r = k / v.k;
      applyCamera({ k, x: px - (px - v.x) * r, y: py - (py - v.y) * r });
    },
    [applyCamera],
  );

  const animateTo = useCallback(
    (to: View) => {
      if (reducedMotion()) return applyCamera(to);
      const from = { ...viewRef.current };
      const t0 = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, (t - t0) / 320);
        const e = 1 - Math.pow(1 - p, 3);
        // Zoom in log space so it feels even.
        const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e);
        applyCamera({ k, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    [applyCamera],
  );

  // Frame one landlord's buildings in the room the landlord list leaves: to its right on a wide screen, above it on
  // a phone.
  const focusDistrict = useCallback(
    (di: number) => {
      if (!size) return;
      const d = layout.districts[di];
      if (!d.buildings.length) return; // Nothing on the board to look at yet: the view stays where it is.
      // The box around this landlord's buildings themselves.
      const box = d.buildings.reduce<Box>(
        (a, i) => {
          const b = layout.buildings[i].box;
          return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
        },
        { ...layout.buildings[d.buildings[0]].box },
      );
      const left = size.w > 900 ? PANEL_W : 0;
      const w = size.w - left;
      const h = size.w > 900 ? size.h : size.h * 0.5;
      // Close enough to see the buildings, far enough to see all of them and the streets around.
      const k = Math.min(0.95, Math.max(fitView(box, w, h, 60).k, FAR + 0.02));
      const cx = (box.x0 + box.x1) / 2;
      const cy = (box.y0 + box.y1) / 2;
      animateTo({ k, x: left + w / 2 - cx * k, y: h / 2 - cy * k });
    },
    [animateTo, layout, size],
  );

  useEffect(() => {
    if (focusIdx >= 0) focusDistrict(focusIdx);
  }, [focusIdx, focusDistrict]);

  // From the overview: put that spot in the middle of the screen, at the same zoom.
  const jumpTo = useCallback(
    (bx: number, by: number, glide: boolean) => {
      const z = sizeRef.current;
      if (!z) return;
      const v = viewRef.current;
      const to = { k: v.k, x: z.w / 2 - bx * v.k, y: z.h / 2 - by * v.k };
      if (glide) animateTo(to);
      else {
        applyCamera(to);
        commit();
      }
    },
    [animateTo, applyCamera, commit],
  );

  const fitAll = useCallback(() => size && animateTo(fitView(layout.bounds, size.w, size.h)), [animateTo, layout, size]);

  // When a building opens from elsewhere (the address, the list, a new building), bring it into view beside the card.
  useEffect(() => {
    if (!openId || !size) return;
    const b = layout.buildings.find((x) => x.id === openId);
    if (!b) return;
    const [bx, by] = iso(b.x + b.w / 2, b.y + b.d / 2);
    const v = viewRef.current;
    const sx = bx * v.k + v.x;
    const sy = by * v.k + v.y;
    const free = size.w > 900 ? size.w - 540 : size.w;
    if (v.k >= NEAR && sx > 40 && sx < free - 40 && sy > 40 && sy < size.h - 40) return;
    const k = Math.max(v.k, NEAR + 0.25);
    animateTo({ k, x: free / 2 - bx * k, y: (size.w > 640 ? size.h / 2 : size.h * 0.25) - by * k });
  }, [openId, layout, size, animateTo]);

  // Turn and tilt the board, keeping the spot in the middle of the screen in the middle.
  const orbitRef = useRef<Orbit>(PLAIN);
  const orbitTo = useCallback(
    (next: Orbit) => {
      const was = orbitRef.current;
      const to = { yaw: next.yaw, tilt: clampTilt(next.tilt) };
      if (to.yaw === was.yaw && to.tilt === was.tilt) return;
      const z = sizeRef.current;
      const v = viewRef.current;
      if (z) {
        const a = splitAngle(was.yaw);
        setLook({ spin: a.spin, tilt: was.tilt });
        const [tx, ty] = unIso((z.w / 2 - v.x) / v.k, (z.h / 2 - v.y) / v.k);
        // Back to the unturned town, then to the new turn and look.
        const base = turnPoint(tx, ty, turnOf(4 - a.k));
        const b = splitAngle(to.yaw);
        setLook({ spin: b.spin, tilt: to.tilt });
        const [nx, ny] = turnPoint(base[0], base[1], b.k);
        const [sx, sy] = iso(nx, ny);
        const nv = { k: v.k, x: z.w / 2 - sx * v.k, y: z.h / 2 - sy * v.k };
        cameraBusy.current = performance.now() + 180;
        viewRef.current = nv;
        drawnRef.current = nv;
        setView(nv);
      }
      orbitRef.current = to;
      setOrbit(to);
    },
    [],
  );
  // A drag turns the board once a frame, however fast the pointer reports.
  const pendingOrbit = useRef<{ yaw: number; tilt: number; raf: number } | null>(null);
  const orbitBy = useCallback(
    (dYaw: number, dTilt: number) => {
      const p = (pendingOrbit.current ??= { yaw: 0, tilt: 0, raf: 0 });
      p.yaw += dYaw;
      p.tilt += dTilt;
      if (p.raf) return;
      p.raf = requestAnimationFrame(() => {
        const q = pendingOrbit.current!;
        pendingOrbit.current = null;
        const o = orbitRef.current;
        orbitTo({ yaw: o.yaw + q.yaw, tilt: o.tilt + q.tilt });
      });
    },
    [orbitTo],
  );
  // The buttons and keys turn smoothly to where they point, or at once with reduced motion.
  const glide = useRef(0);
  const glideTo = useCallback(
    (to: Orbit) => {
      cancelAnimationFrame(glide.current);
      if (reducedMotion()) return orbitTo(to);
      const from = { ...orbitRef.current };
      const t0 = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, (t - t0) / 380);
        const e = 1 - Math.pow(1 - p, 3);
        orbitTo({ yaw: from.yaw + (to.yaw - from.yaw) * e, tilt: from.tilt + (to.tilt - from.tilt) * e });
        if (p < 1) glide.current = requestAnimationFrame(step);
      };
      glide.current = requestAnimationFrame(step);
    },
    [orbitTo],
  );
  const turnBy = useCallback((deg: number) => glideTo({ yaw: orbitRef.current.yaw + deg, tilt: orbitRef.current.tilt }), [glideTo]);
  // Back to the plain view: north where it starts, the usual tilt, by the shorter way round.
  const plainView = useCallback(() => {
    glideTo({ yaw: Math.round(orbitRef.current.yaw / 360) * 360, tilt: PLAIN_TILT });
  }, [glideTo]);

  // Wheel zoom needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Pointer pan, pinch zoom, and tap to pick.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  // orbit: this drag turns and tilts the board (right or middle mouse button, or Shift with the left one).
  const gesture = useRef<{ moved: number; target: Element | null; pinch: number | null; orbit: boolean }>({ moved: 0, target: null, pinch: null, orbit: false });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button > 2) return;
    const r = wrapRef.current!.getBoundingClientRect();
    pointers.current.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
    if (pointers.current.size === 1) {
      gesture.current = { moved: 0, target: e.target as Element, pinch: null, orbit: e.button !== 0 || e.shiftKey };
      cancelAnimationFrame(glide.current);
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = pointers.current.get(e.pointerId);
    if (!p) return;
    const r = wrapRef.current!.getBoundingClientRect();
    const n = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      pointers.current.set(e.pointerId, n);
      const [a2, b2] = [...pointers.current.values()];
      const after = Math.hypot(a2.x - b2.x, a2.y - b2.y);
      gesture.current.moved += 10;
      if (before > 0) zoomAt((a2.x + b2.x) / 2, (a2.y + b2.y) / 2, after / before);
      // Twist two fingers to turn the board; slide both up or down together to tilt it, as on a map.
      let twist = Math.atan2(b2.y - a2.y, b2.x - a2.x) - Math.atan2(b.y - a.y, b.x - a.x);
      if (twist > Math.PI) twist -= 2 * Math.PI;
      if (twist < -Math.PI) twist += 2 * Math.PI;
      const da = { x: a2.x - a.x, y: a2.y - a.y };
      const db = { x: b2.x - b.x, y: b2.y - b.y };
      const together = da.y * db.y > 0 && Math.abs(da.y + db.y) > Math.abs(da.x + db.x);
      orbitBy((twist * 180) / Math.PI, together ? ((da.y + db.y) / 2) * TILT_PER_PX : 0);
      return;
    }
    pointers.current.set(e.pointerId, n);
    const dx = n.x - p.x;
    const dy = n.y - p.y;
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    // Across turns the board any amount; up and down tilts it.
    if (gesture.current.orbit) {
      orbitBy(dx * SPIN_PER_PX, dy * TILT_PER_PX);
      return;
    }
    const v = viewRef.current;
    applyCamera({ ...v, x: v.x + dx, y: v.y + dy });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const wasTap = pointers.current.size === 1 && gesture.current.moved < 6 && !gesture.current.orbit;
    pointers.current.delete(e.pointerId);
    if (!wasTap) {
      if (pointers.current.size === 0) commit();
      return;
    }
    const hit = gesture.current.target?.closest("[data-b],[data-d]");
    if (!hit) return openId ? closeBuilding() : closeLandlord();
    const b = hit.getAttribute("data-b");
    if (b != null) openBuilding(layout.buildings[Number(b)].id);
    const d = hit.getAttribute("data-d");
    if (d != null) openLandlord(layout.districts[Number(d)].id);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!size) return;
    const v = viewRef.current;
    const step = 80;
    const t = e.target as Element;
    const key = e.key;
    if ((key === "Enter" || key === " ") && t !== wrapRef.current) {
      const b = t.getAttribute("data-b");
      const d = t.getAttribute("data-d");
      if (b != null) openBuilding(layout.buildings[Number(b)].id);
      if (d != null) openLandlord(layout.districts[Number(d)].id);
      e.preventDefault();
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (e.shiftKey && (key === "ArrowLeft" || key === "ArrowRight")) {
      turnBy(key === "ArrowRight" ? 15 : -15);
      e.preventDefault();
    } else if (e.shiftKey && (key === "ArrowUp" || key === "ArrowDown")) {
      glideTo({ yaw: orbitRef.current.yaw, tilt: clampTilt(orbitRef.current.tilt + (key === "ArrowUp" ? 5 : -5)) });
      e.preventDefault();
    } else if (key === "n" || key === "N") {
      plainView();
      e.preventDefault();
    } else if (moves[key]) {
      applyCamera({ ...v, x: v.x + moves[key][0], y: v.y + moves[key][1] });
      e.preventDefault();
    } else if (key === "+" || key === "=") {
      zoomAt(size.w / 2, size.h / 2, 1.3);
      e.preventDefault();
    } else if (key === "-" || key === "_") {
      zoomAt(size.w / 2, size.h / 2, 1 / 1.3);
      e.preventDefault();
    } else if (key === "0") {
      fitAll();
      e.preventDefault();
    } else if (key === "Escape") {
      if (openId) closeBuilding();
      else closeLandlord();
    }
  };

  // Where north points on screen, for the compass button: the unturned town's north is up its y axis.
  const northAngle = useMemo(() => {
    const [nx, ny] = turnPoint(0, -1, turn);
    const [sx, sy] = iso(nx, ny);
    const [ox, oy] = iso(0, 0);
    return Math.round((Math.atan2(sx - ox, -(sy - oy)) * 180) / Math.PI);
  }, [turn, spin, orbit.tilt]); // eslint-disable-line react-hooks/exhaustive-deps

  // What to draw for the committed view.
  const k = view?.k ?? 0.2;
  const farOk = layout.districts.length > 1 || layout.buildings.length > ONE_GROUP_MOST;
  const lod = !view ? (farOk ? "far" : "mid") : k < FAR && farOk ? "far" : k < NEAR ? "mid" : "near";
  // The drawn area: the screen plus half a screen each way, so a short pan needs no new draw.
  const drawnBox = useMemo<Box | null>(() => {
    if (!view || !size) return null;
    const mx = size.w * 0.5;
    const my = size.h * 0.5;
    return { x0: (-view.x - mx) / view.k, y0: (-view.y - my) / view.k, x1: (size.w - view.x + mx) / view.k, y1: (size.h - view.y + my) / view.k };
  }, [view, size]);
  // Cars only near the screen: a pan of more than a third of the screen redraws anyway.
  const trafficBox = useMemo<Box | null>(() => {
    if (!view || !size) return null;
    const mx = size.w * 0.2;
    const my = size.h * 0.2;
    return { x0: (-view.x - mx) / view.k, y0: (-view.y - my) / view.k, x1: (size.w - view.x + mx) / view.k, y1: (size.h - view.y + my) / view.k };
  }, [view, size]);
  const visible = useMemo(() => {
    if (!drawnBox || lod === "far") return [];
    const set = index.query(drawnBox);
    return items.filter((_, i) => set.has(i));
  }, [drawnBox, lod, index, items]);

  const B = layout.bounds;
  const s = 1 / k;
  // The overview helps only once part of the town is off screen.
  const fitK = size ? fitView(B, size.w, size.h).k : 1;
  const zoomedIn = !!view && !!size && view.k > fitK * 1.25;
  // Pins by how close the camera is, so the whole town stays calm: emergencies always, what waits on the office once
  // zoomed in, rent owed only up close. The landlord signs carry the counts for the rest.
  const pinKinds: AlertKind[] = lod === "near" ? ["emergency", "needsYou", "rent"] : view && view.k > fitK * 1.15 ? ["emergency", "needsYou"] : ["emergency"]; // board units per screen pixel, for text that keeps its size
  const viewBox = size && view ? `0 0 ${size.w} ${size.h}` : `${B.x0 - 20} ${B.y0 - 20} ${B.x1 - B.x0 + 40} ${B.y1 - B.y0 + 40}`;
  const camera = view ? `translate(${view.x} ${view.y}) scale(${view.k})` : undefined;

  // Whole town: each landlord's name at a size people can read, wherever it does not cover another name or Town
  // Hall's sign. Biggest landlords first. The others are still one tap away: tap their color, or zoom in.
  const cards = useMemo(() => {
    if (lod !== "far") return null;
    const out = new Map<number, CardPlace>();
    const taken: Box[] = [];
    const gap = 6 * s;
    const order = layout.districts.map((_, i) => i).sort((a, b) => layout.districts[b].counts.total - layout.districts[a].counts.total);
    for (const di of order) {
      if (!layout.districts[di].blocks.length) continue;
      for (const p of cardChoices(layout.districts[di], s)) {
        const [cx, cy] = p.at;
        const r = { x0: cx - (p.w / 2) * p.scale - gap, y0: cy - (p.h / 2) * p.scale - gap, x1: cx + (p.w / 2) * p.scale + gap, y1: cy + (p.h / 2) * p.scale + gap };
        if (taken.some((t) => r.x0 < t.x1 && t.x0 < r.x1 && r.y0 < t.y1 && t.y0 < r.y1)) continue;
        taken.push(r);
        out.set(di, p);
        break;
      }
    }
    return out;
  }, [lod, s, layout]);

  // Landlord signs at the middle zoom: only the ones that do not cover another sign, biggest landlords first. On a
  // small screen the rest show as soon as there is room (zoom in), and each landlord is still on the Landlords page.
  const signs = useMemo(() => {
    if (lod === "far") return null;
    const shown = new Set<number>();
    const taken: Box[] = [];
    const order = layout.districts.map((_, i) => i).sort((a, b) => layout.districts[b].counts.total - layout.districts[a].counts.total);
    for (const di of order) {
      const d = layout.districts[di];
      const at = layout.blocks[d.blocks[0]];
      if (!at) continue; // A landlord just added, with no buildings yet: no land, so no sign.
      const [x, y] = iso(at.x + 0.3, at.y + 0.3, 2);
      const w = signWidth(d.name) * s;
      const r = { x0: x - w / 2 - 4 * s, y0: y - 16 * s, x1: x + w / 2 + 16 * s, y1: y + 12 * s };
      if (taken.some((t) => r.x0 < t.x1 && t.x0 < r.x1 && r.y0 < t.y1 && t.y0 < r.y1)) continue;
      taken.push(r);
      shown.add(di);
    }
    return shown;
  }, [lod, layout, s]);

  // Building tags (its name, "The Harbor", or else its street address) the same way: shown up close, and at the middle zoom for a small portfolio, but only
  // where a name covers no landlord sign and no other name. Zoom in and the rest show.
  const named = useMemo(() => {
    const shown = new Set<number>();
    if (lod === "far" || (lod === "mid" && layout.buildings.length > NAMED_MAX)) return shown;
    const taken: Box[] = [];
    for (const di of signs ?? []) {
      const d = layout.districts[di];
      const at = layout.blocks[d.blocks[0]];
      if (!at) continue;
      const [x, y] = iso(at.x + 0.3, at.y + 0.3, 2);
      const w = signWidth(d.name) * s;
      taken.push({ x0: x - w / 2 - 4 * s, y0: y - 16 * s, x1: x + w / 2 + 16 * s, y1: y + 12 * s });
    }
    layout.buildings.forEach((b, i) => {
      const data = byId.get(b.id);
      const n = data ? buildingTag(data) : null;
      if (!n) return;
      const [x, y0] = iso(b.x + b.w / 2, b.y + b.d / 2, b.height + b.roof + 10);
      const y = y0 - (b.overflow > 0 ? 20 : 2) * s;
      const w = nameWidth(n) * s;
      const r = { x0: x - w / 2 - 2 * s, y0: y - 12 * s, x1: x + w / 2 + 2 * s, y1: y + 10 * s };
      if (taken.some((t) => r.x0 < t.x1 && t.x0 < r.x1 && r.y0 < t.y1 && t.y0 < r.y1)) return;
      taken.push(r);
      shown.add(i);
    });
    return shown;
  }, [lod, layout, s, signs, byId]);

  return (
    <div className={focusIdx >= 0 ? "wb has-lp" : "wb"}>
      <div
        ref={wrapRef}
        className="wb-stage"
        tabIndex={0}
        role="application"
        aria-roledescription="town board"
        aria-label={`${label}. Arrow keys move, Shift and the left or right arrow turn the board, Shift and up or down tilt it, N turns it back to the plain view, plus and minus zoom, 0 shows the whole town. Tab to a landlord sign or a building.`}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <svg className="wb-svg" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden={false}>
          <g ref={camRef} transform={camera}>
            <Ground layout={layout} />
            {lod !== "far" && <Markings layout={layout} />}
            {layout.districts.map((d, di) => (
              <g key={d.id} className={`wd${d.color}${focusIdx >= 0 && di !== focusIdx ? " wb-dim" : ""}`} data-d={lod === "far" ? di : undefined}>
                {lod === "far" && <title>{`${d.name}: ${homesIn(d.counts)}. Tap to see their properties`}</title>}
                {d.blocks.map((k) => (
                  <Block key={k} b={layout.blocks[k]} raised={lod === "far"} />
                ))}
              </g>
            ))}
            {layout.parks.map((b, k) => (
              <ParkGround key={`p${k}`} b={b} near={lod !== "far"} />
            ))}
            {live &&
              layout.buildings.map((b) => (live.alerts.get(b.id)?.hazard === "flood" ? <Flood key={`f${b.id}`} b={b} /> : null))}
            {lod === "far" && <IslandNames layout={layout} s={s} />}
            {lod === "far" &&
              layout.districts.map((d, di) => (!d.blocks.length ? null :
                <g key={`c${d.id}`} className={`wd${d.color}${focusIdx >= 0 && di !== focusIdx ? " wb-dim" : ""}`}>
                  <DistrictCard d={d} di={di} place={cards?.get(di) ?? null} alerts={byDistrict?.[di] ?? null} show={show} />
                </g>
              ))}
          </g>
        </svg>
        <svg className="wb-svg wb-cars" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden>
          <g ref={carCamRef} transform={camera}>
            {lod !== "far" && trafficBox && <Walkers parks={layout.parks} view={trafficBox} moving={moving} />}
            {lod !== "far" && trafficBox && <Traffic layout={layout} view={trafficBox} moving={moving} busy={cameraBusy} />}
          </g>
        </svg>
        <svg className="wb-svg wb-top" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden={false}>
          <g ref={topCamRef} transform={camera}>
            {visible.map((it) =>
              it.t === "t" ? (
                <Tree key={`t${it.x},${it.y}`} x={it.x} y={it.y} />
              ) : it.t === "f" ? (
                <Fountain key={`f${it.x},${it.y}`} x={it.x} y={it.y} />
              ) : (
                <Building key={layout.buildings[it.i].id} i={it.i} b={layout.buildings[it.i]} data={byId.get(layout.buildings[it.i].id)!} near={lod === "near"} named={named.has(it.i)} selected={layout.buildings[it.i].id === openId} s={s} color={layout.districts[layout.buildings[it.i].district].color} dim={focusIdx >= 0 && layout.buildings[it.i].district !== focusIdx} alert={live?.alerts.get(layout.buildings[it.i].id)?.first ?? null} health={live ? health[it.i] : null} town={realTown} />
              ),
            )}
            {lod !== "far" &&
              layout.districts.map((d, di) => ((!signs?.has(di) && di !== focusIdx) || !d.blocks.length ? null :
                <DistrictSign key={d.id} d={d} at={layout.blocks[d.blocks[0]]} di={di} s={s} dim={focusIdx >= 0 && di !== focusIdx} health={live ? landlordHealth[di] : null} waiting={show.needsYou && !pinKinds.includes("needsYou") ? (byDistrict?.[di]?.needsYou ?? 0) : 0} />
              ))}
            {live && (
              <g className="wb-pins">
                {(lod === "far" ? layout.buildings.map((_, i) => i) : visible.flatMap((it) => (it.t === "b" ? [it.i] : []))).map((i) => {
                  const b = layout.buildings[i];
                  const a = live.alerts.get(b.id);
                  if (!a) return null;
                  // A fire, a flood, a gas smell or a lockout always shows, whatever is switched off.
                  const kinds = pinKinds.filter((k) => (show[k] || (k === "emergency" && a.hazard)) && a[k] > 0);
                  if (kinds.length === 0) return null;
                  return (
                    <g key={b.id}>
                      {a.hazard === "lockout" && lod !== "far" && <Waiting b={b} s={s} dim={focusIdx >= 0 && b.district !== focusIdx} />}
                      <Pins i={i} b={b} a={a} kinds={kinds} s={s} fresh={live.fresh.has(b.id)} dim={focusIdx >= 0 && b.district !== focusIdx} />
                    </g>
                  );
                })}
              </g>
            )}
          </g>
        </svg>
        {!view && <p className="wb-loading">Drawing the town</p>}
      </div>

      {zoomedIn && focusIdx < 0 && <Overview layout={layout} frameRef={frameRef} onJump={jumpTo} />}
      {focusIdx >= 0 && <LandlordPanel d={layout.districts[focusIdx]} layout={layout} byId={byId} openId={openId} health={live ? health : null} />}

      {totals && (
        <div className={`wb-over${onFire.length > 0 ? " has-sos" : ""}`}>
          <RightNow totals={totals} health={townHealth} show={show} rentKnown={rentKnown && !hqOrg?.startsWith("console-")} onToggle={(k) => setShow((v) => ({ ...v, [k]: !v[k] }))} />
        </div>
      )}

      {totals && onFire.length > 0 && <HazardBanner key={onFire.length} list={onFire} />}

      <div className={`wb-tools${toolsOpen ? " is-open" : ""}`} role="toolbar" aria-label="Board view">
        <button type="button" className="wb-tools-toggle" onClick={() => setToolsOpen((v) => !v)} aria-expanded={toolsOpen} aria-label={toolsOpen ? "Hide the map buttons" : "Show the map buttons"}>
          {toolsOpen ? (
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M6 6 L18 18 M18 6 L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M4 7h10M18 7h2M4 17h2M10 17h10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /><circle cx="16" cy="7" r="2.4" fill="none" stroke="currentColor" strokeWidth="2.2" /><circle cx="8" cy="17" r="2.4" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>
          )}
        </button>
        <button type="button" onClick={() => size && zoomAt(size.w / 2, size.h / 2, 1.4)} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => size && zoomAt(size.w / 2, size.h / 2, 1 / 1.4)} aria-label="Zoom out">−</button>
        <div className="wb-turn" role="group" aria-label="Turn the board">
          <button type="button" onClick={() => turnBy(-45)} aria-label="Turn the board left" title="Turn left. Or drag with the right mouse button, or with Shift, to turn and tilt freely">↺</button>
          <button type="button" onClick={() => turnBy(45)} aria-label="Turn the board right" title="Turn right. Or drag with the right mouse button, or with Shift, to turn and tilt freely">↻</button>
        </div>
        <button type="button" onClick={plainView} className="wb-north" aria-label="Turn the board back to north and level it" title="Back to north">
          <svg viewBox="-12 -12 24 24" width="24" height="24" aria-hidden style={{ transform: `rotate(${northAngle}deg)` }}>
            <path d="M0 -10 L5 2 L0 0 L-5 2 Z" className="wb-north-n" />
            <path d="M0 10 L5 2 L0 0 L-5 2 Z" className="wb-north-s" />
          </svg>
          <span>N</span>
        </button>
        <button type="button" onClick={fitAll} aria-label="Show the whole town" className="wb-fit">
          <svg className="wb-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span className="wb-word">Whole town</span>
        </button>
        <button type="button" onClick={toggleTraffic} aria-pressed={!moving} className="wb-fit" aria-label={moving ? "Pause the cars" : "Let the cars drive"} title={moving ? "Pause the cars" : "Let the cars drive"}>
          <svg className="wb-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden>{moving ? <path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /> : <path d="M8 5l11 7-11 7z" fill="currentColor" />}</svg>
          <span className="wb-word">{moving ? "Pause cars" : "Play cars"}</span>
        </button>
      </div>

      {focusIdx < 0 && <Legend />}

    </div>
  );
}

/** The sea, then each state's island: its shore (drawn twice, the lower copy as the cliff), grass, and roads. */
const Ground = memo(function Ground({ layout }: { layout: TownLayout }) {
  const r = (n: number) => Math.round(n * 10) / 10;
  const B = layout.bounds;
  // Far past the islands, so no edge shows even fully zoomed out on a tall phone screen.
  const sea = 4000 + 4 * Math.max(B.x1 - B.x0, B.y1 - B.y0);
  return (
    <g aria-hidden>
      <rect x={B.x0 - sea} y={B.y0 - sea} width={B.x1 - B.x0 + sea * 2} height={B.y1 - B.y0 + sea * 2} className="wb-sea" />
      {layout.islands.map((isl, n) => {
        const shore = (z: number) => isl.rings.map((ring) => `M${ring.map(([x, y]) => iso(x, y, z).map(r).join(" ")).join("L")}Z`).join("");
        const roads = isl.roads.map((b) => `M${[iso(b.x, b.y), iso(b.x + b.w, b.y), iso(b.x + b.w, b.y + b.d), iso(b.x, b.y + b.d)].map((p) => p.map(r).join(" ")).join("L")}Z`).join("");
        return (
          <g key={n}>
            <path d={shore(-9)} className="wb-cliff" />
            <path d={shore(0)} className="wb-land" />
            <path d={roads} className="wb-asphalt" />
          </g>
        );
      })}
    </g>
  );
});

/** Each island's name in the water below it, when the whole town is in view and there is more than one. */
function IslandNames({ layout, s }: { layout: TownLayout; s: number }) {
  if (layout.islands.length < 2) return null;
  return (
    <g aria-hidden>
      {layout.islands.map((isl, n) => (
        <text key={n} x={isl.label[0]} y={isl.label[1] + 8 * s} fontSize={13 * s} className="wb-t wb-isle">
          {isl.name ?? "Place not known"}
        </text>
      ))}
    </g>
  );
}

/** Lane lines down each avenue and crosswalks where streets meet them. One path each, drawn once. */
const Markings = memo(function Markings({ layout }: { layout: TownLayout }) {
  const { lanes, zebra } = useMemo(() => {
    const r = (n: number) => Math.round(n * 10) / 10;
    const seg = (a: [number, number], b: [number, number]) => `M${r(a[0])} ${r(a[1])}L${r(b[0])} ${r(b[1])}`;
    let lanes = "";
    for (const a of layout.avenues) lanes += seg(iso(a.x + a.w / 2, a.y), iso(a.x + a.w / 2, a.y + a.d));
    let zebra = "";
    const quad = (x0: number, y0: number, x1: number, y1: number) => `M${[iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)].map(([a, b]) => `${r(a)} ${r(b)}`).join("L")}Z`;
    for (const a of layout.avenues)
      for (const st of layout.streets) {
        // Crosswalks where this avenue run meets this street run, on the same island.
        if (st.island !== a.island || a.x < st.x - 0.01 || a.x + a.w > st.x + st.w + 0.01) continue;
        for (const y0 of [st.y - 0.55, st.y + st.d + 0.05]) {
          if (y0 < a.y || y0 + 0.5 > a.y + a.d) continue;
          for (let x = a.x + 0.15; x < a.x + a.w - 0.2; x += 0.32) zebra += quad(x, y0, x + 0.16, y0 + 0.5);
        }
      }
    return { lanes, zebra };
  }, [layout]);
  return (
    <g aria-hidden>
      <path d={zebra} className="wb-zebra" />
      <path d={lanes} className="wb-lane" />
    </g>
  );
});

function Block({ b, raised }: { b: CityBlock; raised: boolean }) {
  const h = raised ? 6 : 1.5;
  const f = boxFaces(b.x, b.y, b.w, b.d, h, false);
  const i = SIDEWALK;
  return (
    <>
      <polygon points={f.left} className="wb-curb-l" />
      <polygon points={f.right} className="wb-curb-r" />
      <polygon points={f.top} className={raised ? "wb-slab-top" : "wb-lot-walk"} />
      {!raised && <polygon points={poly(iso(b.x + i, b.y + i, h), iso(b.x + b.w - i, b.y + i, h), iso(b.x + b.w - i, b.y + b.d - i, h), iso(b.x + i, b.y + b.d - i, h))} className="wb-lot" vectorEffect="non-scaling-stroke" />}
    </>
  );
}

type CardPlace = { mode: "full" | "name"; scale: number; w: number; h: number; label: string; at: [number, number] };

/** The ways a landlord's card can show at the whole town view, best first: the full card where it fits the
 *  landlord's own area, otherwise the name alone at a readable size. */
function cardChoices(d: { center: [number, number]; room: number; name: string }, s: number): CardPlace[] {
  const at = iso(d.center[0], d.center[1], 6);
  const across = d.room * TILE;
  const label = trim(d.name, 20);
  const nameW = label.length * 8.4 + 28;
  const full = Math.min(s, (across * 0.7) / 196, (across * 0.3) / 48);
  const list: CardPlace[] = [];
  if (full / s >= 0.72) list.push({ mode: "full", scale: full, w: 196, h: 48, label, at });
  list.push({ mode: "name", scale: Math.max(s * 0.85, Math.min(s, (across * 0.75) / nameW)), w: nameW, h: 28, label, at });
  return list;
}

function DistrictCard({ d, di, place, alerts, show }: { d: { name: string; counts: WindowCounts; buildings: number[] }; di: number; place: CardPlace | null; alerts: ReturnType<typeof alertTotals> | null; show: Record<AlertKind, boolean> }) {
  const small = place?.mode !== "full";
  const ems = show.emergency ? (alerts?.emergency ?? 0) : 0;
  const yours = show.needsYou ? (alerts?.needsYou ?? 0) : 0;
  const said = [ems ? `${fmt(ems)} ${ems === 1 ? "emergency" : "emergencies"}` : "", yours ? `${fmt(yours)} waiting on you` : ""].filter(Boolean).join(", ");
  return (
    <g data-d={di} tabIndex={0} role="button" aria-label={`${d.name}: ${homesIn(d.counts)}${noHomes(d.counts) ? "" : `, ${fmt(d.counts.occupied)} occupied`}.${said ? ` ${said}.` : ""} See their properties`} className="wb-hit">
      {place && (
        <g transform={`translate(${place.at[0]} ${place.at[1]}) scale(${place.scale})`}>
          <rect x={-place.w / 2} y={small ? -12 : -22} width={place.w} height={small ? 28 : 48} rx={14} className="wb-sign-shadow" />
          <rect x={-place.w / 2} y={small ? -14 : -24} width={place.w} height={small ? 28 : 48} rx={14} className="wb-card-bg" />
          <text y={small ? 5 : -5} textAnchor="middle" className="wb-t wb-t-name wb-t-on">{place.label}</text>
          {!small && (
            <text y={14} textAnchor="middle" className="wb-t wb-t-sub wb-t-on">
              <tspan className="wb-t-num">{fmt(d.buildings.length)}</tspan> {d.buildings.length === 1 ? "building" : "buildings"} · {homesShort(d.counts)}
            </text>
          )}
          {(ems > 0 || yours > 0) && (
            <g transform={`translate(${place.w / 2 - 4} ${small ? -14 : -24})`} aria-hidden>
              {ems > 0 && <Badge x={0} n={ems} cls="wb-badge-sos" />}
              {yours > 0 && <Badge x={ems > 0 ? -24 : 0} n={yours} cls="wb-badge-you" />}
            </g>
          )}
        </g>
      )}
    </g>
  );
}

/** How the buildings on this board are looked after: one bar, worst first, with the count of each level. */
function HealthBar({ t }: { t: HealthTally }) {
  const all = HEALTH_ORDER.reduce((n, h) => n + t[h], 0);
  if (all === 0) return null;
  const said = HEALTH_ORDER.filter((h) => t[h] > 0).map((h) => `${t[h]} ${HEALTH_WORD[h].toLowerCase()}`).join(", ");
  return (
    <span className="wb-health" title={HEALTH_ORDER.map((h) => `${HEALTH_WORD[h]}: ${HEALTH_TIP[h]}`).join(". ")}>
      <span className="wb-health-word">Health</span>
      <span className="wb-health-bar" role="img" aria-label={`Building health: ${said}`}>
        {HEALTH_ORDER.map((h) => (t[h] > 0 ? <i key={h} className={`is-${h}`} style={{ flexGrow: t[h] }} /> : null))}
      </span>
      <span className="wb-health-n"><span className="w-num">{t.good}</span> of <span className="w-num">{all}</span> good</span>
    </span>
  );
}

function Badge({ x, n, cls }: { x: number; n: number; cls: string }) {
  const t = n > 99 ? "99+" : String(n);
  const w = Math.max(20, t.length * 7 + 10);
  return (
    <g transform={`translate(${x} 0)`} className={cls}>
      <rect x={-w / 2} y={-10} width={w} height={20} rx={10} className="wb-badge-bg" />
      <text y={4} textAnchor="middle" className="wb-t wb-t-badge">{t}</text>
    </g>
  );
}

const PIN_WORD: Record<AlertKind, string> = { emergency: "!", needsYou: "", rent: "$" };

/** The alerts over one building: a red pin for an emergency, a gold bubble with how many wait on the office, a navy
 *  coin for rent still owed. Tapping one opens the building, like tapping the building. */
function Pins({ i, b, a, kinds, s, fresh, dim }: { i: number; b: LaidBuilding; a: BuildingAlert; kinds: AlertKind[]; s: number; fresh: boolean; dim: boolean }) {
  const [x, y] = iso(b.x + b.w / 2, b.y + b.d / 2, b.height + b.roof + 6);
  const step = 26;
  const x0 = -((kinds.length - 1) * step) / 2;
  return (
    <g data-b={i} transform={`translate(${x} ${y}) scale(${s})`} className={`wb-hit wb-pin-row${dim ? " wb-dim" : ""}`} aria-hidden>
      <title>{a.first}</title>
      {a.hazard === "fire" && <Flames />}
      {kinds.map((k, j) => (
        <g key={k} transform={`translate(${x0 + j * step} ${k === "emergency" && a.hazard ? -30 : -14})`}>
          {k === "emergency" && a.hazard ? (
            <g className={`wb-pin wb-pin-emergency wb-hz wb-hz-${a.hazard}${fresh ? " is-new" : ""}`}>
              <circle r={17} className="wb-pin-pulse" />
              <path d="M0 18 L-6 10 L6 10 Z" className="wb-pin-tail" />
              <circle r={15} className="wb-pin-bg" />
              <path d={HAZARD_ICON[a.hazard]} className="wb-hz-icon" fillRule="evenodd" />
            </g>
          ) : (
          <g className={`wb-pin wb-pin-${k}${fresh && k === "emergency" ? " is-new" : ""}`}>
            <path d="M0 13 L-5 6 L5 6 Z" className="wb-pin-tail" />
            <circle r={11} className="wb-pin-bg" />
            <text y={4.5} textAnchor="middle" className="wb-t wb-t-pin">{k === "needsYou" ? (a.needsYou > 9 ? "9+" : String(a.needsYou)) : PIN_WORD[k]}</text>
          </g>
          )}
        </g>
      ))}
    </g>
  );
}

/** An exclamation mark, for an emergency of another kind. */
const OTHER_ICON = "M-2 -9 H2 L1.3 3 H-1.3Z M-2 7 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0Z";
const HAZARD_ICON: Record<Hazard, string> = {
  // A flame, a drop of water, a cloud: drawn for Pesta World.
  fire: "M0 -10 C5 -4 7 0 6 4 C5 8 2 10 0 10 C-3 10 -6 8 -6 4 C-6 1 -4 -1 -3 -3 C-2 0 -1 1 0 1 C1 -2 0 -6 0 -10Z",
  flood: "M0 -10 C4 -4 7 0 7 3.5 A7 7 0 0 1 -7 3.5 C-7 0 -4 -4 0 -10Z",
  gas: "M-7 4 A4 4 0 0 1 -5 -3 A5 5 0 0 1 4 -5 A4.5 4.5 0 0 1 8 2 A3 3 0 0 1 6 7 L-5 7 A3 3 0 0 1 -7 4Z",
  // A key, for a resident locked out.
  lockout: "M-4 -5 A5 5 0 1 0 -4 5 A5 5 0 1 0 -4 -5Z M-4 -2 A2 2 0 1 0 -4 2 A2 2 0 1 0 -4 -2Z M1 -1.5 H9 V1.5 H8 V5 H5.5 V1.5 H4.5 V4 H2.5 V1.5 H1Z",
};

/** Someone waiting outside the door of a building where a resident is locked out, with a key in a bubble. */
function Waiting({ b, s, dim }: { b: LaidBuilding; s: number; dim: boolean }) {
  const [x, y] = iso(b.x + b.w + 0.3, b.y + b.d * 0.55, 0);
  return (
    <g transform={`translate(${x} ${y})`} className={`wb-wait${dim ? " wb-dim" : ""}`} aria-hidden>
      <Person shirt={1} skin={2} />
      <g transform={`translate(5 -20) scale(${Math.max(0.6, Math.min(1, s * 1.4))})`} className="wb-wait-bubble">
        <circle r={7} className="wb-wait-bg" />
        <path d={HAZARD_ICON.lockout} transform="scale(0.5)" className="wb-wait-key" fillRule="evenodd" />
      </g>
    </g>
  );
}

/** Flames and smoke over a building where a fire was reported. Still flames when motion is reduced. */
function Flames() {
  return (
    <g className="wb-fire" transform="translate(0 -4)" aria-hidden>
      <circle cx={-4} cy={-46} r={7} className="wb-smoke s1" />
      <circle cx={5} cy={-56} r={9} className="wb-smoke s2" />
      <circle cx={-2} cy={-68} r={11} className="wb-smoke s3" />
      <path d="M-14 0 C-16 -10 -9 -14 -8 -22 C-4 -16 -2 -12 -2 -8 C0 -14 2 -20 0 -30 C8 -22 12 -12 10 -4 C12 -8 14 -10 14 -14 C18 -6 16 0 12 2 Z" className="wb-flame f1" />
      <path d="M-8 1 C-9 -6 -5 -9 -4 -14 C-1 -10 0 -7 0 -4 C2 -8 4 -12 3 -18 C8 -12 9 -5 7 0 Z" className="wb-flame f2" />
    </g>
  );
}

/** Water spreading around a building where flooding was reported. On the ground, under the buildings. */
function Flood({ b }: { b: LaidBuilding }) {
  const m = 0.7;
  return (
    <g className="wb-flood" aria-hidden>
      <polygon points={poly(iso(b.x - m, b.y - m, 1.6), iso(b.x + b.w + m, b.y - m, 1.6), iso(b.x + b.w + m, b.y + b.d + m, 1.6), iso(b.x - m, b.y + b.d + m, 1.6))} className="wb-water" />
      <polygon points={poly(iso(b.x - m, b.y - m, 1.6), iso(b.x + b.w + m, b.y - m, 1.6), iso(b.x + b.w + m, b.y + b.d + m, 1.6), iso(b.x - m, b.y + b.d + m, 1.6))} className="wb-ripple" vectorEffect="non-scaling-stroke" />
    </g>
  );
}

/** Every open emergency on this board: a small card in the top right corner, never in the way, until the report is
 *  closed. It can fold to one small button; a new report opens it again. */
function HazardBanner({ list }: { list: HazardReport[] }) {
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) [^·]+· /, "");
    document.title = `(${list.length}) ${hazardWord(list[0].hazard)} · ${base}`;
    return () => {
      document.title = base;
    };
  }, [list]);
  const n = list.length;
  const head = `${fmt(n)} ${n === 1 ? "emergency" : "emergencies"} to watch`;
  if (folded)
    return (
      <div className="wb-sos is-folded" role="status">
        <button type="button" className="wb-sos-open" onClick={() => setFolded(false)} aria-label={`${head}. Show them`}>
          <svg viewBox="-12 -12 24 24" className={`wb-sos-ic is-${list[0].hazard ?? "other"}`} aria-hidden><path d={list[0].hazard ? HAZARD_ICON[list[0].hazard] : OTHER_ICON} fillRule="evenodd" /></svg>
          <span className="w-num">{fmt(n)}</span>
        </button>
      </div>
    );
  return (
    <section className="wb-sos" role="alert" aria-label={head}>
      <header>
        <b>{head}</b>
        <button type="button" className="wb-sos-fold" onClick={() => setFolded(true)} aria-label="Make this smaller" title="Make this smaller">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 12h12" /></svg>
        </button>
      </header>
      <ul>
        {list.slice(0, 3).map((h) => (
          <li key={`${h.buildingId}${h.what}`} className={`wb-sos-row is-${h.hazard ?? "other"}`}>
            <svg viewBox="-12 -12 24 24" className={`wb-sos-ic is-${h.hazard ?? "other"}`} aria-hidden><path d={h.hazard ? HAZARD_ICON[h.hazard] : OTHER_ICON} fillRule="evenodd" /></svg>
            <p title={h.what}>
              <b>{hazardWord(h.hazard)}</b>
              <span>{h.buildingId ? h.address ?? "Address missing" : "Building not found yet"}</span>
            </p>
            <button type="button" onClick={() => (h.buildingId ? openBuilding(h.buildingId) : window.dispatchEvent(new Event("w-open-needs")))} aria-label={`Open ${hazardWord(h.hazard).toLowerCase()} at ${h.address ?? "the building"}`}>Open</button>
          </li>
        ))}
      </ul>
      {n > 3 && <p className="wb-sos-more wb-sos-wide">And <span className="w-num">{fmt(n - 3)}</span> more in Needs you now.</p>}
      {n > 1 && <p className="wb-sos-more wb-sos-phone">And <span className="w-num">{fmt(n - 1)}</span> more in Needs you now.</p>}
      {list.every((h) => h.hazard) && <p className="wb-sos-more wb-sos-wide">Mike is on each one and the office is told.</p>}
    </section>
  );
}

const HEALTH_TIP: Record<Health, string> = {
  emergency: "an emergency is open",
  behind: "much waits on you for its size, or many homes are down",
  care: "something waits on you",
  good: "nothing waits on you",
};

/** Over the board: what needs someone right now in this town. Each one shows or hides its pins. */
/** rentKnown: false in a client's World from the voice console, which has no rent yet, so it never says all rent is paid. */
function RightNow({ totals, health, show, rentKnown, onToggle }: { totals: ReturnType<typeof alertTotals>; health: HealthTally | null; show: Record<AlertKind, boolean>; rentKnown: boolean; onToggle: (k: AlertKind) => void }) {
  const money = (n: number) => `$${fmt(Math.round(n))}`;
  const all: { k: AlertKind; n: number; text: React.ReactNode; none: string }[] = [
    { k: "emergency", n: totals.emergency, text: <><span className="w-num">{fmt(totals.emergency)}</span> {totals.emergency === 1 ? "emergency" : "emergencies"}</>, none: "No emergencies" },
    { k: "needsYou", n: totals.needsYou, text: <><span className="w-num">{fmt(totals.needsYou)}</span> waiting on you</>, none: "Nothing waiting on you" },
    { k: "rent", n: totals.rent, text: <><span className="w-num">{money(totals.rent)}</span> rent owed</>, none: "All rent paid" },
  ];
  const items = all.filter((it) => rentKnown || it.k !== "rent");
  const small = useSyncExternalStore(onNowChange, nowSmall, () => false);
  if (small)
    return (
      <div className="wb-now is-small">
        <button type="button" className="wb-now-open" onClick={() => setNowSmall(false)} aria-label={`Right now: ${fmt(totals.emergency)} ${totals.emergency === 1 ? "emergency" : "emergencies"}, ${fmt(totals.needsYou)} waiting on you. Show more`} title="Show more">
          <span className="wb-now-live" aria-hidden />
          <span className="wb-now-h">Right now</span>
          {totals.emergency > 0 && (
            <span className="wb-now-mini is-emergency">
              <i aria-hidden className="wb-now-dot is-emergency" />
              <span className="w-num">{fmt(totals.emergency)}</span>
            </span>
          )}
          {totals.needsYou > 0 && (
            <span className="wb-now-mini">
              <i aria-hidden className="wb-now-dot is-needsYou" />
              <span className="w-num">{fmt(totals.needsYou)}</span>
            </span>
          )}
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 6v12M6 12h12" /></svg>
        </button>
      </div>
    );
  return (
    <div className="wb-now" role="group" aria-label="Right now. Each button shows or hides its pins on the board.">
      <span className="wb-now-live" aria-hidden />
      <span className="wb-now-h">Right now</span>
      {health && <HealthBar t={health} />}
      {items.map((it) => (
        <button key={it.k} type="button" className={`wb-now-chip is-${it.k}`} aria-pressed={show[it.k]} disabled={it.n === 0} onClick={() => onToggle(it.k)}>
          <i aria-hidden className={`wb-now-dot is-${it.k}`} />
          {it.n === 0 ? it.none : it.text}
        </button>
      ))}
      <button type="button" className="wb-now-fold" onClick={() => setNowSmall(true)} aria-label="Make this smaller" title="Make this smaller">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 12h12" /></svg>
      </button>
    </div>
  );
}

// Right now made smaller stays smaller on every board and every visit, until it is opened again.
function onNowChange(cb: () => void) {
  window.addEventListener("w-now", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("w-now", cb);
    window.removeEventListener("storage", cb);
  };
}
function nowSmall() {
  try {
    return window.localStorage.getItem("w-now") === "small";
  } catch {
    return false;
  }
}
function setNowSmall(small: boolean) {
  try {
    window.localStorage.setItem("w-now", small ? "small" : "open");
  } catch {
    // Storage is off: the choice holds until the page changes.
  }
  window.dispatchEvent(new Event("w-now"));
}

/** A small map of the whole town in the corner while zoomed in. The frame shows what is on screen; tap or drag
 *  on it to go there. Keyboard users have the arrow keys and 0 for the whole town, so it is not a tab stop. */
const Overview = memo(function Overview({ layout, frameRef, onJump }: { layout: TownLayout; frameRef: React.RefObject<SVGRectElement | null>; onJump: (x: number, y: number, glide: boolean) => void }) {
  const B = layout.bounds;
  const pad = 30;
  const top = (b: CityBlock) => poly(iso(b.x, b.y), iso(b.x + b.w, b.y), iso(b.x + b.w, b.y + b.d), iso(b.x, b.y + b.d));
  const down = useRef(false);
  const at = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    const m = svg.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y] as const;
  };
  return (
    <div className="wb-mini" title="The whole town. Tap or drag to move there.">
      <svg
        viewBox={`${B.x0 - pad} ${B.y0 - pad} ${B.x1 - B.x0 + pad * 2} ${B.y1 - B.y0 + pad * 2}`}
        aria-hidden
        onPointerDown={(e) => {
          down.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = at(e);
          if (p) onJump(p[0], p[1], true);
        }}
        onPointerMove={(e) => {
          if (!down.current) return;
          const p = at(e);
          if (p) onJump(p[0], p[1], false);
        }}
        onPointerUp={() => (down.current = false)}
        onPointerCancel={() => (down.current = false)}
      >
        <rect x={B.x0 - pad} y={B.y0 - pad} width={B.x1 - B.x0 + pad * 2} height={B.y1 - B.y0 + pad * 2} className="wb-mini-sea" />
        {layout.islands.map((isl, n) => (
          <path key={n} d={isl.rings.map((ring) => `M${ring.map(([x, y]) => iso(x, y).map(Math.round).join(" ")).join("L")}Z`).join("")} className="wb-mini-ground" />
        ))}
        {layout.districts.map((d) => (
          <g key={d.id} className={`wd${d.color}`}>
            {d.blocks.map((k) => (
              <polygon key={k} points={top(layout.blocks[k])} className="wb-mini-block" />
            ))}
          </g>
        ))}
        {layout.parks.map((b, k) => (
          <polygon key={`p${k}`} points={top(b)} className="wb-park-far" />
        ))}
        <rect ref={frameRef} className="wb-mini-frame" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
});

function DistrictSign({ d, at, di, s, dim, waiting, health }: { d: { name: string; color: number; counts: WindowCounts }; at: CityBlock; di: number; s: number; dim: boolean; waiting: number; health: Health | null }) {
  const [x, y] = iso(at.x + 0.3, at.y + 0.3, 2);
  const name = trim(d.name, 26);
  const w = signWidth(d.name);
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} data-d={di} tabIndex={0} role="button" aria-label={`${d.name}: ${homesIn(d.counts)}.${health ? ` Health: ${HEALTH_WORD[health]}.` : ""}${waiting ? ` ${fmt(waiting)} waiting on you.` : ""} See their properties`} className={`wb-hit wb-sign wd${d.color}${dim ? " wb-dim" : ""}`}>
      <rect x={-w / 2} y={-13} width={w} height={24} rx={12} className="wb-sign-shadow" />
      <rect x={-w / 2} y={-15} width={w} height={24} rx={12} className="wb-card-bg" />
      <circle cx={-w / 2 + 13} cy={-3} r={health ? 5 : 4} className={health ? `wb-sign-dot wb-hdot is-${health}` : "wb-sign-dot"} />
      <text x={-w / 2 + 23} y={1.2} className="wb-t wb-t-sign wb-t-on">{name}</text>
      {waiting > 0 && (
        <g transform={`translate(${w / 2} -14)`} aria-hidden>
          <Badge x={0} n={waiting} cls="wb-badge-you" />
        </g>
      )}
    </g>
  );
}

/** One landlord in focus: what they own, in plain rows. Tap a row to open that building. */
function LandlordPanel({ d, layout, byId, openId, health }: { d: TownLayout["districts"][number]; layout: TownLayout; byId: Map<string, WorldBuilding>; openId: string | null; health: BuildingHealth[] | null }) {
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headRef.current?.focus();
  }, [d.id]);
  const rows = d.buildings
    .map((i) => ({ b: layout.buildings[i], data: byId.get(layout.buildings[i].id)!, h: health?.[i] ?? null }))
    // Worst health first, so what needs care is at the top.
    .sort((x, y) => (x.h && y.h ? HEALTH_ORDER.indexOf(x.h.level) - HEALTH_ORDER.indexOf(y.h.level) : 0) || x.data.address.localeCompare(y.data.address, "en", { numeric: true }));
  const c = d.counts;
  return (
    <aside className={`wb-lp wd${d.color}`} aria-labelledby="wb-lp-h">
      <div className="wb-lp-head">
        <span className="wb-lp-dot" aria-hidden />
        <h2 id="wb-lp-h" ref={headRef} tabIndex={-1}>{d.name}</h2>
        <button type="button" className="wb-lp-x" onClick={closeLandlord} aria-label="Close and show every landlord">×</button>
      </div>
      <dl className="wb-lp-sum">
        <div><dt>Buildings</dt><dd className="w-num">{fmt(rows.length)}</dd></div>
        <div><dt>Homes</dt><dd className={homeCls(c)}>{homeCount(c, c.total)}</dd>{homesGap(c) && <dd className="wt-gap">{homesGap(c)}</dd>}</div>
        <div><dt>Occupied</dt><dd className={homeCls(c)}>{homeCount(c, c.occupied)}</dd></div>
        <div><dt>For rent</dt><dd className={homeCls(c)}>{homeCount(c, c.forRent)}</dd></div>
      </dl>
      <h3 className="wb-lp-sub">Their properties</h3>
      {rows.length === 0 && <p className="wb-lp-none">No properties yet. Add one from the menu and it shows up here.</p>}
      <ul className="wb-lp-list">
        {rows.map(({ b, data, h }) => (
          <li key={b.id}>
            <button type="button" onClick={() => openBuilding(b.id)} aria-current={b.id === openId ? "true" : undefined}>
              <span className="wb-lp-addr">
                {buildingLabel(data)}
                {h && <span className={`wb-lp-health is-${h.level}`}>{HEALTH_WORD[h.level]}</span>}
              </span>
              {h && h.why.length > 0 && <span className="wb-lp-why">{h.why.join(" · ")}</span>}
              <span className="wb-lp-meta">
                {data.kind ? `${KIND_LABEL[data.kind]} · ` : ""}
                {b.counts.unsure ? (data.kind ? "homes not known" : "Homes not known") : <><span className="w-num">{fmt(b.counts.total)}</span> {b.counts.total === 1 ? "home" : "homes"}</>}
                {b.counts.forRent > 0 && (
                  <>
                    {" · "}
                    <span className="w-num">{fmt(b.counts.forRent)}</span> for rent
                  </>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="wb-lp-all" onClick={closeLandlord}>Show every landlord</button>
    </aside>
  );
}

/** A small town's fountain on its plaza: stone paving, a round basin, a two tier fountain and falling water. Scenery. */
function Fountain({ x, y }: { x: number; y: number }) {
  const Z = 1.5;
  const ring = (r: number, z: number, n = 28) => poly(...Array.from({ length: n }, (_, k) => iso(x + Math.cos((k / n) * Math.PI * 2) * r, y + Math.sin((k / n) * Math.PI * 2) * r, z)));
  const P = 1.75;
  const [cx, cy] = iso(x, y, Z);
  return (
    <g aria-hidden className="wb-fountain">
      <polygon points={poly(iso(x - P, y - P, Z), iso(x + P, y - P, Z), iso(x + P, y + P, Z), iso(x - P, y + P, Z))} className="wb-plaza" />
      <polygon points={ring(1.55, Z)} className="wb-plaza-ring" />
      <Flowerpot x={x - P + 0.35} y={y + P - 0.35} />
      <Flowerpot x={x + P - 0.35} y={y - P + 0.35} />
      <polygon points={ring(1.15, Z)} className="wb-basin-side" transform="translate(0 0)" />
      <polygon points={ring(1.15, Z + 5)} className="wb-basin-rim" />
      <polygon points={ring(0.98, Z + 4.4)} className="wb-basin-water" />
      <ellipse cx={cx} cy={cy - 4.4} rx={10} ry={5} className="wb-basin-ripple" />
      <rect x={cx - 1.6} y={cy - 20} width={3.2} height={16} rx={1.2} className="wb-fountain-stem" />
      <ellipse cx={cx} cy={cy - 19} rx={7} ry={3.2} className="wb-fountain-bowl" />
      <ellipse cx={cx} cy={cy - 19.6} rx={5.6} ry={2.4} className="wb-basin-water" />
      <rect x={cx - 0.9} y={cy - 27} width={1.8} height={8} rx={0.8} className="wb-fountain-stem" />
      <path d={`M${cx} ${cy - 28} q -6 -4 -9 9 M${cx} ${cy - 28} q 6 -4 9 9 M${cx} ${cy - 28} q -2 -6 -4 9 M${cx} ${cy - 28} q 2 -6 4 9`} className="wb-jet" />
      <path d={`M${cx - 6.5} ${cy - 18} q -3 2 -5 12 M${cx + 6.5} ${cy - 18} q 3 2 5 12`} className="wb-jet is-low" />
    </g>
  );
}

function Flowerpot({ x, y }: { x: number; y: number }) {
  const [sx, sy] = iso(x, y, 1.5);
  return (
    <g transform={`translate(${sx} ${sy})`}>
      <path d="M-3 0 L-2.2 -4 L2.2 -4 L3 0 Z" className="wb-pot" />
      <circle cy={-6} r={3.4} className="wb-leaf" />
      <circle cx={-1.4} cy={-7} r={1} className="wb-fl-a" />
      <circle cx={1.3} cy={-5.6} r={1} className="wb-fl-c" />
    </g>
  );
}

function Tree({ x, y }: { x: number; y: number }) {
  const [sx, sy] = iso(x, y, 3);
  return (
    <g transform={`translate(${sx} ${sy})`} aria-hidden>
      <ellipse cx={4} cy={1} rx={8} ry={3.5} className="wb-shadow" />
      <rect x={-1} y={-8} width={2} height={8} rx={1} className="wb-trunk" />
      <circle cy={-13} r={7.5} className="wb-leaf" />
      <circle cx={-2.2} cy={-15.5} r={3.6} className="wb-leaf-hi" />
    </g>
  );
}

/** A small portfolio shows its building names on the board before zooming in; a big one only up close. */
const NAMED_MAX = 40;
/** A building name sign's width in screen pixels. */
const nameWidth = (n: string) => n.length * 6.8 + 20;

const Building = memo(function Building({ i, b, data, near, named, selected, s, color, dim, alert, health, town: townPer }: { town?: number; color: number; i: number; b: LaidBuilding; data: WorldBuilding; near: boolean; named: boolean; selected: boolean; s: number; dim: boolean; alert: string | null; health: BuildingHealth | null }) {
  const sh = useMemo(() => shell(b), [b]);
  const real = useMemo(() => (data.realShape ? realShell(b, data.realShape, townPer) : null), [b, data.realShape, townPer]);
  const w = useMemo(() => (near ? windowPaths(b, data.windows) : null), [near, b, data.windows]);
  const X = b.x + b.w;
  const Y = b.y + b.d;
  const [tx, ty] = iso(b.x + b.w / 2, b.y + b.d / 2, (real ? real.height : b.height + b.roof) + 10);
  const tag = named ? buildingTag(data) : null;
  // Soft light from the back left: the shadow falls to the front right and grows with height.
  const e = Math.min(1.6, 0.2 + (b.height + b.roof) / 120);
  const shadow = poly(iso(X, b.y), iso(X + e, b.y + e * 0.4), iso(X + e, Y + e * 0.4), iso(b.x + e * 0.2, Y + e * 0.1), iso(b.x, Y));
  const glass = b.arch === "highrise";
  const [sideL, sideR] = sh.extraSide ? sh.extraSide.split("|") : ["", ""];
  return (
    <g data-b={i} tabIndex={0} role="button" aria-label={`${buildingLabel(data)}: ${homesIn(b.counts)}${noHomes(b.counts) ? "" : `, ${fmt(b.counts.occupied)} occupied`}.${health ? ` Health: ${HEALTH_WORD[health.level]}.` : ""}${alert ? ` ${alert}` : ""}`} className={`wb-hit wb-bldg wb-${b.arch} wd${color}${dim ? " wb-dim" : ""}`}>
      {real ? (
        <g className="wb-real" style={realLook(data.realShape)}>
          <path d={real.ground} className="wb-shadow" fillRule="evenodd" transform={`translate(${(0.8 + real.height / 60).toFixed(1)} ${(0.4 + real.height / 120).toFixed(1)})`} />
          {real.blocks.map((k, j) => (
            <g key={j}>
              {k.walls.map((w, q) => (
                <polygon key={q} points={w.pts} className={w.side === "l" ? "wb-wall-l" : "wb-wall-r"} />
              ))}
              {near && k.lines && <path d={k.lines} className="wb-floorline" />}
              {near && k.winL && <path d={k.winL} className="wb-real-win-l" />}
              {near && k.winR && <path d={k.winR} className="wb-real-win-r" />}
              {k.rim && <path d={k.rim} className="wb-roof-rim" />}
              {k.slopes?.map((f, q) => (
                <polygon key={`s${q}`} points={f.pts} className={`wb-slope-${f.side}`} />
              ))}
              {k.top && <path d={k.top} className="wb-roof" fillRule="evenodd" />}
            </g>
          ))}
          {selected && <path d={real.ground} fill="none" stroke="var(--w-gold)" strokeWidth={3 * s} />}
        </g>
      ) : (
      <>
      <polygon points={shadow} className="wb-shadow" />
      <polygon points={sh.left} className={glass ? "wb-glass-l" : "wb-wall-l"} />
      <polygon points={sh.right} className={glass ? "wb-glass-r" : "wb-wall-r"} />
      {near && sh.lines && <path d={sh.lines} className="wb-floorline" />}
      {w && (
        <>
          {w.occupied && <path d={w.occupied} className="wb-w-lit" />}
          {w.forRent && <path d={w.forRent} className="wb-w-rent" />}
          {w.movingIn && <path d={w.movingIn} className="wb-w-move" />}
          {w.ribbon && <path d={w.ribbon} className="wb-w-ribbon" />}
          {w.down && <path d={w.down} className="wb-w-down" />}
          {w.boards && <path d={w.boards} className="wb-w-boards" />}
          {w.unknown && <path d={w.unknown} className="wb-w-unknown" />}
        </>
      )}
      {sh.cornice && <path d={sh.cornice} className="wb-cornice" />}
      {b.roof > 0 && b.arch === "house" && near && sh.extra && <path d={sh.extra} className="wb-door" />}
      <polygon points={sh.top} className={b.roof > 0 ? "wb-roof-back" : "wb-roof"} />
      {b.roof > 0 && <polygon points={sh.slope} className="wb-roof-front" />}
      {b.roof > 0 && <polygon points={sh.gable} className="wb-gable" />}
      {b.roof === 0 && near && sh.extra && (
        <g className="wb-plant">
          <polygon points={sideL} className="wb-wall-l" />
          <polygon points={sideR} className="wb-wall-r" />
          <polygon points={sh.extra} className="wb-plant-top" />
        </g>
      )}
      {selected && <polygon points={poly(iso(b.x, b.y), iso(X, b.y), iso(X, Y), iso(b.x, Y))} fill="none" stroke="var(--w-gold)" strokeWidth={3 * s} />}
      </>
      )}
      {named && tag && (
        <g transform={`translate(${tx} ${ty - (b.overflow > 0 ? 20 : 2) * s}) scale(${s})`} className="wb-bname" aria-hidden>
          <rect x={-nameWidth(tag) / 2} y={-10} width={nameWidth(tag)} height={18} rx={9} />
          <text y={3} textAnchor="middle" className="wb-t wb-t-bname">{tag}</text>
        </g>
      )}
      {near && b.overflow > 0 && (
        <g transform={`translate(${tx} ${ty}) scale(${s})`}>
          <rect x={-30} y={-9} width={60} height={16} rx={8} fill="var(--w-panel)" stroke="var(--wb-line)" />
          <text y={3} textAnchor="middle" className="wb-t wb-t-tag">
            +<tspan className="wb-t-num">{fmt(b.overflow)}</tspan> homes
          </text>
        </g>
      )}
    </g>
  );
});

function Legend() {
  return (
    <details className="wb-legend">
      <summary>Key</summary>
      <ul>
        <li><i className="wb-sw wb-sw-lit" /> Occupied</li>
        <li><i className="wb-sw wb-sw-rent" /> For rent</li>
        <li><i className="wb-sw wb-sw-move" /> Moving in</li>
        <li><i className="wb-sw wb-sw-down" /> Down</li>
        <li><i className="wb-sw wb-sw-unk" /> No status in the data</li>
      </ul>
      <ul className="wb-legend-pins">
        <li><i className="wb-now-dot is-emergency" /> Emergency</li>
        <li><i className="wb-now-dot is-needsYou" /> Waiting on you, with how many</li>
        <li><i className="wb-now-dot is-rent" /> Rent still owed</li>
        <li><i className="wb-sw wb-sw-lot" /> Each landlord has their own color</li>
      </ul>
    </details>
  );
}

function signWidth(name: string) {
  return trim(name, 26).length * 6.6 + 30;
}

function trim(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** A real building's own colors, where the map records them or the satellite photo shows its roof. */
function realLook(shape: { wall?: string; roof?: string } | null | undefined): React.CSSProperties | undefined {
  const hex = /^#[0-9a-f]{6}$/i;
  const out: Record<string, string> = {};
  if (shape?.wall && hex.test(shape.wall)) out["--rw"] = shape.wall;
  if (shape?.roof && hex.test(shape.roof)) out["--rr"] = shape.roof;
  return Object.keys(out).length ? (out as React.CSSProperties) : undefined;
}
