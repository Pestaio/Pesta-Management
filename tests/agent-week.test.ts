import { describe, expect, it } from "vitest";
import { openAt, parseConsoleHours } from "@/lib/world/console/hours";
import { weekFromCalls } from "@/lib/world/console/world";

describe("Console office hours", () => {
  it("reads a day range, a day list and the console's default zone", () => {
    expect(parseConsoleHours("Mon-Fri 09:00-17:00 America/Chicago")).toEqual({ days: [1, 2, 3, 4, 5], open: 540, close: 1020, zone: "America/Chicago" });
    expect(parseConsoleHours("Mon,Wed,Fri 08:30-12:00")).toEqual({ days: [1, 3, 5], open: 510, close: 720, zone: "America/Los_Angeles" });
    expect(parseConsoleHours("Sat-Mon 10:00-14:00 America/New_York")?.days).toEqual([6, 0, 1]);
  });

  it("gives nothing for a line it cannot read", () => {
    for (const bad of [null, "", "always", "Mon-Fri 17:00-09:00", "Mon-Fri 09:00-17:00 Not/A_Zone", "Funday 09:00-17:00"]) {
      expect(parseConsoleHours(bad)).toBeNull();
    }
  });

  it("knows when the office was open, in the office's own time", () => {
    const h = parseConsoleHours("Mon-Fri 09:00-17:00 America/Chicago")!;
    expect(openAt(h, Date.parse("2026-12-18T15:00:00Z"))).toBe(true); // Friday 9:00 in Chicago
    expect(openAt(h, Date.parse("2026-12-18T14:59:00Z"))).toBe(false); // Friday 8:59
    expect(openAt(h, Date.parse("2026-12-18T23:00:00Z"))).toBe(false); // Friday 17:00, closed
    expect(openAt(h, Date.parse("2026-12-19T18:00:00Z"))).toBe(false); // Saturday noon
  });
});

describe("The week from a client's console calls", () => {
  // Made-up calls only. Now is Friday 17:00 in Chicago.
  const now = Date.parse("2026-12-18T23:00:00Z");
  const calls = [
    { id: "e1", at: "2026-12-18T09:00:00Z", agent: "Joy", urgent: true, summary: "Pipe burst under the sink" },
    { id: "e1", at: "2026-12-18T09:00:00Z", agent: "Joy", urgent: true, summary: "Pipe burst under the sink" },
    { id: "e2", at: "2026-12-17T16:00:00Z", agent: "Sarah", filed_as: "tour_booked" },
    { id: "e3", at: "2026-12-13T18:00:00Z", summary: "Asked about parking" },
    { id: "e5", at: "2026-12-17T03:00:00Z", agent: "Joy", outcome: "spam" },
    { id: "e6", at: "2026-12-10T12:00:00Z", agent: "Joy" },
    { id: "e7", at: "2026-12-16T15:30:00Z", agent: "Joy", filed_as: "work_order" },
  ];

  it("counts each real request once, and which came in after hours", () => {
    const w = weekFromCalls(calls, "Mon-Fri 09:00-17:00 America/Chicago", now);
    expect(w).toMatchObject({ requests: 4, answered: 3, waiting: 1, afterHours: 2, afterHoursAnswered: 1, workOrders: 1, toursBooked: 1, emergencies: 1, partial: false });
    expect(w.hours).toBe("Mon-Fri 09:00-17:00, Chicago time");
    expect(w.span).toBe("Dec 11 to Dec 18");
    expect(w.agents).toEqual([{ name: "Joy", requests: 2, afterHours: 1 }, { name: "Sarah", requests: 1, afterHours: 0 }]);
  });

  it("does not guess after hours when the office hours are missing", () => {
    const w = weekFromCalls(calls, undefined, now, true);
    expect(w).toMatchObject({ requests: 4, hours: null, afterHours: null, afterHoursAnswered: null, partial: true });
    expect(w.agents.every((a) => a.afterHours === null)).toBe(true);
  });
});
