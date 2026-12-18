import { describe, expect, it } from "vitest";
import { askAsResident, loadNeedsAsHq, stepAsVendor, switchPortal } from "@/lib/world/actions";
import { DemoSource } from "@/lib/world/demo-source";
import { NEED_ORDER, type HqCompany } from "@/lib/world/model";
import { hqViewer, portalClosed } from "@/lib/world/viewer";

const src = new DemoSource();
const company = async (): Promise<HqCompany> => {
  const r = await src.hqCompany("demo-org");
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};

describe("Pesta HQ", () => {
  it("lists every company, and counts each town from the same data the PM sees", async () => {
    const list = await src.companies();
    expect(list).toEqual({ ok: true, value: [{ orgId: "demo-org", name: "Pesta Property Management" }] });
    const c = await company();
    expect(c.towns.length).toBe(5);
    expect(c.towns.reduce((a, t) => a + t.homes.total, 0)).toBe(25_000);
    expect(c.towns.reduce((a, t) => a + t.buildings, 0)).toBe(3_811);
    expect(c.towns.reduce((a, t) => a + t.landlords, 0)).toBe(100);
    for (const t of c.towns) {
      // Needs you now, counted by group, matches the PM's own list exactly.
      const needs = await src.needs("demo-org", t.managerId);
      if (!needs.ok) throw new Error(needs.missing);
      for (const k of NEED_ORDER.filter((x) => x !== "noBuilding")) expect(t.needs[k], `${t.managerId} ${k}`).toBe(needs.value.filter((n) => n.kind === k).length);
      expect(t.rent.paid).toBeLessThanOrEqual(t.rent.due);
      expect(t.week.requests).toBeGreaterThan(0);
      for (const a of [t.week.joy, t.week.sarah, t.week.mike]) expect(a).toBeLessThanOrEqual(t.week.requests);
    }
    expect(JSON.stringify(c)).not.toMatch(/plan price|per door|subscription/i);
    expect((await src.hqCompany("other-org")).ok).toBe(false);
  });

  it("is open to look at on demo data, labelled demo, and reads another town only", async () => {
    expect(await hqViewer()).toEqual({ name: "Demo user", demo: true });
    const a = await loadNeedsAsHq("demo-org", "pm-2");
    const b = await src.needs("demo-org", "pm-2");
    expect(a.ok && b.ok && a.value.length === b.value.length).toBe(true);
    expect((await loadNeedsAsHq("other-org", "pm-2")).ok).toBe(false);
  });

  it("turns a portal off for a company at once, and back on", async () => {
    expect((await company()).portals).toEqual({ landlord: true, vendor: true, resident: true });
    const off = await switchPortal("demo-org", "resident", false);
    expect(off.ok && off.value.done).toContain("The resident portal is off for Pesta Property Management");
    expect((await switchPortal("demo-org", "resident", false)).ok).toBe(false);
    expect(await portalClosed("demo-org", "resident", "pm-1-p2-h0")).toContain("turned off");
    expect(await portalClosed("demo-org", "vendor", "v-plumbing-irvine")).toBeNull();

    // Nothing a resident taps goes through while it is off; vendors are not touched.
    const asked = await askAsResident("pm-1-p2-h0", "fix", "The heater makes a loud noise");
    expect(asked).toEqual({ ok: false, problem: "The resident portal is turned off for now. You can still call or text the office as before." });
    const vendor = await stepAsVendor("v-plumbing-irvine", "nope-w1", "took");
    expect(vendor.ok).toBe(false);
    expect(!vendor.ok && vendor.problem).not.toContain("turned off");

    const on = await switchPortal("demo-org", "resident", true);
    expect(on.ok).toBe(true);
    expect(await portalClosed("demo-org", "resident", "pm-1-p2-h0")).toBeNull();
    expect((await askAsResident("pm-1-p2-h0", "fix", "The heater makes a loud noise")).ok).toBe(true);

    const c = await company();
    expect(c.log.map((e) => e.what)).toEqual(["Turned the resident portal on.", "Turned the resident portal off."]);
    expect(c.log[0].who).toBe("Demo user");
    expect((await switchPortal("demo-org", "nope" as "vendor", false)).ok).toBe(false);
  });

  it("counts a resident's emergency the moment it is sent", async () => {
    const before = await company();
    const town = before.towns.find((t) => t.managerId === "pm-3")!;
    const r = await src.residents("demo-org");
    if (!r.ok) throw new Error(r.missing);
    const who = r.value.find((x) => x.managerId === "pm-3")!;
    expect((await src.residentAsk("demo-org", { residentId: who.id, about: "emergency", text: "Smoke from the oven vent" })).ok).toBe(true);
    const after = (await company()).towns.find((t) => t.managerId === "pm-3")!;
    expect(after.needs.emergency).toBe(town.needs.emergency + 1);
  });
});
