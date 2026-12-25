import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { DemoSource } from "@/lib/world/demo-source";
import { conversationsFrom } from "@/lib/world/console/conversations";
import { callerOk, heldNow, holderWords, withHolders, type HandoffMove } from "@/lib/world/handoff";
import { PgHandoffStore } from "@/lib/world/handoff-store";
import { toWire } from "@/lib/world/requests/outbox";

// Who has each conversation (handoff.ts). Made-up people and 555-01xx numbers only.

const step = (caller: string, take: boolean, at: string, by = "Dana"): HandoffMove => ({ caller, take, by, at });

describe("who has each conversation", () => {
  it("takes the newest step of each caller", () => {
    const held = heldNow([step("+13105550101", true, "2026-12-20T10:00:00Z"), step("+13105550101", false, "2026-12-20T11:00:00Z"), step("+13105550102", true, "2026-12-20T09:00:00Z", "Sam")]);
    expect([...held]).toEqual([["+13105550102", { name: "Sam", since: "2026-12-20T09:00:00Z" }]]);
  });

  it("puts the ones a person holds first, then the newest", () => {
    const base = { name: "Pat", phone: "", callBack: "", agent: "Sarah", asked: "", when: "", times: 1, callId: null, fact: null };
    const list = withHolders([{ ...base, caller: "+13105550101", at: 3 }, { ...base, caller: "+13105550102", at: 1 }, { ...base, caller: "+13105550103", at: 2 }], new Map([["+13105550102", { name: "Dana", since: "x" }]]));
    expect(list.map((c) => c.caller)).toEqual(["+13105550102", "+13105550101", "+13105550103"]);
    expect(holderWords(list[0]!)).toBe("Dana has it");
    expect(holderWords(list[1]!)).toBe("Sarah has it");
    expect(callerOk("+13105550101")).toBe(true);
    expect(callerOk("3105550101")).toBe(false);
  });

  it("makes one conversation per caller from the console's calls, a transfer counting once", () => {
    const joyLine = "+13105550190";
    const calls = [
      { id: "c3", at: "2026-12-23T18:01:00Z", agent: "Sarah", caller_number: joyLine, summary: "Wants a tour on Saturday.", caller_name: "Not given" },
      { id: "c2", at: "2026-12-23T18:00:00Z", agent: "Joy", caller_number: "+13105550111", summary: "Thanks for calling. Asked about homes for rent.", caller_name: "Pat Example", duration_sec: 50 },
      { id: "c1", at: "2026-12-20T10:00:00Z", agent: "Mike", caller_number: "+13105550111", summary: "The sink leaks.", caller_name: "Pat Example" },
      { id: "c0", at: "2026-12-20T09:00:00Z", agent: "Joy", caller_number: null, summary: "No number." },
    ];
    const list = conversationsFrom({ zone: "America/Los_Angeles", lines: [[joyLine, "Joy"]] }, calls, Date.parse("2026-12-24T00:00:00Z"));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ caller: "+13105550111", name: "Pat Example", agent: "Sarah", asked: "Wants a tour on Saturday.", times: 2, callId: "c3", callBack: "tel:+13105550111" });
  });
});

describe("conversations in the demo", () => {
  const src = new DemoSource();

  it("lists made-up conversations, takes one, hands it to the console and gives it back", async () => {
    const v = await src.conversations("demo-org", "pm-3");
    expect(v.ok && v.value.list.length).toBeGreaterThan(5);
    const first = v.ok ? v.value.list[0]! : null;
    expect(first?.heldBy).toBeNull();
    const since = Date.now() - 1;
    const took = await src.setHandoff("demo-org", { managerId: "pm-3", caller: first!.caller, take: true, by: "Demo user" });
    expect(took.ok).toBe(true);
    const after = await src.conversations("demo-org", "pm-3");
    expect(after.ok && after.value.list[0]).toMatchObject({ caller: first!.caller, heldBy: { name: "Demo user" } });
    const out = await src.outbox("demo-org", since);
    const item = out.ok ? out.value.find((a) => a.kind === "handoff") : undefined;
    expect(item && toWire(item)).toMatchObject({ kind: "handoff", caller: first!.caller, held_by: "person", person: "Demo user" });
    await src.setHandoff("demo-org", { managerId: "pm-3", caller: first!.caller, take: false, by: "Demo user" });
    const back = await src.handoffs("demo-org");
    expect(back.ok && back.value.find((m) => m.caller === first!.caller)?.take).toBe(false);
  });

  it("refuses a caller that is not in the list, another company and an unknown manager", async () => {
    expect((await src.setHandoff("demo-org", { managerId: "pm-3", caller: "+13105559999", take: true, by: "x" })).ok).toBe(false);
    expect((await src.setHandoff("demo-org", { managerId: "pm-3", caller: "not a number", take: true, by: "x" })).ok).toBe(false);
    expect((await src.conversations("other-org", "pm-3")).ok).toBe(false);
    expect((await src.conversations("demo-org", "nobody")).ok).toBe(false);
  });
});

// Against a real Postgres when one is given (WORLD_TEST_DATABASE_URL); skipped otherwise.
const url = process.env.WORLD_TEST_DATABASE_URL;
describe.skipIf(!url)("the Postgres handoff store", () => {
  const pool = new Pool({ connectionString: url });
  const store = new PgHandoffStore(pool);
  const org = `console-test-${Date.now()}`;
  afterAll(async () => {
    await pool.query("DELETE FROM world_handoffs WHERE org_id = $1", [org]);
    await pool.end();
  });

  it("keeps the newest step of each caller, and each company apart", async () => {
    await store.add(org, { caller: "+13105550101", take: true, by: "Your office" });
    await new Promise((r) => setTimeout(r, 5));
    await store.add(org, { caller: "+13105550101", take: false, by: "Your office" });
    await store.add(org, { caller: "+13105550102", take: true, by: "Your office" });
    const all = await store.latest(org);
    expect(all.ok && all.value.map((m) => [m.caller, m.take])).toEqual([["+13105550101", false], ["+13105550102", true]]);
    expect(await store.latest(`${org}-other`)).toEqual({ ok: true, value: [] });
  });
});
