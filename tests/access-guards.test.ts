import { beforeEach, describe, expect, it, vi } from "vitest";

// Who may ask the server for what (viewer.ts, actions.ts). Every action can be called by any browser that is signed in,
// so the checks are tried here with real signed sessions. Made-up companies only.

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined), set: (n: string, v: string) => void jar.set(n, v), delete: (n: string) => void jar.delete(n) }),
  headers: async () => new Headers(),
}));

const { newClientSession, newSession, SESSION_COOKIE, clientMayOpen, nextPath } = await import("@/lib/world/sign-in");
const { CLIENT_KEYS } = await import("@/components/world/menu-links");
const { menuLinks } = await import("@/components/world/menu-links");

beforeEach(() => {
  jar.clear();
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("PESTA_WORLD_PASSWORD", "correct horse battery");
  vi.stubEnv("PESTA_WORLD_SESSION_SECRET", "s".repeat(40));
  vi.stubEnv("PESTA_CONSOLE_URL", "https://console.example.test");
  vi.stubEnv("PESTA_CONSOLE_MCP_KEY", "pk_staff_madeUpKeyForTests");
  vi.stubEnv("PESTA_CONSOLE_CLIENTS", "maple-homes");
});

describe("a client whose World was switched off", () => {
  it("cannot read another company, or anything of Pesta HQ, with the session they still hold", async () => {
    jar.set(SESSION_COOKIE, (await newClientSession("birch-rentals"))!);
    const { hqViewer, mayLookAt } = await import("@/lib/world/viewer");
    expect(await hqViewer()).toBeNull();
    expect(await mayLookAt("console-maple-homes")).toBe(false);
    const { loadNeedsAsHq, loadBuildingAsHq, switchPortal, saveShowingTeam, setRealFloors } = await import("@/lib/world/actions");
    expect((await loadNeedsAsHq("console-maple-homes", "office")).ok).toBe(false);
    expect((await loadBuildingAsHq("console-maple-homes", "x")).ok).toBe(false);
    expect((await switchPortal("demo-org", "resident", false)).ok).toBe(false);
    expect(await saveShowingTeam(["Ana"], null)).toEqual({ ok: false, problem: "Only the company's own office can change this." });
    expect(await setRealFloors("b", 3)).toEqual({ ok: false, problem: "Only the company's own office can change this." });
  });

  it("while the Pesta team still may", async () => {
    jar.set(SESSION_COOKIE, (await newSession())!);
    const { hqViewer, mayLookAt } = await import("@/lib/world/viewer");
    expect(await hqViewer()).not.toBeNull();
    expect(await mayLookAt("console-maple-homes")).toBe(true);
  });
});

describe("a client's own office", () => {
  it("can open every place its menu shows", () => {
    const links = menuLinks("office");
    for (const k of CLIENT_KEYS) expect([k, clientMayOpen(links[k].split("?")[0]!)]).toEqual([k, true]);
  });

  it("cannot rewrite the lists Pesta keeps next to its prospects", async () => {
    jar.set(SESSION_COOKIE, (await newClientSession("maple-homes"))!);
    const { saveLeasingMove } = await import("@/lib/world/actions");
    for (const key of ["company-managers", "team-showers", "team-calendar"]) expect(await saveLeasingMove(key, "shownBy", "Someone")).toMatchObject({ ok: false, problem: expect.stringContaining("not in the list") });
  });
});

it("after signing in, only a plain page of World is opened", () => {
  expect(nextPath("/world/repairs?pm=pm-1&show=new")).toBe("/world/repairs?pm=pm-1&show=new");
  for (const p of ["/world/..//evil.example", "/world/%2e%2e//evil.example", "/world//evil.example", "/world/../x"]) expect(nextPath(p)).toBe("/world");
});
