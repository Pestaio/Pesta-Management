// TEST SHAPES ONLY. Used by the dev layout test page and the frame budget test, never by a real town.
// Labels say "Test" so a screenshot can never pass for portfolio data.
import { NO_PLACE, WINDOW_CODE, type Place, type PropertyKind, type WorldManager, type WorldTown } from "../model";

// Real city names and real ZIP codes, so the map has somewhere true to put test buildings. The buildings stay "Test".
const METRO: Record<string, [string, string, string[]]> = {
  sd: ["San Diego", "CA", ["92101", "92102", "92103", "92104", "92105", "92106", "92107", "92108", "92109", "92110"]],
  la: ["Los Angeles", "CA", ["90004", "90005", "90006", "90007", "90008", "90010", "90011", "90003", "90002", "90001"]],
  oc: ["Irvine", "CA", ["92602", "92603", "92604", "92606", "92610", "92612", "92614", "92617", "92618", "92620"]],
  dal: ["Dallas", "TX", ["75201", "75202", "75203", "75204", "75205", "75206", "75207", "75208", "75209", "75210"]],
  hou: ["Houston", "TX", ["77002", "77003", "77004", "77005", "77006", "77007", "77008", "77009", "77010", "77011"]],
  aus: ["Austin", "TX", ["78701", "78702", "78703", "78704", "78705", "78712", "78717", "78719", "78721", "78722"]],
  sat: ["San Antonio", "TX", ["78201", "78202", "78203", "78204", "78205", "78207", "78208", "78209", "78210", "78211"]],
  atl: ["Atlanta", "GA", ["30303", "30305", "30306", "30307", "30308", "30309", "30310", "30311", "30312", "30313"]],
  clt: ["Charlotte", "NC", ["28202", "28203", "28204", "28205", "28206", "28207", "28208", "28209", "28210", "28211"]],
  bna: ["Nashville", "TN", ["37201", "37203", "37204", "37205", "37206", "37207", "37208", "37209", "37210", "37211"]],
  tpa: ["Tampa", "FL", ["33602", "33603", "33604", "33605", "33606", "33607", "33609", "33610", "33611", "33612"]],
  mia: ["Miami", "FL", ["33109", "33122", "33125", "33126", "33127", "33128", "33129", "33130", "33131", "33101"]],
  phx: ["Phoenix", "AZ", ["85003", "85004", "85006", "85007", "85008", "85009", "85012", "85013", "85014", "85015"]],
  den: ["Denver", "CO", ["80202", "80203", "80204", "80205", "80206", "80207", "80209", "80210", "80211", "80212"]],
  las: ["Las Vegas", "NV", ["89101", "89102", "89103", "89104", "89106", "89107", "89108", "89109", "89110", "89113"]],
  slc: ["Salt Lake City", "UT", ["84101", "84102", "84103", "84104", "84105", "84106", "84107", "84108", "84109", "84111"]],
  sea: ["Seattle", "WA", ["98101", "98102", "98103", "98104", "98105", "98106", "98107", "98108", "98109", "98110"]],
  nyc: ["New York", "NY", ["10001", "10002", "10003", "10004", "10005", "10006", "10007", "10009", "10010", "10011"]],
  bos: ["Boston", "MA", ["02108", "02109", "02110", "02111", "02113", "02114", "02115", "02116", "02118", "02119"]],
  phl: ["Philadelphia", "PA", ["19102", "19103", "19104", "19106", "19107", "19108", "19109", "19111", "19112", "19113"]],
  chi: ["Chicago", "IL", ["60601", "60602", "60603", "60604", "60605", "60606", "60607", "60608", "60609", "60610"]],
  cmh: ["Columbus", "OH", ["43201", "43202", "43203", "43204", "43205", "43206", "43207", "43209", "43210", "43211"]],
};
/** Each test manager works one region, like a real portfolio. */
const REGION: string[][] = [
  ["sd", "la", "oc"],
  ["dal", "hou", "aus", "sat"],
  ["atl", "clt", "bna", "tpa", "mia"],
  ["phx", "den", "las", "slc", "sea"],
  ["nyc", "bos", "phl", "chi", "cmh"],
];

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
