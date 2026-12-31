import { describe, expect, it } from "vitest";
import { GET } from "@/app/(world)/world/api/console/outbox/route";
import { DemoSource } from "@/lib/world/demo-source";
import { demoDetail, jobChoices } from "@/lib/world/demo/detail";
import { demoProperty, demoTown, managerOf } from "@/lib/world/demo/portfolio";
import { areaVendor, VENDOR_TRADES, vendorPapers } from "@/lib/world/demo/team";
import type { VendorJob, VendorPortal } from "@/lib/world/model";

const src = new DemoSource();
const portalOf = async (vendorId: string): Promise<VendorPortal> => {
  const r = await src.vendorPortal("demo-org", vendorId);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};
const needsOf = async (m: string) => {
  const r = await src.needs("demo-org", m);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};
const vendorsOf = async (managerId: string) => {
  const r = await src.vendors("demo-org");
  if (!r.ok) throw new Error(r.missing);
  return r.value.filter((v) => v.managerId === managerId);
};
const outbox = async () => {
  process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
  process.env.PESTA_WORLD_PASSWORD = "a test password only";
  process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
  const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
  return (await res.json()).assignments as Record<string, unknown>[];
};
const all = (o: VendorPortal) => [...o.offered, ...o.today, ...o.toBook, ...o.toBill, ...o.later];
const find = async (vendorId: string, key: string): Promise<VendorJob | undefined> => all(await portalOf(vendorId)).find((j) => j.key === key);
const step = (vendorId: string, jobKey: string, s: Parameters<DemoSource["vendorStep"]>[1]["step"], more: { visit?: number; amount?: number; invoice?: string; photo?: string } = {}) =>
  src.vendorStep("demo-org", { vendorId, jobKey, step: s, ...more });
const logOf = (key: string) => {
  const p = demoProperty(key.slice(0, key.lastIndexOf("-w")))!;
  const d = demoDetail(p, demoTown(managerOf(p.building.id))!.town.timeZone ?? null);
  const job = d.sections.find((s) => s.key === "workOrders")!;
  return { p, d, job };
};

/** A vendor in this town with a job offered to them, not taken yet. */
async function vendorWithOffer(managerId: string, skip = 0) {
  let seen = 0;
  for (const v of await vendorsOf(managerId)) {
    const o = await portalOf(v.id);
    if (o.offered.length > 0 && seen++ >= skip) return o;
  }
  throw new Error("No vendor with a job offered");
}

describe("vendor portal", () => {
  it("holds only this vendor's own jobs and bills, in their city", async () => {
    const vendors = await vendorsOf("pm-2");
    expect(vendors).toHaveLength(4 * VENDOR_TRADES.length);
    const v = vendors[1];
    const o = await portalOf(v.id);
    expect(o.vendor).toMatchObject({ id: v.id, name: v.name, city: v.city });
    expect(o.company).toBe("Pesta Property Management");
    const jobs = all(o);
    expect(jobs.length).toBeGreaterThan(0);
    for (const j of jobs) {
      expect(j.city).toBe(v.city);
      // Nothing private: a first name at most, never a full name.
      if (j.resident) expect(j.resident).not.toMatch(/\s/);
      expect(j.actions.length + (j.stage === "waitingOwner" ? 1 : 0)).toBeGreaterThan(0);
    }
    // Every job is on a building in their city, where the area vendor for their trade is them.
    for (const j of jobs) {
      const p = demoProperty(j.key.slice(0, j.key.lastIndexOf("-w")))!;
      expect(p.building.place.city).toBe(v.city);
    }
    expect(o.bills!.toBePaid + o.bills!.paid).toBeCloseTo(o.bills!.list.reduce((a, b) => a + b.amount, 0), 2);
    expect(["ok", "soon", "expired"]).toContain(o.papers!.insurance.state);
    expect((await src.vendorPortal("demo-org", "v-plumbing-atlantis")).ok).toBe(false);
  });

  it("takes a job from offer to bill, and the office and the console see every step", async () => {
    const o = await vendorWithOffer("pm-1");
    const vid = o.vendor.id;
    const job = o.offered[0];
    expect(job.actions.map((a) => a.step)).toEqual(["took", "cantDo"]);
    // Only the step the job offers now.
    expect(await step(vid, job.key, "finished")).toEqual({ ok: false, problem: "This job changed. Here are your jobs as they are now." });

    expect((await step(vid, job.key, "took")).ok).toBe(true);
    let now = (await find(vid, job.key))!;
    expect(now.stage).toBe("toBook");
    expect((await portalOf(vid)).toBook.map((j) => j.key)).toContain(job.key);
    expect(now.actions).toHaveLength(3);
    expect(await step(vid, job.key, "booked", { visit: 123 })).toEqual({ ok: false, problem: "Pick one of the times shown." });
    const slot = now.actions[1];
    const booked = await step(vid, job.key, "booked", { visit: slot.visit });
    expect(booked.ok && booked.value.done).toContain(`Booked for ${slot.label.replace(/^To/, "to")}.`);
    now = (await find(vid, job.key))!;
    expect(now).toMatchObject({ stage: "booked", visit: slot.label });

    for (const s of ["onTheWay", "started", "needPart", "backOn", "finished"] as const) expect((await step(vid, job.key, s)).ok).toBe(true);
    now = (await find(vid, job.key))!;
    expect(now.stage).toBe("toBill");
    expect((await portalOf(vid)).toBill.map((j) => j.key)).toContain(job.key);

    // The bill: never a card or bank number, never a made-up amount.
    expect((await step(vid, job.key, "bill", { amount: -5 })).ok).toBe(false);
    expect(await step(vid, job.key, "bill", { amount: 420.5, invoice: "4111 1111 1111 1111" })).toEqual({ ok: false, problem: "That looks like a bank or card number. Type only the invoice number, or leave it empty." });
    const sent = await step(vid, job.key, "bill", { amount: 420.5, invoice: "INV 2207" });
    expect(sent).toEqual({ ok: true, value: { done: "Bill sent: $420.50. You can follow it in Bills." } });
    expect(await find(vid, job.key)).toBeUndefined();
    const after = await portalOf(vid);
    expect(after.bills!.list.find((b) => b.key === `${job.key}-b`)).toMatchObject({ amount: 420.5, status: "Received" });

    // The office: the job is closed, its log has every step, and the bill waits for an OK.
    const { d } = logOf(job.key);
    const request = d.requests!.find((q) => q.log.some((l) => l.what === "Took the job in the vendor portal." && l.who === o.vendor.name))!;
    expect(request.status).toBe("done");
    const words = request.log.map((l) => l.what);
    for (const w of ["On the way.", "Arrived and started the job.", "Needs a part.", "The part is here. Back on the job.", "Finished the job.", "Sent the bill in the vendor portal: $420.50, invoice INV 2207."]) expect(words).toContain(w);
    const billNeed = (await needsOf("pm-1")).find((n) => n.id === `${job.key}-b`)!;
    expect(["billToOk", "landlordOk"]).toContain(billNeed.kind);
    expect(billNeed.what).toContain("$420.50");

    // The console gets each tap, in order.
    const mine = (await outbox()).filter((a) => a.kind === "vendor_update" && a.job_key === job.key);
    expect(mine.map((a) => a.step)).toEqual(["took", "booked", "on_the_way", "started", "need_part", "back_on", "finished", "bill"]);
    expect(mine[1]).toMatchObject({ visit_at: new Date(slot.visit!).toISOString(), vendor: { id: vid, name: o.vendor.name } });
    expect(mine[7]).toMatchObject({ amount: 420.5, invoice: "INV 2207" });
  });

  it("sends a photo of the bill with it: only their own photo, only once, and the office and the console can open it", async () => {
    const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(7)]);
    const MP4 = new Uint8Array([0, 0, 0, 24, ..."ftypisom".split("").map((c) => c.charCodeAt(0)), ...new Array(60).fill(1)]);
    const o = await vendorWithOffer("pm-1", 1);
    const vid = o.vendor.id;
    const job = o.offered[0];
    expect((await step(vid, job.key, "took")).ok).toBe(true);
    const slot = (await find(vid, job.key))!.actions[0];
    expect((await step(vid, job.key, "booked", { visit: slot.visit })).ok).toBe(true);
    for (const s of ["started", "finished"] as const) expect((await step(vid, job.key, s)).ok).toBe(true);

    // Photos only, and the photo is the vendor's own.
    expect((await src.saveVendorMedia("demo-org", { vendorId: vid, bytes: MP4 })).ok).toBe(false);
    expect((await src.saveVendorMedia("other-org", { vendorId: vid, bytes: JPEG })).ok).toBe(false);
    const photo = await src.saveVendorMedia("demo-org", { vendorId: vid, bytes: JPEG });
    if (!photo.ok) throw new Error(photo.problem);
    const other = (await vendorsOf("pm-1")).find((v) => v.id !== vid)!;
    const theirs = await src.saveVendorMedia("demo-org", { vendorId: other.id, bytes: JPEG });
    if (!theirs.ok) throw new Error(theirs.problem);
    const notThere = { ok: false, problem: "The photo of the bill did not come through. Take it again." };
    expect(await step(vid, job.key, "bill", { amount: 180, photo: theirs.value.id })).toEqual(notThere);
    expect(await step(vid, job.key, "bill", { amount: 180, photo: "m-00000000-0000-0000-0000-000000000000" })).toEqual(notThere);
    expect((await step(vid, job.key, "bill", { amount: 180, invoice: "A 77", photo: photo.value.id })).ok).toBe(true);
    const file = await src.media("demo-org", photo.value.id);
    expect(file.ok && file.value.owner).toEqual({ kind: "vendor", id: vid });

    // The office sees it on the job, and the console gets its link with the bill.
    const { d } = logOf(job.key);
    const request = d.requests!.find((q) => q.log.some((l) => l.what.startsWith("Sent the bill in the vendor portal") && l.what.includes("A 77")))!;
    expect(request.log.map((l) => l.what)).toContain("Sent the bill in the vendor portal: $180, invoice A 77, with a photo of it.");
    expect(request.billPhoto).toBe(`/world/media/${photo.value.id}`);
    const bill = (await outbox()).find((a) => a.kind === "vendor_update" && a.job_key === job.key && a.step === "bill")!;
    expect(bill.media).toEqual([{ kind: "photo", content_type: "image/jpeg", size: JPEG.length, url: `/world/api/media/${photo.value.id}` }]);
    // A bill without a photo says so plainly: no media.
    const plain = (await outbox()).filter((a) => a.kind === "vendor_update" && a.step !== "bill");
    expect(plain.every((a) => Array.isArray(a.media) && (a.media as unknown[]).length === 0)).toBe(true);
  });

  it("can't do it: the job goes back to the office, which gives it to the building's tech", async () => {
    const o = await vendorWithOffer("pm-3");
    const vid = o.vendor.id;
    const job = o.offered[0];
    const no = await step(vid, job.key, "cantDo");
    expect(no).toEqual({ ok: true, value: { done: "OK. The office will give it to someone else." } });
    expect(await find(vid, job.key)).toBeUndefined();
    expect(await step(vid, job.key, "took")).toMatchObject({ ok: false });

    const need = (await needsOf("pm-3")).find((n) => n.id === job.key)!;
    expect(need.kind).toBe("nobodyOnIt");
    expect(need.what).toContain(`${o.vendor.name} can't do it.`);
    // Not offered back to the vendor who said no.
    expect(need.choices!.map((c) => c.role)).toEqual(["inHouse"]);
    const tech = need.choices![0];
    expect((await src.assignJob("demo-org", { managerId: "pm-3", jobKey: job.key, to: tech, by: "Demo user" })).ok).toBe(true);
    expect((await needsOf("pm-3")).some((n) => n.id === job.key)).toBe(false);
    const request = logOf(job.key).d.requests!.find((q) => q.log.some((l) => l.what === "Can't do this job."))!;
    const lines = request.log.map((l) => `${l.who}: ${l.what}`);
    expect(lines.slice(-4)).toEqual([`${o.vendor.name}: Can't do this job.`, "Pesta World: Waiting for the office to give it to someone else.", `Demo user, office: Picked ${tech.name} to fix it.`, `Pesta World: Waiting for the agents to send it to ${tech.name}.`]);
  });

  it("only the vendor who has the job can move it", async () => {
    const o = await vendorWithOffer("pm-4");
    const job = o.offered[0];
    const others = (await vendorsOf("pm-4")).filter((v) => v.id !== o.vendor.id);
    for (const v of others.slice(0, 3)) expect(await step(v.id, job.key, "took")).toEqual({ ok: false, problem: "This job changed. Here are your jobs as they are now." });
    expect((await find(o.vendor.id, job.key))!.stage).toBe("offered");
  });

  it("a vendor whose insurance ran out is not offered new jobs", () => {
    const now = Date.now();
    for (const m of ["pm-1", "pm-2", "pm-3", "pm-4", "pm-5"]) {
      for (const b of demoTown(m)!.town.buildings.slice(0, 400)) {
        const city = b.place.city!;
        for (const trade of VENDOR_TRADES) {
          if (vendorPapers(city, trade, now).insurance.state !== "expired") continue;
          const choices = jobChoices(demoProperty(b.id)!, trade, now);
          expect(choices.map((c) => c.name)).not.toContain(areaVendor(city, trade));
          expect(choices.map((c) => c.role)).toEqual(["inHouse"]);
          return;
        }
      }
    }
    throw new Error("No vendor with expired insurance in the demo");
  });
});
