import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// "Sign out everyone" (src/lib/world/sign-out-all.ts): made-up settings only.

const { jar } = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers({ host: "localhost:3200" }),
}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));

import { NextRequest } from "next/server";
import { newClientSession, newPortalSession, newSession, PORTAL_COOKIE, SESSION_COOKIE, SESSION_HOURS, sessionOf } from "@/lib/world/sign-in";
import { forgetSignOut, signedOutBefore, signOutEveryone } from "@/lib/world/sign-out-all";
import { signOutEveryoneNow } from "@/lib/world/sign-in-actions";
import { proxy } from "@/proxy";

const ON = { PESTA_WORLD_PASSWORD: "correct horse battery", PESTA_WORLD_SESSION_SECRET: "s".repeat(40) } as unknown as NodeJS.ProcessEnv;
const HOUR = 3_600_000;

describe("a session made before the sign-out moment is over", () => {
  it("ends team and client sessions made earlier, and keeps later ones", async () => {
    const t0 = Date.parse("2026-12-19T10:00:00Z");
    const team = (await newSession(t0, ON))!;
    const client = (await newClientSession("maple-homes", t0, ON))!;
    const later = (await newSession(t0 + HOUR, ON))!;
    const now = t0 + 2 * HOUR;
    expect(await sessionOf(team, now, ON, null)).toEqual({ kind: "team" });
    expect(await sessionOf(team, now, ON, t0 + 1)).toBeNull();
    expect(await sessionOf(client, now, ON, t0 + 1)).toBeNull();
    expect(await sessionOf(later, now, ON, t0 + 1)).toEqual({ kind: "team" });
    // A session made at the very moment stays in: that is the one the person who tapped it gets.
    expect(await sessionOf(team, now, ON, t0)).toEqual({ kind: "team" });
    expect(SESSION_HOURS).toBe(12);
  });
});

describe("Sign out everyone, without a database", () => {
  beforeEach(() => {
    forgetSignOut();
    jar.clear();
    vi.stubEnv("PESTA_WORLD_PASSWORD", ON.PESTA_WORLD_PASSWORD!);
    vi.stubEnv("PESTA_WORLD_SESSION_SECRET", ON.PESTA_WORLD_SESSION_SECRET!);
    vi.stubEnv("DATABASE_URL", "");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    forgetSignOut();
  });

  it("keeps the moment, and never moves it back", async () => {
    expect(await signedOutBefore()).toBeNull();
    await signOutEveryone(process.env, 5_000);
    await signOutEveryone(process.env, 4_000);
    expect(await signedOutBefore()).toBe(5_000);
  });

  it("only the team can do it, and the one who does stays in", async () => {
    expect(await signOutEveryoneNow()).toEqual({ problem: "Only the Pesta team can do this." });
    jar.set(SESSION_COOKIE, (await newClientSession("maple-homes"))!);
    expect(await signOutEveryoneNow()).toEqual({ problem: "Only the Pesta team can do this." });

    const before = Date.now() - 1000;
    const mine = (await newSession(before))!;
    const someoneElse = (await newSession(before))!;
    const client = (await newClientSession("maple-homes", before))!;
    const phone = (await newPortalSession("resident", "11111111-2222-4333-8444-555555555555"))!;
    jar.set(SESSION_COOKIE, mine);
    const said = await signOutEveryoneNow();
    expect(said).toMatchObject({ done: expect.stringContaining("Everyone else is signed out") });
    const fresh = jar.get(SESSION_COOKIE)!;
    expect(fresh).not.toBe(mine);

    const req = (cookies: Record<string, string>) => {
      const r = new NextRequest(new URL("/world/people", "https://world.example.test"));
      for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
      return r;
    };
    const where = (res: Response) => res.headers.get("location");
    expect(where(await proxy(req({ [SESSION_COOKIE]: fresh })))).toBeNull();
    expect(where(await proxy(req({ [SESSION_COOKIE]: someoneElse })))).toMatch(/\/world\/sign-in\?next=/);
    expect(where(await proxy(req({ [SESSION_COOKIE]: mine })))).toMatch(/\/world\/sign-in\?next=/);
    expect(where(await proxy(req({ [SESSION_COOKIE]: client })))).toMatch(/\/world\/sign-in\?next=/);
    // A portal phone is not touched: it still opens its own portal.
    expect(where(await proxy(req({ [PORTAL_COOKIE]: phone })))).toMatch(/\/world\/resident$/);
  });

  it("does nothing when the sign-in is off", async () => {
    vi.stubEnv("PESTA_WORLD_PASSWORD", "");
    expect(await signOutEveryoneNow()).toEqual({ problem: "The sign-in is not on, so nobody is signed in." });
    expect(await signedOutBefore()).toBeNull();
  });
});

// Against a real Postgres when one is given (WORLD_TEST_DATABASE_URL); skipped otherwise.
const url = process.env.WORLD_TEST_DATABASE_URL;
describe.skipIf(!url)("Sign out everyone, kept in Postgres", () => {
  afterAll(async () => {
    const { worldPool } = await import("@/lib/world/db");
    await worldPool({ DATABASE_URL: url } as unknown as NodeJS.ProcessEnv)!.query("DELETE FROM world_settings WHERE key = 'signed_out_before'");
    forgetSignOut();
  });

  it("is read back after a restart, and a later moment wins", async () => {
    const env = { DATABASE_URL: url } as unknown as NodeJS.ProcessEnv;
    forgetSignOut();
    await signOutEveryone(env, 7_000);
    forgetSignOut(); // as if the server restarted
    expect(await signedOutBefore(env, 100_000)).toBe(7_000);
    await signOutEveryone(env, 6_000);
    forgetSignOut();
    expect(await signedOutBefore(env, 200_000)).toBe(7_000);
    await signOutEveryone(env, 9_000);
    forgetSignOut();
    expect(await signedOutBefore(env, 300_000)).toBe(9_000);
  });
});
