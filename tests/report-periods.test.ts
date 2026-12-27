import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Made-up console answers: list_calls pages of 100, newest first, as the console gives them.
const pages: Record<string, unknown>[][] = [];
const asked: Record<string, unknown>[] = [];
vi.mock("@/lib/world/console/mcp", () => ({
  callConsoleTool: async (_link: unknown, _tool: string, args: Record<string, unknown>) => {
    asked.push(args);
    return { ok: true, value: { calls: pages.shift() ?? [] } };
  },
  listOf: (r: { value: { calls: unknown[] } }) => r.value.calls,
  consoleLink: () => null,
}));

import { callHistory, forgetHistory } from "@/lib/world/console/history";
import { resultsFrom } from "@/lib/world/console/results";
import { clientLeasingRows } from "@/lib/world/report-read";
import { allReportsFileName, periodAbout, periodOf, reportFileName, toursReport } from "@/lib/world/reports";
import type { ClientLeasingView } from "@/lib/world/model";

const LINK = { url: "https://console.example", key: "pk_test_00000000", org: null };
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 27, 20);
const at = (hoursAgo: number) => new Date(NOW - hoursAgo * 3_600_000).toISOString();
const call = (h: number) => ({ id: `c${h}`, at: at(h), agent: "Sarah", caller_number: "+15555550100", summary: "x".repeat(900), secret_note: "not kept" });

describe("A client's call history for the reports", () => {
  beforeEach(() => {
    forgetHistory();
    pages.length = 0;
    asked.length = 0;
  });

  it("reads back only as far as the period asks, keeps only what the reports read, and says when it is all read", async () => {
    // 100 calls a page, one every 6 hours: a page is 25 days.
    for (let p = 0; p < 3; p++) pages.push(Array.from({ length: p < 2 ? 100 : 40 }, (_, i) => call((p * 100 + i) * 6)));
    const month = await callHistory(LINK, "maple-homes", NOW - 30 * DAY, NOW);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(asked).toHaveLength(2);
    expect(month.value.covered).toBe(true);
    expect(month.value.calls.every((c) => Date.parse(String(c.at)) >= NOW - 30 * DAY)).toBe(true);
    expect(month.value.calls[0]).not.toHaveProperty("secret_note");
    expect(String(month.value.calls[0].summary)).toHaveLength(600);

    // From the beginning: the rest is read back from where the last read stopped.
    const all = await callHistory(LINK, "maple-homes", null, NOW + 1_000);
    expect(asked).toHaveLength(3);
    expect(asked[2]).toMatchObject({ until: at(199 * 6) });
    expect(all.ok && all.value).toMatchObject({ covered: true, oldest: at(239 * 6) });
    expect(all.ok && all.value.calls).toHaveLength(240);
  });

  it("says the period is not covered yet while older calls are still to be read", async () => {
    for (let p = 0; p < 30; p++) pages.push(Array.from({ length: 100 }, (_, i) => call((p * 100 + i) * 6)));
    const all = await callHistory(LINK, "maple-homes", null, NOW);
    expect(all.ok && all.value.covered).toBe(false);
    expect(asked).toHaveLength(25);
  });
});

describe("Hours saved over a period", () => {
  const base = { hours: null, zone: "America/Los_Angeles", agents: [{ name: "Sarah", role: "Leasing" }], toSchedule: null, moves: null, talkMinutes: null, now: NOW };
  const calls = [call(1), call(24 * 10), call(24 * 40)];

  it("counts 7 days, 30 days, or from the first call", () => {
    expect(resultsFrom({ ...base, calls }).requests).toBe(1);
    expect(resultsFrom({ ...base, calls, days: 30 }).requests).toBe(2);
    const all = resultsFrom({ ...base, calls, days: null });
    expect(all.requests).toBe(3);
    expect(all.span).toMatch(/^Nov 1[67] to Dec 27$/);
  });
});

describe("Tours over a period", () => {
  const tour = (daysAgo: number) => ({ at: NOW - daysAgo * DAY, came: "Dec 1", who: "Rae Tan", what: "Tour", when: "Sat at 11", address: "8 Oak Ct", phone: null, agent: "Sarah", afterHours: false, callId: `t${daysAgo}` });
  const view = { zone: "America/Los_Angeles", now: NOW, bookings: [tour(2), tour(20), tour(90)], bookingsSince: "Sep 10, 2026", bookingsComplete: false, bookingsReadFrom: NOW - 45 * DAY, prospects: [], span: null } as unknown as ClientLeasingView;

  it("keeps only the tours booked in the period, and says so", () => {
    const week = clientLeasingRows(view, "week");
    expect([week.tours.length, week.toursSince, week.toursSoFar]).toEqual([1, "in the last 7 days", false]);
    const month = clientLeasingRows(view, "month");
    // Read back 45 days: the month is whole, the beginning is not yet.
    expect([month.tours.length, month.toursSoFar]).toEqual([2, false]);
    expect(toursReport(month).small).toBe("tours booked in the last 30 days");
    const all = clientLeasingRows(view, "all");
    expect([all.tours.length, all.toursSince, all.toursSoFar]).toEqual([3, "since Sep 10, 2026", true]);
  });
});

describe("Period words and files", () => {
  it("reads the period from the link, and names the files with it", () => {
    expect([periodOf("month"), periodOf("all"), periodOf("year"), periodOf(null)]).toEqual(["month", "all", "week", "week"]);
    expect(reportFileName("talks", "2026-12-27", "month")).toBe("Conversations 1 month 2026-12-27.xlsx");
    expect(reportFileName("owing", "2026-12-27", "all")).toBe("Who owes 2026-12-27.xlsx");
    expect(allReportsFileName("all", "2026-12-27")).toBe("All reports from the beginning 2026-12-27.xlsx");
    expect(periodAbout("week")).toBe("Over the last 7 days.");
  });
});
