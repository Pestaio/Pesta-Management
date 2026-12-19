import { describe, expect, it } from "vitest";
import { stateOf } from "@/lib/world/islands";
import { iso, layoutTown, type LaidIsland } from "@/lib/world/layout";
import { testTown } from "@/lib/world/dev/synthetic";

/** Even odd point in polygon over all of an island's rings. */
function onLand(isl: LaidIsland, x: number, y: number) {
  let hit = false;
  for (const r of isl.rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}

describe("the state a building is in", () => {
  it("comes from its state, or else from its ZIP code", () => {
    expect(stateOf({ state: "ca", zip: null })).toBe("CA");
    expect(stateOf({ state: null, zip: "92109" })).toBe("CA");
    expect(stateOf({ state: null, zip: "2108" })).toBe("MA");
    expect(stateOf({ state: null, zip: "75201-1234" })).toBe("TX");
    expect(stateOf({ state: null, zip: "88510" })).toBe("TX");
    expect(stateOf({ state: null, zip: "96813" })).toBe("HI");
  });

  it("is not known when neither says, or the place is not one of the states", () => {
    expect(stateOf({ state: null, zip: null })).toBeNull();
    expect(stateOf({ state: "PR", zip: "00901" })).toBeNull();
    expect(stateOf({ state: null, zip: "09012" })).toBeNull();
    expect(stateOf({ state: null, zip: "abc" })).toBeNull();
  });
});

describe("the land under a town", () => {
  // Atlanta, Charlotte, Nashville, Tampa and Miami: four states, and a few buildings with no ZIP code.
  const town = testTown("test-pm-3", 400, 12);
  const L = layoutTown(town);

  it("is one island per state, plus one for buildings whose state is not known", () => {
    const want = new Set(town.buildings.map((b) => stateOf(b.place)));
    expect(new Set(L.islands.map((i) => i.state))).toEqual(want);
    expect(L.islands.find((i) => i.state === "GA")?.name).toBe("Georgia");
  });

  it("puts every building on the island of its own state, with its block and roads on land", () => {
    const stateById = new Map(town.buildings.map((b) => [b.id, stateOf(b.place)]));
    for (const b of L.buildings) {
      const isl = L.islands.find((i) => i.state === stateById.get(b.id))!;
      expect(onLand(isl, b.x + b.w / 2, b.y + b.d / 2)).toBe(true);
    }
    for (const isl of L.islands)
      for (const r of isl.roads)
        for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.d], [r.x + r.w, r.y + r.d]]) expect(onLand(isl, x, y)).toBe(true);
  });

  it("never lets two islands touch", () => {
    const boxes = L.islands.map((i) => i.box);
    for (let a = 0; a < boxes.length; a++)
      for (let b = a + 1; b < boxes.length; b++) {
        const A = boxes[a];
        const B = boxes[b];
        expect(A.x0 < B.x1 && B.x0 < A.x1 && A.y0 < B.y1 && B.y0 < A.y1).toBe(false);
      }
  });

  it("keeps the map's directions: Florida is south of Tennessee, North Carolina east of Tennessee", () => {
    const mid = (s: string) => {
      const b = L.islands.find((i) => i.state === s)!.box;
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    };
    expect(mid("FL")[1]).toBeGreaterThan(mid("TN")[1]);
    expect(mid("NC")[0]).toBeGreaterThan(mid("TN")[0]);
  });

  it("gives a town in one state one island and no name in the water", () => {
    const one = testTown("test-pm-2", 8, 1);
    const S = layoutTown({ ...one, buildings: one.buildings.map((b) => ({ ...b, place: { ...b.place, state: "CA", zip: "92101" } })) });
    expect(S.islands.map((i) => i.state)).toEqual(["CA"]);
  });
});

describe("blocks placed by address", () => {
  // Two landlords in California, one in San Diego and one in San Francisco, map points as the server gives them.
  const base = testTown("test-pm-2", 60, 2);
  const sd = new Set(base.districts[0].buildingIds);
  const town = { ...base, buildings: base.buildings.map((b) => ({ ...b, place: { ...b.place, state: "CA", zip: sd.has(b.id) ? "92101" : "94103" } })) };
  // Albers USA map pixels: San Diego is in the south of the state, San Francisco on the middle of the coast.
  const at = Object.fromEntries(town.buildings.map((b) => [b.id, sd.has(b.id) ? [125, 330] : [36, 225]] as [string, [number, number]]));
  const L = layoutTown(town, at);
  const middle = (di: number) => {
    const bs = L.buildings.filter((b) => b.district === di);
    // Screen position: y down is south, x right is east.
    const pts = bs.map((b) => iso(b.x, b.y));
    return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  };

  it("puts a San Diego landlord south and east of a San Francisco landlord", () => {
    const sdIdx = L.districts.findIndex((d) => d.id === base.districts[0].id);
    const sfIdx = 1 - sdIdx;
    expect(middle(sdIdx)[1]).toBeGreaterThan(middle(sfIdx)[1]);
    expect(middle(sdIdx)[0]).toBeGreaterThan(middle(sfIdx)[0]);
  });

  it("still keeps every building on land and every block apart", () => {
    const isl = L.islands[0];
    for (const b of L.buildings) expect(onLand(isl, b.x + b.w / 2, b.y + b.d / 2)).toBe(true);
    const seen = new Set(L.blocks.map((b) => `${b.x.toFixed(2)},${b.y.toFixed(2)}`));
    expect(seen.size).toBe(L.blocks.length);
  });

  it("is the same every time", () => {
    expect(layoutTown(town, at)).toEqual(L);
  });
});
