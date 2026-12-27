import { describe, expect, it } from "vitest";
import { peopleReport, reportSheet, talksReport, toursReport, type LeasingRows } from "@/lib/world/reports";

// The reports a client's voice console fills (reports.ts). Made-up people only.

const rows: LeasingRows = {
  tours: [
    { asked: "Wed, Dec 16, 2:51 PM", who: "Rae Tan", what: "Tour of a studio", when: "Saturday, 11am", place: "8 Oak Ct", phone: "+1 555 555 0177", by: "Sarah", afterHours: true },
    { asked: "Thu, Dec 17, 10:02 AM", who: "Omar K", what: null, when: null, place: null, phone: null, by: "Sarah", afterHours: false },
  ],
  people: [
    { last: "Dec 18", name: "Rae Tan", phone: "+1 555 555 0177", asked: "A studio near the park.", place: "8 Oak Ct", stage: "Tour booked", calls: 2 },
    { last: "Dec 17", name: "Dee West", phone: null, asked: "Pets?", place: null, stage: "Contacted", calls: 1 },
  ],
  toursSince: "since Sep 10",
  peopleSpan: "Sep 10 to Dec 26",
  toursSoFar: false,
};

describe("console reports", () => {
  it("count tours and say how many came in after hours, leaving what is missing blank", () => {
    const t = toursReport(rows);
    expect([t.big, t.small]).toEqual(["2", "tours booked since Sep 10, 1 outside office hours"]);
    expect(t.rows[1]).toEqual(["Thu, Dec 17, 10:02 AM", "Omar K", null, null, null, null, "Sarah", "No"]);
    expect(toursReport({ ...rows, toursSoFar: true }).small).toMatch(/Older ones are still being read$/);
  });

  it("list people looking and how far they got", () => {
    const p = peopleReport(rows);
    expect([p.big, p.small]).toEqual(["2", "people looking, Sep 10 to Dec 26. 1 booked a tour"]);
    expect(p.columns.map((c) => c.label)).toContain("How far they got");
  });

  it("list every conversation, newest first, and who has each one", () => {
    const base = { phone: "+1 555 555 0100", callBack: "tel:+15555550100", asked: "Rent question.", callId: null, fact: null };
    const t = talksReport({
      list: [
        { ...base, caller: "+15555550100", name: "Ana R", agent: "Joy", when: "Dec 18", at: 1, times: 1, heldBy: null },
        { ...base, caller: "+15555550101", name: "Lena P", agent: "Mike", when: "Dec 19", at: 2, times: 3, heldBy: { name: "Sam", since: "2026-12-19T10:00:00Z" } },
      ],
      reach: "the latest calls in your voice console",
      canSave: true,
      fixes: [],
    });
    expect(t.rows.map((r) => [r[1], r[6]])).toEqual([["Lena P", "Sam"], ["Ana R", "Joy"]]);
    expect(t.small).toBe("people talked with your agents, in the latest calls in your voice console. 1 person with your team now");
    expect(reportSheet(t, "Maple Homes.")[0]).toEqual(["Every conversation"]);
  });

});
