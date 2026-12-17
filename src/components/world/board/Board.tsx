"use client";

// Board Town. One SVG, one camera. Pan and zoom move the camera directly (no React render per frame);
// every ~100 ms the view is committed so culling and level of detail catch up.
//   far:  each district is one slab with its totals
//   mid:  buildings, no windows
//   near: windows, only for buildings near the camera
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { layoutTown, SpatialIndex, iso, TILE, SIDEWALK, type Box, type CityBlock, type LaidBuilding, type TownLayout } from "@/lib/world/layout";
import type { WindowCounts, WorldBuilding, WorldDistrict } from "@/lib/world/model";
import { boxFaces, poly, shell, windowPaths } from "./geometry";
import { Traffic } from "./Traffic";
import { fmt, homes } from "./words";

export interface BoardTown {
  districts: WorldDistrict[];
  buildings: WorldBuilding[];
}

type View = { x: number; y: number; k: number };
type Item = { t: "b"; i: number; depth: number; box: Box } | { t: "t"; x: number; y: number; depth: number; box: Box };
const MIN_K = 0.08;
const MAX_K = 5;
const FAR = 0.5;
const NEAR = 1.35;
const COMMIT_MS = 90;

const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

function fitView(b: Box, w: number, h: number, pad = 24): View {
  const k = clampK(Math.min((w - pad * 2) / (b.x1 - b.x0), (h - pad * 2) / (b.y1 - b.y0)));
  return { k, x: w / 2 - ((b.x0 + b.x1) / 2) * k, y: h / 2 - ((b.y0 + b.y1) / 2) * k };
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Cars drive unless the device asks for less motion or the person paused them. The choice is remembered.
const trafficMoving = () => (window.localStorage.getItem("w-traffic") ?? (reducedMotion() ? "off" : "on")) === "on";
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

export function Board({ town, label }: { town: BoardTown; label: string }) {
  const layout = useMemo(() => layoutTown(town), [town]);
  const byId = useMemo(() => new Map(town.buildings.map((b) => [b.id, b])), [town]);
  // Buildings and trees share one back to front paint list, so a tree never draws over a building in front of it.
  const items = useMemo(() => {
    const list: Item[] = layout.buildings.map((b, i) => ({ t: "b", i, depth: b.x + b.w / 2 + b.y + b.d / 2, box: b.box }));
    layout.districts.forEach((d) =>
      d.trees.forEach(([x, y]) => {
        const [sx, sy] = iso(x, y);
        list.push({ t: "t", x, y, depth: x + y, box: { x0: sx - 10, y0: sy - 26, x1: sx + 10, y1: sy + 4 } });
      }),
    );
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
  const setCamera = useCallback((v: View) => {
    const t = `translate(${v.x} ${v.y}) scale(${v.k})`;
    camRef.current?.setAttribute("transform", t);
    carCamRef.current?.setAttribute("transform", t);
    topCamRef.current?.setAttribute("transform", t);
  }, []);
  const viewRef = useRef<View>({ x: 0, y: 0, k: 1 });
  const commitRef = useRef<number | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const moving = useSyncExternalStore(onTrafficChange, trafficMoving, () => false);
  const toggleTraffic = () => {
    window.localStorage.setItem("w-traffic", moving ? "off" : "on");
    window.dispatchEvent(new Event("w-traffic"));
  };

  // The last view React drew, and the stage size, for deciding when a pan needs a new draw.
  const drawnRef = useRef<View | null>(null);
  const sizeRef = useRef<{ w: number; h: number } | null>(null);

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

  const focusDistrict = useCallback(
    (di: number) => {
      if (!size) return;
      const d = layout.districts[di];
      const v = fitView(d.box, size.w, size.h, 32);
      animateTo({ ...v, k: Math.max(v.k, FAR + 0.05) });
    },
    [animateTo, layout, size],
  );

  const fitAll = useCallback(() => size && animateTo(fitView(layout.bounds, size.w, size.h)), [animateTo, layout, size]);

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
  const gesture = useRef<{ moved: number; target: Element | null; pinch: number | null }>({ moved: 0, target: null, pinch: null });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const r = wrapRef.current!.getBoundingClientRect();
    pointers.current.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
    if (pointers.current.size === 1) gesture.current = { moved: 0, target: e.target as Element, pinch: null };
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
      return;
    }
    pointers.current.set(e.pointerId, n);
    const dx = n.x - p.x;
    const dy = n.y - p.y;
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    const v = viewRef.current;
    applyCamera({ ...v, x: v.x + dx, y: v.y + dy });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const wasTap = pointers.current.size === 1 && gesture.current.moved < 6;
    pointers.current.delete(e.pointerId);
    if (!wasTap) {
      if (pointers.current.size === 0) commit();
      return;
    }
    const hit = gesture.current.target?.closest("[data-b],[data-d]");
    if (!hit) return setSelected(null);
    const b = hit.getAttribute("data-b");
    if (b != null) setSelected(Number(b));
    const d = hit.getAttribute("data-d");
    if (d != null) focusDistrict(Number(d));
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
      if (b != null) setSelected(Number(b));
      if (d != null) focusDistrict(Number(d));
      e.preventDefault();
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[key]) {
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
      setSelected(null);
    }
  };

  // What to draw for the committed view.
  const k = view?.k ?? 0.2;
  const lod = !view ? "far" : k < FAR ? "far" : k < NEAR ? "mid" : "near";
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

  const sel = selected != null ? layout.buildings[selected] : null;
  const selData = sel ? byId.get(sel.id) : null;
  const B = layout.bounds;
  const s = 1 / k; // board units per screen pixel, for text that keeps its size
  const viewBox = size && view ? `0 0 ${size.w} ${size.h}` : `${B.x0 - 20} ${B.y0 - 20} ${B.x1 - B.x0 + 40} ${B.y1 - B.y0 + 40}`;
  const camera = view ? `translate(${view.x} ${view.y}) scale(${view.k})` : undefined;

  return (
    <div className="wb">
      <div
        ref={wrapRef}
        className="wb-stage"
        tabIndex={0}
        role="application"
        aria-roledescription="town board"
        aria-label={`${label}. Arrow keys move, plus and minus zoom, 0 shows the whole town. Tab to a landlord sign or a building.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <svg className="wb-svg" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden={false}>
          <g ref={camRef} transform={camera}>
            <Ground w={layout.width} d={layout.depth} />
            {lod !== "far" && <Markings layout={layout} />}
            {layout.districts.map((d, di) => (
              <g key={d.id} className={`wd${d.color}`}>
                {d.blocks.map((k) => (
                  <Block key={k} b={layout.blocks[k]} raised={lod === "far"} />
                ))}
                {lod === "far" && <DistrictCard d={d} di={di} s={s} />}
              </g>
            ))}
          </g>
        </svg>
        <svg className="wb-svg wb-cars" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden>
          <g ref={carCamRef} transform={camera}>
            {lod !== "far" && trafficBox && <Traffic layout={layout} view={trafficBox} moving={moving} busy={cameraBusy} />}
          </g>
        </svg>
        <svg className="wb-svg wb-top" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden={false}>
          <g ref={topCamRef} transform={camera}>
            <CivicBlock b={layout.hall} lod={lod} s={s} />
            {visible.map((it) =>
              it.t === "t" ? (
                <Tree key={`t${it.x},${it.y}`} x={it.x} y={it.y} />
              ) : (
                <Building key={layout.buildings[it.i].id} i={it.i} b={layout.buildings[it.i]} data={byId.get(layout.buildings[it.i].id)!} near={lod === "near"} selected={it.i === selected} s={s} color={layout.districts[layout.buildings[it.i].district].color} />
              ),
            )}
            {lod !== "far" &&
              layout.districts.map((d, di) => (
                <DistrictSign key={d.id} d={d} at={layout.blocks[d.blocks[0]]} di={di} s={s} />
              ))}
          </g>
        </svg>
        {!view && <p className="wb-loading">Drawing the town</p>}
      </div>

      <div className="wb-tools" role="toolbar" aria-label="Board view">
        <button type="button" onClick={() => size && zoomAt(size.w / 2, size.h / 2, 1.4)} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => size && zoomAt(size.w / 2, size.h / 2, 1 / 1.4)} aria-label="Zoom out">−</button>
        <button type="button" onClick={fitAll} aria-label="Show the whole town" className="wb-fit">Whole town</button>
        <button type="button" onClick={toggleTraffic} aria-pressed={!moving} className="wb-fit" title={moving ? "Pause the cars" : "Let the cars drive"}>
          {moving ? "Pause cars" : "Play cars"}
        </button>
      </div>

      <Legend />

      {sel && selData && (
        <div className="wb-pick" role="status">
          <div>
            <div className="w-head wb-pick-title">{selData.address}</div>
            <div className="wb-pick-sub">{layout.districts[sel.district].name}{selData.yearBuilt ? <> · built <span className="w-num">{selData.yearBuilt}</span></> : null}</div>
            <CountLine c={sel.counts} />
          </div>
          <button type="button" onClick={() => setSelected(null)} aria-label="Close">×</button>
        </div>
      )}
    </div>
  );
}

function Ground({ w, d }: { w: number; d: number }) {
  return (
    <g>
      <polygon points={poly(iso(0, d), iso(w, d), iso(w, d, -10), iso(0, d, -10))} fill="var(--wb-side-l)" />
      <polygon points={poly(iso(w, 0), iso(w, d), iso(w, d, -10), iso(w, 0, -10))} fill="var(--wb-side-r)" />
      <polygon points={poly(iso(0, 0), iso(w, 0), iso(w, d), iso(0, d))} className="wb-asphalt" />
    </g>
  );
}

/** Lane lines down each avenue and crosswalks where streets meet them. One path each, drawn once. */
const Markings = memo(function Markings({ layout }: { layout: TownLayout }) {
  const { lanes, zebra } = useMemo(() => {
    const r = (n: number) => Math.round(n * 10) / 10;
    const seg = (a: [number, number], b: [number, number]) => `M${r(a[0])} ${r(a[1])}L${r(b[0])} ${r(b[1])}`;
    let lanes = "";
    for (const a of layout.avenues) lanes += seg(iso(a.x + a.w / 2, 0), iso(a.x + a.w / 2, layout.depth));
    let zebra = "";
    const quad = (x0: number, y0: number, x1: number, y1: number) => `M${[iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)].map(([a, b]) => `${r(a)} ${r(b)}`).join("L")}Z`;
    for (const a of layout.avenues)
      for (const st of layout.streets)
        for (const y0 of [st.y - 0.55, st.y + st.d + 0.05]) {
          if (y0 < 0 || y0 + 0.5 > layout.depth) continue;
          for (let x = a.x + 0.15; x < a.x + a.w - 0.2; x += 0.32) zebra += quad(x, y0, x + 0.16, y0 + 0.5);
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
      <polygon points={f.top} className={raised ? "wb-slab-top" : "wb-sidewalk"} />
      {!raised && <polygon points={poly(iso(b.x + i, b.y + i, h), iso(b.x + b.w - i, b.y + i, h), iso(b.x + b.w - i, b.y + b.d - i, h), iso(b.x + i, b.y + b.d - i, h))} fill="var(--df)" />}
    </>
  );
}

function CivicBlock({ b, lod, s }: { b: CityBlock; lod: string; s: number }) {
  const i = SIDEWALK;
  const top = boxFaces(b.x, b.y, b.w, b.d, 1.5, false);
  const hx = b.x + b.w / 2 - 1.5;
  const hy = b.y + b.d / 2 - 2.4;
  const f = boxFaces(hx, hy, 3, 4.8, 24, false);
  const [lx, ly] = iso(hx + 1.5, hy + 2.4, 52);
  const trees: [number, number][] = [
    [b.x + 1.1, b.y + 1.3],
    [b.x + b.w - 1.1, b.y + 1.3],
    [b.x + 1.1, b.y + b.d - 1.3],
    [b.x + b.w - 1.1, b.y + b.d - 1.3],
  ];
  return (
    <g>
      <polygon points={top.left} className="wb-curb-l" />
      <polygon points={top.right} className="wb-curb-r" />
      <polygon points={top.top} className="wb-sidewalk" />
      <polygon points={poly(iso(b.x + i, b.y + i, 1.5), iso(b.x + b.w - i, b.y + i, 1.5), iso(b.x + b.w - i, b.y + b.d - i, 1.5), iso(b.x + i, b.y + b.d - i, 1.5))} fill="var(--wb-plaza)" />
      {lod !== "far" && trees.slice(0, 2).map(([x, y]) => <Tree key={`${x},${y}`} x={x} y={y} />)}
      <polygon points={f.left} className="wb-wall-l" />
      <polygon points={f.right} className="wb-wall-r" />
      <polygon points={f.top} fill="var(--w-gold)" />
      {lod !== "far" && trees.slice(2).map(([x, y]) => <Tree key={`${x},${y}`} x={x} y={y} />)}
      <g transform={`translate(${lx} ${ly}) scale(${s})`}>
        <rect x={-36} y={-10} width={72} height={22} rx={11} className="wb-sign-shadow" />
        <rect x={-36} y={-12} width={72} height={22} rx={11} className="wb-sign-bg" />
        <text y={3} textAnchor="middle" className="wb-t wb-t-hall">Town Hall</text>
      </g>
    </g>
  );
}

function DistrictCard({ d, di, s }: { d: { center: [number, number]; room: number; name: string; counts: WindowCounts; buildings: number[] }; di: number; s: number }) {
  const [cx, cy] = iso(d.center[0], d.center[1], 6);
  const across = d.room * TILE;
  const cardW = 196;
  const label = trim(d.name, 20);
  // A name only card is as wide as its name, so small landlords still get one.
  const nameW = label.length * 8.4 + 28;
  const full = Math.min(s, (across * 0.7) / cardW, (across * 0.3) / 48);
  const nameOnly = Math.min(s, (across * 0.75) / nameW, (across * 0.32) / 28);
  const mode = full / s >= 0.72 ? "full" : nameOnly / s >= 0.42 ? "name" : "none";
  const scale = mode === "full" ? full : nameOnly;
  const small = mode !== "full";
  const w = small ? nameW : cardW;
  return (
    <g data-d={di} tabIndex={0} role="button" aria-label={`${d.name}: ${homes(d.counts.total)}, ${fmt(d.counts.occupied)} occupied. Zoom in`} className="wb-hit">
      <title>{`${d.name}: ${d.buildings.length} buildings, ${d.counts.total} homes`}</title>
      {mode !== "none" && (
        <g transform={`translate(${cx} ${cy}) scale(${scale})`}>
          <rect x={-w / 2} y={small ? -12 : -22} width={w} height={small ? 28 : 48} rx={14} className="wb-sign-shadow" />
          <rect x={-w / 2} y={small ? -14 : -24} width={w} height={small ? 28 : 48} rx={14} fill="var(--w-panel)" stroke="var(--de)" strokeWidth={1.5} />
          <text y={small ? 5 : -5} textAnchor="middle" className="wb-t wb-t-name">{label}</text>
          {!small && (
            <text y={14} textAnchor="middle" className="wb-t wb-t-sub">
              <tspan className="wb-t-num">{fmt(d.buildings.length)}</tspan> {d.buildings.length === 1 ? "building" : "buildings"} · <tspan className="wb-t-num">{fmt(d.counts.total)}</tspan> homes
            </text>
          )}
        </g>
      )}
    </g>
  );
}

function DistrictSign({ d, at, di, s }: { d: { name: string; color: number; counts: WindowCounts }; at: CityBlock; di: number; s: number }) {
  const [x, y] = iso(at.x + 0.3, at.y + 0.3, 2);
  const name = trim(d.name, 26);
  const w = name.length * 6.6 + 30;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} data-d={di} tabIndex={0} role="button" aria-label={`${d.name}: ${homes(d.counts.total)}. Zoom to this landlord`} className={`wb-hit wb-sign wd${d.color}`}>
      <rect x={-w / 2} y={-13} width={w} height={24} rx={12} className="wb-sign-shadow" />
      <rect x={-w / 2} y={-15} width={w} height={24} rx={12} className="wb-sign-bg" />
      <circle cx={-w / 2 + 13} cy={-3} r={4} fill="var(--de)" />
      <text x={-w / 2 + 23} y={1.2} className="wb-t wb-t-sign">{name}</text>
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

const Building = memo(function Building({ i, b, data, near, selected, s, color }: { color: number; i: number; b: LaidBuilding; data: WorldBuilding; near: boolean; selected: boolean; s: number }) {
  const sh = useMemo(() => shell(b), [b]);
  const w = useMemo(() => (near ? windowPaths(b, data.windows) : null), [near, b, data.windows]);
  const X = b.x + b.w;
  const Y = b.y + b.d;
  const [tx, ty] = iso(b.x + b.w / 2, b.y + b.d / 2, b.height + b.roof + 10);
  // Soft light from the back left: the shadow falls to the front right and grows with height.
  const e = Math.min(1.6, 0.2 + (b.height + b.roof) / 120);
  const shadow = poly(iso(X, b.y), iso(X + e, b.y + e * 0.4), iso(X + e, Y + e * 0.4), iso(b.x + e * 0.2, Y + e * 0.1), iso(b.x, Y));
  const glass = b.arch === "highrise";
  const [sideL, sideR] = sh.extraSide ? sh.extraSide.split("|") : ["", ""];
  return (
    <g data-b={i} tabIndex={0} role="button" aria-label={`${data.address}: ${homes(b.counts.total)}, ${fmt(b.counts.occupied)} occupied`} className={`wb-hit wb-bldg wb-${b.arch} wd${color}`}>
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

function CountLine({ c }: { c: WindowCounts }) {
  const parts: [number, string, string][] = [
    [c.occupied, "occupied", "lit"],
    [c.forRent, "for rent", "rent"],
    [c.movingIn, "moving in", "move"],
    [c.down, "down", "down"],
    [c.unknown, "no status", "unk"],
  ];
  return (
    <ul className="wb-counts">
      <li>
        <span className="w-num">{fmt(c.total)}</span> homes
      </li>
      {parts
        .filter(([n]) => n > 0)
        .map(([n, word, cls]) => (
          <li key={word}>
            <i className={`wb-sw wb-sw-${cls}`} aria-hidden />
            <span className="w-num">{fmt(n)}</span> {word}
          </li>
        ))}
    </ul>
  );
}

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
    </details>
  );
}

function trim(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
