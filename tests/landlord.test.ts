import { describe, expect, it } from "vitest";
import { GET } from "@/app/(world)/world/api/console/outbox/route";
import { DemoSource } from "@/lib/world/demo-source";
import { approvalLimit, demoDetail, demoSummary } from "@/lib/world/demo/detail";
import { demoProperty, demoTown } from "@/lib/world/demo/portfolio";
import type { OwnerPortal } from "@/lib/world/model";

const src = new DemoSource();
const portalOf = async (ownerId: string): Promise<OwnerPortal> => {
  const r = await src.ownerPortal("demo-org", ownerId);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};
const needsOf = async (m: string) => {
  const r = await src.needs("demo-org", m);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};
const outbox = async () => {
  process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
  process.env.PESTA_WORLD_PASSWORD = "a test password only";
  process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
  const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
  return (await res.json()).assignments as Record<string, unknown>[];
};
/** A landlord in this town with both kinds of ask waiting. */
async function landlordWithAsks(managerId: string) {
  for (const d of demoTown(managerId)!.town.districts) {
    const o = await portalOf(d.id);
    if (o.asks.some((a) => a.kind === "repair") && o.asks.filter((a) => a.kind === "bill").length >= 2) return o;
  }
  throw new Error("No landlord with both kinds of ask");
}

describe("landlord portal", () => {
  it("holds only the landlord's own buildings, and its numbers add up", async () => {
    const town = demoTown("pm-1")!.town;
    const d = town.districts[2];
    const o = await portalOf(d.id);
    expect(o.owner).toEqual({ id: d.id, name: d.name });
    expect(o.manager).toBe(town.manager.name);
    expect(o.limit).toBe(approvalLimit(d.name));
    expect(o.buildings.map((b) => b.id).sort()).toEqual([...d.buildingIds].sort());
    const mine = new Set(d.buildingIds);
    for (const a of o.asks) expect(mine.has(a.buildingId)).toBe(true);
    for (const j of o.repairs) expect(mine.has(j.buildingId)).toBe(true);
    let due = 0;
    for (const id of d.buildingIds) due += demoSummary(demoProperty(id)!, town.timeZone).rentDue;
    expect(o.rent.due).toBe(due);
    expect(o.rent.owed).toBe(o.rent.due - o.rent.collected);
    for (const a of o.asks) expect(a.amount).toBeGreaterThan(o.limit!);
    // Nobody else's names in it: every log line is about this landlord's buildings.
    const others = town.districts.filter((x) => x.id !== d.id).map((x) => x.name);
    const text = JSON.stringify(o);
    for (const name of others) expect(text).not.toContain(`${name}, landlord`);
    expect(text).not.toMatch(/ - |\bbots?\b/i);
    expect((await src.ownerPortal("demo-org", "pm-9-l1")).ok).toBe(false);
  });

  it("says yes to a repair cost: the vendor can go ahead, the office sees it, the agents get it", async () => {
    const o = await landlordWithAsks("pm-3");
    const ask = o.asks.find((a) => a.kind === "repair")!;
    const before = (await needsOf("pm-3")).find((n) => n.id === ask.id);
    expect(before?.kind).toBe("landlordOk");

    const r = await src.ownerAnswer("demo-org", { ownerId: o.owner.id, askId: ask.id, answer: "yes" });
    expect(r.ok && r.value.done).toMatch(/^Thank you\. .+ can go ahead with the repair\.$/);
    expect((await src.ownerAnswer("demo-org", { ownerId: o.owner.id, askId: ask.id, answer: "yes" })).ok).toBe(false);
    expect((await portalOf(o.owner.id)).asks.some((a) => a.id === ask.id)).toBe(false);
    expect((await needsOf("pm-3")).some((n) => n.id === ask.id)).toBe(false);

    const job = (await portalOf(o.owner.id)).repairs.find((j) => `${j.key}-o` === ask.id)!;
    expect(job.status).toBe("Assigned");
    expect(job.log.some((e) => e.who === `${o.owner.name}, landlord` && e.what === "Said yes to the cost.")).toBe(true);
    const row = demoDetail(demoProperty(ask.buildingId)!, demoTown("pm-3")!.town.timeZone).sections.find((s) => s.key === "workOrders")!.rows.find((x) => x.cells[1] === job.problem && x.cells[2] === "Assigned");
    expect(row).toBeTruthy();
    expect((await outbox()).find((a) => a.ask_key === ask.id)).toMatchObject({ kind: "owner_answer", about: "repair", answer: "yes", owner: { id: o.owner.id, name: o.owner.name }, amount: ask.amount });
  });

  it("asks for a call on a bill, then says yes, and the office can OK it", async () => {
    const o = await landlordWithAsks("pm-4");
    const ask = o.asks.find((a) => a.kind === "bill")!;
    const call = await src.ownerAnswer("demo-org", { ownerId: o.owner.id, askId: ask.id, answer: "callMe" });
    expect(call.ok && call.value.done).toBe(`${o.manager} will call you about it.`);
    expect((await portalOf(o.owner.id)).asks.find((a) => a.id === ask.id)!.calledFor).toBe(true);
    expect(await src.ownerAnswer("demo-org", { ownerId: o.owner.id, askId: ask.id, answer: "callMe" })).toEqual({ ok: false, problem: "You already asked for a call. Your property manager will call you." });
    expect((await outbox()).find((a) => a.ask_key === ask.id && a.answer === "call_me")).toMatchObject({ about: "bill" });

    const yes = await src.ownerAnswer("demo-org", { ownerId: o.owner.id, askId: ask.id, answer: "yes" });
    expect(yes.ok && yes.value.done).toMatch(/^Thank you\. .+ can pay .+ now\.$/);
    expect((await needsOf("pm-4")).find((n) => n.id === ask.id)).toMatchObject({ kind: "billToOk", act: { action: "approve" } });
    const q = demoDetail(demoProperty(ask.buildingId)!, demoTown("pm-4")!.town.timeZone).requests!.find((x) => x.log.some((e) => e.what === "Said yes to the bill."))!;
    const lines = q.log.map((e) => `${e.who}: ${e.what}`);
    expect(lines).toContain(`${o.owner.name}, landlord: Asked for a call before saying yes.`);
    expect(lines).toContain(`${o.owner.name}, landlord: Said yes to the bill.`);
  });

  it("never lets one landlord answer for another", async () => {
    const o = await landlordWithAsks("pm-5");
    const other = demoTown("pm-5")!.town.districts.find((d) => d.id !== o.owner.id)!;
    const ask = o.asks.find((a) => a.kind === "bill")!;
    expect(await src.ownerAnswer("demo-org", { ownerId: other.id, askId: ask.id, answer: "yes" })).toEqual({ ok: false, problem: "This was already taken care of." });
    expect((await portalOf(o.owner.id)).asks.some((a) => a.id === ask.id)).toBe(true);
  });
});
