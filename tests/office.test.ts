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
    const r = await src.rent("demo-org", "pm-1", ALL);
    if (!r.ok) throw new Error(r.missing);
    const v = r.value;
    expect(v.paid).toBeLessThanOrEqual(v.due);
    expect(v.landlords.reduce((s, l) => s + l.due, 0)).toBe(v.due);
    expect(v.landlords.reduce((s, l) => s + l.paid, 0)).toBe(v.paid);
    expect(v.matching).toBe(v.homesOwing);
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
    expect(v.bills.unpaid).toBeGreaterThan(0);
    expect(await src.vendorList("other", "pm-1", ALL)).toEqual({ ok: false, missing: "This company has no demo data." });
  });
});
