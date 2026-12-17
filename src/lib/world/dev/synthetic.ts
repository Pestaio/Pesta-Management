// TEST SHAPES ONLY. Used by the dev layout test page and the frame budget test, never by a real town.
// Labels say "Test" so a screenshot can never pass for portfolio data.
import { NO_PLACE, WINDOW_CODE, type Place, type PropertyKind, type WorldManager, type WorldTown } from "../model";
import { METRO, REGION, rng } from "../places";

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
  const region = REGION[(n - 1) % REGION.length];
  counts.forEach((count, di) => {
    const ids: string[] = [];
    // A landlord has a home city and a few buildings elsewhere in the region.
    const home = region[di % region.length];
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
      const metro = METRO[r() < 0.8 ? home : region[Math.floor(r() * region.length)]];
      // About one in fifty has no ZIP code, so the map shows how it handles missing locations.
      const place: Place = r() < 0.02 ? NO_PLACE : { ...NO_PLACE, city: metro[0], state: metro[1], zip: metro[2][Math.floor(r() * metro[2].length)] };
      const bid = `t${n}-${++id}`;
      ids.push(bid);
      outB.push({ id: bid, districtId: `t${n}-d${di + 1}`, address: `Test building ${String(id).padStart(3, "0")}`, kind, place, windows: w, yearBuilt: null });
    }
    outD.push({ id: `t${n}-d${di + 1}`, name: `Test landlord ${String(di + 1).padStart(2, "0")}`, buildingIds: ids });
  });
  return { orgId: "test", manager: TEST_MANAGERS[n - 1], timeZone: null, districts: outD, buildings: outB };
}
