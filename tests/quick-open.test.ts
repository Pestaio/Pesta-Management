import { afterEach, describe, expect, it, vi } from "vitest";
import { consoleNeeds, consoleTown, consoleWorld, quickWorld } from "@/lib/world/console/world";
import { callConsoleTool } from "@/lib/world/console/mcp";
import { consoleAnswer } from "./support/console-answer";

// A page that needs only buildings and names opens from the last read, while a new one runs behind it. What is urgent
// always waits for the newest read. Made-up client only.
const ENV: Record<string, string> = {
  PESTA_WORLD_PASSWORD: "correct horse battery",
  PESTA_CONSOLE_URL: "https://console.example.com",
  PESTA_CONSOLE_MCP_KEY: "pk_staff_test-abcdefghijkl",
  PESTA_CONSOLE_CLIENTS: "fern-homes,moss-homes",
};
const MIN = 60_000;

function slowConsole() {
  const state = { slow: 0, calls: [] as object[], reads: 0 };
  vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (body.params.name === "get_client") state.reads++;
    if (state.slow) await new Promise((r) => setTimeout(r, state.slow));
    const v = { get_client: { name: "Fern Homes", properties: ["120 Main St, Springfield, CA 94110"] }, list_agents: [], list_calls: state.calls, mirror_pms_status: { stored: {} }, get_rules_and_facts: { text: "" } }[body.params.name as string];
    return consoleAnswer(body.id, body.params.name, v ?? null);
  });
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  return state;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("opening a client's pages from the last read", () => {
  it("shows the buildings at once and reads anew behind them, but an emergency is never waited out", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T18:00:00Z"));
    const c = slowConsole();
    expect((await consoleWorld("console-fern-homes")).ok).toBe(true);
    // Five minutes on, a flood was called in, and the console is slow.
    vi.setSystemTime(Date.now() + 5 * MIN);
    c.calls = [{ id: "k9", at: "2026-12-31T18:04:00Z", agent: "Mike", urgent: true, summary: "Water coming through the ceiling", property: "120 Main St, Springfield, CA 94110" }];
    c.slow = 150;
    const t = performance.now();
    const town = await consoleTown("console-fern-homes", "office");
    expect(performance.now() - t).toBeLessThan(100);
    expect(town.ok && town.value.buildings.length).toBe(1);
    // What is urgent waits for the new read, the same one, and has the flood.
    const needs = await consoleNeeds("console-fern-homes", "office");
    expect(needs.ok && needs.value.map((n) => n.kind)).toEqual(["emergency"]);
    expect(c.reads).toBe(2);
  });

  it("waits for a new read when the last one is more than half an hour old", async () => {
    const c = slowConsole();
    const now = Date.now();
    await consoleWorld("console-moss-homes", process.env, now);
    await quickWorld("console-moss-homes", process.env, now + 10_000);
    expect(c.reads).toBe(1);
    const late = await quickWorld("console-moss-homes", process.env, now + 31 * MIN);
    expect(late.ok && late.value.at).toBe(now + 31 * MIN);
  });

  it("asks the console once when several parts ask the same thing at the same moment, each client and key apart", async () => {
    const c = slowConsole();
    c.slow = 30;
    const link = { url: ENV.PESTA_CONSOLE_URL!, key: "pk_staff_test-abcdefghijkl", org: "fern-homes" };
    await Promise.all([callConsoleTool(link, "get_client"), callConsoleTool(link, "get_client")]);
    expect(c.reads).toBe(1);
    await callConsoleTool(link, "get_client");
    expect(c.reads).toBe(2);
    await Promise.all([callConsoleTool(link, "get_client"), callConsoleTool({ ...link, org: "moss-homes" }, "get_client"), callConsoleTool({ ...link, key: "pk_live_other-abcdefgh" }, "get_client")]);
    expect(c.reads).toBe(5);
  });
});
