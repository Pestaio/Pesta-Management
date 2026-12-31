"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { MapState, PackedPoints } from "@/lib/world/geo/us-map";
import { fmt } from "../board/words";
import type { StreetSettings } from "./StreetMap";

// The street map is a separate download, fetched only when someone opens it.
const StreetMap = dynamic(() => import("./StreetMap"), { ssr: false, loading: () => <p className="wg-street-msg" role="status">Loading the street map</p> });

// The Map view's moving parts. The state shapes arrive as server rendered children; this only pans, zooms,
// groups nearby buildings into one dot, and shows what you pick. Dot size follows homes, never anything made up.

const W = 975;
const H = 610;
const MAX_K = 60;

interface View { k: number; x: number; y: number }
interface Group { key: string; x: number; y: number; homes: number; ids: number[] }

/** Dot radius on screen, in pixels: grows with homes, capped so a big city never covers its neighbors. */
const dotPx = (homes: number) => Math.min(17, 3.2 + Math.sqrt(homes) * 0.28);
const clampK = (k: number) => Math.min(MAX_K, Math.max(1, k));
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface MapSide {
  states: Pick<MapState, "code" | "name" | "at" | "box" | "buildings" | "homes" | "unsure">[];
  noLocation: { id: string; address: string; landlord: string; manager: string }[];
  outside: { id: string; address: string; where: string }[];
  company: boolean;
}

export function UsMap({ points: P, side, children, label, street: streetIn }: { points: PackedPoints; side: MapSide; children: ReactNode; label: string; street: StreetSettings | null }) {
  const street = streetIn && P.geo ? streetIn : null;
  const count = P.x.length;
  const t = P.tables;
  const detail = (i: number) => ({
    address: P.address[i],
    where: P.where[i] >= 0 ? t.where[P.where[i]] : "",
    kind: P.kind[i] >= 0 ? t.kind[P.kind[i]] : null,
    landlord: P.landlord[i] >= 0 ? t.landlord[P.landlord[i]] : "",
    manager: P.manager[i] >= 0 ? t.manager[P.manager[i]] : "",
    homes: P.homes[i],
    homesKnown: P.unsure?.[i] !== "1",
    occupied: P.occupied[i],
    forRent: P.forRent[i],
    zip: P.zip[i] === "1",
  });
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const [picked, setPicked] = useState<number[] | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; v: View; moved: number; target: Element } | null>(null);
  const [animate, setAnimate] = useState(false);
  const [mode, setMode] = useState<"states" | "streets">("states");
  const [fitTo, setFitTo] = useState<number[]>([]);

  // Screen pixels per map unit at k = 1, so dot sizes stay the same on a phone and a desk.
  const [unit, setUnit] = useState(1);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setUnit(Math.min(r.width / W, r.height / H) || 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fly = useCallback((v: View) => {
    setAnimate(!reduced());
    setView(v);
  }, []);
  const zoomTo = useCallback(
    (cx: number, cy: number, k: number) => {
      const kk = clampK(k);
      fly({ k: kk, x: W / 2 - cx * kk, y: H / 2 - cy * kk });
    },
    [fly],
  );
  const fitBox = useCallback(
    (b: [number, number, number, number]) => {
      const k = Math.min(W / Math.max(8, b[2] - b[0]), H / Math.max(8, b[3] - b[1])) * 0.82;
      zoomTo((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, k);
    },
    [zoomTo],
  );

  const px = 1 / (view.k * unit); // one screen pixel, in map units
  // Buildings close together on screen share one dot. Cells are a fixed size on screen, so zooming in splits them.
  const groups = useMemo(() => {
    const cell = 34 / (view.k * unit);
    const m = new Map<string, Group>();
    for (let i = 0; i < count; i++) {
      const x = P.x[i];
      const y = P.y[i];
      const h = P.homes[i];
      const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
      const g = m.get(key);
      if (g) {
        const wa = g.homes || 0.5;
        const wb = h || 0.5;
        g.x = (g.x * wa + x * wb) / (wa + wb);
        g.y = (g.y * wa + y * wb) / (wa + wb);
        g.homes += h;
        g.ids.push(i);
      } else m.set(key, { key, x, y, homes: h, ids: [i] });
    }
    // Grid cells can split one cluster in two side by side; merge dots that would overlap on screen.
    const kept: Group[] = [];
    for (const g of [...m.values()].sort((a, b) => b.homes - a.homes)) {
      const into = kept.find((k) => Math.hypot(k.x - g.x, k.y - g.y) < (dotPx(k.homes) + dotPx(g.homes)) * 0.9 * px);
      if (!into) {
        kept.push(g);
        continue;
      }
      const wa = into.homes || 0.5;
      const wb = g.homes || 0.5;
      into.x = (into.x * wa + g.x * wb) / (wa + wb);
      into.y = (into.y * wa + g.y * wb) / (wa + wb);
      into.homes += g.homes;
      into.ids.push(...g.ids);
    }
    return kept;
  }, [P, count, view.k, unit, px]);

  const radius = (h: number) => dotPx(h) * px;

  const onGroup = (g: Group) => {
    // Every building in the group sits on one spot (one ZIP code), or we are fully zoomed in: show the list.
    const same = g.ids.every((i) => P.x[i] === P.x[g.ids[0]] && P.y[i] === P.y[g.ids[0]]);
    if (g.ids.length === 1 || same || view.k >= MAX_K) {
      setPicked(g.ids);
      return;
    }
    zoomTo(g.x, g.y, view.k * 3);
  };

  const toMap = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    const s = Math.min(r.width / W, r.height / H);
    const ox = (r.width - W * s) / 2;
    const oy = (r.height - H * s) / 2;
    return [(clientX - r.left - ox) / s, (clientY - r.top - oy) / s] as const;
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const [mx, my] = toMap(e.clientX, e.clientY);
      setAnimate(false);
      setView((v) => {
        const k = clampK(v.k * Math.exp(-e.deltaY * 0.0022));
        return { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /** Open the street map on what the states map shows now, or on the given buildings. */
  const openStreets = (ids?: number[]) => {
    if (ids) setFitTo(ids);
    else if (view.k <= 1.01) setFitTo([]);
    else {
      const x0 = -view.x / view.k;
      const y0 = -view.y / view.k;
      const x1 = x0 + W / view.k;
      const y1 = y0 + H / view.k;
      const inView: number[] = [];
      for (let i = 0; i < count; i++) if (P.x[i] >= x0 && P.x[i] <= x1 && P.y[i] >= y0 && P.y[i] <= y1) inView.push(i);
      setFitTo(inView);
    }
    setMode("streets");
  };
  const onStreetPick = useCallback((ids: number[]) => setPicked(ids), []);

  const pickedPoints = picked?.map((i) => ({ id: i, ...detail(i) })) ?? null;
  const totalHomes = P.homes.reduce((a, h) => a + h, 0);
  // Buildings with no count of homes in the data: then no total of homes is said as a number.
  const unsureCount = [...(P.unsure ?? "")].filter((c) => c === "1").length;
  const statesWithHomes = side.states.filter((s) => s.buildings > 0).sort((a, b) => b.homes - a.homes);
  const zipOnly = [...P.zip].filter((c) => c === "1").length;

  return (
    <div className="wg">
      <div
        className={mode === "streets" ? "wg-stage is-streets" : "wg-stage"}
        tabIndex={mode === "states" ? 0 : -1}
        role="application"
        aria-label={`${label}. Arrow keys move, plus and minus zoom.`}
        onKeyDown={(e) => {
          if (mode !== "states") {
            if (e.key === "Escape") setPicked(null);
            return;
          }
          const step = 60 / view.k;
          const keys: Record<string, () => void> = {
            ArrowLeft: () => fly({ ...view, x: view.x + step * view.k }),
            ArrowRight: () => fly({ ...view, x: view.x - step * view.k }),
            ArrowUp: () => fly({ ...view, y: view.y + step * view.k }),
            ArrowDown: () => fly({ ...view, y: view.y - step * view.k }),
            "+": () => zoomTo((W / 2 - view.x) / view.k, (H / 2 - view.y) / view.k, view.k * 1.8),
            "=": () => zoomTo((W / 2 - view.x) / view.k, (H / 2 - view.y) / view.k, view.k * 1.8),
            "-": () => zoomTo((W / 2 - view.x) / view.k, (H / 2 - view.y) / view.k, view.k / 1.8),
            "0": () => fly({ k: 1, x: 0, y: 0 }),
            Escape: () => setPicked(null),
          };
          const f = keys[e.key];
          if (f) {
            e.preventDefault();
            f();
          }
        }}
      >
        <svg
          ref={svgRef}
          className="wg-svg"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={(e) => {
            try {
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
            } catch {
              // A pointer that is already gone cannot be captured; the drag still works without it.
            }
            drag.current = { x: e.clientX, y: e.clientY, v: view, moved: 0, target: e.target as Element };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const r = svgRef.current!.getBoundingClientRect();
            const s = Math.min(r.width / W, r.height / H);
            const dx = (e.clientX - d.x) / s;
            const dy = (e.clientY - d.y) / s;
            d.moved = Math.max(d.moved, Math.abs(dx) + Math.abs(dy));
            if (d.moved > 3) {
              setAnimate(false);
              setView({ ...d.v, x: d.v.x + dx, y: d.v.y + dy });
            }
          }}
          onPointerUp={() => {
            const d = drag.current;
            drag.current = null;
            if (!d || d.moved > 3) return;
            // With pointer capture the up event targets the svg, so use what was pressed.
            const t = d.target;
            const g = t.closest("[data-g]");
            if (g) {
              const grp = groups.find((x) => x.key === g.getAttribute("data-g"));
              if (grp) onGroup(grp);
              return;
            }
            const st = t.closest("[data-state]");
            const s = st && side.states.find((x) => x.code === st.getAttribute("data-state"));
            if (s) fitBox(s.box);
            else setPicked(null);
          }}
        >
          <g className={animate ? "wg-cam wg-cam-anim" : "wg-cam"} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, ["--wg-k" as string]: view.k }}>
            {children}
            <g className="wg-dots">
              {groups.map((g) => {
                const r = radius(g.homes);
                const sel = picked && g.ids.some((i) => picked.includes(i));
                return (
                  <g key={g.key} data-g={g.key} className={`wg-dot${sel ? " is-sel" : ""}`}>
                    <circle cx={g.x} cy={g.y} r={r + 2.5 * px} className="wg-dot-halo" />
                    <circle cx={g.x} cy={g.y} r={r} className="wg-dot-core" />
                    {g.ids.length > 1 && r > 8.5 * px && (
                      <text x={g.x} y={g.y + 3.2 * px} fontSize={9 * px} textAnchor="middle" className="wg-dot-n">
                        {fmt(g.ids.length)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </g>
        </svg>
        {mode === "streets" &&
          (street ? (
            <StreetMap settings={street} points={P} fitTo={fitTo} picked={picked ?? []} onPick={onStreetPick} label={label} />
          ) : (
            <div className="wg-street wg-street-off">
              <div className="wg-street-off-card">
                <h2 className="w-head">Street map is not set up yet</h2>
                <p>Once it is, you can zoom from the states down to the street each building is on.</p>
                <button type="button" className="wg-pill" onClick={() => setMode("states")}>Back to the states map</button>
              </div>
            </div>
          ))}
        <div className="wg-mode" role="group" aria-label="Map type">
          <button type="button" aria-pressed={mode === "states"} onClick={() => setMode("states")}>States</button>
          <button type="button" aria-pressed={mode === "streets"} onClick={() => (mode === "streets" ? undefined : openStreets())}>Streets</button>
        </div>
        <div className="wg-tools" hidden={mode === "streets"}>
          <button type="button" onClick={() => zoomTo((W / 2 - view.x) / view.k, (H / 2 - view.y) / view.k, view.k * 1.8)} aria-label="Zoom in">+</button>
          <button type="button" onClick={() => zoomTo((W / 2 - view.x) / view.k, (H / 2 - view.y) / view.k, view.k / 1.8)} aria-label="Zoom out">−</button>
          <button type="button" onClick={() => fly({ k: 1, x: 0, y: 0 })}>Whole country</button>
        </div>
        {pickedPoints && (
          <section className="wg-card" aria-live="polite">
            <header>
              <h2 className="w-head">{pickedPoints.length === 1 ? pickedPoints[0].address : `${fmt(pickedPoints.length)} buildings here`}</h2>
              <button type="button" className="wg-x" onClick={() => setPicked(null)} aria-label="Close">×</button>
            </header>
            {pickedPoints.some((p) => p.zip) && (
              <p className="wg-approx">
                {pickedPoints.every((p) => p.zip)
                  ? "Placed at the center of the ZIP code. Exact addresses are not mapped yet."
                  : "Some of these are placed at the center of their ZIP code. Their exact addresses are not mapped yet."}
              </p>
            )}
            <ul className="wg-card-list">
              {pickedPoints.slice(0, 40).map((p) => (
                <li key={p.id}>
                  {pickedPoints.length > 1 && <strong>{p.address}</strong>}
                  <span className="wg-where">{p.where || "No city or ZIP code in the data"}</span>
                  <span className="wg-meta">
                    {[p.kind ?? "Type not in the data", p.landlord, side.company ? `Managed by ${p.manager}` : null].filter(Boolean).join(" · ")}
                  </span>
                  <span className="wg-meta">
                    {!p.homesKnown ? (
                      "Number of homes not known yet"
                    ) : (
                      <>
                        <span className="w-num">{fmt(p.homes)}</span> {p.homes === 1 ? "home" : "homes"}, <span className="w-num">{fmt(p.occupied)}</span> occupied
                      </>
                    )}
                    {p.homesKnown && p.forRent > 0 && (
                      <>
                        , <span className="w-num">{fmt(p.forRent)}</span> for rent
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {pickedPoints.length > 40 && <p className="wg-more">And {fmt(pickedPoints.length - 40)} more. Zoom in or use the list.</p>}
            {street && mode === "states" && (
              <button type="button" className="wg-pill wg-card-go" onClick={() => openStreets(picked ?? [])}>
                See the street
              </button>
            )}
          </section>
        )}
      </div>
      <aside className="wg-side" aria-label="Where the homes are">
        <h2 className="w-head wg-side-h">Where the homes are</h2>
        <p className="wg-side-sum">
          {unsureCount === 0 ? (
            <>
              <span className="w-num">{fmt(count)}</span> {count === 1 ? "building" : "buildings"} with <span className="w-num">{fmt(totalHomes)}</span> {totalHomes === 1 ? "home" : "homes"} in <span className="w-num">{fmt(statesWithHomes.length)}</span> {statesWithHomes.length === 1 ? "state" : "states"}
            </>
          ) : (
            <>
              <span className="w-num">{fmt(count)}</span> {count === 1 ? "building" : "buildings"} in <span className="w-num">{fmt(statesWithHomes.length)}</span> {statesWithHomes.length === 1 ? "state" : "states"}. {unsureCount === count ? "The number of homes is not known yet." : "Some have no count of homes yet."}
            </>
          )}
        </p>
        <ol className="wg-states">
          {statesWithHomes.map((s) => (
            <li key={s.code}>
              <button type="button" onClick={() => fitBox(s.box)}>
                <span className="wg-st-name">{s.name}</span>
                <span className="wg-st-n">
                  <span className="w-num">{fmt(s.buildings)}</span> bldg
                  {s.unsure === 0 && (
                    <>
                      {" "}· <span className="w-num">{fmt(s.homes)}</span> {s.homes === 1 ? "home" : "homes"}
                    </>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ol>
        {zipOnly > 0 && (
          <p className="wg-note">
            <span className="w-num">{fmt(zipOnly)}</span> of these sit at the center of their ZIP code, because the data has no exact position for them yet.
          </p>
        )}
        {side.noLocation.length > 0 && (
          <details className="wg-missing">
            <summary>
              <span className="w-num">{fmt(side.noLocation.length)}</span> {side.noLocation.length === 1 ? "building has" : "buildings have"} no location in the data
            </summary>
            <ul>
              {side.noLocation.slice(0, 200).map((b) => (
                <li key={b.id}>
                  {b.address} <span className="wg-meta">{b.landlord}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {side.outside.length > 0 && (
          <details className="wg-missing">
            <summary>
              <span className="w-num">{fmt(side.outside.length)}</span> outside the 50 states and DC
            </summary>
            <ul>
              {side.outside.map((b) => (
                <li key={b.id}>
                  {b.address} <span className="wg-meta">{b.where}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="wg-key">
          <span className="wg-key-dot" aria-hidden /> Bigger dot, more homes. A number is how many buildings share the dot.
        </p>
      </aside>
    </div>
  );
}
