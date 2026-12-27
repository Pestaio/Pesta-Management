import { describe, expect, it } from "vitest";
import { DemoSource } from "@/lib/world/demo-source";
import { demoAgentResults } from "@/lib/world/demo/results";
import { replyWords } from "@/components/world/results/ResultsScreen";

const src = new DemoSource();

describe("agent results", () => {
  it("counts add up: days, after hours, answers and agents", async () => {
    const r = await src.agentResults("demo-org", "pm-1");
    if (!r.ok) throw new Error(r.missing);
    const v = r.value;
    expect(v.requests).toBeGreaterThan(0);
    expect(v.byDay).toHaveLength(7);
    expect(v.byDay.reduce((s, d) => s + d.office + d.after, 0)).toBe(v.requests);
    expect(v.byDay.reduce((s, d) => s + d.after, 0)).toBe(v.afterHours);
    expect(v.afterHoursAnswered).toBeLessThanOrEqual(v.afterHours);
    expect(v.answered + v.waiting).toBe(v.requests);
    expect(v.channels.reduce((s, c) => s + c.count, 0)).toBeLessThanOrEqual(v.requests);
    for (const a of v.agents) expect(a.afterHours).toBeLessThanOrEqual(a.requests);
    expect(v.tours.came).toBeLessThanOrEqual(v.tours.booked + (v.tours.couldNotBook ?? 0) + v.requests);
    expect(JSON.stringify(v)).not.toMatch(/\bbots?\b|undefined|\bNaN\b/i);
  });

  it("an office open every hour has nothing after hours", () => {
    const r = demoAgentResults("pm-1", Date.now(), { days: [0, 1, 2, 3, 4, 5, 6], open: 0, close: 24, words: "Always" });
    expect(r?.afterHours).toBe(0);
  });

  it("an unknown manager or company says so", async () => {
    expect((await src.agentResults("demo-org", "nobody")).ok).toBe(false);
    expect((await src.agentResults("other", "pm-1")).ok).toBe(false);
  });

  it("reply times in plain words", () => {
    expect(replyWords(3)).toBe("3 sec");
    expect(replyWords(120)).toBe("2 min");
    expect(replyWords(3900)).toBe("1 hour 5 min");
  });
});
