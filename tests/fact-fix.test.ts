import { describe, expect, it } from "vitest";
import { DemoSource } from "@/lib/world/demo-source";
import { toWire } from "@/lib/world/requests/outbox";
import { fixProblem, wrongWords } from "@/lib/world/fact-fix";
import { conversationsFrom } from "@/lib/world/console/conversations";

// Fix a wrong answer in one tap (console ask 34).

describe("fixing what an agent says", () => {
  it("takes plain words, and refuses empty, long or secret ones", () => {
    expect(fixProblem("The pool is closed on Mondays.")).toBeNull();
    expect(fixProblem("   ")).not.toBeNull();
    expect(fixProblem(7)).not.toBeNull();
    expect(fixProblem("x".repeat(501))).not.toBeNull();
    expect(fixProblem("The gate code is 1234.")).toMatch(/codes/);
    expect(fixProblem("Pay to bank account 0000.")).not.toBeNull();
    expect(wrongWords("Joy")).toBe("Joy got this wrong");
    expect(wrongWords(null)).toBe("The agent got this wrong");
  });

  it("saves a fix from a demo talk, with the fact the agent answered from, and puts it out for the console", async () => {
    const src = new DemoSource();
    const v = await src.conversations("demo-org", "pm-4");
    if (!v.ok) throw new Error(v.missing);
    const talk = v.value.list.find((c) => c.fact !== null);
    if (!talk) throw new Error("no demo talk has a fact");
    const since = Date.now() - 1;
    const r = await src.fixFact("demo-org", { managerId: "pm-4", caller: talk.caller, right: "  The pool is   closed on Mondays. ", by: "Test Office" });
    if (!r.ok) throw new Error(r.problem);
    expect(r.value.fix).toMatchObject({ caller: talk.caller, agent: talk.agent, fact: talk.fact, right: "The pool is closed on Mondays.", by: "Test Office" });
    expect(r.value.done).toContain(talk.agent!);
    const after = await src.conversations("demo-org", "pm-4");
    expect(after.ok && after.value.fixes[0]?.id).toBe(r.value.fix.id);
    const all = await src.factFixes("demo-org");
    expect(all.ok && all.value.some((f) => f.id === r.value.fix.id)).toBe(true);
    const out = await src.outbox("demo-org", since);
    const item = out.ok ? out.value.find((a) => a.kind === "factFix") : undefined;
    expect(item && toWire(item)).toMatchObject({ kind: "fact_fix", caller: talk.caller, right: "The pool is closed on Mondays.", old_fact: { sheet: talk.fact!.sheet, line: talk.fact!.line }, fixed_by: "Test Office" });
  });

  it("refuses a secret, a caller not in the list, another company and an unknown manager", async () => {
    const src = new DemoSource();
    const v = await src.conversations("demo-org", "pm-4");
    const caller = v.ok ? v.value.list[0]!.caller : "";
    expect((await src.fixFact("demo-org", { managerId: "pm-4", caller, right: "The door code is 4321.", by: "x" })).ok).toBe(false);
    expect((await src.fixFact("demo-org", { managerId: "pm-4", caller: "+13105559999", right: "Fine words.", by: "x" })).ok).toBe(false);
    expect((await src.fixFact("other-org", { managerId: "pm-4", caller, right: "Fine words.", by: "x" })).ok).toBe(false);
    expect((await src.fixFact("demo-org", { managerId: "nobody", caller, right: "Fine words.", by: "x" })).ok).toBe(false);
    expect((await src.factFixes("other-org")).ok).toBe(false);
  });

  it("does not make up which fact a real client's agent answered from", () => {
    const now = Date.parse("2027-01-10T18:00:00Z");
    const list = conversationsFrom({ zone: "UTC", lines: [] }, [{ id: "c1", at: "2027-01-10T17:00:00Z", caller_number: "+13105550150", caller_name: "Sam Example", agent: "Joy", summary: "Asked about the pool." }], now);
    expect(list[0]?.fact).toBeNull();
  });
});
