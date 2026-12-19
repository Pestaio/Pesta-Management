import { describe, expect, it } from "vitest";
import { GET } from "@/app/(world)/world/api/console/outbox/route";
import { DemoSource } from "@/lib/world/demo-source";
import { quietOf } from "@/lib/world/demo/detail";

const src = new DemoSource();
const DAY = 86_400_000;
const needsOf = async (m: string) => {
  const r = await src.needs("demo-org", m);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};
const wire = async () => {
  process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
  process.env.PESTA_WORLD_PASSWORD = "a test password only";
  process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
  const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
  return (await res.json()).assignments as Record<string, unknown>[];
};

describe("jobs with no news", () => {
  it("gives each step its own wait before a job counts as quiet", () => {
    const now = Date.UTC(2026, 11, 19, 18);
    expect(quietOf("In progress", now - DAY, null, now)).toBeNull();
    expect(quietOf("In progress", now - 3 * DAY, null, now)).toMatchObject({ days: 3 });
    expect(quietOf("Waiting on parts", now - 4 * DAY, null, now)).toBeNull();
    expect(quietOf("Waiting on parts", now - 6 * DAY, null, now)).toMatchObject({ days: 6 });
    // A visit booked for later is not quiet, however long ago it was booked.
    expect(quietOf("Scheduled", now - 9 * DAY, now + DAY, now)).toBeNull();
    expect(quietOf("Completed", now - 30 * DAY, null, now)).toBeNull();
    expect(quietOf("New", now - 30 * DAY, null, now)).toBeNull();
  });

  it("asks the vendor once a day, hides the need until then, and hands the ask to the console", async () => {
    let managerId = "";
    let need: Awaited<ReturnType<typeof needsOf>>[number] | undefined;
    for (const m of ["pm-1", "pm-2", "pm-3", "pm-4", "pm-5"]) {
      need = (await needsOf(m)).find((n) => n.kind === "noNews");
      if (need) { managerId = m; break; }
    }
    expect(need).toBeDefined();
    expect(need!.act).toMatchObject({ action: "nudge" });
    expect(need!.what).toMatch(/No news from .+ in \d+ days\.$/);

    // The repairs list finds the same job under its own chip.
    const list = await src.repairList("demo-org", managerId, { find: null, show: "nonews", page: 1 });
    if (!list.ok) throw new Error(list.missing);
    expect(list.value.counts.nonews).toBeGreaterThan(0);
    expect(list.value.rows.every((r) => r.noNews && r.noNews.days >= 2)).toBe(true);

    expect((await src.nudgeVendor("demo-org", { managerId: managerId === "pm-1" ? "pm-2" : "pm-1", jobKey: need!.id, by: "Test" })).ok).toBe(false);
    const r = await src.nudgeVendor("demo-org", { managerId, jobKey: need!.id, by: "Test" });
    if (!r.ok) throw new Error(r.problem);
    expect(r.value.done).toMatch(/^Asked\. The agents send .+ the ask by text and email/);
    expect(await src.nudgeVendor("demo-org", { managerId, jobKey: need!.id, by: "Test" })).toMatchObject({ ok: false, problem: expect.stringMatching(/already asked/) });
    expect((await needsOf(managerId)).some((n) => n.id === need!.id)).toBe(false);

    // Still quiet, so still on the list, now with the day it was asked.
    const after = await src.repairList("demo-org", managerId, { find: null, show: "nonews", page: 1 });
    if (!after.ok) throw new Error(after.missing);
    const row = after.value.rows.find((x) => x.key === need!.id);
    if (row) expect(row.noNews!.asked).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/);

    const ask = (await wire()).find((a) => a.kind === "vendor_nudge" && a.job_key === need!.id)!;
    expect(ask).toMatchObject({ request_id: null, asked_by: "Test" });
    expect(typeof ask.quiet_days).toBe("number");
  });

  it("lets a vendor pick how they hear from us, and the next ask says so", async () => {
    const r = await src.vendors("demo-org");
    if (!r.ok) throw new Error(r.missing);
    const v = r.value.find((x) => x.managerId === "pm-3")!;
    const before = await src.vendorPortal("demo-org", v.id);
    if (!before.ok) throw new Error(before.missing);
    expect(before.value.alerts).toBeNull();
    const s = await src.vendorAlerts("demo-org", { vendorId: v.id, alerts: "text" });
    if (!s.ok) throw new Error(s.problem);
    expect(s.value.done).toMatch(/by text\.$/);
    const after = await src.vendorPortal("demo-org", v.id);
    if (!after.ok) throw new Error(after.missing);
    expect(after.value.alerts).toBe("text");
    expect((await wire()).some((a) => a.kind === "vendor_alerts" && (a.vendor as { id: string }).id === v.id && a.alerts === "text")).toBe(true);
    expect((await src.vendorAlerts("demo-org", { vendorId: "v-nobody", alerts: "email" })).ok).toBe(false);
    expect((await src.vendorAlerts("other-org", { vendorId: v.id, alerts: "email" })).ok).toBe(false);
  });
});
