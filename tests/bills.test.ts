import { describe, expect, it } from "vitest";
import { GET } from "@/app/(world)/world/api/console/outbox/route";
import { DemoSource } from "@/lib/world/demo-source";
import { approvalLimit, demoBills, demoDetail } from "@/lib/world/demo/detail";
import { demoProperty, demoTown } from "@/lib/world/demo/portfolio";
import { parseEvent } from "@/lib/world/requests/intake";

const src = new DemoSource();
const needsOf = async (m: string) => {
  const r = await src.needs("demo-org", m);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};
const card = (m: string, buildingId: string) => demoDetail(demoProperty(buildingId)!, demoTown(m)!.town.timeZone);
const outbox = async () => {
  process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
  process.env.PESTA_WORLD_PASSWORD = "a test password only";
  process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
  const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
  return (await res.json()).assignments as Record<string, unknown>[];
};

describe("vendor bills", () => {
  it("bills every finished vendor job, and the card and Needs you now agree", async () => {
    const town = demoTown("pm-1")!.town;
    const needs = await needsOf("pm-1");
    let bills = 0;
    for (const b of town.buildings.slice(0, 200)) {
      const p = demoProperty(b.id)!;
      const list = demoBills(p, town.timeZone);
      bills += list.length;
      const limit = approvalLimit(p.landlord);
      const rows = card("pm-1", b.id).sections.find((s) => s.key === "bills")!.rows;
      expect(rows).toHaveLength(list.length);
      for (const bill of list) {
        expect(["Received", "Approved", "Paid"]).toContain(bill.status);
        expect(bill.due).toBeGreaterThan(bill.received);
        const n = needs.find((x) => x.id === bill.key);
        if (bill.status === "Paid") expect(n).toBeUndefined();
        else if (bill.status === "Approved") expect(n).toMatchObject({ kind: "billToPay", act: { action: "paid" } });
        else if (bill.amount > limit && !bill.landlordOk) expect(n).toMatchObject({ kind: "landlordOk", act: { action: "landlordApproved" } });
        else expect(n).toMatchObject({ kind: "billToOk", act: { action: "approve" } });
      }
    }
    expect(bills).toBeGreaterThan(50);
    for (const n of needs.filter((x) => x.act)) expect(n.what).not.toMatch(/ - |\bbots?\b/i);
  });

  it("OKs a bill, then marks it paid, logs both, and hands the paid bill to the console", async () => {
    const need = (await needsOf("pm-2")).find((n) => n.kind === "billToOk")!;
    const by = { managerId: "pm-2", billKey: need.id, by: "Ana" };
    expect(await src.billAction("demo-org", { ...by, action: "paid" })).toEqual({ ok: false, problem: "Someone already took care of this bill." });
    expect((await src.billAction("demo-org", { ...by, managerId: "pm-3", action: "approve" })).ok).toBe(false);

    const ok = await src.billAction("demo-org", { ...by, action: "approve" });
    expect(ok.ok && ok.value.done).toMatch(/^OK\. .+'s? bill is ready to pay\.$/);
    expect(await src.billAction("demo-org", { ...by, action: "approve" })).toEqual({ ok: false, problem: "Someone already took care of this bill." });
    expect((await needsOf("pm-2")).find((n) => n.id === need.id)).toMatchObject({ kind: "billToPay", act: { action: "paid", label: "It's paid" } });

    const paid = await src.billAction("demo-org", { ...by, action: "paid" });
    expect(paid.ok && paid.value.done).toMatch(/^Paid\. The agents let .+ know\.$/);
    expect((await needsOf("pm-2")).some((n) => n.id === need.id)).toBe(false);

    const bill = demoBills(demoProperty(need.buildingId!)!, demoTown("pm-2")!.town.timeZone).find((b) => b.key === need.id)!;
    expect(bill.status).toBe("Paid");
    const q = card("pm-2", need.buildingId!).requests!.find((x) => x.log.some((e) => e.what === "Marked the bill paid." && e.who === "Ana, office"))!;
    expect(q.log.find((e) => e.what === "Approved the bill.")!.who).toBe("Ana, office");
    expect(q.log.at(-1)!.what).toBe(`Waiting for the agents to tell ${bill.vendor} it is paid.`);
    const row = card("pm-2", need.buildingId!).sections.find((s) => s.key === "bills")!.rows.find((r) => r.cells[0] === bill.vendor && r.cells[3] === "Paid" && /^Paid /.test(r.cells[5] ?? ""))!;
    expect(row).toBeTruthy();

    const notice = (await outbox()).find((a) => a.bill_key === need.id)!;
    expect(notice).toMatchObject({ kind: "bill_paid", vendor: bill.vendor, amount: bill.amount, marked_by: "Ana", request_id: null });
  });

  it("asks the landlord first when a bill is over their limit", async () => {
    const need = (await needsOf("pm-3")).find((n) => n.kind === "landlordOk" && n.act)!;
    expect(need.what).toMatch(/limit/);
    const by = { managerId: "pm-3", billKey: need.id, by: "Ana" };
    expect((await src.billAction("demo-org", { ...by, action: "approve" })).ok).toBe(false);
    const yes = await src.billAction("demo-org", { ...by, action: "landlordApproved" });
    expect(yes.ok && yes.value.done).toMatch(/said yes\. .+'s? bill is ready to pay\.$/);
    expect((await needsOf("pm-3")).find((n) => n.id === need.id)).toMatchObject({ kind: "billToOk", act: { action: "approve" } });
  });

  it("takes a bill from the console, with cents, and walks it to paid", async () => {
    const b = demoTown("pm-5")!.town.buildings[5];
    const bad = parseEvent({ request_id: "bil-1", event_id: "x", at: new Date().toISOString(), step: "bill", vendor: "Rio Plumbing", amount: "a lot" });
    expect(bad).toEqual({ ok: false, problem: "amount must be a number of dollars, like 420.50." });
    for (const e of [
      { event_id: "b1", step: "received", channel: "portal_photo", kind: "maintenance", from: { name: "Rae Lin", role: "resident" }, about: "Shower drain clogged", property: { address: b.address, zip: b.place.zip, unit: "2" } },
      { event_id: "b2", step: "work_order", by: { name: "Joy", agent: true }, problem: "Shower drain clogged", trade: "Plumbing" },
      { event_id: "b3", step: "dispatch", by: { name: "Joy", agent: true }, vendor: "Rio Plumbing", outcome: "sent" },
      { event_id: "b4", step: "finished", by: "Rio Plumbing" },
      { event_id: "b5", step: "closed", by: { name: "Joy", agent: true } },
      { event_id: "b6", step: "bill", vendor: "Rio Plumbing", amount: 2480.5, number: "INV 2207" },
    ]) {
      const p = parseEvent({ request_id: "bil-1", at: new Date().toISOString(), ...e });
      if (!p.ok) throw new Error(p.problem);
      await src.recordConsoleEvent("demo-org", p.event);
    }
    // $2,480.50 is over every demo landlord's limit, so the landlord says yes first.
    const key = "live-bil-1-bill";
    const first = (await needsOf("pm-5")).find((n) => n.id === key)!;
    expect(first).toMatchObject({ kind: "landlordOk", buildingId: b.id });
    expect(first.what).toContain("Rio Plumbing sent a bill for $2,480.50");
    const by = { managerId: "pm-5", billKey: key, by: "Ana" };
    expect((await src.billAction("demo-org", { ...by, action: "landlordApproved" })).ok).toBe(true);
    expect((await src.billAction("demo-org", { ...by, action: "approve" })).ok).toBe(true);
    expect((await src.billAction("demo-org", { ...by, action: "paid" })).ok).toBe(true);
    expect((await needsOf("pm-5")).some((n) => n.id === key)).toBe(false);

    const d = await src.property("demo-org", b.id);
    if (!d.ok) throw new Error(d.missing);
    const q = d.value.requests!.find((x) => x.id === "live-bil-1")!;
    expect(q.status).toBe("done");
    expect(q.log.map((e) => e.what).slice(-4)).toEqual([
      "Sent the bill: $2,480.50, invoice INV 2207.",
      "Wrote down that the landlord said yes to the bill.",
      "Approved the bill.",
      "Marked the bill paid.",
    ]);
    expect((await outbox()).find((a) => a.bill_key === key)).toMatchObject({ kind: "bill_paid", request_id: "bil-1", amount: 2480.5, invoice: "INV 2207" });
  });
});

describe("OK all bills", () => {
  it("OKs every bill still waiting, skips the ones that moved on, and adds up what it OKed", async () => {
    const before = await needsOf("pm-4");
    const toOk = before.filter((n) => n.kind === "billToOk");
    const toPay = before.filter((n) => n.kind === "billToPay").length;
    expect(toOk.length).toBeGreaterThan(20);
    expect(toOk.every((n) => typeof n.act?.amount === "number")).toBe(true);
    // One was OKed by someone else first, one is not a bill at all.
    expect((await src.billAction("demo-org", { managerId: "pm-4", billKey: toOk[0].id, action: "approve", by: "Ben" })).ok).toBe(true);
    const keys = [...toOk.map((n) => n.id), "pm-4-nothing-w9-b", toOk[1].id];

    const r = await src.approveBills("demo-org", { managerId: "pm-4", billKeys: keys, by: "Ana" });
    if (!r.ok) throw new Error(r.problem);
    expect(r.value.approved).toBe(toOk.length - 1);
    expect(r.value.skipped).toBe(2);
    expect(r.value.amount).toBe(toOk.slice(1).reduce((a, n) => a + n.act!.amount!, 0));

    const after = await needsOf("pm-4");
    expect(after.filter((n) => n.kind === "billToOk")).toHaveLength(0);
    expect(after.filter((n) => n.kind === "billToPay")).toHaveLength(toPay + toOk.length);
    // Bills over a landlord's limit were never in the list, and still wait for the landlord.
    expect(after.filter((n) => n.kind === "landlordOk" && n.act).length).toBe(before.filter((n) => n.kind === "landlordOk" && n.act).length);
    // Another town's bills are never OKed from here.
    expect(await src.approveBills("demo-org", { managerId: "pm-2", billKeys: [toOk[2].id], by: "Ana" })).toEqual({ ok: true, value: { approved: 0, amount: 0, skipped: 1 } });
  });
});
