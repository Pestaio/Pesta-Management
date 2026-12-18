import { describe, expect, it } from "vitest";
import { DemoSource } from "@/lib/world/demo-source";
import { parseEvent } from "@/lib/world/requests/intake";

const src = new DemoSource();
const by = "Test Office";

describe("leasing with Sarah", () => {
  it("shows the same showings nobody can do as Needs you now, with choices that have a calendar", async () => {
    const l = await src.leasing("demo-org", "pm-1");
    const n = await src.needs("demo-org", "pm-1");
    if (!l.ok || !n.ok) throw new Error("not loaded");
    const needs = n.value.filter((x) => x.kind === "showing");
    expect(l.value.needs.length).toBe(needs.length);
    expect(l.value.needs.length).toBeGreaterThan(0);
    for (const s of l.value.needs) {
      expect(s.state).toBe("needsAgent");
      expect(s.past).toBe(false);
      expect(s.choices?.length).toBeGreaterThan(0);
    }
    for (const s of [...l.value.today, ...l.value.later]) expect(s.state).not.toBe("needsAgent");
    expect(l.value.agents.some((a) => a.calendar.state !== "connected")).toBe(true);
    const words = JSON.stringify(l.value);
    expect(words).not.toMatch(/ - |\bbots?\b|undefined/i);
  });

  it("gives a showing to someone, and it leaves the list", async () => {
    const before = await src.leasing("demo-org", "pm-1");
    if (!before.ok) throw new Error(before.missing);
    const s = before.value.needs[0];
    const bad = await src.showingAction("demo-org", { managerId: "pm-1", key: s.key, action: "give", to: "Nobody Real", by });
    expect(bad.ok).toBe(false);
    const r = await src.showingAction("demo-org", { managerId: "pm-1", key: s.key, action: "give", to: s.choices![0].name, by });
    if (!r.ok) throw new Error(r.problem);
    expect(r.value.done).toContain(s.choices![0].name);
    const after = await src.leasing("demo-org", "pm-1");
    if (!after.ok) throw new Error(after.missing);
    expect(after.value.needs.some((x) => x.key === s.key)).toBe(false);
    // A showing still ahead cannot be marked as came.
    const early = await src.showingAction("demo-org", { managerId: "pm-1", key: s.key, action: "came", by });
    expect(early.ok).toBe(false);
  });

  it("saves the rules Sarah tells callers, and refuses ones that are not on the list", async () => {
    const bad = await src.setLeasingRules("demo-org", { managerId: "pm-2", rules: { income: 7 as never, deposit: 1, pets: "yes" }, by });
    expect(bad.ok).toBe(false);
    const r = await src.setLeasingRules("demo-org", { managerId: "pm-2", rules: { income: 2.5, deposit: 2, pets: "cats" }, by });
    expect(r.ok).toBe(true);
    const l = await src.leasing("demo-org", "pm-2");
    if (!l.ok) throw new Error(l.missing);
    expect(l.value.rules).toMatchObject({ income: 2.5, deposit: 2, pets: "cats" });
    expect(l.value.rules.changed).toContain(by);
  });

  it("reads a showing the console booked, and needs a time and who shows it", () => {
    const base = { event_id: "e-show-1", request_id: "r-1", at: new Date().toISOString(), step: "showing" };
    expect(parseEvent({ ...base, status: "booked", shown_by: "Ana Diaz" }).ok).toBe(false);
    expect(parseEvent({ ...base, status: "booked", showing_at: new Date().toISOString() }).ok).toBe(false);
    const ok = parseEvent({ ...base, status: "wanted", showing_at: new Date().toISOString() });
    expect(ok.ok ? "" : ok.problem).toBe("");
  });
});
