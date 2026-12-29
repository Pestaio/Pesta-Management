import { rentView } from "./support/rent-view";
import { describe, expect, it } from "vitest";
import { DemoSource } from "@/lib/world/demo-source";

const src = new DemoSource();
const ALL = { find: null, show: "all", page: 1 };

describe("the office's lists", () => {
  it("lists every resident, a page at a time, with chips that add up", async () => {
    const r = await src.residentList("demo-org", "pm-1", ALL);
    if (!r.ok) throw new Error(r.missing);
    const v = r.value;
    expect(v.counts.all).toBeGreaterThan(1000);
    expect(v.matching).toBe(v.counts.all);
    expect(v.rows.length).toBe(25);
    expect(v.pages).toBe(Math.ceil(v.matching / 25));
    const owing = await src.residentList("demo-org", "pm-1", { ...ALL, show: "owing" });
    if (!owing.ok) throw new Error(owing.missing);
    expect(owing.value.matching).toBe(v.counts.owing);
    const bal = owing.value.rows.map((x) => x.balance ?? 0);
    expect(bal.every((b) => b > 0)).toBe(true);
    expect([...bal].sort((a, b) => b - a)).toEqual(bal);
    const first = v.rows[0];
    const found = await src.residentList("demo-org", "pm-1", { ...ALL, find: first.name });
    if (!found.ok) throw new Error(found.missing);
    expect(found.value.rows.some((x) => x.id === first.id)).toBe(true);
    expect(JSON.stringify(v)).not.toMatch(/ - |\bbots?\b|undefined|NaN/i);
  });

  it("an unknown chip or page falls back to the first, never an error", async () => {
    const r = await src.residentList("demo-org", "pm-1", { find: null, show: "nope", page: 99999 });
    if (!r.ok) throw new Error(r.missing);
    expect(r.value.page).toBe(r.value.pages);
    const none = await src.residentList("demo-org", "pm-1", { find: "zzzz nobody", show: "all", page: 1 });
    if (!none.ok) throw new Error(none.missing);
    expect(none.value.matching).toBe(0);
    expect(none.value.pages).toBe(1);
  });

  it("rent agrees with itself: landlords add up to the town, and the owing list matches the count", async () => {
    const r = await rentView(src.rent("demo-org", "pm-1", ALL));
    if (!r.ok) throw new Error(r.missing);
    const v = r.value;
    expect(v.paid).toBeLessThanOrEqual(v.due);
    expect(v.landlords.reduce((s, l) => s + l.due, 0)).toBe(v.due);
    expect(v.landlords.reduce((s, l) => s + l.paid, 0)).toBe(v.paid);
    expect(v.matching).toBe(v.homesOwing);
    expect(v.focus).toBeNull();
  });

  it("rent: a landlord picked shows only their residents who owe, and Remind waits in the outbox once", async () => {
    const all = await rentView(src.rent("demo-org", "pm-2", ALL));
    if (!all.ok) throw new Error(all.missing);
    const l = all.value.landlords.find((x) => x.homesOwing > 1)!;
    const r = await rentView(src.rent("demo-org", "pm-2", { ...ALL, show: l.id }));
    if (!r.ok) throw new Error(r.missing);
    expect(r.value.focus?.id).toBe(l.id);
    expect(r.value.matching).toBe(l.homesOwing);
    expect(r.value.rows.every((x) => x.landlord === l.name && (x.balance ?? 0) > 0)).toBe(true);
    expect(r.value.agent).toEqual({ name: null });

    const since = Date.now() - 1;
    const one = r.value.rows[0]!;
    const a = await src.remindRent("demo-org", { managerId: "pm-2", who: { kind: "resident", id: one.id }, by: "Test" });
    if (!a.ok) throw new Error(a.problem);
    expect(a.value.asked).toBe(1);
    expect(a.value.done).toMatch(/waits for the rent collection agent/);
    const again = await rentView(src.rent("demo-org", "pm-2", { ...ALL, show: l.id }));
    if (!again.ok) throw new Error(again.missing);
    // With no rent collection agent, the reminder honestly waits: asked, by whom, never "sent".
    expect(again.value.reminded[one.id]).toMatchObject({ stage: "waiting", by: "Test", sent: null });
    expect(again.value.reminded[one.id]!.asked).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} [AP]M$/);
    const counts = again.value.remindCounts;
    expect(counts.waiting).toBeGreaterThanOrEqual(1);
    // The chips: who is waiting, and who has not been reminded yet.
    const waiting = await rentView(src.rent("demo-org", "pm-2", { ...ALL, show: "waiting" }));
    if (!waiting.ok) throw new Error(waiting.missing);
    expect(waiting.value.rows.map((x) => x.id)).toContain(one.id);
    expect(waiting.value.matching).toBe(counts.waiting);
    const notYet = await rentView(src.rent("demo-org", "pm-2", { ...ALL, show: "notYet" }));
    if (!notYet.ok) throw new Error(notYet.missing);
    expect(notYet.value.rows.map((x) => x.id)).not.toContain(one.id);
    expect(notYet.value.matching).toBe(counts.notYet);

    // Everyone under the landlord: the one just asked is left out.
    const b = await src.remindRent("demo-org", { managerId: "pm-2", who: { kind: "landlord", id: l.id }, by: "Test" });
    if (!b.ok) throw new Error(b.problem);
    expect(b.value.asked).toBe(l.homesOwing - 1);
    const out = await src.outbox("demo-org", since);
    if (!out.ok) throw new Error(out.missing);
    const asks = out.value.filter((x) => x.kind === "rentReminder");
    expect(asks.length).toBe(l.homesOwing);
    expect(new Set(asks.map((x) => (x.kind === "rentReminder" ? x.resident.id : ""))).size).toBe(l.homesOwing);

    // Someone who does not owe, or another town's landlord, is never asked.
    const no = await src.remindRent("demo-org", { managerId: "pm-1", who: { kind: "landlord", id: l.id }, by: "Test" });
    expect(no.ok).toBe(false);
  });

  it("repairs: emergencies first, done ones only under Done", async () => {
    const r = await src.repairList("demo-org", "pm-1", ALL);
    if (!r.ok) throw new Error(r.missing);
    const v = r.value;
    const open = v.counts.emergency + v.counts.nobody + v.counts.landlord + v.counts.on + v.counts.parts;
    expect(v.counts.all).toBe(open);
    expect(v.rows.every((x) => x.group !== "done")).toBe(true);
    if (v.counts.emergency) expect(v.rows[0].group).toBe("emergency");
    const done = await src.repairList("demo-org", "pm-1", { ...ALL, show: "done" });
    if (!done.ok) throw new Error(done.missing);
    expect(done.value.matching).toBe(v.counts.done);
  });

  it("vendors cover the town's cities, with their unpaid bills", async () => {
    const r = await src.vendorList("demo-org", "pm-1", ALL);
    if (!r.ok) throw new Error(r.missing);
    const v = r.value;
    expect(v.matching).toBeGreaterThan(0);
    expect(v.trades[0]).toBe("all");
    expect(v.bills?.unpaid).toBeGreaterThan(0);
    expect(await src.vendorList("other", "pm-1", ALL)).toEqual({ ok: false, missing: "This company has no demo data." });
  });
});
