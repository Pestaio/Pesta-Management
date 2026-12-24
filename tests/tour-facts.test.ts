import { describe, expect, it } from "vitest";
import { DemoSource } from "@/lib/world/demo-source";
import { parseEvent } from "@/lib/world/requests/intake";
import { toWire } from "@/lib/world/requests/outbox";
import { factsInWords, missingFacts, moveInDay, moveInWords, NO_FACTS } from "@/lib/world/tour-facts";

// No tour without the four facts: move in, budget, pets and which home (console ask 37).

describe("the four facts before a tour", () => {
  it("names what is missing in plain words, in the order Sarah asks", () => {
    expect(missingFacts(NO_FACTS)).toEqual(["moveIn", "budget", "pets", "home"]);
    expect(missingFacts({ moveIn: "2027-02-01", budget: 2400, pets: "No pets", home: "Unit 4" })).toEqual([]);
    expect(factsInWords(["budget"])).toBe("their budget");
    expect(factsInWords(["moveIn", "budget", "pets"])).toBe("when they move in, their budget and if they have pets");
    expect(moveInDay("2027-02-01")).toBe("2027-02-01");
    expect(moveInDay("2027-02-30")).toBeNull();
    expect(moveInDay("next week")).toBeNull();
    expect(moveInWords("2027-02-01")).toBe("Feb 1, 2027");
  });

  it("reads the facts the console sends with a showing, and refuses ones that are not facts", () => {
    const base = { event_id: "e-facts-1", request_id: "r-1", at: new Date().toISOString(), step: "showing", status: "booked", shown_by: "Ana Example", showing_at: new Date().toISOString() };
    const ok = parseEvent({ ...base, move_in: "2027-03-01", budget: 2450, pets: "A small dog" });
    expect(ok.ok && ok.event).toMatchObject({ moveIn: "2027-03-01", budget: 2450, pets: "A small dog" });
    expect(parseEvent({ ...base, move_in: "March" }).ok).toBe(false);
    expect(parseEvent({ ...base, budget: "a lot" }).ok).toBe(false);
    expect(parseEvent({ ...base, budget: -5 }).ok).toBe(false);
    // Facts are optional: the showing still counts, and World shows them as missing.
    expect(parseEvent(base).ok).toBe(true);
  });

  it("gives every demo showing its facts, and asks Sarah once for the missing ones", async () => {
    const src = new DemoSource();
    const l = await src.leasing("demo-org", "pm-2");
    if (!l.ok) throw new Error(l.missing);
    const all = [...l.value.needs, ...l.value.today, ...l.value.later];
    for (const s of all) expect(s.facts.home).not.toBeNull();
    const s = all.find((x) => !x.past && missingFacts(x.facts).length > 0 && (x.state === "booked" || x.state === "needsAgent"));
    if (!s) throw new Error("no upcoming demo showing is missing a fact");
    const since = Date.now() - 1;
    const r = await src.showingAction("demo-org", { managerId: "pm-2", key: s.key, action: "askFacts", by: "Test Office" });
    if (!r.ok) throw new Error(r.problem);
    expect(r.value.done).toContain(factsInWords(missingFacts(s.facts)));
    const again = await src.showingAction("demo-org", { managerId: "pm-2", key: s.key, action: "askFacts", by: "Test Office" });
    expect(again.ok).toBe(false);
    const after = await src.leasing("demo-org", "pm-2");
    if (!after.ok) throw new Error(after.missing);
    const now = [...after.value.needs, ...after.value.today, ...after.value.later].find((x) => x.key === s.key);
    expect(now?.factsAsked?.by).toBe("Test Office");
    const out = await src.outbox("demo-org", since);
    const item = out.ok ? out.value.find((a) => a.kind === "showing" && a.showingKey === s.key) : undefined;
    expect(item && toWire(item)).toMatchObject({ kind: "showing", change: "ask_facts" });
    expect(item && (toWire(item) as { missing: string[] }).missing.length).toBe(missingFacts(s.facts).length);
    // A showing with every fact cannot be asked about.
    const full = all.find((x) => !x.past && missingFacts(x.facts).length === 0 && x.state === "booked");
    if (full) expect((await src.showingAction("demo-org", { managerId: "pm-2", key: full.key, action: "askFacts", by: "x" })).ok).toBe(false);
  });
});
