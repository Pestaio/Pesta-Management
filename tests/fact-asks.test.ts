import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { withAsks } from "@/lib/world/console/leasing";
import { MemoryFactAskStore, PgFactAskStore } from "@/lib/world/fact-ask-store";
import type { ClientBooking, ClientLeasingView } from "@/lib/world/model";
import { askedFacts, factAskWire, NO_FACTS } from "@/lib/world/tour-facts";

// A client's office asks the leasing agent to find out a tour's missing facts (console ask 37). Made-up data only.

const booking = (callId: string): ClientBooking => ({ key: `b-${callId}`, callId, came: "Fri, Dec 25, 9:00 AM", at: 0, afterHours: false, who: "Lena P", what: "Tour", when: null, agent: "Sarah", buildingId: null, address: null, phone: null, callBack: null, facts: NO_FACTS, factsAsked: null });

describe("asking the leasing agent for a tour's missing facts", () => {
  it("takes only real facts, once each, in the order the agent asks", () => {
    expect(askedFacts(["pets", "moveIn"])).toEqual(["moveIn", "pets"]);
    expect(askedFacts([])).toBeNull();
    expect(askedFacts(["pets", "pets"])).toBeNull();
    expect(askedFacts(["pets", "income"])).toBeNull();
    expect(askedFacts("pets")).toBeNull();
  });

  it("gives the console the call and the facts by its own names", () => {
    expect(factAskWire({ id: "a1", callId: "call_1", missing: ["moveIn", "home"], at: "2026-12-25T17:00:00.000Z" })).toEqual({ ask_id: "a1", call_id: "call_1", missing: ["move_in", "home"], asked_at: "2026-12-25T17:00:00.000Z" });
  });

  it("marks each asked tour with the day, the newest ask first, and leaves the rest", async () => {
    const store = new MemoryFactAskStore();
    await store.add("console-maple", { callId: "c1", missing: ["budget"] });
    await store.add("console-other", { callId: "c2", missing: ["pets"] });
    const view = { zone: "America/Los_Angeles", bookings: [booking("c1"), booking("c2")] } as unknown as ClientLeasingView;
    const out = withAsks(view, await store.list("console-maple"));
    expect(out.bookings[0]!.factsAsked).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/);
    expect(out.bookings[1]!.factsAsked).toBeNull();
    expect(withAsks(view, null)).toBe(view);
  });
});

// Against a real Postgres when one is given (WORLD_TEST_DATABASE_URL); skipped otherwise.
const url = process.env.WORLD_TEST_DATABASE_URL;
describe.skipIf(!url)("the Postgres store of asks", () => {
  const pool = new Pool({ connectionString: url });
  const store = new PgFactAskStore(pool);
  const org = `console-test-${Date.now()}`;
  afterAll(async () => {
    await pool.query("DELETE FROM world_fact_asks WHERE org_id = $1", [org]);
    await pool.end();
  });

  it("keeps each company's asks apart, newest first", async () => {
    const a = await store.add(org, { callId: "c1", missing: ["moveIn", "budget"] });
    expect(a.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 5));
    await store.add(org, { callId: "c2", missing: ["home"] });
    const list = await store.list(org);
    expect(list.ok && list.value.map((x) => [x.callId, x.missing])).toEqual([["c2", ["home"]], ["c1", ["moveIn", "budget"]]]);
    const other = await store.list(`${org}-x`);
    expect(other.ok && other.value).toEqual([]);
  });
});
