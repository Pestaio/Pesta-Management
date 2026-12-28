"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { iso, layoutTown, PLAIN_TILT, setLook } from "@/lib/world/layout";
import { splitAngle, turnLayout, turnShape } from "@/lib/world/turn";
import { NO_PLACE, type ResidentBuilding, type WorldBuilding } from "@/lib/world/model";
import { streetOf } from "@/lib/world/street";
import type { RealShape } from "@/lib/world/geo/find-building";
import { realShell, shell, windowPaths } from "../board/geometry";
import type { RealPoint, RealSettings } from "../map/RealMap";

// The resident's own building, drawn the way the office board draws it: a little 3D model they can turn with a finger,
// their home lit in gold. When the address is on the real map, "See it from the sky" shows the real building in 3D on
// satellite photos. Only their building, and only its size: every other home is a plain window, whatever its state.

const RealMap = dynamic(() => import("../map/RealMap"), { ssr: false, loading: () => <p className="wr-msg" role="status">Loading the map</p> });

const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Degrees a second while it turns on its own. */
const SPIN = 7;
const START = -20;

interface Drawn {
  viewBox: string;
  body: React.ReactNode;
  /** Where their home's window is on screen, for the "You live here" tag. null when it is not drawn. */
  pin: [number, number] | null;
  /** Their own window is lit: false when the drawing cannot show which home is theirs. */
  lit: boolean;
}

const flat = (pts: [number, number][]) => pts.map(([a, c]) => `${a.toFixed(1)},${c.toFixed(1)}`).join(" ");

/** A plain block standing on the ground: the two faces the viewer sees and its roof. Scenery, never data. */
function block(x: number, y: number, w: number, d: number, h: number) {
  const X = x + w;
  const Y = y + d;
  return {
    left: flat([iso(x, Y, 0), iso(X, Y, 0), iso(X, Y, h), iso(x, Y, h)]),
    right: flat([iso(X, y, 0), iso(X, Y, 0), iso(X, Y, h), iso(X, y, h)]),
    top: flat([iso(x, y, h), iso(X, y, h), iso(X, Y, h), iso(x, Y, h)]),
    pts: [iso(x, y, h), iso(X, Y, 0), iso(x, Y, 0), iso(X, y, 0)],
  };
}

function draw(b: ResidentBuilding, shape: RealShape | null, yaw: number, street?: string | null): Drawn | null {
  const { k, spin } = splitAngle(yaw);
  setLook({ spin, tilt: PLAIN_TILT });
  // One plain window per home, theirs marked: the drawing never shows another home's state.
  const windows = Array.from({ length: Math.max(1, b.homes) }, (_, i) => (i === b.mine ? "r" : "u")).join("");
  const wb: WorldBuilding = { id: b.id, districtId: "home", kind: b.kind, address: b.address, place: NO_PLACE, windows, yearBuilt: null, realShape: shape };
  const laid = turnLayout(layoutTown({ districts: [{ id: "home", name: "Home", buildingIds: [b.id] }], buildings: [wb] }), k);
  const lb = laid.buildings.find((x) => x.id === b.id);
  if (!lb) return null;
  const turned = shape && k ? turnShape(shape, k) : shape;
  const real = turned ? realShell(lb, turned) : null;
  const X = lb.x + lb.w;
  const Y = lb.y + lb.d;
  const top = real ? real.height : lb.height + lb.roof;
  // The lawn the building stands on, a little bigger than its lot.
  const m = 1.4;
  const lawn = [iso(lb.x - m, lb.y - m), iso(X + m, lb.y - m), iso(X + m, Y + m), iso(lb.x - m, Y + m)];
  const pts = [...lawn, iso(lb.x, lb.y, top), iso(X, lb.y, top), iso(X, Y, top), iso(lb.x, Y, top)];
  // The street map: their street along the front, a plain block on each side, trees across the street. A drawing
  // only: the blocks are scenery, the one name on it is the street from their own address.
  let scene: { behind: React.ReactNode; front: React.ReactNode } | null = null;
  if (street !== undefined) {
    const r0 = Y + m + 0.4;
    const r1 = r0 + 2.6;
    const xa = lb.x - 6.2;
    const xb = X + 6.2;
    const road = [iso(xa, r0), iso(xb, r0), iso(xb, r1), iso(xa, r1)];
    const walk = [iso(xa, r0 - 0.5), iso(xb, r0 - 0.5), iso(xb, r0), iso(xa, r0)];
    const far = [iso(xa, r1), iso(xb, r1), iso(xb, r1 + 0.5), iso(xa, r1 + 0.5)];
    const ground = [iso(xa, lb.y - m - 0.6), iso(xb, lb.y - m - 0.6), iso(xb, r1 + 2.4), iso(xa, r1 + 2.4)];
    const mid = (r0 + r1) / 2;
    const dashes = Array.from({ length: 7 }, (_, i) => {
      const a = xa + 1 + i * ((xb - xa - 2) / 7);
      const [p, q] = [iso(a, mid), iso(a + 0.9, mid)];
      return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
    }).join("");
    const low = Math.min(lb.height * 0.7, 26);
    const left = block(lb.x - m - 3.4, lb.y + 0.2, 2.8, Math.max(1.6, lb.d - 0.4), low);
    const right = block(X + m + 0.6, lb.y + 0.2, 2.8, Math.max(1.6, lb.d - 0.4), low * 0.85);
    const trees = [-4.5, -1.5, 1.5, 4.5].map((dx) => iso(lb.x + lb.w / 2 + dx, r1 + 1.5));
    pts.push(...road, ...ground, ...left.pts, ...right.pts);
    const sign = street ? iso(xa + 0.6, r1 + 0.4) : null;
    scene = {
      behind: (
        <>
          <polygon points={flat(ground)} className="wx-st-ground" />
          <polygon points={flat(walk)} className="wx-st-walk" />
          <polygon points={flat(road)} className="wx-st-road" />
          <path d={dashes} className="wx-st-dash" />
          <polygon points={flat(far)} className="wx-st-walk" />
          {[left].map((k, i) => (
            <g key={i} className="wx-st-block">
              <polygon points={k.left} className="wx-st-l" />
              <polygon points={k.right} className="wx-st-r" />
              <polygon points={k.top} className="wx-st-t" />
            </g>
          ))}
        </>
      ),
      front: (
        <>
          <g className="wx-st-block">
            <polygon points={right.left} className="wx-st-l" />
            <polygon points={right.right} className="wx-st-r" />
            <polygon points={right.top} className="wx-st-t" />
          </g>
          {trees.map(([tx, ty], i) => (
            <g key={i} transform={`translate(${tx.toFixed(1)} ${ty.toFixed(1)})`}>
              <rect x={-1.2} y={-11} width={2.4} height={11} rx={1.2} className="wx-art-trunk" />
              <circle cy={-14} r={6} className="wx-art-leaf" />
            </g>
          ))}
          {sign && street && (
            <g transform={`translate(${sign[0].toFixed(1)} ${sign[1].toFixed(1)}) scale(${street.length > 14 ? 1.2 : 1.4})`} className="wx-st-sign">
              <rect x={-2} y={-9} width={street.length * 4.6 + 10} height={13} rx={4} />
              <text x={3} y={0.2}>{street}</text>
            </g>
          )}
        </>
      ),
    };
  }
  const x0 = Math.min(...pts.map((p) => p[0])) - 10;
  const x1 = Math.max(...pts.map((p) => p[0])) + 10;
  const y0 = Math.min(...pts.map((p) => p[1])) - 26;
  const y1 = Math.max(...pts.map((p) => p[1])) + 8;
  const lawnPts = lawn.map(([a, c]) => `${a.toFixed(1)},${c.toFixed(1)}`).join(" ");
  const tree = iso(lb.x - m * 0.55, lb.y - m * 0.55);

  let pin: [number, number] | null = null;
  let lit = false;
  let body: React.ReactNode;
  if (real) {
    pin = iso(lb.x + lb.w / 2, lb.y + lb.d / 2, real.height + 4);
    body = (
      <g className="wb-real">
        <path d={real.ground} className="wb-shadow" fillRule="evenodd" transform={`translate(${(0.8 + real.height / 60).toFixed(1)} ${(0.4 + real.height / 120).toFixed(1)})`} />
        {real.blocks.map((blk, j) => (
          <g key={j}>
            {blk.walls.map((w, q) => (
              <polygon key={q} points={w.pts} className={w.side === "l" ? "wb-wall-l" : "wb-wall-r"} />
            ))}
            {blk.lines && <path d={blk.lines} className="wb-floorline" />}
            {blk.winL && <path d={blk.winL} className="wb-real-win-l" />}
            {blk.winR && <path d={blk.winR} className="wb-real-win-r" />}
            {blk.rim && <path d={blk.rim} className="wb-roof-rim" />}
            {blk.slopes?.map((f, q) => (
              <polygon key={`s${q}`} points={f.pts} className={`wb-slope-${f.side}`} />
            ))}
            {blk.top && <path d={blk.top} className="wb-roof" fillRule="evenodd" />}
          </g>
        ))}
      </g>
    );
  } else {
    const sh = shell(lb);
    const w = windowPaths(lb, windows);
    const glass = lb.arch === "highrise";
    // Their window, when the drawing shows it: the first corner of its gold path.
    const at = w.forRent?.match(/^M(-?[\d.]+) (-?[\d.]+)/);
    if (at && b.mine !== null && b.mine < lb.shown) {
      lit = true;
      // A house is all theirs: the tag stands over its roof. In a bigger building it points at their window.
      pin = b.homes <= 1 ? iso(lb.x + lb.w / 2, lb.y + lb.d / 2, top + 6) : [Number(at[1]) + 2, Number(at[2]) - 12];
    }
    const [sideL, sideR] = sh.extraSide ? sh.extraSide.split("|") : ["", ""];
    body = (
      <>
        <polygon points={sh.left} className={glass ? "wb-glass-l" : "wb-wall-l"} />
        <polygon points={sh.right} className={glass ? "wb-glass-r" : "wb-wall-r"} />
        {sh.lines && <path d={sh.lines} className="wb-floorline" />}
        {w.unknown && <path d={w.unknown} className="wx-bl-win" />}
        {w.forRent && b.homes > 1 && <path d={w.forRent} className="wx-bl-glow" />}
        {w.forRent && <path d={w.forRent} className="wx-bl-mine" />}
        {sh.cornice && <path d={sh.cornice} className="wb-cornice" />}
        {lb.roof > 0 && lb.arch === "house" && sh.extra && <path d={sh.extra} className="wb-door" />}
        <polygon points={sh.top} className={lb.roof > 0 ? "wb-roof-back" : "wb-roof"} />
        {lb.roof > 0 && <polygon points={sh.slope} className="wb-roof-front" />}
        {lb.roof > 0 && <polygon points={sh.gable} className="wb-gable" />}
        {lb.roof === 0 && sh.extra && (
          <g className="wb-plant">
            <polygon points={sideL} className="wb-wall-l" />
            <polygon points={sideR} className="wb-wall-r" />
            <polygon points={sh.extra} className="wb-plant-top" />
          </g>
        )}
      </>
    );
  }
  return {
    viewBox: `${x0.toFixed(1)} ${y0.toFixed(1)} ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`,
    pin,
    lit,
    body: (
      <>
        {scene?.behind}
        <polygon points={lawnPts} className="wx-bl-lawn" />
        <g transform={`translate(${tree[0].toFixed(1)} ${tree[1].toFixed(1)})`} className="wx-bl-tree">
          <rect x={-1.2} y={-12} width={2.4} height={12} rx={1.2} className="wx-art-trunk" />
          <circle cy={-15} r={6.5} className="wx-art-leaf" />
          <circle cx={-2} cy={-17} r={3} className="wx-art-leaf-hi" />
        </g>
        {body}
        {scene?.front}
      </>
    ),
  };
}

/** Just the drawing, standing still: for the top of the portal. */
export function BuildingPicture({ b, shape }: { b: ResidentBuilding; shape: RealShape | null }) {
  const d = useMemo(() => draw(b, shape, START), [b, shape]);
  if (!d) return null;
  return (
    <svg className="wx-art wx-bl" viewBox={d.viewBox} aria-hidden focusable="false">
      {d.body}
    </svg>
  );
}

export function MyBuilding({ b, shape, real, unit }: { b: ResidentBuilding; shape: RealShape | null; real: { settings: RealSettings; point: RealPoint; area?: "demo" | "zip" } | null; unit: string | null }) {
  const [yaw, setYaw] = useState(START);
  const [turning, setTurning] = useState(true);
  const [sky, setSky] = useState(false);
  const drag = useRef<{ x: number; yaw: number } | null>(null);

  // It turns slowly on its own, until a finger or a button turns it. Never with reduced motion.
  useEffect(() => {
    if (!turning || still()) return;
    let raf = 0;
    let last = performance.now();
    const step = (t: number) => {
      setYaw((y) => y + ((t - last) / 1000) * SPIN);
      last = t;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [turning]);

  const d = useMemo(() => draw(b, shape, yaw), [b, shape, yaw]);
  // The same list every frame: a new one would rebuild the map while the building turns, and it would never load.
  const points = useMemo(() => (real ? [real.point] : []), [real]);
  if (!d) return null;
  const turnBy = (deg: number) => {
    setTurning(false);
    setYaw((y) => y + deg);
  };
  const name = b.name ?? b.address;
  const house = b.homes <= 1;
  const say = house ? "This is your home." : d.lit ? `Your home${unit ? `, Unit ${unit},` : ""} is the gold window.` : `Your home${unit ? `, Unit ${unit},` : ""} is in this building.`;
  return (
    <div className="wx-bl-card">
      <div
        className="wx-bl-stage"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, yaw };
          setTurning(false);
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current) setYaw(drag.current.yaw + (e.clientX - drag.current.x) * 0.6);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <svg className="wx-bl" viewBox={d.viewBox} role="img" aria-label={`${name}, your building. ${say}`}>
          {d.body}
          {d.pin && (
            <g transform={`translate(${d.pin[0].toFixed(1)} ${d.pin[1].toFixed(1)})`} className="wx-bl-pin" aria-hidden>
              <rect x={-21} y={-15} width={42} height={12} rx={6} />
              <path d="M-3 -3.5 L0 0 L3 -3.5 Z" />
              {!house && <line x1={0} y1={0} x2={0} y2={8} />}
              <text y={-6.6} textAnchor="middle">{house ? "Home" : "You"}</text>
            </g>
          )}
        </svg>
      </div>
      <p className="wx-bl-say">
        <b>{name}</b>
        <span>{say} Drag it to turn it.</span>
      </p>
      <div className="wx-bl-acts">
        <button type="button" className="wpk-btn is-quiet" onClick={() => turnBy(-45)} aria-label="Turn the building left">
          ⟲ Turn
        </button>
        <button type="button" className="wpk-btn is-quiet" onClick={() => turnBy(45)} aria-label="Turn the building right">
          Turn ⟳
        </button>
        <button type="button" className="wpk-btn is-main" aria-expanded={sky} aria-controls="wx-find-me" onClick={() => {
            setSky((s) => !s);
            setTurning(false);
          }}>
          {sky ? "Hide the map" : "Show me on the map"}
        </button>
      </div>
      {sky && (
        <div className="wx-bl-sky" id="wx-find-me">
          {real ? (
            <>
              <p className="wx-st-say">
                {real.area ? (
                  <>
                    <b>Your neighborhood.</b> {real.area === "demo" ? "This demo address is made up, so the real map shows the area of its ZIP code, not a building." : "The map does not have your exact address yet, so it shows the area of your ZIP code."} Pinch or drag to look around.
                  </>
                ) : (
                  <>
                    <b>You live here.</b> This is the real map. Pinch or drag to look around, then tap Back to my home.
                  </>
                )}
              </p>
              <RealMap settings={real.settings} points={points} title={`${name} on the map`} missing={null} compact you={real.area ? "Your neighborhood" : "You live here"} />
            </>
          ) : (
            <StreetMap b={b} shape={shape} house={house} />
          )}
        </div>
      )}
    </div>
  );
}

/** Where they live, drawn on their street, when the real map does not have the address (always for the demo). */
function StreetMap({ b, shape, house }: { b: ResidentBuilding; shape: RealShape | null; house: boolean }) {
  const street = streetOf(b.address);
  const d = useMemo(() => draw(b, shape, START, street), [b, shape, street]);
  if (!d) return null;
  const where = street ? `on ${street}` : "on your street";
  // Tags keep the same size on screen however big the street drawing is.
  const k = Math.max(1, Number(d.viewBox.split(" ")[2]) / 190).toFixed(2);
  return (
    <figure className="wx-st">
      <svg className="wx-bl wx-st-map" viewBox={d.viewBox} role="img" aria-label={`A drawing of your street. You are here: ${b.name ?? b.address}, ${where}.`}>
        {d.body}
        {d.pin && (
          <g transform={`translate(${d.pin[0].toFixed(1)} ${d.pin[1].toFixed(1)}) scale(${k})`} className="wx-bl-pin" aria-hidden>
            <rect x={-29} y={-15} width={58} height={12} rx={6} />
            <path d="M-3 -3.5 L0 0 L3 -3.5 Z" />
            {!house && <line x1={0} y1={0} x2={0} y2={8} />}
            <text y={-6.6} textAnchor="middle">You are here</text>
          </g>
        )}
      </svg>
      <figcaption className="wx-st-say">
        <b>You are here</b>, {where}. {house ? "The gold home is yours." : "The gold window is your home."} A drawing of your street: the other buildings are just for the picture.
      </figcaption>
    </figure>
  );
}
