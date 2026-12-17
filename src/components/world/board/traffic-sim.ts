// A small traffic simulation for Board Town's scenery. Pure functions, no DOM, so it can be tested.
//
// Every lane is one way. A car's place is `u`, its distance along the lane in the direction it drives (tiles).
// Cars keep their distance, stop at red lights before the crosswalk, and go on green. Avenues and streets take turns
// at each corner, with a short all red between, so two cars never share a crossing. Each corner's lights are a
// little offset from the next, so traffic moves in waves, not all at once.

export const CAR_L = 0.92;
const MIN_GAP = 0.32; // tiles between bumpers when queued
const FOLLOW = 1.9; // how quickly a car closes a gap
const ACCEL = 1.7; // tiles per second per second
const BRAKE = 5;
const DT_MAX = 0.05;

/** One light cycle, in seconds. Avenues: green, yellow, red. Streets: green from AVE_RED + ALL_RED. */
export const CYCLE = 15;
const AVE_GREEN = 6;
const AVE_YELLOW = 1;
const ALL_RED = 1.4; // the last avenue car clears the crossing before streets go
const ST_GREEN = 4;
const ST_YELLOW = 1;
// The rest of the cycle (1.6 s) is all red again, for the last street car.

export type Light = "green" | "yellow" | "red";

/** The light an avenue or a street sees at a corner, at time t, with that corner's offset. */
export function lightAt(kind: "avenue" | "street", t: number, offset: number): Light {
  const c = (((t + offset) % CYCLE) + CYCLE) % CYCLE;
  if (kind === "avenue") return c < AVE_GREEN ? "green" : c < AVE_GREEN + AVE_YELLOW ? "yellow" : "red";
  const s0 = AVE_GREEN + AVE_YELLOW + ALL_RED;
  return c >= s0 && c < s0 + ST_GREEN ? "green" : c >= s0 + ST_GREEN && c < s0 + ST_GREEN + ST_YELLOW ? "yellow" : "red";
}

export interface Stop {
  /** Where a car's center stops, in lane units. */
  u: number;
  /** Past this, the car's tail has left the crossing. */
  clear: number;
  offset: number;
}

/** Inside a crossing? Then move back to its stop line, so no car starts or waits in one. */
function outsideCrossings(u: number, stops: Stop[]): number {
  for (const s of stops) if (u > s.u && u < s.clear) return s.u;
  return u;
}

export interface SimCar {
  id: number;
  u: number;
  v: number;
  /** The speed this driver likes. */
  v0: number;
  color: number;
}

export interface SimLane {
  kind: "avenue" | "street";
  /** Cars appear just before uStart and leave after uEnd: both off screen. */
  uStart: number;
  uEnd: number;
  stops: Stop[];
  /** Cars in driving order: the first is furthest along. */
  cars: SimCar[];
  /** Most cars this lane may hold (its share of the car elements). */
  cap: number;
  speed: number;
  /** Space a new car leaves behind the last one, in tiles. Larger when zoomed out, so fewer cars. */
  headway: number;
  nextGap: number;
}

let nextId = 1;
export type Rand = () => number;

function newCar(u: number, lane: SimLane, rand: Rand, colors: number): SimCar {
  const v0 = lane.speed * (0.85 + rand() * 0.3);
  return { id: nextId++, u, v: v0, v0, color: Math.floor(rand() * colors) };
}

/** Move every car in a lane by dt seconds at time t. */
export function stepLane(lane: SimLane, t: number, dt: number, rand: Rand, colors: number) {
  dt = Math.min(dt, DT_MAX);
  if (dt <= 0) return;
  const cars = lane.cars;
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    let want = car.v0;
    // The car ahead.
    if (i > 0) {
      const gap = cars[i - 1].u - car.u - CAR_L;
      want = Math.min(want, Math.max(0, (gap - MIN_GAP) * FOLLOW));
    }
    // The next light ahead.
    for (const s of lane.stops) {
      const d = s.u - car.u;
      if (d < -0.02) continue;
      if (d > 4) break;
      const light = lightAt(lane.kind, t, s.offset);
      // On yellow, a car too close to stop gently goes on.
      const mustStop = light === "red" || (light === "yellow" && d > (car.v * car.v) / (2 * BRAKE * 0.6));
      if (mustStop) want = Math.min(want, Math.max(0, d * FOLLOW));
      break;
    }
    car.v = want > car.v ? Math.min(want, car.v + ACCEL * dt) : Math.max(want, car.v - BRAKE * dt);
    let u = car.u + car.v * dt;
    // Never into the car ahead, whatever the speeds.
    if (i > 0) u = Math.min(u, cars[i - 1].u - CAR_L - MIN_GAP * 0.5);
    car.u = Math.max(car.u, u);
  }
  // Leave at the far end.
  while (cars.length && cars[0].u > lane.uEnd) cars.shift();
  // Arrive at the near end when there is room.
  const last = cars[cars.length - 1];
  const room = last ? last.u - lane.uStart : Infinity;
  if (cars.length < lane.cap && room > lane.nextGap) {
    cars.push(newCar(lane.uStart, lane, rand, colors));
    lane.nextGap = lane.headway * (0.6 + rand() * 1.4);
  }
}

/** Where cars appear: the lane's start, or just past a crossing when the start is inside one. */
export function entryPoint(uStart: number, stops: Stop[]): number {
  for (const s of stops) if (uStart > s.u - 0.01 && uStart < s.clear) return s.clear;
  return uStart;
}

/** Fill a lane that just came into view, as if traffic had been running, then let it settle for a few seconds. */
export function warmLane(lane: SimLane, t: number, rand: Rand, colors: number) {
  lane.cars = [];
  let u = lane.uEnd - rand() * lane.headway;
  while (u > lane.uStart && lane.cars.length < lane.cap) {
    u = outsideCrossings(u, lane.stops);
    lane.cars.push(newCar(u, lane, rand, colors));
    u -= CAR_L + MIN_GAP + lane.headway * (0.6 + rand() * 1.4);
  }
  lane.nextGap = lane.headway * rand();
  for (let k = 0; k < 40; k++) stepLane(lane, t - 2 + k * 0.05, 0.05, rand, colors);
}
