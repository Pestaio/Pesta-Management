import { describe, expect, it } from "vitest";
import { DemoSource } from "@/lib/world/demo-source";
import { demoDetail } from "@/lib/world/demo/detail";
import { demoProperty, demoTown } from "@/lib/world/demo/portfolio";
import { NEED_ORDER } from "@/lib/world/model";
import { parseEvent } from "@/lib/world/requests/intake";

const src = new DemoSource();
const send = async (body: Record<string, unknown>) => {
  const p = parseEvent({ at: new Date().toISOString(), ...body });
  if (!p.ok) throw new Error(p.problem);
  return src.recordConsoleEvent("demo-org", p.event);
};

describe("needs you now", () => {
  it("tells the same story as the building cards, most urgent first", async () => {
    const r = await src.needs("demo-org", "pm-1");
    if (!r.ok) throw new Error(r.missing);
    const kinds = r.value.map((n) => NEED_ORDER.indexOf(n.kind));
    expect(kinds).toEqual([...kinds].sort((a, b) => a - b));
    const t = demoTown("pm-1")!.town;
    let ems = 0;
    let fresh = 0;
    for (const b of t.buildings) {
      const d = demoDetail(demoProperty(b.id)!, t.timeZone);
      ems += d.sections.find((s) => s.key === "emergencies")!.rows.length;
      fresh += d.sections.find((s) => s.key === "workOrders")!.rows.filter((row) => row.cells[2] === "New").length;
    }
    expect(r.value.filter((n) => n.kind === "emergency").length).toBe(ems);
    expect(r.value.filter((n) => n.kind === "nobodyOnIt").length).toBe(fresh);
    for (const n of r.value) {
      expect(n.what).not.toMatch(/ - |\bbots?\b|undefined|null/i);
      expect(n.buildingId && t.buildings.some((b) => b.id === n.buildingId)).toBe(true);
    }
  });

  it("adds what the console sends, and drops it once someone is on it", async () => {
    const b = demoTown("pm-3")!.town.buildings[5];
    const has = async (id: string) => {
      const r = await src.needs("demo-org", "pm-3");
      if (!r.ok) throw new Error(r.missing);
      return r.value.find((n) => n.id === id) ?? null;
    };
    await send({ event_id: "n1", request_id: "needs-1", step: "received", channel: "call", kind: "maintenance", from: { name: "Lee Park", role: "resident" }, about: "Oven will not turn on", property: { address: b.address, zip: b.place.zip, unit: "2" } });
    expect(await has("live-needs-1")).toMatchObject({ kind: "nobodyOnIt", buildingId: b.id, what: "Oven will not turn on in Unit 2. Pick who fixes it." });
    await send({ event_id: "n2", request_id: "needs-1", step: "dispatch", by: { name: "Joy", agent: true }, vendor: "Sunrise Appliance Repair", via: "sms", outcome: "sent" });
    expect(await has("live-needs-1")).toBeNull();

    await send({ event_id: "n3", request_id: "needs-2", step: "received", channel: "email", kind: "question", from: { name: "Kim Ito", role: "lead" }, about: "Do you allow cats", property: { address: "9 Nowhere Rd", zip: "00000" } });
    expect(await has("live-needs-2")).toMatchObject({ kind: "noBuilding", buildingId: null, what: "Kim Ito, new lead asked: Do you allow cats. Find the building in the console." });
  });
});
