import { describe, expect, it } from "vitest";
import { clientMayOpen, newClientSession, newSession, sessionOf } from "@/lib/world/sign-in";
import { finishLogin, pendingOf, startLogin, worldOrigin } from "@/lib/world/pesta-login";
import { consoleAnswer } from "./support/console-answer";

// "Sign in with Pesta" (src/lib/world/pesta-login.ts). Made-up settings and companies only: no real key or client.
const ON = {
  PESTA_WORLD_PASSWORD: "correct horse battery",
  PESTA_WORLD_SESSION_SECRET: "s".repeat(40),
  PESTA_CONSOLE_URL: "https://console.example.test",
  PESTA_CONSOLE_MCP_KEY: "pk_staff_madeUpKeyForTests",
  PESTA_CONSOLE_CLIENTS: "maple-homes,birch-rentals",
  PESTA_WORLD_URL: "https://world.example.test",
} as unknown as NodeJS.ProcessEnv;
const NOW = Date.parse("2026-12-18T18:00:00Z");
const ASKED = "https://world.example.test/world/sign-in/pesta";

describe("client sessions", () => {
  it("name one company, and only one World signed", async () => {
    const t = (await newClientSession("maple-homes", NOW, ON))!;
    expect(await sessionOf(t, NOW + 1000, ON)).toEqual({ kind: "client", slug: "maple-homes" });
    // Another company's name on the same signature does not open their World.
    expect(await sessionOf(t.replace("maple-homes", "birch-rentals"), NOW + 1000, ON)).toBeNull();
    expect(await sessionOf(t, NOW + 13 * 3_600_000, ON)).toBeNull();
    expect(await newClientSession("Not A Slug", NOW, ON)).toBeNull();
  });

  it("leave the team's session as it was", async () => {
    const team = (await newSession(NOW, ON))!;
    expect(await sessionOf(team, NOW + 1000, ON)).toEqual({ kind: "team" });
    // A team signature never passes as a client's.
    const [until, sig] = team.split(".");
    expect(await sessionOf(`${until}.maple-homes.${sig}`, NOW + 1000, ON)).toBeNull();
  });

  it("open only their own World and the sign-in", () => {
    expect(clientMayOpen("/world/mine")).toBe(true);
    expect(clientMayOpen("/world/mine/leasing")).toBe(true);
    // Their own World, with the menu of what their data fills.
    for (const p of ["/world", "/world/real", "/world/conversations", "/world/results", "/world/reports", "/world/reports/download", "/world/list", "/world/landlords", "/world/residents", "/world/repairs", "/world/rent", "/world/vendors", "/world/people", "/world/emergency", "/world/leasing", "/world/map"]) expect(clientMayOpen(p)).toBe(true);
    for (const p of ["/world/hq", "/world/hq/open", "/world/resident", "/world/landlord"]) expect(clientMayOpen(p)).toBe(false);
    expect(clientMayOpen("/world/sign-in")).toBe(true);
    expect(clientMayOpen("/world/hq")).toBe(false);
    expect(clientMayOpen("/world/hq/look")).toBe(false);
    expect(clientMayOpen("/world/mineral")).toBe(false);
  });
});

describe("Sign in with Pesta", () => {
  it("returns only to World's own https address, or this computer", () => {
    expect(worldOrigin(ASKED, ON)).toBe("https://world.example.test");
    expect(worldOrigin("http://localhost:3000/world", {} as NodeJS.ProcessEnv)).toBe("http://localhost:3000");
    expect(worldOrigin("http://world.example.test/world", {} as NodeJS.ProcessEnv)).toBeNull();
    expect(worldOrigin(ASKED, { RENDER_EXTERNAL_URL: "https://pesta-world.example.test" } as unknown as NodeJS.ProcessEnv)).toBe("https://pesta-world.example.test");
  });

  it("is off until a company is switched on", async () => {
    expect(await startLogin(ASKED, { ...ON, PESTA_CONSOLE_CLIENTS: "" } as NodeJS.ProcessEnv)).toEqual({ ok: false, problem: "off" });
  });

  it("registers World once, then sends the person to the console with PKCE and the read scope only", async () => {
    const asked: string[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      asked.push(url);
      expect(url).toBe("https://console.example.test/api/oauth/register");
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({ client_name: "Pesta World", redirect_uris: ["https://world.example.test/world/sign-in/pesta/back"] });
      return Response.json({ client_id: "app_madeup_1" }, { status: 201 });
    }) as typeof fetch;
    const a = await startLogin(ASKED, ON, fake);
    const b = await startLogin(ASKED, ON, fake);
    expect(asked).toHaveLength(1);
    if (!a.ok || !b.ok) throw new Error("should start");
    const go = new URL(a.go);
    expect(go.origin + go.pathname).toBe("https://console.example.test/oauth/authorize");
    expect(go.searchParams.get("client_id")).toBe("app_madeup_1");
    expect(go.searchParams.get("scope")).toBe("read");
    expect(go.searchParams.get("code_challenge_method")).toBe("S256");
    expect(go.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(go.searchParams.get("resource")).toBe("https://console.example.test/api/mcp");
    const pending = pendingOf(a.pending)!;
    expect(pending.state).toBe(go.searchParams.get("state"));
    expect(pending.app).toBe("app_madeup_1");
    // Every start is new: a different secret and state each time.
    expect(pendingOf(b.pending)!.verifier).not.toBe(pending.verifier);
  });

  /** A console that answers the token trade, get_client and revoke, and remembers what was asked. */
  function fakeConsole(org: string) {
    const calls: { url: string; body: string; auth: string | null }[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      const body = String(init?.body ?? "");
      calls.push({ url, body, auth: new Headers(init?.headers).get("authorization") });
      if (url.endsWith("/api/oauth/token")) return Response.json({ access_token: "pk_live_madeUpConnectedKey", refresh_token: "pr_madeUpRefresh", token_type: "Bearer", expires_in: 3600 });
      if (url.endsWith("/api/mcp")) return consoleAnswer(JSON.parse(body).id, "get_client", { org, name: "Maple Homes" });
      if (url.endsWith("/api/oauth/revoke")) return new Response(null, { status: 200 });
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    return { calls, fetcher };
  }

  const PENDING = `${"s".repeat(32)}.${"v".repeat(43)}.app_madeup_1`;

  it("turns the code into the company, then ends the console connection at once", async () => {
    const c = fakeConsole("maple-homes");
    const done = await finishLogin({ code: "pc_madeUpCode", state: "s".repeat(32) }, PENDING, "https://world.example.test/world/sign-in/pesta/back", ON, c.fetcher);
    expect(done).toEqual({ ok: true, slug: "maple-homes" });
    const trade = new URLSearchParams(c.calls[0]!.body);
    expect(trade.get("code_verifier")).toBe("v".repeat(43));
    expect(trade.get("redirect_uri")).toBe("https://world.example.test/world/sign-in/pesta/back");
    expect(c.calls[1]!.auth).toBe("Bearer pk_live_madeUpConnectedKey");
    expect(JSON.parse(c.calls[1]!.body).params.arguments).toEqual({});
    expect(c.calls[2]!.url).toBe("https://console.example.test/api/oauth/revoke");
    expect(new URLSearchParams(c.calls[2]!.body).get("token")).toBe("pr_madeUpRefresh");
  });

  it("lets in only a company the Pesta team switched on", async () => {
    const c = fakeConsole("oak-street-lofts");
    expect(await finishLogin({ code: "pc_madeUpCode", state: "s".repeat(32) }, PENDING, ASKED, ON, c.fetcher)).toEqual({ ok: false, problem: "account" });
    // The connection ends even then.
    expect(c.calls.some((x) => x.url.endsWith("/api/oauth/revoke"))).toBe(true);
  });

  it("refuses a return it did not start, and says when the person pressed Cancel", async () => {
    const c = fakeConsole("maple-homes");
    expect(await finishLogin({ code: "pc_madeUpCode", state: "t".repeat(32) }, PENDING, ASKED, ON, c.fetcher)).toEqual({ ok: false, problem: "again" });
    expect(await finishLogin({ code: "pc_madeUpCode", state: "s".repeat(32) }, undefined, ASKED, ON, c.fetcher)).toEqual({ ok: false, problem: "again" });
    expect(await finishLogin({ error: "access_denied" }, PENDING, ASKED, ON, c.fetcher)).toEqual({ ok: false, problem: "cancel" });
    expect(c.calls).toHaveLength(0);
  });
});
