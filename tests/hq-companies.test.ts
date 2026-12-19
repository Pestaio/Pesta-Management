import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { checkManagers, managersOf, MANAGERS_KEY } from "@/lib/world/company-managers";
import { weekOf } from "@/lib/world/console/company";
import type { LeasingMove } from "@/lib/world/leasing-moves";

const move = (value: string, at: string, prospect = MANAGERS_KEY): LeasingMove => ({ id: at, prospect, kind: "shownBy", value, at });

describe("who manages a client company", () => {
  it("keeps a name and a title, drops empty rows and repeats", () => {
    const r = checkManagers([{ name: " Alex  Rivera ", title: "Broker" }, { name: "", title: "x" }, { name: "alex rivera", title: null }, { name: "Sam", title: "" }]);
    expect(r).toEqual({ ok: true, value: [{ name: "Alex Rivera", title: "Broker" }, { name: "Sam", title: null }] });
  });

  it("refuses a phone number or an email", () => {
    expect(checkManagers([{ name: "Alex 415 555 0100" }]).ok).toBe(false);
    expect(checkManagers([{ name: "Alex", title: "alex@example.com" }]).ok).toBe(false);
  });

  it("refuses more than eight people", () => {
    expect(checkManagers(Array.from({ length: 9 }, (_, i) => ({ name: `Person ${String.fromCharCode(65 + i)}` }))).ok).toBe(false);
  });

  it("reads the newest list saved, and skips other moves and broken values", () => {
    const moves = [
      move(JSON.stringify([{ name: "Sam", title: null }]), "2026-12-01T00:00:00Z"),
      move("Pat Lane", "2026-12-03T00:00:00Z", "team-showers"),
      move(JSON.stringify([{ name: "Alex", title: "CEO" }, { name: "Sam", title: null }]), "2026-12-02T00:00:00Z"),
      move("not json", "2026-12-04T00:00:00Z"),
    ];
    expect(managersOf(moves)).toEqual([{ name: "Alex", title: "CEO" }, { name: "Sam", title: null }]);
    expect(managersOf([])).toEqual([]);
  });
});

describe("a company's week in Pesta HQ", () => {
  it("counts calls by agent, urgent calls and tours booked", () => {
    const jobs = new Map<string, string | null>([["Joy", "Front desk"], ["Sarah", "Leasing"]]);
    const w = weekOf(
      [
        { id: "1", agent: "Joy" },
        { id: "2", agent: "Joy", urgent: true },
        { id: "3", agent: "Sarah", filed_as: "tour_booked" },
        { id: "4", agent: "Sarah", booking: { at: "x" }, outcome: "resolved" },
        { id: "5", agent: "Mike", booking: { at: "x" }, outcome: "emergency_human", urgent: true },
        { id: "6" },
      ],
      jobs,
      true,
    );
    expect(w.byAgent).toEqual([
      { name: "Joy", job: "Front desk", calls: 2 },
      { name: "Sarah", job: "Leasing", calls: 2 },
      { name: "Mike", job: null, calls: 1 },
    ]);
    expect(w.urgent).toBe(2);
    expect(w.tours).toBe(2);
    expect(w.complete).toBe(true);
  });
});
