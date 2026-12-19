import { describe, expect, it } from "vitest";
import { inPeriod, periodStart } from "../src/lib/world/periods";

const DAY = 24 * 60 * 60 * 1000;

describe("the Leasing time filter", () => {
  const now = Date.parse("2026-12-19T18:00:00Z");
  const list = [{ at: now - DAY }, { at: now - 8 * DAY }, { at: now - 40 * DAY }];

  it("keeps the last 7 days, the last month, or everything", () => {
    expect(inPeriod(list, "week", now)).toEqual([list[0]]);
    expect(inPeriod(list, "month", now)).toEqual([list[0], list[1]]);
    expect(inPeriod(list, "all", now)).toBe(list);
  });

  it("goes back one month to the same day, or the shorter month's last day", () => {
    expect(new Date(periodStart("month", now)!).toISOString()).toBe("2026-11-19T18:00:00.000Z");
    expect(new Date(periodStart("month", Date.parse("2026-03-31T12:00:00Z"))!).toISOString()).toBe("2026-02-28T12:00:00.000Z");
    expect(periodStart("all", now)).toBeNull();
  });
});
