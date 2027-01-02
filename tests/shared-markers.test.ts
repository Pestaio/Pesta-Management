import { afterEach, describe, expect, it, vi } from "vitest";

// The built app loads the same file once for each kind of page, while what is kept in memory is shared between them.
// A "could not be read" made by one page must be understood by another, or the page breaks. Made-up client only.
const ENV: Record<string, string> = {
  PESTA_WORLD_PASSWORD: "correct horse battery",
  PESTA_CONSOLE_URL: "https://console.example.com",
  PESTA_CONSOLE_MCP_KEY: "pk_staff_test-abcdefghijkl",
  PESTA_CONSOLE_CLIENTS: "reed-homes",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("what one kind of page keeps, read by another", () => {
  it("opens the board when the copy could not be read, whichever page asked first", async () => {
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    const { consoleAnswer } = await import("./support/console-answer");
    vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (body.params.name === "mirror_pms_status") return new Response("busy", { status: 503 });
      const v = { get_client: { name: "Reed Homes", properties: ["120 Main St, Springfield, CA 94110"] }, list_agents: [], list_calls: [], get_rules_and_facts: { text: "" } }[body.params.name as string];
      return consoleAnswer(body.id, body.params.name, v ?? null);
    });
    const one = await import("@/lib/world/console/pms");
    const markOne = (await import("@/lib/world/console/mcp")).NOT_READ;
    const busyOne = (await import("@/lib/world/console/limit")).BUSY;
    expect(await one.readPmsBuildings({ url: ENV.PESTA_CONSOLE_URL!, key: ENV.PESTA_CONSOLE_MCP_KEY!, org: "reed-homes" })).toBe(markOne);
    // Another kind of page: its own copy of every file, the same memory.
    vi.resetModules();
    const world = await import("@/lib/world/console/world");
    const town = await world.consoleTown("console-reed-homes", "office");
    expect(town.ok && town.value.buildings.length).toBe(1);
    expect((await import("@/lib/world/console/limit")).BUSY).toBe(busyOne);
  });
});
