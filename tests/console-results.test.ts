import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { resultsFrom } from "@/lib/world/console/results";

// Made-up calls shaped as the console's list_calls answers. Thursday Dec 17 2026, 15:00 in Los Angeles.
const NOW = Date.parse("2026-12-17T23:00:00Z");
const HOURS = "Mon-Fri 09:00-17:00 America/Los_Angeles";
const call = (id: string, at: string, more: Record<string, unknown> = {}) => ({ id, at, agent: "Sarah", channel: "voice", ...more });

const CALLS = [
  // In office hours (Thursday 10:00 local), a prospect who booked a tour.
  call("c1", "2026-12-17T18:00:00Z", { caller_type: "prospect", booking: { what: "Tour of a one bedroom", when_text: "Saturday at 11" }, outcome: "tour_booked" }),
  // Wednesday 22:00 local: after hours, a repair filed as a work order.
  call("c2", "2026-12-17T06:00:00Z", { agent: "Mike", call_type: "maintenance", filed_as: "work_order" }),
  // Sunday: a lockout is an emergency, after hours.
  call("c3", "2026-12-13T20:00:00Z", { agent: "Mike", summary: "I am locked out of my apartment." }),
  // Nobody on the line: not answered.
  call("c4", "2026-12-16T19:00:00Z", { agent: "Joy", outcome: "no_contact" }),
  // A text, the same call twice, and one too old for the week.
  call("c5", "2026-12-15T17:00:00Z", { agent: "Joy", channel: "sms" }),
  call("c5", "2026-12-15T17:00:00Z", { agent: "Joy", channel: "sms" }),
  call("c6", "2026-12-01T17:00:00Z"),
];

const AGENTS = [
  { name: "Joy", role: "Front desk" },
  { name: "Sarah", role: "Leasing" },
  { name: "Mike", role: "Maintenance" },
];

describe("Performance in a client's World", () => {
  it("counts the week from the console's own calls, and leaves what it does not log missing", () => {
    const r = resultsFrom({ calls: CALLS, hours: HOURS, zone: null, agents: AGENTS, toSchedule: 2, moves: null, talkMinutes: 41, now: NOW });
    expect(r.live).toBe(true);
    expect(r.requests).toBe(5);
    expect(r.afterHours).toBe(2);
    expect(r.afterHoursAnswered).toBe(2);
    expect(r.answered).toBe(4);
    expect(r.workOrders).toBe(1);
    expect(r.emergencies).toEqual({ count: 1, medianHelpMin: null });
    expect(r.tours).toEqual({ booked: 1, came: null, applied: null, couldNotBook: 2 });
    expect(r.leasingAsked).toBe(1);
    expect(r.medianReplySec).toBeNull();
    expect(r.talkMinutes).toBe(41);
    expect(r.hours.words).toBe("Mon to Fri, 9 AM to 5 PM, Los Angeles time");
    expect(r.agents.map((a) => [a.name, a.requests, a.afterHours])).toEqual([
      ["Joy", 2, 0],
      ["Mike", 2, 2],
      ["Sarah", 1, 0],
    ]);
    expect(r.channels).toEqual([
      { channel: "call", count: 4 },
      { channel: "sms", count: 1 },
    ]);
    expect(r.byDay).toHaveLength(7);
    expect(r.byDay.reduce((n, d) => n + d.office + d.after, 0)).toBe(5);
    expect(r.byDay.at(-1)).toMatchObject({ label: "Thu", date: "Dec 17", office: 1, after: 0 });
  });

  it("counts tours held and applications only from what the office marked this week", () => {
    const m = (prospect: string, value: string, at: string) => ({ id: `${prospect}-${value}`, prospect, kind: "stage" as const, value, at });
    const moves = [m("p-c1", "Toured", "2026-12-16T20:00:00Z"), m("p-c1", "Applied", "2026-12-17T20:00:00Z"), m("p-x", "Toured", "2026-11-20T20:00:00Z")];
    const r = resultsFrom({ calls: CALLS, hours: HOURS, zone: null, agents: AGENTS, toSchedule: 0, moves, talkMinutes: null, now: NOW });
    expect(r.tours).toEqual({ booked: 1, came: 1, applied: 1, couldNotBook: 0 });
  });

  it("without office hours counts the console's usual weekdays 9 to 6, as its own report does", () => {
    const r = resultsFrom({ calls: CALLS, hours: null, zone: null, agents: [], toSchedule: 0, moves: [], talkMinutes: null, now: NOW });
    // When the waiting visits could not be read, the count is missing, never zero.
    expect(resultsFrom({ calls: CALLS, hours: null, zone: null, agents: [], toSchedule: null, moves: [], talkMinutes: null, now: NOW }).tours.couldNotBook).toBeNull();
    expect(r.afterHours).toBe(2);
    expect(r.hours.words).toMatch(/^weekdays 9 AM to 6 PM/);
    expect(r.agents.map((a) => a.name)).toEqual(["Joy", "Mike", "Sarah"]);
  });
});
