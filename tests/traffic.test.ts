import { describe, expect, it } from "vitest";
import { lanesFor } from "@/components/world/board/Traffic";
import { CAR_L, CYCLE, lightAt, stepLane, warmLane, type SimLane } from "@/components/world/board/traffic-sim";
import { testTown } from "@/lib/world/dev/synthetic";
import { iso, layoutTown } from "@/lib/world/layout";

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe("traffic lights", () => {
  it("never lets an avenue and a street go at the same corner at the same time", () => {
    for (let t = 0; t < CYCLE * 2; t += 0.05)
      for (const off of [0, 3.3, 7.9]) {
        const a = lightAt("avenue", t, off);
        const s = lightAt("street", t, off);
        expect(a === "red" || s === "red").toBe(true);
      }
  });
});

describe("one lane of cars", () => {
  it("keeps its distance and never runs a red light", () => {
    const rand = seeded(7);
    const lane: SimLane = { kind: "avenue", uStart: 0, uEnd: 60, stops: [10, 22.5, 35, 47.5].map((u, i) => ({ u, clear: u + 3.4, offset: i * 1.7 })), cars: [], cap: 30, speed: 2.4, headway: 1.6, nextGap: 0 };
    warmLane(lane, 0, rand, 6);
    let t = 0;
    for (let k = 0; k < 2400; k++) {
      const before = new Map(lane.cars.map((c) => [c.id, c.u]));
      t += 0.05;
      stepLane(lane, t, 0.05, rand, 6);
      for (let i = 1; i < lane.cars.length; i++) expect(lane.cars[i - 1].u - lane.cars[i].u).toBeGreaterThanOrEqual(CAR_L);
      for (const c of lane.cars) {
        const u0 = before.get(c.id);
        if (u0 == null) continue;
        expect(c.u).toBeGreaterThanOrEqual(u0); // never backwards
        for (const s of lane.stops) if (u0 < s.u - 0.05 && c.u > s.u + 0.05) expect(lightAt("avenue", t, s.offset)).not.toBe("red");
      }
    }
  });
});

describe("a whole town of traffic", () => {
  it("never puts two cars on top of each other at a corner", () => {
    const layout = layoutTown(testTown("test-pm-1", 300));
    const [x1] = iso(layout.width, 0);
    const [x0] = iso(0, layout.depth);
    const [, y1] = iso(layout.width, layout.depth);
    const lanes = lanesFor(layout, { x0, y0: -20, x1, y1 });
    const rand = seeded(11);
    const sims = lanes.map((g) => {
      const sim: SimLane = { kind: g.kind, uStart: g.uStart, uEnd: g.uEnd, stops: g.stops, cars: [], cap: g.cap, speed: g.speed, headway: g.headway, nextGap: 0 };
      warmLane(sim, 0, rand, 6);
      return sim;
    });
    const W = 0.42;
    const rect = (gi: number, u: number) => {
      const g = lanes[gi];
      const pos = g.dir * u;
      return g.axis === "y" ? { x0: g.at - W / 2, x1: g.at + W / 2, y0: pos - CAR_L / 2, y1: pos + CAR_L / 2 } : { x0: pos - CAR_L / 2, x1: pos + CAR_L / 2, y0: g.at - W / 2, y1: g.at + W / 2 };
    };
    let crashes = 0;
    let carsSeen = 0;
    let t = 0;
    for (let k = 0; k < 1200; k++) {
      t += 0.05;
      sims.forEach((s) => stepLane(s, t, 0.05, rand, 6));
      if (k < 100) continue; // the first seconds settle cars placed when the view opened
      const ave = lanes.flatMap((g, gi) => (g.kind === "avenue" ? sims[gi].cars.map((c) => rect(gi, c.u)) : []));
      const st = lanes.flatMap((g, gi) => (g.kind === "street" ? sims[gi].cars.map((c) => rect(gi, c.u)) : []));
      carsSeen += ave.length + st.length;
      for (const a of ave) for (const b of st) if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) crashes++;
    }
    expect(carsSeen).toBeGreaterThan(1000);
    expect(crashes).toBe(0);
  });
});
