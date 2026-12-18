import { describe, expect, it } from "vitest";
import { pickPart, splitTown, TOWN_LIMIT, townOf } from "@/lib/world/towns";
import type { WorldTown } from "@/lib/world/model";

const town = (sizes: number[]): WorldTown =>
  ({
    orgId: "o",
    manager: { id: "m", name: "M" },
    timeZone: null,
    districts: sizes.map((n, i) => ({ id: `d${i}`, name: `Landlord ${String(i).padStart(2, "0")}`, buildingIds: Array.from({ length: n }, (_, j) => `d${i}-b${j}`) })),
    buildings: sizes.flatMap((n, i) => Array.from({ length: n }, (_, j) => ({ id: `d${i}-b${j}` }))),
  }) as unknown as WorldTown;

describe("splitTown", () => {
  it("keeps a small portfolio in one town", () => {
    expect(splitTown(town([5, 5, 5]))).toHaveLength(1);
  });

  it("cuts a big portfolio into even towns inside the limit, never splitting a landlord", () => {
    const t = town(Array.from({ length: 20 }, () => 38));
    const parts = splitTown(t);
    expect(parts).toHaveLength(2);
    for (const p of parts) {
      expect(p.districtIds.length).toBeLessThanOrEqual(TOWN_LIMIT.landlords);
      expect(p.buildings).toBeLessThanOrEqual(400);
    }
    expect(parts.flatMap((p) => p.districtIds).sort()).toEqual(t.districts.map((d) => d.id).sort());
    expect(Math.abs(parts[0].buildings - parts[1].buildings)).toBeLessThanOrEqual(38);
  });

  it("gives a landlord bigger than the limit a town of their own", () => {
    const parts = splitTown(town([10, 900, 10]));
    expect(parts.map((p) => p.districtIds)).toEqual([["d0"], ["d1"], ["d2"]]);
  });

  it("opens the town holding the landlord or building in the address", () => {
    const t = town(Array.from({ length: 20 }, () => 38));
    const parts = splitTown(t);
    expect(pickPart(parts, t, { landlord: "d19" }).no).toBe(2);
    expect(pickPart(parts, t, { b: "d0-b3" }).no).toBe(1);
    expect(pickPart(parts, t, { t: "2" }).no).toBe(2);
    expect(pickPart(parts, t, { t: "9" }).no).toBe(1);
    const two = townOf(t, parts[1]);
    expect(two.districts.every((d) => parts[1].districtIds.includes(d.id))).toBe(true);
    expect(two.buildings.length).toBe(parts[1].buildings);
  });
});
