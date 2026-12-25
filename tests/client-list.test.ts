import { afterAll, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { consoleClientSlugs, forgetEveryClient } from "@/lib/world/console/clients";
import { consoleAnswer } from "./support/console-answer";

// After a restart World's memory is empty. If the voice console is slow or down just then, World must still know its
// clients (from the list kept in its database), never fall back to no clients and open the demo instead.
// Made-up clients and a made-up console address only.

const url = process.env.WORLD_TEST_DATABASE_URL;
const NOW = Date.parse("2026-12-25T18:00:00Z");

describe.skipIf(!url)("the client list kept across restarts", () => {
  const consoleUrl = `https://console-${Date.now()}.example.com`;
  const ENV = {
    PESTA_WORLD_PASSWORD: "correct horse battery",
    PESTA_WORLD_SESSION_SECRET: "s".repeat(40),
    PESTA_CONSOLE_URL: consoleUrl,
    PESTA_CONSOLE_MCP_KEY: "pk_staff_test-abcdefghijkl",
    PESTA_CONSOLE_CLIENTS: "all",
    DATABASE_URL: url,
  } as unknown as NodeJS.ProcessEnv;
  const good = vi.fn(async (_: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    return consoleAnswer(body.id, "list_clients", [{ org: "maple-homes", name: "Maple Homes" }, { org: "cedar-rentals", name: "Cedar Rentals" }]);
  }) as unknown as typeof fetch;
  const down = vi.fn(async () => new Response("down", { status: 503 })) as unknown as typeof fetch;

  afterAll(async () => {
    forgetEveryClient();
    const pool = new Pool({ connectionString: url });
    await pool.query("DELETE FROM world_client_list WHERE console_url = $1", [consoleUrl]).catch(() => undefined);
    await pool.end();
  });

  it("keeps the last list, and uses it when the console is down after a restart", async () => {
    forgetEveryClient();
    expect(await consoleClientSlugs(ENV, NOW, good)).toEqual(["maple-homes", "cedar-rentals"]);
    // The list is saved in the background.
    await new Promise((r) => setTimeout(r, 300));
    // A restart: memory is empty, and the console does not answer (it is asked twice).
    forgetEveryClient();
    expect(await consoleClientSlugs(ENV, NOW + 1000, down)).toEqual(["maple-homes", "cedar-rentals"]);
    // The console is still asked once more in the background, and the kept list stays after it fails.
    await new Promise((r) => setTimeout(r, 1200));
    expect(down).toHaveBeenCalledTimes(2);
    expect(await consoleClientSlugs(ENV, NOW + 2000, down)).toEqual(["maple-homes", "cedar-rentals"]);
  });

  it("answers at once from the kept list after a restart, while the console is still slow", async () => {
    forgetEveryClient();
    let answer: (r: Response) => void = () => undefined;
    const slow = vi.fn((_: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      return new Promise<Response>((res) => {
        answer = () => res(consoleAnswer(body.id, "list_clients", [{ org: "birch-lane", name: "Birch Lane" }]));
      });
    }) as unknown as typeof fetch;
    expect(await consoleClientSlugs(ENV, NOW + 40_000, slow)).toEqual(["maple-homes", "cedar-rentals"]);
    // When the console answers, its newer list is used.
    answer(new Response());
    await new Promise((r) => setTimeout(r, 50));
    expect(await consoleClientSlugs(ENV, NOW + 41_000, slow)).toEqual(["birch-lane"]);
  });
});
