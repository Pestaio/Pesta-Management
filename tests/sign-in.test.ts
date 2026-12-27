import { afterEach, describe, expect, it, vi } from "vitest";
import { newSession, nextPath, passwordOk, sessionOk, signInOn } from "@/lib/world/sign-in";
import { CARDS_PER_PAGE, clientsSetting, consoleClientCards, consoleClientPage, consoleClientProfile, consoleClientSlugs, forgetEveryClient, hoursWords, zoneOf } from "@/lib/world/console/clients";
import { pestaLoginOn } from "@/lib/world/pesta-login";
import { consoleAnswer } from "./support/console-answer";

// Made-up settings only: no real password, key or client.
const ON = { PESTA_WORLD_PASSWORD: "correct horse battery", PESTA_WORLD_SESSION_SECRET: "s".repeat(40) } as unknown as NodeJS.ProcessEnv;
const NOW = Date.parse("2026-12-18T18:00:00Z");

afterEach(() => vi.unstubAllGlobals());

describe("team sign-in", () => {
  it("is on only with a long enough password", () => {
    expect(signInOn({} as NodeJS.ProcessEnv)).toBe(false);
    expect(signInOn({ PESTA_WORLD_PASSWORD: "short" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(signInOn(ON)).toBe(true);
  });

  it("checks the password", async () => {
    expect(await passwordOk("correct horse battery", ON)).toBe(true);
    expect(await passwordOk("correct horse batter", ON)).toBe(false);
    expect(await passwordOk(undefined, ON)).toBe(false);
    expect(await passwordOk("anything at all here", {} as NodeJS.ProcessEnv)).toBe(false);
  });

  it("keeps a session for 12 hours, and only one it signed", async () => {
    const t = (await newSession(NOW, ON))!;
    expect(await sessionOk(t, NOW + 3_600_000, ON)).toBe(true);
    expect(await sessionOk(t, NOW + 13 * 3_600_000, ON)).toBe(false);
    expect(await sessionOk(t, NOW, { ...ON, PESTA_WORLD_SESSION_SECRET: "x".repeat(40) } as NodeJS.ProcessEnv)).toBe(false);
    const [until, sig] = t.split(".");
    expect(await sessionOk(`${Number(until) + 1}.${sig}`, NOW, ON)).toBe(false);
    expect(await sessionOk(undefined, NOW, ON)).toBe(false);
    // Without a secret it signs with one made from the password, so it still works.
    const noSecret = { PESTA_WORLD_PASSWORD: "correct horse battery" } as unknown as NodeJS.ProcessEnv;
    expect(await sessionOk((await newSession(NOW, noSecret))!, NOW, noSecret)).toBe(true);
  });

  it("sends people back only to a page of World", () => {
    expect(nextPath("/world/results?pm=pm-1")).toBe("/world/results?pm=pm-1");
    expect(nextPath("https://elsewhere.example")).toBe("/world");
    expect(nextPath("//elsewhere.example")).toBe("/world");
    expect(nextPath("/world/sign-in")).toBe("/world");
    expect(nextPath(undefined)).toBe("/world");
  });
});

const CONSOLE = { ...ON, PESTA_CONSOLE_URL: "https://console.example.com", PESTA_CONSOLE_MCP_KEY: "pk_staff_test-abcdefghijkl", PESTA_CONSOLE_CLIENTS: "client-a, Client-B,bad slug!,client-a" } as unknown as NodeJS.ProcessEnv;

function fakeConsole(byOrg: Record<string, Record<string, unknown>>) {
  return vi.fn(async (_: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const v = byOrg[body.params.arguments.org]?.[body.params.name];
    if (v === undefined) return Response.json({ jsonrpc: "2.0", id: body.id, result: { isError: true, content: [{ type: "text", text: "No such client." }] } });
    return consoleAnswer(body.id, body.params.name, v);
  });
}

describe("clients in the voice console", () => {
  it("lists only picked clients, and only while the sign-in is on", async () => {
    expect(await consoleClientSlugs(CONSOLE)).toEqual(["client-a", "client-b"]);
    const { PESTA_WORLD_PASSWORD: _, ...off } = CONSOLE;
    void _;
    expect(await consoleClientSlugs(off as NodeJS.ProcessEnv)).toEqual([]);
  });

  it("with \"all\", lets in every client the console lists, read again after 5 minutes", async () => {
    forgetEveryClient();
    const ALL = { ...CONSOLE, PESTA_CONSOLE_CLIENTS: " All " } as NodeJS.ProcessEnv;
    expect(clientsSetting(ALL)).toBe("all");
    expect(pestaLoginOn(ALL)).toBe(true);
    let list: unknown[] = [{ org: "client-a", name: "Example Homes" }, { org: "Client-C" }, { org: "bad slug!" }, { name: "no id" }];
    const fetcher = vi.fn(async (_: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.params.name).toBe("list_clients");
      return consoleAnswer(body.id, "list_clients", list);
    });
    const f = fetcher as unknown as typeof fetch;
    expect(await consoleClientSlugs(ALL, NOW, f)).toEqual(["client-a", "client-c"]);
    list = [{ org: "client-d" }];
    // Within 5 minutes the console is not asked again.
    expect(await consoleClientSlugs(ALL, NOW + 60_000, f)).toEqual(["client-a", "client-c"]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await consoleClientSlugs(ALL, NOW + 6 * 60_000, f)).toEqual(["client-d"]);
    // When the console cannot be reached, the last list stays.
    const down = vi.fn(async () => new Response("down", { status: 503 })) as unknown as typeof fetch;
    expect(await consoleClientSlugs(ALL, NOW + 20 * 60_000, down)).toEqual(["client-d"]);
    forgetEveryClient();
    expect(await consoleClientSlugs(ALL, NOW, down)).toEqual([]);
    // Still nothing while the sign-in is off.
    const { PESTA_WORLD_PASSWORD: _, ...off } = ALL;
    void _;
    expect(clientsSetting(off as NodeJS.ProcessEnv)).toEqual([]);
  });

  it("lists thousands of clients by name, and reads only the page on screen from the console", async () => {
    forgetEveryClient();
    const ALL = { ...CONSOLE, PESTA_CONSOLE_CLIENTS: "all" } as NodeJS.ProcessEnv;
    // Made-up clients only.
    const list = Array.from({ length: 3000 }, (_, i) => ({ org: `client-${i}`, name: i === 2042 ? "Birch Lane Homes" : `Example Homes ${i}`, status: "live" }));
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (body.params.name === "list_clients") return consoleAnswer(body.id, "list_clients", list);
      asked.push(`${body.params.name}:${body.params.arguments.org}`);
      if (body.params.name === "get_client") return consoleAnswer(body.id, "get_client", { name: `Name of ${body.params.arguments.org}`, status: "live", messages_waiting: 1 });
      if (body.params.name === "list_agents") return consoleAnswer(body.id, "list_agents", []);
      return consoleAnswer(body.id, body.params.name, { calls: 3 });
    }));
    const first = await consoleClientPage({}, ALL, NOW);
    expect([first.total, first.found, first.page, first.pages, first.cards.length]).toEqual([3000, 3000, 1, Math.ceil(3000 / CARDS_PER_PAGE), CARDS_PER_PAGE]);
    expect(asked.filter((a) => a.startsWith("get_client")).length).toBe(CARDS_PER_PAGE);
    // Search by name, without reading every client.
    const found = await consoleClientPage({ query: "birch" }, ALL, NOW);
    expect([found.found, found.cards.map((c) => c.slug)]).toEqual([1, ["client-2042"]]);
    // A page past the end is the last page; a card read a moment ago is not read again.
    const before = asked.length;
    const again = await consoleClientPage({ page: 1 }, ALL, NOW + 10_000);
    expect(again.cards.length).toBe(CARDS_PER_PAGE);
    expect(asked.length).toBe(before);
    expect((await consoleClientPage({ page: 99_999 }, ALL, NOW)).page).toBe(first.pages);
    forgetEveryClient();
  });

  it("reads office hours in plain words", () => {
    expect(zoneOf("Mon-Fri 09:00-17:00 America/Los_Angeles")).toBe("America/Los_Angeles");
    expect(hoursWords("Mon-Fri 09:00-17:00 America/Los_Angeles")).toBe("Mon to Fri, 9 AM to 5 PM, Los Angeles time");
    expect(hoursWords("Mon-Sat 08:30-12:00")).toBe("Mon to Sat, 8:30 AM to 12 PM");
    expect(hoursWords("By appointment")).toBe("By appointment");
    expect(zoneOf("Mon-Fri 9-5")).toBeNull();
  });

  it("shows a client's workforce, lines and calls, without codes or callers' numbers", async () => {
    vi.stubGlobal(
      "fetch",
      fakeConsole({
        "client-a": {
          get_client: { name: "Example Homes", status: "live", industry: "property-management", office_hours: "Mon-Fri 09:00-17:00 America/Los_Angeles", emergency_contact: { name: "Sam", phone: "+15555550100" }, properties: [], phone_numbers: [{ number: "+15555550111", rings: "Joy" }, { number: "+15555550122", rings: "Sarah" }, { number: "+15555550133", rings: "Mike" }], messages_waiting: 2, console_url: "https://console.example.com/org/client-a" },
          list_agents: [
            { name: "Joy", job: "Reception", status: "live", channels: ["voice", "sms"], phone_numbers: ["+15555550111"], greeting: "Hi, this is Joy, a virtual assistant." },
            // A draft whose line rings it: callers reach it, so it is answering calls.
            { name: "Sarah", job: "Leasing", status: "draft", channels: ["voice", "web_widget"], phone_numbers: ["+15555550122"] },
            // Paused stays paused, even with a line.
            { name: "Mike", job: "Maintenance", status: "paused", channels: ["voice"], phone_numbers: ["+15555550133"] },
            { name: "Ava", job: "Rent", status: "draft", channels: ["voice"], phone_numbers: [] },
          ],
          call_stats: { calls: 12, minutes: 40, messages_waiting: 2, by_outcome: { resolved: 9, work_order: 3 } },
          list_calls: [{ at: "2026-12-18T17:30:00Z", agent: "Joy", channel: "voice", caller_name: "Ana", caller_number: "+15555550199", summary: "Locked out, gate code is 4417", filed_as: "resolved", property: "120 Main St", unit: "4B", urgent: false }],
        },
      }),
    );
    const r = await consoleClientProfile("client-a", CONSOLE);
    if (!r.ok) throw new Error(r.missing);
    const c = r.value;
    expect(c).toMatchObject({ name: "Example Homes", status: "Live", officeHours: "Mon to Fri, 9 AM to 5 PM, Los Angeles time", emergencyContact: "Sam", consoleHref: "https://console.example.com/org/client-a" });
    expect(c.agents.map((a) => [a.name, a.state, a.channels])).toEqual([
      ["Joy", "live", ["Calls", "Texts"]],
      ["Sarah", "answering", ["Calls", "Website chat"]],
      ["Mike", "paused", ["Calls"]],
      ["Ava", "notLive", ["Calls"]],
    ]);
    expect(c.week?.outcomes).toEqual([{ word: "Answered", count: 9 }, { word: "Work order", count: 3 }]);
    expect(c.calls[0]).toMatchObject({ at: "Fri, Dec 18, 9:30 AM", who: "Ana", where: "120 Main St, home 4B", filed: "Answered" });
    const all = JSON.stringify(c);
    expect(all).not.toContain("4417");
    expect(all).not.toContain("5555550199");
    expect(all).not.toContain("5555550100");

    const cards = await consoleClientCards(CONSOLE);
    expect(cards[0]).toMatchObject({ name: "Example Homes", agents: 4, agentsLive: 2, callsWeek: 12, messagesWaiting: 2, problem: null });
    expect(cards[1]).toMatchObject({ slug: "client-b", problem: "No such client." });
  });

  it("refuses a client that was not picked", async () => {
    expect(await consoleClientProfile("someone-else", CONSOLE)).toMatchObject({ ok: false });
  });
});
