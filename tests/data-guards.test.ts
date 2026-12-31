import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pullConsoleCalls } from "@/lib/world/console/bridge";
import { forgetBookings, readBookings } from "@/lib/world/console/bookings";
import { conversationsFrom } from "@/lib/world/console/conversations";
import { consoleResults } from "@/lib/world/console/results";
import { consoleNeeds, consoleWorld } from "@/lib/world/console/world";
import { startOfDayIn } from "@/lib/world/dates";
import { needOf, parseEvent, Journal } from "@/lib/world/requests/intake";
import { consoleAnswer } from "./support/console-answer";

// What happens to a client's data when the voice console is busy, slow, or answers only in part. Made-up clients only.

const env = (slug: string) => ({
  PESTA_WORLD_PASSWORD: "correct horse battery",
  PESTA_CONSOLE_URL: "https://console.example.com",
  PESTA_CONSOLE_MCP_KEY: "pk_staff_test-abcdefghijkl",
  PESTA_CONSOLE_CLIENTS: slug,
}) as unknown as NodeJS.ProcessEnv;
const NOW = Date.parse("2026-12-18T18:00:00Z");
const MIN = 60_000;
type Call = Record<string, unknown> & { id: string; at: string };
type Args = { since?: string; until?: string; kind?: string; limit?: number };

/** A console that pages list_calls as the real one does: newest first, up to 100, from `since` to before `until`. */
function fakeConsole(x: { calls: () => Call[]; down?: (tool: string, args: Args) => boolean; tools?: Record<string, (a: Args) => unknown> }) {
  const asked: { tool: string; args: Args }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const tool: string = body.params.name;
    const args: Args = body.params.arguments;
    asked.push({ tool, args });
    if (x.down?.(tool, args)) return new Response("busy", { status: 503 });
    if (tool === "list_calls") {
      const page = x.calls().filter((c) => (!args.since || c.at >= args.since) && (!args.until || c.at < args.until)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100);
      return consoleAnswer(body.id, tool, page);
    }
    const base: Record<string, unknown> = { get_client: { name: "Made Up Homes", office_hours: "Mon-Fri 09:00-17:00 America/Los_Angeles", properties: ["120 Main St, Springfield, CA 94110"] }, list_agents: [{ name: "Joy", status: "live" }], call_stats: { minutes: 10 }, list_messages: { waiting: [] }, mirror_pms_status: { stored: null }, get_rules_and_facts: { text: "" } };
    return consoleAnswer(body.id, tool, x.tools?.[tool]?.(args) ?? base[tool] ?? null);
  }));
  return asked;
}
const quiet = (n: number, from: number, step: number): Call[] => Array.from({ length: n }, (_, i) => ({ id: `q${from}-${i}`, at: new Date(from - i * step).toISOString(), agent: "Joy", summary: "Asked when rent is due" }));

afterEach(() => vi.unstubAllGlobals());

describe("a client's board", () => {
  it("keeps an emergency its whole day, however many people called since", async () => {
    const calls = [...quiet(260, NOW - MIN, 4 * MIN), { id: "fire", at: new Date(NOW - 20 * 60 * MIN).toISOString(), agent: "Mike", urgent: true, summary: "Smoke in the hallway", property: "120 Main St, Springfield, CA 94110" }];
    fakeConsole({ calls: () => calls });
    const w = await consoleWorld("console-busy-homes", env("busy-homes"), NOW);
    if (!w.ok) throw new Error(w.missing);
    const b = w.value.town.buildings[0]!;
    expect(w.value.journal.forProperty(b.id).map((r) => r.id)).toEqual(["call-fire"]);
    expect(w.value.callsProblem).toBeNull();
  });

  it("shows the last read for a few minutes when the console is down, then says the calls could not be read", async () => {
    let down = false;
    fakeConsole({ calls: () => quiet(2, NOW - MIN, MIN), down: (t) => down && t === "list_calls" });
    const at = (ms: number) => consoleWorld("console-down-homes", env("down-homes"), NOW + ms);
    expect((await at(0)).ok).toBe(true);
    down = true;
    const soon = await at(2 * MIN);
    expect(soon.ok && soon.value.callsProblem).toBeNull();
    const late = await at(30 * MIN);
    expect(late.ok && late.value.callsProblem).toContain("could not be read");
  });

  it("keeps the same street address in two cities as two buildings, and never guesses which one a call is about", async () => {
    const rental = (Id: number, city: string, zip: string) => ({ data: { Id, IsActive: true, Name: `P${Id}`, NumberUnits: 2, Address: { AddressLine1: "100 Main St", City: city, State: "CA", PostalCode: zip } } });
    const units = [1, 2].map((p) => ({ data: { Id: p * 10, PropertyId: p, UnitNumber: "1", IsUnitOccupied: true } }));
    const say = (id: string, property: string) => ({ id, at: new Date(NOW - MIN).toISOString(), agent: "Mike", urgent: true, summary: "Water on the floor", property });
    fakeConsole({
      calls: () => [say("a", "100 Main St, Oakdale, CA 95361"), say("b", "100 Main St, Springfield, CA"), say("c", "100 Main St")],
      tools: { get_client: () => ({ name: "Made Up Homes", properties: [] }), mirror_pms_status: () => ({ stored: { rental: 2 } }), get_rules_and_facts: () => ({ text: "" }), export_pms: (a) => ({ records: a.kind === "rental" ? [rental(1, "Springfield", "94110"), rental(2, "Oakdale", "95361")] : a.kind === "unit" ? units : [], next_offset: null }) },
    });
    const w = await consoleWorld("console-twin-homes", env("twin-homes"), NOW);
    if (!w.ok) throw new Error(w.missing);
    expect(w.value.town.buildings.map((b) => [b.address, b.place.city])).toEqual([["100 Main St", "Springfield"], ["100 Main St", "Oakdale"]]);
    const [one, two] = w.value.town.buildings;
    expect(one!.id).not.toBe(two!.id);
    expect(w.value.journal.forProperty(two!.id).map((r) => r.id)).toEqual(["call-a"]);
    expect(w.value.journal.forProperty(one!.id).map((r) => r.id)).toEqual(["call-b"]);
    expect(w.value.journal.unmatched().map((r) => r.id)).toEqual(["call-c"]);
    expect(await consoleNeeds("console-nobody", "office")).toMatchObject({ ok: false });
  });
});

describe("calls read page by page", () => {
  const link = { url: "https://console.example.com/api/mcp", key: "pk_staff_test-abcdefghijkl", org: "gap-homes" };
  beforeEach(() => forgetBookings());

  it("fills the hole a failed second page leaves, instead of losing those bookings for good", async () => {
    const old = quiet(30, NOW - 10 * 24 * 60 * MIN, 60 * MIN);
    let calls: Call[] = old;
    let fail = false;
    fakeConsole({ calls: () => calls, down: (t, a) => fail && t === "list_calls" && !!a.until });
    expect(await readBookings(link, "gap-homes", NOW)).toMatchObject({ ok: true, complete: true });
    // 250 new calls, every one a booking; only the first page of them can be read.
    calls = [...quiet(250, NOW, MIN).map((c) => ({ ...c, booking: { what: "Tour" } })), ...old];
    fail = true;
    await readBookings(link, "gap-homes", NOW + 2 * MIN);
    fail = false;
    const r = await readBookings(link, "gap-homes", NOW + 4 * MIN);
    expect(r.ok && r.calls).toHaveLength(250);
    expect(r).toMatchObject({ complete: true, first: old.at(-1)!.at });
  });

  it("sees a call that was filed differently after it was first read", async () => {
    const call: Call = { id: "x", at: new Date(NOW - 120 * MIN).toISOString(), agent: "Sarah" };
    const calls: Call[] = [{ id: "y", at: new Date(NOW - 60 * MIN).toISOString(), agent: "Joy" }, call];
    fakeConsole({ calls: () => calls });
    expect(await readBookings(link, "gap-homes", NOW)).toMatchObject({ calls: [] });
    call.booking = { what: "Tour" };
    const r = await readBookings(link, "gap-homes", NOW + 2 * MIN);
    expect(r.ok && r.calls.map((c) => c.id)).toEqual(["x"]);
  });

  it("never shows part of a week as the whole week", async () => {
    fakeConsole({ calls: () => quiet(300, NOW - MIN, 20 * MIN), down: (t, a) => t === "list_calls" && !!a.until && a.until < new Date(NOW - 60 * 60 * MIN).toISOString() });
    const r = await consoleResults("console-week-homes", "office", env("week-homes"), NOW);
    expect(r).toMatchObject({ ok: false, missing: expect.stringContaining("Not every call") });
  });

  it("brings in the calls a stopped pull missed on the next pull", async () => {
    const calls = quiet(150, NOW - MIN, MIN);
    let fail = true;
    fakeConsole({ calls: () => calls, down: (t, a) => fail && t === "list_calls" && !!a.until });
    const seen = new Set<string>();
    const record = async (e: { requestId: string }) => {
      const duplicate = seen.has(e.requestId);
      seen.add(e.requestId);
      return { ok: true as const, value: { matched: false, duplicate } };
    };
    const one = { ...env("pull-homes"), PESTA_CONSOLE_ORG: "pull-homes", PESTA_CONSOLE_WORLD_ORG: "demo-org" } as unknown as NodeJS.ProcessEnv;
    const first = await pullConsoleCalls("demo-org", record as never, NOW, one);
    expect(first.ok).toBe(true);
    fail = false;
    await pullConsoleCalls("demo-org", record as never, NOW + MIN, one);
    expect(seen.size).toBe(150);
  });
});

describe("who needs a person", () => {
  it("puts a job back when the vendor says no after being sent it", () => {
    const j = new Journal();
    const add = (i: number, step: Record<string, unknown>) => {
      const p = parseEvent({ event_id: `e${i}`, request_id: "r1", at: new Date(NOW - (60 - i) * MIN).toISOString(), ...step }, NOW);
      if (!p.ok) throw new Error(p.problem);
      j.add(p.event, "b1");
    };
    const need = () => needOf(j.get("r1")!, { id: "b1", address: "120 Main St" }, null, NOW)?.kind ?? null;
    add(0, { step: "received", channel: "call", kind: "maintenance", from: { name: "Ana Ruiz", role: "resident" }, about: "The sink leaks" });
    expect(need()).toBe("nobodyOnIt");
    add(1, { step: "dispatch", vendor: "Metro Plumbing", via: "sms", outcome: "sent" });
    expect(need()).toBeNull();
    add(2, { step: "dispatch", vendor: "Metro Plumbing", via: "sms", outcome: "declined" });
    expect(need()).toBe("nobodyOnIt");
    add(3, { step: "dispatch", vendor: "Ash Plumbing", via: "sms", outcome: "accepted" });
    expect(need()).toBeNull();
  });
});

describe("counting talks and days", () => {
  it("counts a call that was passed on once, also when it is not the newest talk", () => {
    const joy = "+13105550190";
    const pat = "+13105550111";
    const calls = [
      { id: "c4", at: "2026-12-24T10:00:00Z", agent: "Joy", caller_number: pat, summary: "Asked about parking." },
      { id: "c3", at: "2026-12-23T18:01:00Z", agent: "Sarah", caller_number: joy, summary: "Wants a tour." },
      { id: "c2", at: "2026-12-23T18:00:00Z", agent: "Joy", caller_number: pat, summary: "Asked about homes for rent.", duration_sec: 50 },
    ];
    const list = conversationsFrom({ zone: "America/Los_Angeles", lines: [[joy, "Joy"]] }, calls, Date.parse("2026-12-25T00:00:00Z"));
    expect(list.map((c) => c.times)).toEqual([2]);
  });

  it("finds midnight on the days the clocks change", () => {
    const start = startOfDayIn("America/Los_Angeles");
    expect(new Date(start(Date.parse("2027-03-14T20:00:00Z"))).toISOString()).toBe("2027-03-14T08:00:00.000Z");
    expect(new Date(start(Date.parse("2026-11-01T20:00:00Z"))).toISOString()).toBe("2026-11-01T07:00:00.000Z");
    expect(new Date(start(NOW)).toISOString()).toBe("2026-12-18T08:00:00.000Z");
  });
});
