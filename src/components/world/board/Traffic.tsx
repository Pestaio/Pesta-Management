"use client";

import { memo, useEffect, useMemo, useRef, type RefObject } from "react";
import { iso, look, unIso, type TownLayout } from "@/lib/world/layout";
import { boxFaces, poly } from "./geometry";
import { CAR_L, CYCLE, entryPoint, stepLane, warmLane, type SimLane, type Stop } from "./traffic-sim";

// Street life for Board Town: sleek electric cars on the avenues and streets, stopping at red lights. Scenery only.
// A car never stands for a lead, a resident or anything in the data, and nothing is counted from it.
//
// Cheap by design: only lanes near the camera have cars; each lane has a small fixed set of car elements, reused as
// cars come and go; one animation loop moves them by setting one transform each, and React does not render.
// Lanes keep their cars when the view is redrawn, so a pan never makes traffic jump.

const CAR_W = 0.42;
/** Most car elements on the board at once. */
const MAX_CARS = 36;
/** A calm town: a few cars per lane at most, well apart, and some quiet lanes with none. */
const LANE_MAX = 2;
const QUIET = 0.45;
export const COLORS = 6;

type Axis = "x" | "y";

interface LaneGeom {
  key: string;
  kind: "avenue" | "street";
  axis: Axis;
  /** Position across the lane, in tiles. */
  at: number;
  dir: 1 | -1;
  uStart: number;
  uEnd: number;
  stops: Stop[];
  speed: number;
  cap: number;
  headway: number;
}

function hash(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** The visible board area (in board pixels) as tile ranges. */
function tileBox(v: { x0: number; y0: number; x1: number; y1: number }) {
  const pts = [
    [v.x0, v.y0],
    [v.x1, v.y0],
    [v.x0, v.y1],
    [v.x1, v.y1],
  ].map(([sx, sy]) => unIso(sx, sy));
  return {
    x0: Math.min(...pts.map((p) => p[0])),
    x1: Math.max(...pts.map((p) => p[0])),
    y0: Math.min(...pts.map((p) => p[1])),
    y1: Math.max(...pts.map((p) => p[1])),
  };
}

/** Each corner's lights run a little after the last one, so traffic moves in waves. */
const cornerOffset = (avenue: number, street: number) => (avenue * 2.3 + street * 1.7) % CYCLE;

export function lanesFor(layout: TownLayout, view: { x0: number; y0: number; x1: number; y1: number }): LaneGeom[] {
  const box = tileBox(view);
  const lanes: LaneGeom[] = [];
  const half = CAR_L / 2;
  const add = (g: Omit<LaneGeom, "uStart" | "uEnd" | "cap" | "headway">, from: number, to: number, lo: number, hi: number) => {
    const a = Math.max(from + half, lo - 1);
    const b = Math.min(to - half, hi + 1);
    if (b <= a) return;
    const [u0, uEnd] = g.dir === 1 ? [a, b] : [-b, -a];
    const uStart = entryPoint(u0, g.stops);
    if (uEnd <= uStart) return;
    lanes.push({ ...g, uStart, uEnd, cap: 0, headway: 0 });
  };
  // Avenues run along y. Right hand traffic, one lane each way. Cars stop before the crosswalks. Each run of road is
  // its own lane, and only the streets that cross it on the same island have lights on it.
  layout.avenues.forEach((av, i) => {
    if (av.x + av.w < box.x0 - 1 || av.x > box.x1 + 1 || av.y + av.d < box.y0 - 1 || av.y > box.y1 + 1) return;
    const sp = 2.2 + hash(i, 1) * 0.5;
    const cross = layout.streets.map((st, j) => [st, j] as const).filter(([st]) => st.island === av.island && st.x <= av.x + 0.01 && st.x + st.w >= av.x + av.w - 0.01 && st.y >= av.y - 0.01 && st.y + st.d <= av.y + av.d + 0.01);
    for (const dir of [1, -1] as const) {
      const stops = cross
        .map(([st, j]) => {
          const u = dir === 1 ? st.y - 0.6 - half : -(st.y + st.d + 0.6 + half);
          return { u, clear: u + st.d + 1.2 + CAR_L, offset: cornerOffset(i, j) };
        })
        .sort((p, q) => p.u - q.u);
      add({ key: `a${i}${dir}`, kind: "avenue", axis: "y", at: av.x + av.w * (dir === 1 ? 0.28 : 0.72), dir, stops, speed: sp * (dir === 1 ? 1 : 0.95) }, av.y, av.y + av.d, box.y0, box.y1);
    }
  });
  // Streets run along x, narrower and a little slower.
  layout.streets.forEach((st, j) => {
    if (st.y + st.d < box.y0 - 1 || st.y > box.y1 + 1 || st.x + st.w < box.x0 - 1 || st.x > box.x1 + 1) return;
    const sp = 1.5 + hash(j, 2) * 0.4;
    const cross = layout.avenues.map((av, i) => [av, i] as const).filter(([av]) => av.island === st.island && av.y <= st.y + 0.01 && av.y + av.d >= st.y + st.d - 0.01 && av.x >= st.x - 0.01 && av.x + av.w <= st.x + st.w + 0.01);
    for (const dir of [1, -1] as const) {
      const stops = cross
        .map(([av, i]) => {
          const u = dir === 1 ? av.x - 0.15 - half : -(av.x + av.w + 0.15 + half);
          return { u, clear: u + av.w + 0.3 + CAR_L, offset: cornerOffset(i, j) };
        })
        .sort((p, q) => p.u - q.u);
      add({ key: `s${j}${dir}`, kind: "street", axis: "x", at: st.y + st.d * (dir === 1 ? 0.7 : 0.3), dir, stops, speed: sp * (dir === 1 ? 1 : 0.95) }, st.x, st.x + st.w, box.x0, box.x1);
    }
  });
  // Share the car elements out, and space cars further apart when a lot of road is in view.
  const room = lanes.map((l) => Math.min(30, Math.ceil((l.uEnd - l.uStart) / (CAR_L + 0.32)) + 1));
  const total = room.reduce((a, b) => a + b, 0);
  const share = Math.min(1, MAX_CARS / Math.max(1, total));
  const road = lanes.reduce((a, l) => a + (l.uEnd - l.uStart), 0);
  const headway = 9 * Math.max(1, road / (MAX_CARS * 12));
  lanes.forEach((l, i) => {
    l.cap = Math.min(LANE_MAX, Math.max(1, Math.floor(room[i] * share)));
    l.headway = headway;
  });
  // Quiet lanes have no cars at all, picked by the lane so the same ones stay quiet as the view moves.
  return lanes.filter((l) => hash([...l.key].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) | 0, 3) >= QUIET);
}

interface CarShape {
  shadow: string;
  body: { top: string; left: string; right: string };
  glass: { top: string; left: string; right: string };
  /** The light strip on the end of the car we can see: head lights or tail lights. */
  lights: string;
  /** Light on the road ahead, shown at night. */
  beam: string;
}

/** A car centered on the origin, long along its axis. Built once per axis and direction. */
function carShape(axis: Axis, dir: 1 | -1): CarShape {
  const along = axis === "y";
  const w = along ? CAR_W : CAR_L;
  const d = along ? CAR_L : CAR_W;
  const x = -w / 2;
  const y = -d / 2;
  const bodyH = 2.4;
  const roofH = 4.4;
  const b = boxFaces(x, y, w, d, bodyH, false);
  // The glass cabin: inset from the sides, a long sweep from just behind the hood to near the tail.
  const inset = 0.05;
  const front = 0.22;
  const rear = 0.12;
  const gx = along ? x + inset : dir === 1 ? x + rear : x + front;
  const gw = along ? w - inset * 2 : w - front - rear;
  const gy = along ? (dir === 1 ? y + rear : y + front) : y + inset;
  const gd = along ? d - front - rear : d - inset * 2;
  const glass = {
    top: poly(iso(gx, gy, roofH), iso(gx + gw, gy, roofH), iso(gx + gw, gy + gd, roofH), iso(gx, gy + gd, roofH)),
    left: poly(iso(gx, gy + gd, bodyH), iso(gx + gw, gy + gd, bodyH), iso(gx + gw, gy + gd, roofH), iso(gx, gy + gd, roofH)),
    right: poly(iso(gx + gw, gy, bodyH), iso(gx + gw, gy + gd, bodyH), iso(gx + gw, gy + gd, roofH), iso(gx + gw, gy, roofH)),
  };
  // We see the +x end and the +y end of a box. Lights are a thin strip across that end.
  const z0 = 1.1;
  const z1 = 1.9;
  const m = 0.06;
  const lights = along
    ? poly(iso(x + m, y + d, z0), iso(x + w - m, y + d, z0), iso(x + w - m, y + d, z1), iso(x + m, y + d, z1))
    : poly(iso(x + w, y + m, z0), iso(x + w, y + d - m, z0), iso(x + w, y + d - m, z1), iso(x + w, y + m, z1));
  const reach = 1.25;
  const spread = 0.12;
  const beam = along
    ? dir === 1
      ? poly(iso(x + 0.04, y + d), iso(x + w - 0.04, y + d), iso(x + w + spread, y + d + reach), iso(x - spread, y + d + reach))
      : poly(iso(x + 0.04, y), iso(x + w - 0.04, y), iso(x + w + spread, y - reach), iso(x - spread, y - reach))
    : dir === 1
      ? poly(iso(x + w, y + 0.04), iso(x + w, y + d - 0.04), iso(x + w + reach, y + d + spread), iso(x + w + reach, y - spread))
      : poly(iso(x, y + 0.04), iso(x, y + d - 0.04), iso(x - reach, y + d + spread), iso(x - reach, y - spread));
  const sh = 0.07;
  const shadow = poly(iso(x - sh, y + sh * 2), iso(x + w + sh, y + sh * 2), iso(x + w + sh, y + d + sh * 2), iso(x - sh, y + d + sh * 2));
  return { shadow, body: { top: b.top, left: b.left, right: b.right }, glass, lights, beam };
}

// Drawn again whenever the board is turned or tilted (look().n changes).
let SHAPES: Record<string, CarShape> = {};
let shapesFor = -1;
function shapeOf(axis: Axis, dir: 1 | -1) {
  const n = look().n;
  if (n !== shapesFor) {
    SHAPES = {};
    shapesFor = n;
  }
  const k = `${axis}${dir}`;
  return (SHAPES[k] ??= carShape(axis, dir));
}

function Car({ s, front }: { s: CarShape; front: boolean }) {
  return (
    <>
      <polygon points={s.beam} className="wc-beam" />
      <polygon points={s.shadow} className="wc-shadow" />
      <polygon points={s.body.left} className="wc-l" />
      <polygon points={s.body.right} className="wc-r" />
      <polygon points={s.body.top} className="wc-t" />
      <polygon points={s.lights} className={front ? "wc-head" : "wc-tail"} />
      <polygon points={s.glass.left} className="wc-gl" />
      <polygon points={s.glass.right} className="wc-gr" />
      <polygon points={s.glass.top} className="wc-gt" />
    </>
  );
}

/** look: the board's look number, so the cars are drawn again when it turns. */
const CarDefs = memo(function CarDefs({ look: n }: { look: number }) {
  return (
    <defs data-look={n}>
      {(["x", "y"] as const).map((axis) =>
        ([1, -1] as const).map((dir) => (
          <g key={`${axis}${dir}`} id={`wc-${axis}${dir === 1 ? "f" : "b"}`}>
            <Car s={shapeOf(axis, dir)} front={dir === 1} />
          </g>
        )),
      )}
    </defs>
  );
});

/** Cars for the lanes near the camera. `moving` false holds every car where it is (reduced motion, or paused). */
export const Traffic = memo(function Traffic({ layout, view, moving, busy }: { layout: TownLayout; view: { x0: number; y0: number; x1: number; y1: number }; moving: boolean; busy: RefObject<number> }) {
  const lanes = useMemo(() => lanesFor(layout, view), [layout, view]);
  const refs = useRef<(SVGUseElement | null)[][]>([]);
  const sims = useRef(new Map<string, SimLane>());
  // The town's own clock. It stops while paused, and the lights stop with it.
  const clock = useRef(0);

  useEffect(() => {
    // Keep the cars of lanes still in view; fill lanes that just came into view.
    const old = sims.current;
    const now = new Map<string, SimLane>();
    const rand = Math.random;
    for (const g of lanes) {
      let sim = old.get(g.key);
      if (sim) {
        sim.uStart = g.uStart;
        sim.uEnd = g.uEnd;
        sim.cap = g.cap;
        sim.headway = g.headway;
        sim.cars = sim.cars.filter((c) => c.u <= g.uEnd).slice(0, g.cap);
      } else {
        sim = { kind: g.kind, uStart: g.uStart, uEnd: g.uEnd, stops: g.stops, cars: [], cap: g.cap, speed: g.speed, headway: g.headway, nextGap: 0 };
        warmLane(sim, clock.current, rand, COLORS);
      }
      now.set(g.key, sim);
    }
    sims.current = now;

    const shown = lanes.map((l) => new Array<number>(l.cap).fill(0));
    let raf = 0;
    let last = performance.now();
    let drawn = false;
    const draw = (t: number) => {
      // Hold still while the camera moves (the town's clock stops too, so nothing jumps after).
      const held = t < busy.current;
      const dt = moving && !held ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      if (held && drawn) {
        if (moving) raf = requestAnimationFrame(draw);
        return;
      }
      drawn = true;
      clock.current += dt;
      lanes.forEach((g, li) => {
        const sim = now.get(g.key)!;
        if (dt > 0) stepLane(sim, clock.current, dt, rand, COLORS);
        const els = refs.current[li];
        if (!els) return;
        for (let j = 0; j < g.cap; j++) {
          const el = els[j];
          if (!el) continue;
          const car = sim.cars[j];
          if (!car) {
            if (shown[li][j] !== -1) {
              el.setAttribute("visibility", "hidden");
              shown[li][j] = -1;
            }
            continue;
          }
          if (shown[li][j] !== car.id) {
            if (shown[li][j] <= 0) el.removeAttribute("visibility");
            el.setAttribute("class", `wc wc${car.color}`);
            shown[li][j] = car.id;
          }
          const pos = g.dir * car.u;
          const [sx, sy] = g.axis === "y" ? iso(g.at, pos) : iso(pos, g.at);
          el.setAttribute("transform", `translate(${sx.toFixed(2)} ${sy.toFixed(2)})`);
        }
      });
      if (moving) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [lanes, moving, busy]);

  // Each car is one element: a reference to one of four drawings (two directions on two axes), colored by its class.
  return (
    <g className="wc-layer" aria-hidden>
      <CarDefs look={look().n} />
      {lanes.map((lane, li) =>
        Array.from({ length: lane.cap }, (_, j) => (
          <use
            key={`${lane.key}:${j}`}
            href={`#wc-${lane.axis}${lane.dir === 1 ? "f" : "b"}`}
            visibility="hidden"
            ref={(el) => {
              (refs.current[li] ??= [])[j] = el;
            }}
          />
        )),
      )}
    </g>
  );
});
