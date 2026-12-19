import { describe, expect, it } from "vitest";
import { reportFromCalls, reportFromFacts, SAVED_MINUTES, spanWords, type ReportFact } from "@/lib/world/report";
import { demoAgentResults } from "@/lib/world/demo/results";

const H = 3_600_000;

describe("the agents' report", () => {
  it("counts hours saved from each real step, times the minutes shown on the page", () => {
    const facts: ReportFact[] = [
      {
        at: 0, kind: "maintenance", status: "done", after: true, doneAt: 26 * H,
        steps: [
          { at: 60_000, who: "Mike", agent: true, what: "Answered the call." },
          { at: 120_000, who: "Mike", agent: true, what: "Opened a work order: Leaking faucet. Trade: plumbing." },
          { at: 180_000, who: "Mike", agent: true, what: "Sent it to Bay Plumbing, the plumbing vendor for Oakland, by text." },
          { at: 240_000, who: "Bay Plumbing", agent: false, what: "Accepted the job." },
          { at: 300_000, who: "Bay Plumbing", agent: false, what: "Booked the visit for Tue, 9 AM." },
          { at: 360_000, who: "Mike", agent: true, what: "Told Rae by text: the visit is Tue, 9 AM." },
          { at: 2 * H, who: "Mike", agent: true, what: "Asked Bay Plumbing for an update." },
          { at: 26 * H, who: "Bay Plumbing", agent: false, what: "Finished the job." },
        ],
      },
      { at: 0, kind: "question", status: "done", after: false, doneAt: 60_000, steps: [{ at: 30_000, who: "Joy", agent: true, what: "Answered: the pool opens at 9." }] },
      { at: 0, kind: "leasing", status: "open", after: false, doneAt: null, steps: [] },
    ];
    const r = reportFromFacts(facts, ["Joy", "Sarah", "Mike"], { booked: 2, came: 1, applied: null });
    const each = (t: keyof typeof SAVED_MINUTES) => SAVED_MINUTES[t].each;
    expect(r.lines.map((l) => [l.task, l.count])).toEqual([["answer", 2], ["workOrder", 1], ["vendor", 2], ["update", 1]]);
    expect(r.savedMinutes).toBe(2 * each("answer") + each("workOrder") + 2 * each("vendor") + each("update"));
    expect(r.lines.reduce((a, l) => a + l.minutes, 0)).toBe(r.savedMinutes);

    const mike = r.agents.find((a) => a.name === "Mike")!;
    expect(mike.pipeline.map((s) => s.n)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(mike.facts[0]).toEqual({ label: "Times Mike reached a vendor", value: "2" });
    expect(mike.facts[1]!.value).toBe("1 day 2 hours");
    expect(mike.afterHours).toBe(1);
    const sarah = r.agents.find((a) => a.name === "Sarah")!;
    // Nobody answered the lead yet: Sarah handled nothing, and what is not marked stays unknown.
    expect(sarah.handled).toBe(0);
    expect(sarah.pipeline.find((s) => s.label === "Applied")!.n).toBeNull();
    const joy = r.agents.find((a) => a.name === "Joy")!;
    expect(joy.types).toEqual([{ word: "Question", count: 1 }]);
    expect(joy.outcomes).toEqual([{ word: "Done", count: 1 }]);
  });

  it("from the console's calls, counts what the console says and leaves the rest unknown", () => {
    const r = reportFromCalls(
      [
        { agent: "Ava", answered: true, after: true, kind: "maintenance", outcome: "work_order", workOrder: true, tour: false },
        { agent: "Ava", answered: true, after: false, kind: "emergency", outcome: "transferred", workOrder: false, tour: false },
        { agent: "Leo", answered: true, after: false, kind: "leasing", outcome: "tour_booked", workOrder: false, tour: true },
        { agent: "Leo", answered: false, after: false, kind: "other", outcome: "no_contact", workOrder: false, tour: false },
      ],
      [{ name: "Ava", role: "Maintenance" }, { name: "Leo", role: "Leasing" }],
      { came: null, applied: null },
    );
    expect(r.savedMinutes).toBe(3 * SAVED_MINUTES.answer.each + SAVED_MINUTES.workOrder.each + SAVED_MINUTES.tour.each + SAVED_MINUTES.emergency.each);
    const ava = r.agents[0]!;
    expect(ava.pipeline.map((s) => s.n)).toEqual([2, 1, null, null]);
    expect(ava.outcomes.map((o) => o.word).sort()).toEqual(["Transferred", "Work order"]);
    expect(r.agents[1]!.pipeline[1]).toEqual({ label: "Tour booked", n: 1 });
    expect(r.notCounted.length).toBe(1);
    // A front desk agent's own steps: resolved on the call, or passed on. "Unresolved" is not resolved.
    const desk = reportFromCalls(
      [
        { agent: "Joy", answered: true, after: false, kind: "question", outcome: "resolved", workOrder: false, tour: false },
        { agent: "Joy", answered: true, after: false, kind: "question", outcome: "unresolved", workOrder: false, tour: false },
        { agent: "Joy", answered: true, after: false, kind: "leasing", outcome: "transferred", workOrder: false, tour: false },
      ],
      [{ name: "Joy", role: "Front Desk" }],
      { came: null, applied: null },
    );
    expect(desk.agents[0]!.pipeline).toEqual([
      { label: "Came in", n: 3 },
      { label: "Answered", n: 3 },
      { label: "Resolved on the call", n: 1 },
      { label: "Passed to someone else", n: 1 },
    ]);
  });

  it("says spans plainly", () => {
    expect(spanWords(45 * 60_000)).toBe("45 min");
    expect(spanWords(3 * H)).toBe("3 hours");
    expect(spanWords(49 * H)).toBe("2 days 1 hour");
  });

  it("gives the demo office a report whose parts add up", () => {
    const v = demoAgentResults("pm-1")!;
    const r = v.report!;
    expect(r.savedMinutes).toBeGreaterThan(0);
    expect(r.agents.map((a) => a.name)).toEqual(["Joy", "Sarah", "Mike"]);
    // Everyone has work: Joy the front desk, Sarah leasing and rent, Mike every repair.
    for (const a of r.agents) expect(a.handled, a.name).toBeGreaterThan(0);
    expect(r.agents[0]!.types.map((t) => t.word)).toContain("Question");
    expect(r.agents.reduce((a, x) => a + x.savedMinutes, 0)).toBe(r.savedMinutes);
    const mike = r.agents.find((a) => a.name === "Mike")!;
    const steps = mike.pipeline.map((s) => s.n ?? 0);
    // A to Z: never more at a later step than came in.
    for (const n of steps) expect(n).toBeLessThanOrEqual(steps[0]!);
  });
});
