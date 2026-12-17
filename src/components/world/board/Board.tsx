"use client";

// Board Town. One SVG, one camera. Pan and zoom move the camera directly (no React render per frame);
// every ~100 ms the view is committed so culling and level of detail catch up.
//   far:  each district is one slab with its totals
//   mid:  buildings, no windows
//   near: windows, only for buildings near the camera
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { layoutTown, SpatialIndex, iso, TILE, type Box, type LaidBuilding } from "@/lib/world/layout";
import type { WindowCounts, WorldBuilding, WorldDistrict } from "@/lib/world/model";
import { boxFaces, poly, windowPaths } from "./geometry";
import { fmt, homes } from "./words";

export interface BoardTown {
  districts: WorldDistrict[];
  buildings: WorldBuilding[];
}

type View = { x: number; y: number; k: number };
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

export function Board({ town, label }: { town: BoardTown; label: string }) {
  const layout = useMemo(() => layoutTown(town), [town]);
  const byId = useMemo(() => new Map(town.buildings.map((b) => [b.id, b])), [town]);
  const index = useMemo(() => new SpatialIndex(layout.buildings.map((b) => b.box)), [layout]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<SVGGElement>(null);
  const viewRef = useRef<View>({ x: 0, y: 0, k: 1 });
  const commitRef = useRef<number | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  // The last view React drew, and the stage size, for deciding when a pan needs a new draw.
  const drawnRef = useRef<View | null>(null);
  const sizeRef = useRef<{ w: number; h: number } | null>(null);

  const commit = useCallback(() => {
    if (commitRef.current != null) window.clearTimeout(commitRef.current);
    commitRef.current = null;
    drawnRef.current = { ...viewRef.current };
    setView(drawnRef.current);
  }, []);

  const applyCamera = useCallback(
    (v: View) => {
      viewRef.current = v;
      camRef.current?.setAttribute("transform", `translate(${v.x} ${v.y}) scale(${v.k})`);
      // A pan inside the drawn margin needs no new draw: the buildings around the screen are already there.
      const d = drawnRef.current;
      const z = sizeRef.current;
      if (d && z && Math.abs(v.k / d.k - 1) < 0.01 && Math.abs(v.x - d.x) < z.w * 0.3 && Math.abs(v.y - d.y) < z.h * 0.3) return;
      if (commitRef.current == null) commitRef.current = window.setTimeout(commit, COMMIT_MS);
    },
    [commit],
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
    camRef.current?.setAttribute("transform", `translate(${v.x} ${v.y}) scale(${v.k})`);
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
  const visible = useMemo(() => {
    if (!view || !size || lod === "far") return [];
    const mx = size.w * 0.5;
    const my = size.h * 0.5;
    const v: Box = { x0: (-view.x - mx) / view.k, y0: (-view.y - my) / view.k, x1: (size.w - view.x + mx) / view.k, y1: (size.h - view.y + my) / view.k };
    const set = index.query(v);
    return layout.paintOrder.filter((i) => set.has(i));
  }, [view, size, lod, index, layout]);

  const sel = selected != null ? layout.buildings[selected] : null;
  const selData = sel ? byId.get(sel.id) : null;
  const B = layout.bounds;
  const s = 1 / k; // board units per screen pixel, for text that keeps its size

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
        <svg
          className="wb-svg"
          viewBox={size && view ? `0 0 ${size.w} ${size.h}` : `${B.x0 - 20} ${B.y0 - 20} ${B.x1 - B.x0 + 40} ${B.y1 - B.y0 + 40}`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden={false}
        >
          <g ref={camRef} transform={view ? `translate(${view.x} ${view.y}) scale(${view.k})` : undefined}>
            <Ground w={layout.width} d={layout.depth} />
            <TownHall hall={layout.hall} lod={lod} s={s} />
            {layout.districts.map((d, di) => (
              <g key={d.id} className={`wd${d.color}`}>
                <polygon points={poly(iso(d.x, d.y), iso(d.x + d.w, d.y), iso(d.x + d.w, d.y + d.d), iso(d.x, d.y + d.d))} fill="var(--df)" stroke="var(--de)" strokeWidth={1.2} strokeDasharray={lod === "far" ? undefined : "4 3"} />
                {lod === "far" && <DistrictSlab d={d} di={di} s={s} />}
              </g>
            ))}
            {visible.map((i) => (
              <Building key={layout.buildings[i].id} i={i} b={layout.buildings[i]} data={byId.get(layout.buildings[i].id)!} near={lod === "near"} selected={i === selected} s={s} color={layout.districts[layout.buildings[i].district].color} />
            ))}
            {lod !== "far" &&
              layout.districts.map((d, di) => (
                <DistrictSign key={d.id} d={d} di={di} s={s} />
              ))}
          </g>
        </svg>
        {!view && <p className="wb-loading">Drawing the town</p>}
      </div>

      <div className="wb-tools" role="toolbar" aria-label="Board view">
        <button type="button" onClick={() => size && zoomAt(size.w / 2, size.h / 2, 1.4)} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => size && zoomAt(size.w / 2, size.h / 2, 1 / 1.4)} aria-label="Zoom out">−</button>
        <button type="button" onClick={fitAll} aria-label="Show the whole town" className="wb-fit">Whole town</button>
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
      <polygon points={poly(iso(0, 0), iso(w, 0), iso(w, d), iso(0, d))} fill="var(--w-road)" />
    </g>
  );
}

function TownHall({ hall, lod, s }: { hall: { x: number; y: number; w: number; d: number }; lod: string; s: number }) {
  const f = boxFaces(hall.x + 0.6, hall.y + 0.6, hall.w - 1.2, hall.d - 1.2, 22, true);
  const [lx, ly] = iso(hall.x + hall.w / 2, hall.y + hall.d / 2, 44);
  return (
    <g>
      <polygon points={poly(iso(hall.x, hall.y), iso(hall.x + hall.w, hall.y), iso(hall.x + hall.w, hall.y + hall.d), iso(hall.x, hall.y + hall.d))} fill="var(--wb-plaza)" />
      <polygon points={f.left} fill="var(--wb-wall-l)" stroke="var(--wb-line)" strokeWidth={0.6} />
      <polygon points={f.right} fill="var(--wb-wall-r)" stroke="var(--wb-line)" strokeWidth={0.6} />
      <polygon points={f.roofL} fill="var(--w-gold)" />
      <polygon points={f.roofR} fill="var(--wb-gold-shade)" />
      {lod !== "far" && (
        <g transform={`translate(${lx} ${ly}) scale(${s})`}>
          <rect x={-34} y={-11} width={68} height={20} rx={10} fill="var(--w-panel)" stroke="var(--w-navy)" strokeWidth={1.5} />
          <text y={4} textAnchor="middle" className="wb-t wb-t-hall">Town Hall</text>
        </g>
      )}
    </g>
  );
}

function DistrictSlab({ d, di, s }: { d: { x: number; y: number; w: number; d: number; name: string; counts: WindowCounts; buildings: number[] }; di: number; s: number }) {
  const h = 8;
  const f = boxFaces(d.x + 0.4, d.y + 0.4, d.w - 0.8, d.d - 0.8, h, false);
  const [cx, cy] = iso(d.x + d.w / 2, d.y + d.d / 2, h);
  // The card keeps a steady size on screen, but never outgrows its own parcel, across or down.
  const across = (d.w + d.d) * TILE;
  const cardW = 196;
  // Iso neighbours sit diagonally, so a card gets about half its parcel before it meets the next one.
  const full = Math.min(s, (across * 0.58) / cardW, (across * 0.26) / 48);
  const nameOnly = Math.min(s, (across * 0.58) / cardW, (across * 0.26) / 28);
  const mode = full / s >= 0.72 ? "full" : nameOnly / s >= 0.5 ? "name" : "none";
  const scale = mode === "full" ? full : nameOnly;
  const small = mode !== "full";
  return (
    <g data-d={di} tabIndex={0} role="button" aria-label={`${d.name}: ${homes(d.counts.total)}, ${fmt(d.counts.occupied)} occupied. Zoom in`} className="wb-hit">
      <polygon points={f.left} className="wb-roof" />
      <polygon points={f.right} className="wb-roof-shade" />
      <polygon points={f.top} className="wb-slab-top" />
      <title>{`${d.name}: ${d.buildings.length} buildings, ${d.counts.total} homes`}</title>
      {mode !== "none" && <g transform={`translate(${cx} ${cy}) scale(${scale})`}>
        <rect x={-cardW / 2} y={small ? -14 : -24} width={cardW} height={small ? 28 : 48} rx={12} fill="var(--w-panel)" stroke="var(--de)" strokeWidth={2} />
        <text y={small ? 5 : -5} textAnchor="middle" className="wb-t wb-t-name">{trim(d.name, 20)}</text>
        {!small && (
          <text y={14} textAnchor="middle" className="wb-t wb-t-sub">
            <tspan className="wb-t-num">{fmt(d.buildings.length)}</tspan> {d.buildings.length === 1 ? "building" : "buildings"} · <tspan className="wb-t-num">{fmt(d.counts.total)}</tspan> homes
          </text>
        )}
      </g>}
    </g>
  );
}

function DistrictSign({ d, di, s }: { d: { x: number; y: number; name: string; color: number; counts: WindowCounts }; di: number; s: number }) {
  const [x, y] = iso(d.x + 0.2, d.y + 0.2);
  const name = trim(d.name, 26);
  const w = name.length * 7 + 22;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} data-d={di} tabIndex={0} role="button" aria-label={`${d.name}: ${homes(d.counts.total)}. Zoom to this landlord`} className={`wb-hit wd${d.color}`}>
      <path d="M0 0 v-26" stroke="var(--wb-pole)" strokeWidth={2} strokeLinecap="round" />
      <rect x={0} y={-40} width={w} height={20} rx={6} fill="var(--w-panel)" stroke="var(--de)" strokeWidth={1.6} />
      <rect x={0} y={-40} width={5} height={20} rx={2.5} fill="var(--de)" />
      <text x={11} y={-26} className="wb-t wb-t-sign">{name}</text>
    </g>
  );
}

const Building = memo(function Building({ i, b, data, near, selected, s, color }: { color: number; i: number; b: LaidBuilding; data: WorldBuilding; near: boolean; selected: boolean; s: number }) {
  const f = useMemo(() => boxFaces(b.x, b.y, b.foot, b.foot, b.height, b.size === "house"), [b]);
  const w = useMemo(() => (near ? windowPaths(b, data.windows) : null), [near, b, data.windows]);
  const [tx, ty] = iso(b.x + b.foot / 2, b.y + b.foot / 2, b.height + (b.size === "house" ? 18 : 8));
  return (
    <g data-b={i} tabIndex={0} role="button" aria-label={`${data.address}: ${homes(b.counts.total)}, ${fmt(b.counts.occupied)} occupied`} className={`wb-hit wb-bldg wd${color}`}>
      <polygon points={f.left} fill="var(--wb-wall-l)" stroke="var(--wb-line)" strokeWidth={0.6} />
      <polygon points={f.right} fill="var(--wb-wall-r)" stroke="var(--wb-line)" strokeWidth={0.6} />
      {w && (
        <>
          {w.occupied && <path d={w.occupied} fill="var(--wb-lit)" />}
          {w.forRent && <path d={w.forRent} fill="var(--wb-dark)" stroke="var(--wb-forrent)" strokeWidth={0.7} />}
          {w.movingIn && <path d={w.movingIn} fill="var(--wb-dark)" />}
          {w.ribbon && <path d={w.ribbon} fill="var(--w-gold)" />}
          {w.down && <path d={w.down} fill="var(--wb-board)" />}
          {w.boards && <path d={w.boards} stroke="var(--wb-board-x)" strokeWidth={0.9} fill="none" />}
          {w.unknown && <path d={w.unknown} fill="none" stroke="var(--wb-unknown)" strokeWidth={0.7} strokeDasharray="1.5 1" />}
        </>
      )}
      {b.size === "house" ? (
        <>
          <polygon points={f.roofL} className="wb-roof" />
          <polygon points={f.roofR} className="wb-roof-shade" />
        </>
      ) : (
        <polygon points={f.top} fill="var(--dr)" stroke="var(--wb-line)" strokeWidth={0.6} />
      )}
      {selected && <polygon points={poly(iso(b.x, b.y), iso(b.x + b.foot, b.y), iso(b.x + b.foot, b.y + b.foot), iso(b.x, b.y + b.foot))} fill="none" stroke="var(--w-gold)" strokeWidth={3 * s} />}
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
