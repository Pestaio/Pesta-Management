import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/(world)/world/api/console/route";
import { DemoSource } from "@/lib/world/demo-source";
import { demoTown } from "@/lib/world/demo/portfolio";
import { parseEvent, redact } from "@/lib/world/requests/intake";

const SECRET = "s".repeat(40);
const post = (body: unknown, auth = `Bearer ${SECRET}`) =>
  POST(new Request("http://x/world/api/console", { method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify(body) }));

describe("console intake", () => {
  beforeEach(() => {
    process.env.PESTA_WORLD_INTAKE_SECRET = SECRET;
    process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
    process.env.PESTA_WORLD_PASSWORD = "a test password only";
  });
  afterEach(() => {
    delete process.env.PESTA_WORLD_INTAKE_SECRET;
    delete process.env.PESTA_WORLD_INTAKE_ORG;
    delete process.env.PESTA_WORLD_PASSWORD;
  });

  it("never keeps SSNs, card or bank numbers, passwords or door and gate codes", () => {
    const s = redact("My SSN is 123-45-6789, card 4111 1111 1111 1111, the gate code is 4821 and my password is hunter2. Leak in 2B.");
    expect(s).not.toMatch(/6789|1111|4821|hunter2/);
    expect(s).toContain("Leak in 2B.");
  });

  it("refuses what it cannot read, in plain words", () => {
    expect(parseEvent({})).toEqual({ ok: false, problem: "event_id is missing or not a plain ID." });
    expect(parseEvent({ event_id: "e1", request_id: "r1", at: "2026-12-01T10:00:00Z", step: "fly" }).ok).toBe(false);
    expect(parseEvent({ event_id: "e1", request_id: "r1", at: "2026-12-01T10:00:00Z", step: "received", channel: "fax", about: "x" }).ok).toBe(false);
  });

  it("is closed without the secret, and when the server has none", async () => {
    expect((await post({}, "Bearer wrong")).status).toBe(401);
    expect((await post({}, "")).status).toBe(401);
    delete process.env.PESTA_WORLD_INTAKE_SECRET;
    expect((await post({})).status).toBe(503);
  });

  it("is closed while World's sign-in is off, even with the right secret", async () => {
    delete process.env.PESTA_WORLD_PASSWORD;
    expect((await post({})).status).toBe(503);
  });

  it("logs a request from A to Z on the right building, once per event", async () => {
    const b = demoTown("pm-1")!.town.buildings.find((x) => x.windows.length > 8)!;
    const t = (m: number) => new Date(Date.now() - (300 - m) * 60_000).toISOString();
    const steps = [
      { step: "received", channel: "portal_photo", kind: "maintenance", from: { name: "Ana Ruiz", role: "resident" }, about: "Water under the kitchen sink. The gate code is 1234.", property: { address: b.address.toUpperCase(), zip: b.place.zip, unit: "102" }, media: [{ type: "photo", count: 2 }] },
      { step: "answered", by: { name: "Joy", agent: true } },
      { step: "work_order", by: { name: "Joy", agent: true }, problem: "Leak under kitchen sink", trade: "Plumbing" },
      { step: "dispatch", by: { name: "Joy", agent: true }, vendor: "Metro Plumbing", via: "sms", outcome: "sent" },
      { step: "dispatch", vendor: "Metro Plumbing", via: "sms", outcome: "accepted" },
      { step: "scheduled", by: "Metro Plumbing", visit_at: t(200) },
      { step: "told", by: { name: "Joy", agent: true }, to: "Ana Ruiz", via: "sms" },
      { step: "started", by: "Metro Plumbing" },
      { step: "finished", by: "Metro Plumbing" },
      { step: "told", by: { name: "Joy", agent: true }, to: "Ana Ruiz", via: "sms", message: "The leak is fixed." },
      { step: "closed" },
    ];
    for (const [i, s] of steps.entries()) {
      const r = await post({ event_id: `ev-${i}`, request_id: "call-77", at: t(i * 10), ...s });
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ ok: true, matched: true, duplicate: false });
    }
    const again = await post({ event_id: "ev-3", request_id: "call-77", at: t(30), ...steps[3] });
    expect(await again.json()).toEqual({ ok: true, matched: true, duplicate: true });

    const d = await new DemoSource().property("demo-org", b.id);
    if (!d.ok) throw new Error(d.missing);
    const q = d.value.requests![0];
    expect(q).toMatchObject({ id: "live-call-77", channel: "portalPhoto", kind: "maintenance", status: "done", title: "Leak under kitchen sink", from: "Ana Ruiz, resident", home: "102", media: ["2 photos"] });
    expect(q.log).toHaveLength(steps.length);
    expect(q.log[0].what).toBe("Sent photos in the resident portal: Water under the kitchen sink. The gate code (removed).");
    expect(q.log.map((e) => e.who)).toEqual(["Ana Ruiz, resident", "Joy, agent", "Joy, agent", "Joy, agent", "Metro Plumbing", "Metro Plumbing", "Joy, agent", "Metro Plumbing", "Metro Plumbing", "Joy, agent", "Pesta World"]);
    expect(q.log.at(-2)!.what).toBe("Told Ana Ruiz by text: The leak is fixed.");
    expect(q.log.at(-1)!.what).toBe("Closed the request.");
  });

  it("keeps a request it cannot place, without guessing a building", async () => {
    const r = await post({ event_id: "x1", request_id: "email-9", at: new Date().toISOString(), step: "received", channel: "email", kind: "leasing", about: "Is the two bed still free?", property: { address: "1 Nowhere Lane", zip: "00000" } });
    expect(await r.json()).toEqual({ ok: true, matched: false, duplicate: false });
  });
});

describe("door and gate codes, however a caller says them", () => {
  it("takes the code out and keeps the rest", () => {
    for (const said of ["The code is 4521 for the side gate.", "Keypad 1234 at the front.", "Lockbox 5512 on the rail.", "the code to the gate is #4521", "4521 is the gate code"]) {
      expect(redact(said)).not.toMatch(/4521|1234|5512/);
      expect(redact(said)).toContain("(removed)");
    }
    expect(redact("Water leak at 1203 Main St, unit 4B.")).toBe("Water leak at 1203 Main St, unit 4B.");
  });
});
