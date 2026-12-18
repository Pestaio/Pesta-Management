import { describe, expect, it } from "vitest";
import { GET } from "@/app/(world)/world/api/console/outbox/route";
import { DemoSource } from "@/lib/world/demo-source";
import { demoDetail } from "@/lib/world/demo/detail";
import { demoProperty, demoTown } from "@/lib/world/demo/portfolio";
import { parseEvent } from "@/lib/world/requests/intake";

const src = new DemoSource();
const needsOf = async (m: string) => {
  const r = await src.needs("demo-org", m);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};

describe("one tap assign", () => {
  it("gives a job nobody has to its area vendor, logs it, and hands it to the console", async () => {
    const job = (await needsOf("pm-4")).find((n) => n.kind === "nobodyOnIt" && n.choices!.length === 2)!;
    expect(job.choices![0].role).toBe("vendor");
    expect(job.choices![1]).toMatchObject({ role: "inHouse", note: "This building's maintenance tech" });

    const other = await src.assignJob("demo-org", { managerId: "pm-4", jobKey: job.id, to: { name: "Someone Random", role: "vendor" }, by: "Ana" });
    expect(other).toEqual({ ok: false, problem: "Pick one of the choices shown." });
    const wrongTown = await src.assignJob("demo-org", { managerId: "pm-2", jobKey: job.id, to: job.choices![0], by: "Ana" });
    expect(wrongTown.ok).toBe(false);

    const r = await src.assignJob("demo-org", { managerId: "pm-4", jobKey: job.id, to: job.choices![0], by: "Ana" });
    expect(r).toEqual({ ok: true, value: { name: job.choices![0].name } });
    expect(await src.assignJob("demo-org", { managerId: "pm-4", jobKey: job.id, to: job.choices![0], by: "Ana" })).toEqual({ ok: false, problem: "Someone already took care of this job." });
    expect((await needsOf("pm-4")).some((n) => n.id === job.id)).toBe(false);

    const d = demoDetail(demoProperty(job.buildingId!)!, demoTown("pm-4")!.town.timeZone);
    const row = d.sections.find((s) => s.key === "workOrders")!.rows.find((x) => x.cells[1] === job.job!.problem && x.cells[5] === job.choices![0].name)!;
    expect(row.cells[2]).toBe("Assigned");
    const q = d.requests!.find((x) => x.log.some((e) => e.what === `Picked ${job.choices![0].name} to fix it.`))!;
    expect(q.log.find((e) => e.what.startsWith("Picked"))!.who).toBe("Ana, office");
    expect(q.log.at(-1)!.what).toBe(`Waiting for the agents to send it to ${job.choices![0].name}.`);

    process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
    process.env.PESTA_WORLD_PASSWORD = "a test password only";
    process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
    const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.assignments.find((a: { job_key: string }) => a.job_key === job.id)).toMatchObject({ request_id: null, problem: job.job!.problem, assign_to: { name: job.choices![0].name, role: "vendor" }, picked_by: "Ana" });
    expect((await GET(new Request("http://x/world/api/console/outbox"))).status).toBe(401);
  });

  it("gives a console job to the building's tech, and the log says so", async () => {
    const b = demoTown("pm-5")!.town.buildings[3];
    for (const e of [
      { event_id: "a1", step: "received", channel: "portal_chat", kind: "maintenance", from: { name: "Rae Lin", role: "resident" }, about: "Closet door off its track", property: { address: b.address, zip: b.place.zip, unit: "3" } },
      { event_id: "a2", step: "work_order", by: { name: "Joy", agent: true }, problem: "Closet door off its track", trade: "Handyman" },
    ]) {
      const p = parseEvent({ request_id: "asg-1", at: new Date().toISOString(), ...e });
      if (!p.ok) throw new Error(p.problem);
      await src.recordConsoleEvent("demo-org", p.event);
    }
    const job = (await needsOf("pm-5")).find((n) => n.id === "live-asg-1")!;
    expect(job.choices).toHaveLength(1);
    expect(job.choices![0].role).toBe("inHouse");
    expect((await src.assignJob("demo-org", { managerId: "pm-5", jobKey: job.id, to: job.choices![0], by: "Ana" })).ok).toBe(true);
    expect((await needsOf("pm-5")).some((n) => n.id === "live-asg-1")).toBe(false);
    const d = await src.property("demo-org", b.id);
    if (!d.ok) throw new Error(d.missing);
    const q = d.value.requests!.find((x) => x.id === "live-asg-1")!;
    expect(q.status).toBe("inProgress");
    expect(q.log.at(-1)).toMatchObject({ who: "Ana, office", what: `Picked ${job.choices![0].name} to fix it.` });
  });
});
