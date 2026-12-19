import { afterEach, describe, expect, it, vi } from "vitest";
import { callEvents, kindOf, nameOf, placeOf, spoken } from "@/lib/world/console/calls";
import { callConsoleTool, consoleLink, listOf } from "@/lib/world/console/mcp";
import { consoleStatus, pullConsoleCalls } from "@/lib/world/console/bridge";
import { DemoSource } from "@/lib/world/demo-source";
import { demoTown } from "@/lib/world/demo/portfolio";
import { consoleAnswer } from "./support/console-answer";

const NOW = Date.parse("2026-12-18T18:00:00Z");
// A made-up key shape, never a real one.
const KEY = "pk_test_abcdefghijklmnop";
const ENV = { PESTA_CONSOLE_URL: "https://console.example.com", PESTA_CONSOLE_MCP_KEY: KEY, PESTA_WORLD_PASSWORD: "a test password only" } as unknown as NodeJS.ProcessEnv;

/** A fake console MCP server: answers tools/call with what `tools` says. */
function fakeConsole(tools: Record<string, unknown>, status = 200) {
  const seen: { name: string; args: Record<string, unknown>; auth: string | null }[] = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    expect(String(url)).toBe("https://console.example.com/api/mcp");
    const body = JSON.parse(String(init?.body));
    const headers = init?.headers as Record<string, string>;
    seen.push({ name: body.params.name, args: body.params.arguments, auth: headers.authorization ?? null });
    if (status !== 200) return new Response("no", { status });
    const v = tools[body.params.name];
    if (v instanceof Error) return Response.json({ jsonrpc: "2.0", id: body.id, result: { isError: true, content: [{ type: "text", text: v.message }] } });
    return consoleAnswer(body.id, body.params.name, v);
  });
  return { f, seen };
}

afterEach(() => vi.unstubAllGlobals());

describe("console calls into World's log", () => {
  it("sorts calls by what they were about", () => {
    expect(kindOf({ urgent: true })).toBe("emergency");
    expect(kindOf({ filed_as: "work_order", summary: "Resident is locked out of her apartment." })).toBe("emergency");
    expect(kindOf({ filed_as: "work_order" })).toBe("maintenance");
    expect(kindOf({ filed_as: "lead" })).toBe("leasing");
    expect(kindOf({ caller_type: "prospect" })).toBe("leasing");
    expect(kindOf({ call_type: "rent payment" })).toBe("rent");
    expect(kindOf({ filed_as: "spam" })).toBe("other");
    expect(kindOf({})).toBe("question");
  });

  it("reads an address and ZIP only when both are there", () => {
    expect(placeOf("120 Main St, Springfield, CA 94110")).toEqual({ address: "120 Main St", zip: "94110" });
    expect(placeOf("Main St, CA 94110")).toBeNull();
    expect(placeOf("120 Main St")).toBeNull();
    expect(placeOf(null)).toBeNull();
  });

  it("turns a call into received, answered and work order steps, without the caller's number", () => {
    const ev = callEvents(
      { id: "c1", at: "2026-12-18T03:10:00Z", agent: "Mike", channel: "voice", filed_as: "work_order", summary: "Kitchen sink leaking under the cabinet", caller_name: "Ana R", caller_type: "resident", property: "120 Main St, Springfield, CA 94110", unit: "4B", caller_number: "+15555550123" } as never,
      NOW,
    );
    expect(ev.map((e) => e.step)).toEqual(["received", "answered", "work_order"]);
    expect(ev[0]).toMatchObject({ requestId: "call-c1", channel: "call", kind: "maintenance", property: { address: "120 Main St", zip: "94110", unit: "4B" } });
    expect(ev[1]).toMatchObject({ by: "Mike", byAgent: true });
    expect(JSON.stringify(ev)).not.toContain("5555550123");
  });

  it("takes codes and card numbers out, like any posted event", () => {
    const ev = callEvents({ id: "c2", at: "2026-12-18T03:10:00Z", summary: "Gate code is 4417, card 4111 1111 1111 1111" }, NOW);
    expect(ev).toHaveLength(1);
    expect(JSON.stringify(ev)).not.toMatch(/4417|4111 1111/);
  });

  it("leaves the agent's greeting out of a call's title, and a word for no name out of the caller", () => {
    expect(spoken("- Thanks for calling Elm Homes. This is Joy, a virtual assistant on a recorded line. How can I help? Locked out. Which building?")).toBe("Locked out. Which building?");
    expect(spoken("This call may be monitored or recorded for quality assurance purposes. Our guest has been locked out.")).toBe("Our guest has been locked out.");
    expect(spoken("- Thanks for calling Elm Homes. This is Joy, a virtual assistant on a recorded line. How can I help? Just checking you're still there.")).toBeNull();
    expect(spoken("Leak under the sink in 4B.")).toBe("Leak under the sink in 4B.");
    expect([nameOf("Not given"), nameOf("unknown"), nameOf(" Ana Ruiz ")]).toEqual([null, null, "Ana Ruiz"]);
  });

  it("closes a call nobody spoke on, but never an emergency", () => {
    const at = "2026-03-02T10:00:00Z";
    const silent = callEvents({ id: "s1", at, agent: "Joy", call_type: "no_contact", outcome: "unresolved", summary: "Thanks for calling. How can I help?" });
    expect(silent.map((e) => e.step)).toEqual(["received", "answered", "closed"]);
    expect(silent[0].about).toBe("A call to the office");
    const urgent = callEvents({ id: "s2", at, agent: "Joy", call_type: "no_contact", urgent: true, summary: "Smoke" });
    expect(urgent.map((e) => e.step)).toEqual(["received", "answered"]);
  });

  it("writes a booked tour as a note, and skips calls it cannot date or name", () => {
    const ev = callEvents({ id: "c3", at: "2026-12-18T03:10:00Z", agent: "Sarah", filed_as: "booked", booking: { what: "Tour of a 2 bed", when_text: "Sat 10am" } }, NOW);
    expect(ev.at(-1)).toMatchObject({ step: "note", text: "Booked: Tour of a 2 bed, Sat 10am." });
    expect(callEvents({ id: "c4" }, NOW)).toEqual([]);
    expect(callEvents({ id: "bad id!", at: "2026-12-18T03:10:00Z" }, NOW)).toEqual([]);
    expect(callEvents({ id: "c5", at: "not a time" }, NOW)).toEqual([]);
  });
});

describe("the console's MCP server", () => {
  it("needs both settings and a key that looks like a console key", () => {
    expect(consoleLink({} as NodeJS.ProcessEnv)).toBeNull();
    expect(consoleLink({ PESTA_CONSOLE_URL: "https://console.example.com", PESTA_CONSOLE_MCP_KEY: "hello" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(consoleLink({ PESTA_CONSOLE_URL: "http://console.example.com", PESTA_CONSOLE_MCP_KEY: KEY } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(consoleLink(ENV)).toEqual({ url: "https://console.example.com", key: KEY, org: null });
    // Console keys are base64url, so they may hold a dash.
    expect(consoleLink({ ...ENV, PESTA_CONSOLE_MCP_KEY: "pk_test_ab-cd_efgh-ijkl" } as NodeJS.ProcessEnv)?.key).toBe("pk_test_ab-cd_efgh-ijkl");
  });

  it("unwraps answers and turns failures into plain sentences without the key", async () => {
    const link = consoleLink(ENV)!;
    const ok = fakeConsole({ list_calls: [{ id: "a" }], get_client: { name: "Pesta Property Management" } });
    const calls = await callConsoleTool(link, "list_calls", {}, ok.f as typeof fetch);
    // The console puts each list under its name; listOf finds it, and a bare list or nothing at all works too.
    expect(calls).toEqual({ ok: true, value: { calls: [{ id: "a" }] } });
    expect(listOf(calls, "calls")).toEqual([{ id: "a" }]);
    expect(listOf({ ok: true, value: [{ id: "b" }] }, "calls")).toEqual([{ id: "b" }]);
    expect(listOf({ ok: true, value: { agents: [] } }, "calls")).toEqual([]);
    expect(listOf({ ok: false, problem: "x" }, "calls")).toEqual([]);
    // A null or a stray word in a list is never read as a row.
    expect(listOf({ ok: true, value: { calls: [null, "x", [1], { id: "c" }] } }, "calls")).toEqual([{ id: "c" }]);
    // An empty answer is a failure, never "nothing happened".
    const empty = (async () => Response.json({ jsonrpc: "2.0", id: 1, result: { structuredContent: null, content: [{ type: "text", text: "null" }] } })) as typeof fetch;
    expect(await callConsoleTool(link, "get_client", {}, empty)).toMatchObject({ ok: false, problem: expect.stringContaining("empty") });
    expect(await callConsoleTool(link, "get_client", {}, ok.f as typeof fetch)).toEqual({ ok: true, value: { name: "Pesta Property Management" } });
    expect(ok.seen[0].auth).toBe(`Bearer ${KEY}`);

    const denied = await callConsoleTool(link, "get_client", {}, fakeConsole({}, 401).f as typeof fetch);
    expect(denied.ok).toBe(false);
    expect(JSON.stringify(denied)).not.toContain(KEY);
    const slow = await callConsoleTool(link, "get_client", {}, fakeConsole({}, 429).f as typeof fetch);
    expect(slow).toMatchObject({ ok: false, problem: expect.stringContaining("slow down") });
    const refused = await callConsoleTool(link, "call_stats", {}, fakeConsole({ call_stats: new Error("That needs the read scope.") }).f as typeof fetch);
    expect(refused).toEqual({ ok: false, problem: "That needs the read scope." });
    const down = await callConsoleTool(link, "get_client", {}, (async () => { throw new Error("ECONNRESET"); }) as typeof fetch);
    expect(down).toMatchObject({ ok: false, problem: expect.stringContaining("did not answer") });
  });
});

describe("World and the console together", () => {
  it("says plainly when it is not connected", async () => {
    const s = await consoleStatus("demo-org", null, {} as NodeJS.ProcessEnv);
    expect(s.connected).toBe(false);
    expect(s.why).toMatch(/not connected/);
    const p = await pullConsoleCalls("demo-org", async () => ({ ok: true, value: { matched: false, duplicate: false } }), NOW, {} as NodeJS.ProcessEnv);
    expect(p.ok).toBe(false);
    const other = await consoleStatus("another-org", null, { ...ENV, PESTA_WORLD_INTAKE_ORG: "demo-org" } as NodeJS.ProcessEnv);
    expect(other.why).toMatch(/not linked/);
  });

  it("shows the console's week in plain words", async () => {
    const { f } = fakeConsole({ get_client: { name: "Pesta Property Management" }, call_stats: { calls: 42, minutes: 130, messages_waiting: 3, by_outcome: { resolved: 30, work_order: 8, tour_booked: 4, spam: 0 } } });
    vi.stubGlobal("fetch", f);
    const s = await consoleStatus("demo-org", "America/Los_Angeles", ENV);
    expect(s).toMatchObject({ connected: true, company: "Pesta Property Management", week: { calls: 42, minutes: 130, waiting: 3 } });
    expect(s.week?.outcomes).toEqual([{ word: "Answered", count: 30 }, { word: "Work order", count: 8 }, { word: "Tour booked", count: 4 }]);
  });

  it("brings calls onto their buildings once, and counts the ones it already had", async () => {
    const b = demoTown("pm-1")!.town.buildings[0];
    const at = new Date(NOW - 3_600_000).toISOString();
    const calls = [
      { id: "mcp-t1", at, agent: "Joy", summary: "Heater not working", filed_as: "work_order", property: `${b.address}, ${b.place.city ?? "City"}, CA ${b.place.zip}` },
      { id: "mcp-t2", at, agent: "Sarah", caller_type: "prospect", summary: "Asked if a 2 bed is free" },
      { id: "", at },
    ];
    const { f, seen } = fakeConsole({ list_calls: calls });
    vi.stubGlobal("fetch", f);
    const src = new DemoSource();
    const record = (e: Parameters<DemoSource["recordConsoleEvent"]>[1]) => src.recordConsoleEvent("demo-org", e);
    const first = await pullConsoleCalls("demo-org", record, NOW, ENV);
    expect(first).toEqual({ ok: true, value: { calls: 2, matched: 1, already: 0 } });
    expect(seen[0].args).toMatchObject({ limit: 100 });
    const again = await pullConsoleCalls("demo-org", record, NOW, ENV);
    expect(again).toEqual({ ok: true, value: { calls: 0, matched: 0, already: 2 } });
    // The second pull starts where the first one ended.
    expect(Date.parse(String(seen.at(-1)?.args.since))).toBe(Date.parse(at));
    const detail = await src.property("demo-org", b.id);
    if (!detail.ok) throw new Error(detail.missing);
    expect(JSON.stringify(detail.value)).toContain("Heater not working");
  });
});

describe("the console link stays off when it could show the wrong calls", () => {
  it("is off while World's sign-in is off, and for a staff key that names no company", async () => {
    const off = await consoleStatus("demo-org", null, { ...ENV, PESTA_WORLD_PASSWORD: "" } as unknown as NodeJS.ProcessEnv);
    expect(off.connected).toBe(false);
    const staff = await consoleStatus("demo-org", null, { ...ENV, PESTA_CONSOLE_MCP_KEY: "pk_staff_abcdefghijklmnop" } as unknown as NodeJS.ProcessEnv);
    expect(staff.connected).toBe(false);
  });
});
