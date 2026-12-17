// TEST SHAPES ONLY. Used by the dev layout test page and the frame budget test, never by a real town.
// Labels say "Test" so a screenshot can never pass for portfolio data.
import { WINDOW_CODE, type PropertyKind, type WorldManager, type WorldTown } from "../model";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TEST_MANAGERS: WorldManager[] = [1, 2, 3, 4, 5].map((n) => ({ id: `test-pm-${n}`, name: `Test manager ${n}` }));

export function testTown(managerId: string, buildings = 760, districts = 20): WorldTown {
  const n = Math.max(1, TEST_MANAGERS.findIndex((m) => m.id === managerId) + 1);
  const r = rng(n * 7919);
  // Uneven landlords: a few big, many small.
  const weights = Array.from({ length: districts }, (_, i) => 1 / Math.pow(i + 1, 0.7));
  const total = weights.reduce((a, b) => a + b, 0);
  const counts = weights.map((w) => Math.max(1, Math.round((w / total) * buildings)));
  let id = 0;
  const outD: WorldTown["districts"] = [];
  const outB: WorldTown["buildings"] = [];
  counts.forEach((count, di) => {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      // A mixed portfolio: mostly single family homes, some small plexes and townhome rows, apartments from walk-ups to towers.
      const k = r();
      let kind: PropertyKind;
      let units: number;
      if (k < 0.5) [kind, units] = ["singleFamily", 1];
      else if (k < 0.64) [kind, units] = ["smallMultifamily", 2 + Math.floor(r() * 3)];
      else if (k < 0.72) [kind, units] = ["townhomes", 4 + Math.floor(r() * 9)];
      else if (k < 0.93) [kind, units] = ["multifamily", 5 + Math.floor(r() * 40)];
      else if (k < 0.985) [kind, units] = ["multifamily", 45 + Math.floor(r() * 100)];
      else [kind, units] = ["multifamily", 150 + Math.floor(r() * 350)];
      let w = "";
      for (let u = 0; u < units; u++) {
        const s = r();
        w += s < 0.9 ? WINDOW_CODE.occupied : s < 0.95 ? WINDOW_CODE.forRent : s < 0.975 ? WINDOW_CODE.movingIn : s < 0.99 ? WINDOW_CODE.down : WINDOW_CODE.unknown;
      }
      const bid = `t${n}-${++id}`;
      ids.push(bid);
      outB.push({ id: bid, districtId: `t${n}-d${di + 1}`, address: `Test building ${String(id).padStart(3, "0")}`, kind, windows: w, yearBuilt: null });
    }
    outD.push({ id: `t${n}-d${di + 1}`, name: `Test landlord ${String(di + 1).padStart(2, "0")}`, buildingIds: ids });
  });
  return { orgId: "test", manager: TEST_MANAGERS[n - 1], timeZone: null, districts: outD, buildings: outB };
}
