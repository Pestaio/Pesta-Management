import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { PgOnCallStore } from "@/lib/world/on-call-store";
import { DemoSource } from "@/lib/world/demo-source";
import { checkOnCall, onCallSteps, phoneDigits, readOnCall, showPhone } from "@/lib/world/on-call";
import { toWire } from "@/lib/world/requests/outbox";

// Made-up people and 555 numbers only.

describe("emergency call list rules", () => {
  it("reads US phone numbers however they are typed", () => {
    expect(phoneDigits("(555) 234-5678")).toBe("5552345678");
    expect(phoneDigits("+1 555.234.5678")).toBe("5552345678");
    expect(phoneDigits("1-555-234-5678")).toBe("5552345678");
    expect(phoneDigits("234-5678")).toBeNull();
    expect(phoneDigits("055 234 5678")).toBeNull();
    expect(phoneDigits("call 5552345678")).toBeNull();
    expect(showPhone("5552345678")).toBe("(555) 234-5678");
  });

  it("checks the whole list before it is saved", () => {
    const ok = checkOnCall({ people: [{ name: "  Pat   Example ", phone: "555 234 5678" }], waitMin: 3, when: "always" });
    expect(ok).toEqual({ ok: true, value: { people: [{ name: "Pat Example", phone: "5552345678" }], waitMin: 3, when: "always" } });
    expect(checkOnCall({ people: [], waitMin: 3, when: "always" }).ok).toBe(false);
    expect(checkOnCall({ people: [{ name: "", phone: "5552345678" }], waitMin: 3, when: "always" }).ok).toBe(false);
    expect(checkOnCall({ people: [{ name: "Pat", phone: "5552345678" }], waitMin: 4, when: "always" }).ok).toBe(false);
    expect(checkOnCall({ people: [{ name: "Pat", phone: "5552345678" }], waitMin: 3, when: "sometimes" }).ok).toBe(false);
    const twice = checkOnCall({ people: [{ name: "Pat", phone: "5552345678" }, { name: "Sam", phone: "(555) 234-5678" }], waitMin: 3, when: "always" });
    expect(twice).toEqual({ ok: false, problem: "(555) 234-5678 is on the list twice." });
    const six = Array.from({ length: 6 }, (_, i) => ({ name: `Person ${i}`, phone: `55523456${10 + i}` }));
    expect(checkOnCall({ people: six, waitMin: 3, when: "always" }).ok).toBe(false);
    expect(readOnCall("not json")).toBeNull();
  });

  it("says what the agent does in plain words", () => {
    const list = { people: [{ name: "Pat", phone: "5552345678" }, { name: "Sam", phone: "5552345679" }], waitMin: 2 as const, when: "always" as const };
    expect(onCallSteps(list, "Mike")).toEqual(["Mike calls Pat first.", "No answer in 2 minutes? Mike calls Sam.", "Still nobody? Mike starts again from the top."]);
    expect(onCallSteps({ ...list, people: [list.people[0]!] }, "Mike")[1]).toBe("No answer in 2 minutes? Mike calls Pat again.");
  });
});

describe("emergency call list in the demo", () => {
  const src = new DemoSource();

  it("starts empty, saves, and hands the list to the console", async () => {
    const before = await src.onCall("demo-org", "pm-2");
    expect(before).toEqual({ ok: true, value: { list: null, saved: null, agent: "Mike" } });
    const since = Date.now() - 1;
    const saved = await src.setOnCall("demo-org", { managerId: "pm-2", list: { people: [{ name: "Pat Example", phone: "(555) 234-5678" }], waitMin: 5, when: "closed" }, by: "Demo user" });
    expect(saved.ok).toBe(true);
    const after = await src.onCall("demo-org", "pm-2");
    expect(after.ok && after.value.list?.people[0]).toEqual({ name: "Pat Example", phone: "5552345678" });
    expect(after.ok && after.value.saved?.by).toBe("Demo user");
    const out = await src.outbox("demo-org", since);
    const item = out.ok ? out.value.find((a) => a.kind === "onCall") : undefined;
    const lists = await src.onCallLists("demo-org");
    expect(lists.ok && lists.value.find((t) => t.managerId === "pm-2")?.list.waitMin).toBe(5);
    expect((await src.onCallLists("other-org")).ok).toBe(false);
    expect(item && toWire(item)).toMatchObject({ kind: "on_call", manager_id: "pm-2", call_in_order: [{ name: "Pat Example", phone: "+15552345678" }], wait_minutes: 5, when: "office_closed", after_last: "start_again" });
  });

  it("refuses a bad list, another company and an unknown manager", async () => {
    expect((await src.setOnCall("demo-org", { managerId: "pm-2", list: { people: [], waitMin: 3, when: "always" }, by: "x" })).ok).toBe(false);
    expect((await src.setOnCall("other-org", { managerId: "pm-2", list: { people: [{ name: "Pat", phone: "5552345678" }], waitMin: 3, when: "always" }, by: "x" })).ok).toBe(false);
    expect((await src.onCall("demo-org", "nobody")).ok).toBe(false);
  });
});

// Against a real Postgres when one is given (WORLD_TEST_DATABASE_URL); skipped otherwise.
const url = process.env.WORLD_TEST_DATABASE_URL;
describe.skipIf(!url)("the Postgres emergency list store", () => {
  const pool = new Pool({ connectionString: url });
  const store = new PgOnCallStore(pool);
  const org = `console-test-${Date.now()}`;
  afterAll(async () => {
    await pool.query("DELETE FROM world_on_call WHERE org_id = $1", [org]);
    await pool.end();
  });

  it("keeps the newest list of each town, and each company apart", async () => {
    expect(await store.get(org, "pm-a")).toEqual({ ok: true, value: null });
    await store.set(org, "pm-a", { people: [{ name: "Pat", phone: "5552345678" }], waitMin: 3, when: "always" }, "Your office");
    await new Promise((r) => setTimeout(r, 5));
    await store.set(org, "pm-a", { people: [{ name: "Sam", phone: "5552345679" }], waitMin: 2, when: "closed" }, "Your office");
    const a = await store.get(org, "pm-a");
    expect(a.ok && a.value?.list).toEqual({ people: [{ name: "Sam", phone: "5552345679" }], waitMin: 2, when: "closed" });
    expect(await store.get(org, "pm-b")).toEqual({ ok: true, value: null });
    expect(await store.get(`${org}-other`, "pm-a")).toEqual({ ok: true, value: null });
    const all = await store.all(org);
    expect(all.ok && all.value.map((t) => [t.managerId, t.list.people[0]?.name])).toEqual([["pm-a", "Sam"]]);
  });
});
