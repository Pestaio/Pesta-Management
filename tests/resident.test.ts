import { describe, expect, it } from "vitest";
import { GET } from "@/app/(world)/world/api/console/outbox/route";
import { DemoSource } from "@/lib/world/demo-source";
import { demoDetail, demoHomes } from "@/lib/world/demo/detail";
import { residentHere } from "@/lib/world/demo/resident";
import { demoProperty, demoTown, managerOf } from "@/lib/world/demo/portfolio";
import { buildingStaff } from "@/lib/world/demo/team";
import { checkAskText } from "@/lib/world/validate";
import type { ResidentPortal } from "@/lib/world/model";

const src = new DemoSource();
const portalOf = async (id: string): Promise<ResidentPortal> => {
  const r = await src.residentPortal("demo-org", id);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};
const residentsOf = async (managerId: string) => {
  const r = await src.residents("demo-org");
  if (!r.ok) throw new Error(r.missing);
  return r.value.filter((x) => x.managerId === managerId);
};
const outbox = async () => {
  process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
  process.env.PESTA_WORLD_PASSWORD = "a test password only";
  process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
  const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
  return (await res.json()).assignments as Record<string, unknown>[];
};
const zoneOf = (buildingId: string) => demoTown(managerOf(buildingId))!.town.timeZone ?? null;

describe("resident portal", () => {
  it("shows one resident only their own home, rent and requests: no other resident, no costs, no bills, no landlord", async () => {
    const list = await residentsOf("pm-2");
    expect(list.map((r) => r.note).sort()).toEqual(["All paid up", "Moving in soon", "Rent still due", "Repair done", "Repair open"]);
    for (const r of list) {
      const o = await portalOf(r.id);
      expect(o.resident.name).toBe(r.name);
      const h = residentHere(r.id)!;
      const homes = demoHomes(h.p, zoneOf(h.p.building.id));
      expect(homes[h.index].resident).toBe(r.name);
      const text = JSON.stringify(o);
      // Not a cost, a bill or the landlord, anywhere in it.
      expect(text).not.toContain(h.p.landlord);
      for (const q of [...o.open, ...o.done]) for (const s of q.steps) expect(s.what).not.toMatch(/\$|\bbill\b|approve/i);
      // No other resident of the building (unless they share a name with someone who helps this one).
      const crew = buildingStaff(h.p);
      for (const other of homes) if (other.resident && other.resident !== r.name && other.resident !== crew.tech && other.resident !== crew.leasing) expect(text).not.toContain(other.resident);
      // Every request is theirs: it starts with them.
      for (const q of [...o.open, ...o.done]) expect(q.steps[0].who).toBe("You");
    }
    const due = await portalOf(list.find((r) => r.note === "Rent still due")!.id);
    expect(due.rent!.balance).toBeGreaterThan(0);
    expect(due.rent!.balance).toBe(due.rent!.due - due.rent!.paid);
    const moving = await portalOf(list.find((r) => r.note === "Moving in soon")!.id);
    expect(moving.movingIn).toBe(true);
    expect(moving.rent).toBeNull();
    // The demo has no payment page or after-hours number, so none is shown.
    expect(moving.payUrl).toBeNull();
    expect(moving.afterHours).toBeNull();
  });

  it("shows the payment history newest first, one row a month, within the lease", async () => {
    const list = await residentsOf("pm-2");
    const moving = await portalOf(list.find((r) => r.note === "Moving in soon")!.id);
    // Nothing is paid before the lease starts.
    expect(moving.payments).toEqual([]);
    let seen = 0;
    for (const r of list.slice(0, 12)) {
      const o = await portalOf(r.id);
      if (o.movingIn) continue;
      // This month plus at most twelve before it.
      expect(o.payments.length).toBeLessThanOrEqual(13);
      const starts = o.payments.map((p) => Date.parse(`1 ${p.month}`));
      for (const s of starts) expect(Number.isNaN(s)).toBe(false);
      for (let i = 1; i < starts.length; i++) expect(starts[i]).toBeLessThan(starts[i - 1]);
      // Earlier months were paid in full.
      const past = o.rent ? o.payments.slice(1) : o.payments;
      for (const p of past) expect(p.paid).toBe(o.lease!.rent);
      // The same on every look.
      expect((await portalOf(r.id)).payments).toEqual(o.payments);
      seen += o.payments.length;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("refuses an ID that is not a resident", async () => {
    for (const id of ["x", "pm-1-p2", "pm-1-p2-h9999", "pm-9-p1-h0", "../pm-1-p2-h0"]) expect((await src.residentPortal("demo-org", id)).ok).toBe(false);
    const p = demoProperty("pm-2-p26")!;
    const empty = demoHomes(p, zoneOf(p.building.id)).find((h) => !h.resident);
    if (empty) expect((await src.residentPortal("demo-org", empty.id)).ok).toBe(false);
    expect((await src.residentPortal("other-org", "pm-1-p2-h0")).ok).toBe(false);
  });

  it("logs what a resident asks for on their home, for the office, and puts it in the outbox for the agents", async () => {
    const r = (await residentsOf("pm-3"))[0];
    const before = await portalOf(r.id);
    const sent = await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "The kitchen sink is leaking under the cabinet. It started this morning." });
    expect(sent).toEqual({ ok: true, value: { done: "Sent to Mike. He opens a work order and sends someone to fix it. Every step shows here, under My requests." } });
    const after = await portalOf(r.id);
    expect(after.open.length).toBe(before.open.length + 1);
    const mine = after.open.find((q) => q.title === "The kitchen sink is leaking under the cabinet")!;
    expect(mine.kind).toBe("maintenance");
    expect(mine.channel).toBe("Resident portal chat");
    expect(mine.steps[0]).toMatchObject({ who: "You" });
    expect(mine.steps[0].what).toContain("The kitchen sink is leaking");
    expect(mine.next).toBe("Waiting for Mike to open the work order.");

    // The office sees it on the building's card, as the resident's own request.
    const h = residentHere(r.id)!;
    const d = demoDetail(h.p, zoneOf(h.p.building.id));
    const q = d.requests!.find((x) => x.title === mine.title)!;
    expect(q.from).toBe(`${r.name}, resident`);
    expect(q.channel).toBe("portalChat");

    const wire = (await outbox()).filter((a) => a.kind === "resident_request");
    const last = wire[wire.length - 1];
    expect(last).toMatchObject({ about: "fix", channel: "portal_chat", resident: { id: r.id, name: r.name }, text: "The kitchen sink is leaking under the cabinet. It started this morning." });
    expect(typeof last.request_key).toBe("string");
    expect(typeof last.asked_at).toBe("string");

    // Two taps on Send keep one.
    const again = await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "The kitchen sink is leaking under the cabinet. It started this morning." });
    expect(again.ok).toBe(false);
  });

  it("lets a resident add more to a request they sent, on the same request, for the same agent", async () => {
    const r = (await residentsOf("pm-5"))[0];
    const sent = await src.residentAsk("demo-org", { residentId: r.id, about: "other", text: "Can I put a small grill on my balcony this summer?" });
    expect(sent.ok).toBe(true);
    const mine = (await portalOf(r.id)).open.find((q) => q.title.startsWith("Can I put a small grill"))!;
    expect(mine.ref).toBeTruthy();
    const count = (await portalOf(r.id)).open.length;

    const added = await src.residentAddMore("demo-org", { residentId: r.id, ref: mine.ref!, text: "It is a small electric one, not gas." });
    expect(added).toEqual({ ok: true, value: { done: "Added. Joy sees it on this request now." } });
    const after = await portalOf(r.id);
    // Still one request, not a new one, with what they added in its story.
    expect(after.open.length).toBe(count);
    const same = after.open.find((q) => q.key === mine.key)!;
    expect(same.next).toBe("Waiting for Joy to answer.");
    expect(same.steps).toContainEqual(expect.objectContaining({ who: "You", what: 'Added: "It is a small electric one, not gas."' }));

    const wire = (await outbox()).filter((a) => a.kind === "resident_more");
    expect(wire[wire.length - 1]).toMatchObject({ request_key: mine.ref, text: "It is a small electric one, not gas.", open_work_order: false, resident: { id: r.id } });

    // Two taps keep one; nothing to add is refused; another resident's request is never theirs to add to.
    expect((await src.residentAddMore("demo-org", { residentId: r.id, ref: mine.ref!, text: "It is a small electric one, not gas." })).ok).toBe(false);
    expect((await src.residentAddMore("demo-org", { residentId: r.id, ref: mine.ref!, text: "  " })).ok).toBe(false);
    const other = (await residentsOf("pm-5"))[1];
    expect((await src.residentAddMore("demo-org", { residentId: other.id, ref: mine.ref!, text: "Hello there, neighbor." })).ok).toBe(false);
    expect((await src.residentAddMore("demo-org", { residentId: r.id, ref: mine.ref!, text: "My card is 4111111111111111" })).ok).toBe(false);
  });

  it("after a live chat or call, one tap puts it under My requests to follow and add more, never a second work order", async () => {
    const r = (await residentsOf("pm-3"))[0];
    const sent = await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "", live: { agent: "Mike", how: "chat" } });
    expect(sent).toEqual({ ok: true, value: { done: "Mike has it. Follow every step here, under My requests, and add more any time." } });
    const mine = (await portalOf(r.id)).open.find((q) => q.title === "From your chat with Mike")!;
    expect(mine.ref).toBeTruthy();
    expect(mine.steps[0]).toEqual(expect.objectContaining({ who: "You", what: "Had a live chat with Mike and tapped It still needs doing." }));
    expect(mine.next).toBe("Waiting for Mike to open the work order.");

    // The console ties it to the chat Mike already had, instead of opening a second work order.
    const wire = (await outbox()).filter((a) => a.kind === "resident_request" && a.request_key === mine.ref);
    expect(wire[0]).toMatchObject({ open_work_order: false, after_live: { agent: "Mike", channel: "web_chat" }, resident: { id: r.id } });

    // What they add keeps the same next step: Mike putting it on the job does not move it on.
    expect((await src.residentAddMore("demo-org", { residentId: r.id, ref: mine.ref!, text: "The water is under the kitchen sink." })).ok).toBe(true);
    const same = (await portalOf(r.id)).open.find((q) => q.key === mine.key)!;
    expect(same.steps.some((e) => e.who === "Mike, agent" && e.what.startsWith("Read what you added"))).toBe(true);
    expect(same.next).toBe("Waiting for Mike to open the work order.");

    // Two taps keep one; a made-up agent name or an emergency this way is refused.
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "", live: { agent: "Mike", how: "chat" } })).ok).toBe(false);
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "", live: { agent: "<b>Mike</b>", how: "chat" } })).ok).toBe(false);
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "emergency", text: "", live: { agent: "Mike", how: "call" } })).ok).toBe(false);
  });

  it("puts an emergency first in the office's Needs you now", async () => {
    const r = (await residentsOf("pm-4"))[1];
    const sent = await src.residentAsk("demo-org", { residentId: r.id, about: "emergency", text: "Water is pouring from the ceiling in the bathroom" });
    expect(sent.ok && sent.value.done).toContain("call 911");
    const needs = await src.needs("demo-org", "pm-4");
    if (!needs.ok) throw new Error(needs.missing);
    const sos = needs.value.find((n) => n.kind === "emergency" && n.what.includes("Sent from the resident portal"))!;
    expect(sos.what).toContain("Water is pouring from the ceiling in the bathroom");
    expect(needs.value[0].kind).toBe("emergency");
    const o = await portalOf(r.id);
    expect(o.open.find((q) => q.kind === "emergency")!.next).toBe("Waiting for Mike to open the work order.");
    expect(sos.what).toContain("Mike is opening the work order.");
  });

  it("never keeps a card, bank or Social Security number, a password or a door code", async () => {
    for (const t of ["My card is 4111 1111 1111 1111", "SSN 123-45-6789 for the form", "the gate code is 4821", "door code: 1234#", "my password is abc123", "routing 021000021"])
      expect(checkAskText(t).ok, t).toBe(false);
    for (const t of ["The gate code does not work", "Unit 1204 has no heat", "Is rent due on the 1st or the 5th?"]) expect(checkAskText(t).ok, t).toBe(true);
    const r = (await residentsOf("pm-5"))[0];
    const refused = await src.residentAsk("demo-org", { residentId: r.id, about: "rent", text: "Please charge my card 4111111111111111" });
    expect(refused.ok).toBe(false);
    expect(JSON.stringify(await portalOf(r.id))).not.toContain("4111");
    expect(JSON.stringify(await outbox())).not.toContain("4111");
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "rent", text: "hi" })).ok).toBe(false);
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "nope" as "rent", text: "When is rent due?" })).ok).toBe(false);
  });
});
