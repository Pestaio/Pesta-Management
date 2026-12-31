import { afterEach, describe, expect, it, vi } from "vitest";
import { consoleNeeds, consoleProperty, consoleSlugOf, consoleWorld, EMERGENCY_HOURS, propertyOf, sameAddress } from "@/lib/world/console/world";
import { consoleAnswer } from "./support/console-answer";
import { addCounts, countWindows, EMPTY_COUNTS, HOMES_NOT_KNOWN } from "@/lib/world/model";
import { homeCount, homesGap, homesIn, homesShort } from "@/components/world/board/words";

// Made-up settings and a made-up client only.
const ENV = {
  PESTA_WORLD_PASSWORD: "correct horse battery",
  PESTA_CONSOLE_URL: "https://console.example.com",
  PESTA_CONSOLE_MCP_KEY: "pk_staff_test-abcdefghijkl",
  PESTA_CONSOLE_CLIENTS: "oak-homes,elm-homes,ash-homes",
} as unknown as NodeJS.ProcessEnv;
const NOW = Date.parse("2026-12-18T18:00:00Z");

const TOOLS: Record<string, unknown> = {
  get_client: { name: "Oak Homes", office_hours: "Mon-Fri 09:00-17:00 America/Los_Angeles", properties: ["120 Main St., Springfield, CA 94110", "8 Oak Ct, Springfield, CA 94112", "120 main st, Springfield, CA 94110", ""] },
  list_agents: [{ name: "Joy", job: "Reception", status: "live" }, { name: "Mike", job: "Maintenance", status: "draft" }],
  list_calls: [
    { id: "k1", at: "2026-12-18T17:00:00Z", agent: "Mike", urgent: true, summary: "Water coming through the ceiling", property: "120 Main St, Springfield, CA 94110", unit: "3A" },
    { id: "k2", at: "2026-12-18T16:00:00Z", agent: "Joy", summary: "Asked when rent is due" },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe("a client's World from the console", () => {
  it("reads property lines", () => {
    expect(propertyOf("120 Main St, Springfield, CA 94110")).toEqual({ address: "120 Main St", city: "Springfield", state: "CA", zip: "94110" });
    expect(propertyOf("8 Oak Ct")).toEqual({ address: "8 Oak Ct", city: null, state: null, zip: null });
    expect(sameAddress("120 Main St.")).toBe(sameAddress("120  main st"));
  });

  it("opens only picked clients, and only with the sign-in on", async () => {
    expect(await consoleSlugOf("console-oak-homes", ENV)).toBe("oak-homes");
    expect(await consoleSlugOf("console-someone-else", ENV)).toBeNull();
    expect(await consoleSlugOf("demo-org", ENV)).toBeNull();
    expect(await consoleSlugOf("console-oak-homes", { ...ENV, PESTA_WORLD_PASSWORD: "" } as NodeJS.ProcessEnv)).toBeNull();
  });

  it("builds the town from the console: buildings, calls on them, live agents, nothing guessed", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.params.arguments.org).toBe("oak-homes");
      const v = TOOLS[body.params.name];
      return consoleAnswer(body.id, body.params.name, v);
    }));
    const w = await consoleWorld("console-oak-homes", ENV, NOW);
    if (!w.ok) throw new Error(w.missing);
    const t = w.value.town;
    expect(t.manager.name).toBe("Oak Homes");
    expect(t.timeZone).toBe("America/Los_Angeles");
    // The same address twice is one building; a blank line is none.
    expect(t.buildings.map((b) => b.address)).toEqual(["120 Main St.", "8 Oak Ct"]);
    // Homes, type and landlord are not in the console: missing, not made up.
    expect(t.buildings.every((b) => b.windows === HOMES_NOT_KNOWN && b.kind === null && b.yearBuilt === null)).toBe(true);
    // No count of homes may be shown as a number for these buildings.
    const c = t.buildings.map((b) => countWindows(b.windows)).reduce(addCounts, EMPTY_COUNTS);
    expect(c).toEqual({ ...EMPTY_COUNTS, unsure: t.buildings.length });
    expect(homeCount(c, c.total)).toBe("Not known");
    expect(homesIn(c)).toBe("homes not known");
    expect(homesShort(c)).toBe("homes not known");
    expect(homesGap(c)).toBe("");
    expect(homeCount({ total: 12, unsure: 0 }, 12)).toBe("12");
    // One building with no count does not hide the others: they are counted, and the gap is said.
    const some = addCounts(c, countWindows("ooor"));
    expect(homeCount(some, some.total)).toBe("4");
    expect(homesIn(some)).toBe("4 homes, 2 buildings not known");
    expect(homesShort(some)).toBe("4+ homes");
    expect(homesIn({ total: 1, unsure: 1 })).toBe("1 home, 1 building not known");
    expect(homesIn({ total: 1, unsure: 0 })).toBe("1 home");
    const main = t.buildings[0];
    expect(w.value.journal.forProperty(main.id).map((r) => r.id)).toEqual(["call-k1"]);
    expect(w.value.journal.unmatched().map((r) => r.id)).toEqual(["call-k2"]);
    expect(w.value.agents).toEqual([{ name: "Joy", role: "Reception" }]);
  });

  it("counts a draft agent whose line rings it, and keeps an emergency on the board for a day only", async () => {
    const hour = 3_600_000;
    const at = (h: number) => new Date(Date.now() - h * hour).toISOString();
    const tools: Record<string, unknown> = {
      get_client: { name: "Ash Homes", properties: ["8 Elm Ct, Springfield, CA 94112"], phone_numbers: [{ number: "+15555550122", rings: "Sarah" }] },
      list_agents: [
        { name: "Sarah", job: "Leasing", status: "draft", phone_numbers: ["+15555550122"] },
        { name: "Mike", job: "Maintenance", status: "paused", phone_numbers: ["+15555550122"] },
      ],
      list_calls: [
        { id: "n1", at: at(3), agent: "Joy", call_type: "transferred", summary: "Thanks for calling. Someone is stuck in the elevator at 8 Elm Ct in Springfield.", property: null },
        { id: "e1", at: at(2), agent: "Joy", urgent: true, summary: "Smell of gas in the hallway", property: "8 Elm Ct, Springfield, CA 94112" },
        { id: "e2", at: at(EMERGENCY_HOURS + 1), agent: "Joy", urgent: true, summary: "Smoke in the stairwell", property: "8 Elm Ct, Springfield, CA 94112" },
      ],
    };
    vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      return consoleAnswer(body.id, body.params.name, tools[body.params.name]);
    }));
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v as string);
    const w = await consoleWorld("console-ash-homes");
    if (!w.ok) throw new Error(w.missing);
    expect(w.value.agents).toEqual([{ name: "Sarah", role: "Leasing" }]);
    const needs = await consoleNeeds("console-ash-homes", "office");
    if (!needs.ok) throw new Error(needs.missing);
    expect(needs.value.filter((n) => n.kind === "emergency").map((n) => n.what)).toEqual([expect.stringContaining("Smell of gas")]);
    // The older one is still in the building's calls.
    expect(w.value.journal.forProperty(w.value.town.buildings[0].id).map((r) => r.id).sort()).toEqual(["call-e1", "call-e2", "call-n1"]);
    // Placed from the address the caller said, so it is not in Needs you now as a call with no building.
    expect(needs.value.some((n) => n.kind === "noBuilding")).toBe(false);
    // On the building card only the new one sounds the alarm.
    const card = await consoleProperty("console-ash-homes", w.value.town.buildings[0].id);
    if (!card.ok) throw new Error(card.missing);
    expect((card.value.requests ?? []).filter((q) => q.kind === "emergency").map((q) => [q.title.slice(0, 9), Boolean(q.quiet)]).sort()).toEqual([["Smell of ", false], ["Smoke in ", true]]);
    vi.unstubAllEnvs();
  });

  it("never shows a console that did not answer as a quiet board, and asks again next time", async () => {
    let callsDown = true;
    vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (body.params.name === "list_calls" && callsDown) return new Response("busy", { status: 503 });
      return consoleAnswer(body.id, body.params.name, TOOLS[body.params.name]);
    }));
    const first = await consoleWorld("console-elm-homes", ENV, NOW);
    if (!first.ok) throw new Error(first.missing);
    expect(first.value.callsProblem).toContain("could not be read");
    expect(first.value.journal.unmatched()).toEqual([]);
    callsDown = false;
    const next = await consoleWorld("console-elm-homes", ENV, NOW + 1000);
    if (!next.ok) throw new Error(next.missing);
    expect(next.value.callsProblem).toBeNull();
    expect(next.value.journal.unmatched().map((r) => r.id)).toEqual(["call-k2"]);
  });
});

describe("reading a client's World when many parts of a page ask at once", () => {
  // A made-up client with its buildings only in the console's copy of its property system.
  const env = { ...ENV, PESTA_CONSOLE_CLIENTS: "birch-homes" } as unknown as NodeJS.ProcessEnv;
  const rental = { data: { Id: 7, IsActive: true, Name: "The Birches", NumberUnits: 4, Address: { AddressLine1: "40 Birch Rd", City: "Springfield", State: "IL", PostalCode: "62701" } } };
  const tools: Record<string, (args: { kind?: string }) => unknown> = {
    get_client: () => ({ name: "Birch Homes", properties: [] }),
    list_agents: () => [],
    list_calls: () => [],
    get_rules_and_facts: () => ({ text: "" }),
    mirror_pms_status: () => ({ stored: { rental: 1 } }),
    export_pms: (args) => ({ records: args.kind === "rental" ? [rental] : [], next_offset: null }),
  };

  it("reads the console once for all of them, and a failed read is not kept as a town with no buildings", async () => {
    let fail = true;
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      asked.push(body.params.name);
      if (body.params.name === "mirror_pms_status" && fail) return new Response("busy", { status: 503 });
      return consoleAnswer(body.id, body.params.name, tools[body.params.name]?.(body.params.arguments) ?? null);
    }));
    const first = await Promise.all(Array.from({ length: 5 }, () => consoleWorld("console-birch-homes", env, NOW)));
    // Five parts of the page, one read of the console.
    expect(asked.filter((n) => n === "get_client")).toHaveLength(1);
    expect(first.every((w) => w.ok && w.value.town.buildings.length === 0)).toBe(true);
    // The copy answers again: half a minute on, the buildings are there (the failed read was not kept for ten minutes).
    fail = false;
    const later = await consoleWorld("console-birch-homes", env, NOW + 31_000);
    if (!later.ok) throw new Error(later.missing);
    expect(later.value.town.buildings.map((b) => b.address)).toEqual(["40 Birch Rd"]);
  });
});
