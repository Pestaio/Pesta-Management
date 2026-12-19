import { describe, expect, it } from "vitest";
import { leasingFunnel, shareOf, type FunnelPerson } from "../src/lib/world/funnel";
import { NO_OFFICE, officeViews, type LeasingMove } from "../src/lib/world/leasing-moves";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-12-19T18:00:00Z");
const person = (daysAgo: number, tour: string | null, office: FunnelPerson["office"] = NO_OFFICE): FunnelPerson => ({ firstAt: now - daysAgo * DAY, tour, office });

describe("leasing from A to Z", () => {
  const people = [
    person(1, "Tour of a studio", { stage: "Lease signed", reached: "Lease signed" }),
    person(2, null, { stage: "Lost", reached: "Applied" }),
    person(3, "Tour of a studio"),
    person(4, null),
    person(20, null, { stage: "Approved", reached: "Approved" }),
  ];

  it("counts how far each person who asked in the period got", () => {
    expect(leasingFunnel(people, "week", now, true)).toEqual({ asked: 4, tour: 3, came: 2, applied: 2, approved: 1, signed: 1, lost: 1 });
    expect(leasingFunnel(people, "month", now, true)).toEqual({ asked: 5, tour: 4, came: 3, applied: 3, approved: 2, signed: 1, lost: 1 });
  });

  it("says the office steps are not known when nobody can mark them", () => {
    expect(leasingFunnel(people, "all", now, false)).toEqual({ asked: 5, tour: 2, came: null, applied: null, approved: null, signed: null, lost: null });
    expect(shareOf(1, 4)).toBe(25);
    expect(shareOf(null, 4)).toBeNull();
    expect(shareOf(0, 0)).toBeNull();
  });

  it("keeps how far a person got when they are lost later, and puts a slip right", () => {
    const m = (value: string, at: string): LeasingMove => ({ id: at, prospect: "p-1", kind: "stage", value, at });
    const lost = officeViews([m("Applied", "2026-12-18T10:00:00Z"), m("Lost", "2026-12-18T11:00:00Z")]).get("p-1")!;
    expect([lost.stage, lost.reached]).toEqual(["Lost", "Applied"]);
    const slip = officeViews([m("Lease signed", "2026-12-18T10:00:00Z"), m("Toured", "2026-12-18T10:01:00Z")]).get("p-1")!;
    expect(slip.reached).toBe("Toured");
  });
});
