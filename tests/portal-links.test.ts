import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Portal sign-in links (src/lib/world/portal-access.ts): made-up settings and demo people only.

const { jar, Redirect } = vi.hoisted(() => {
  class Redirect extends Error {
    constructor(readonly to: string) {
      super(`redirect ${to}`);
    }
  }
  return { jar: new Map<string, string>(), Redirect };
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers({ host: "localhost:3200" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));

import { NextRequest } from "next/server";
import { askAsResident, changeAccess, loadNeeds, newPortalLink, switchPortal } from "@/lib/world/actions";
import { getCurrentUser } from "@/lib/world/current-user";
import { DemoSource } from "@/lib/world/demo-source";
import { LINK_DAYS, linkProblem, linkState, MemoryLinkStore } from "@/lib/world/portal-access";
import { leavePortal, openPortal } from "@/lib/world/portal-actions";
import { newPortalSession, PORTAL_COOKIE, portalMayOpen, portalSessionOf, SESSION_COOKIE, newSession } from "@/lib/world/sign-in";
import { hqViewer, landlordViewer, portalGone, residentViewer } from "@/lib/world/viewer";
import { proxy } from "@/proxy";

const ON = { PESTA_WORLD_PASSWORD: "correct horse battery", PESTA_WORLD_SESSION_SECRET: "s".repeat(40) } as unknown as NodeJS.ProcessEnv;
const NOW = Date.parse("2026-12-18T18:00:00Z");
const DAY = 86_400_000;
const LINK_ID = "0b6f3c1e-7d2a-4c55-9a51-2f7e8d9c0a11";

describe("a sign-in link", () => {
  const person = { orgId: "demo-org", portal: "resident" as const, personId: "r-1", personName: "Ana Ruiz", createdBy: "Owen" };

  it("works once, for 7 days, and only its hash is kept", async () => {
    const store = new MemoryLinkStore();
    const made = await store.create(person, NOW);
    if (!made.ok) throw new Error(made.problem);
    expect(made.value.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(made.value.link)).not.toContain(made.value.token);
    expect(made.value.link.expiresAt - NOW).toBe(LINK_DAYS * DAY);
    const peek = await store.peek(made.value.token);
    expect(peek.ok && peek.value?.usedAt).toBeNull();

    const used = await store.use(made.value.token, NOW + 1000);
    expect(used.ok && used.value.usedAt).toBe(NOW + 1000);
    const again = await store.use(made.value.token, NOW + 2000);
    expect(again).toEqual({ ok: false, problem: "This link was already used. Ask your property manager for a new one." });
    expect(await store.use("not-a-link", NOW)).toEqual({ ok: false, problem: "This link is not right. Ask your property manager for a new one." });
  });

  it("is too old after 7 days, and a new one stops the one before", async () => {
    const store = new MemoryLinkStore();
    const a = await store.create(person, NOW);
    if (!a.ok) throw new Error();
    expect(await store.use(a.value.token, NOW + LINK_DAYS * DAY)).toEqual({ ok: false, problem: "This link is too old. Ask your property manager for a new one." });
    const b = await store.create(person, NOW + 10);
    const c = await store.create(person, NOW + 20);
    if (!b.ok || !c.ok) throw new Error();
    expect((await store.use(b.value.token, NOW + 30)).ok).toBe(false);
    expect((await store.use(c.value.token, NOW + 30)).ok).toBe(true);
    const newest = await store.newest("demo-org");
    expect(newest.ok && newest.value.get("resident:r-1")?.id).toBe(c.value.link.id);
  });

  it("taking back stops only links not used yet; turning off stops every one", async () => {
    const store = new MemoryLinkStore();
    const used = await store.create(person, NOW);
    if (!used.ok) throw new Error();
    await store.use(used.value.token, NOW + 1);
    expect(await store.takeBack("demo-org", "resident", "r-1", "cancel", NOW + 2)).toEqual({ ok: true, value: { count: 0 } });
    expect(await store.takeBack("demo-org", "resident", "r-1", "off", NOW + 3)).toEqual({ ok: true, value: { count: 1 } });
    const after = await store.byId(used.value.link.id);
    expect(after.ok && after.value && linkState(after.value, NOW + 4)).toEqual({ state: "off", at: NOW + 3 });
  });

  it("says where a person stands", () => {
    const base = { id: LINK_ID, ...person, createdAt: NOW, expiresAt: NOW + 7 * DAY, usedAt: null, revokedAt: null, revokeHow: null, lastSeenAt: null };
    expect(linkState(base, NOW + 1).state).toBe("invited");
    expect(linkState(base, NOW + 8 * DAY).state).toBe("none");
    expect(linkState({ ...base, usedAt: NOW + 1 }, NOW + 2).state).toBe("active");
    expect(linkState({ ...base, revokedAt: NOW + 1, revokeHow: "cancel" }, NOW + 2).state).toBe("none");
    expect(linkProblem({ ...base, revokedAt: NOW + 1, revokeHow: "cancel" }, NOW + 2)).toBe("This link was taken back. Ask your property manager for a new one.");
  });
});

describe("the portal cookie", () => {
  it("is signed, names one portal, and lasts 60 days", async () => {
    const t = (await newPortalSession("vendor", LINK_ID, NOW, ON))!;
    expect(await portalSessionOf(t, NOW + DAY, ON)).toEqual({ portal: "vendor", linkId: LINK_ID, until: NOW + 60 * DAY });
    expect(await portalSessionOf(t.replace(".vendor.", ".landlord."), NOW, ON)).toBeNull();
    expect(await portalSessionOf(t, NOW + 61 * DAY, ON)).toBeNull();
    expect(await portalSessionOf(t, NOW, { ...ON, PESTA_WORLD_SESSION_SECRET: "x".repeat(40) } as NodeJS.ProcessEnv)).toBeNull();
    // With the sign-in off there are no portal sessions at all.
    expect(await newPortalSession("vendor", LINK_ID, NOW, {} as NodeJS.ProcessEnv)).toBeNull();
  });

  it("opens only its own portal and the link pages", () => {
    expect(portalMayOpen("/world/resident", "resident")).toBe(true);
    expect(portalMayOpen("/world/join/abc", "resident")).toBe(true);
    for (const p of ["/world", "/world/residents", "/world/landlord", "/world/people", "/world/hq", "/world/mine", "/world/resident-x"]) expect(portalMayOpen(p, "resident")).toBe(false);
  });
});

describe("portal sign-in, end to end on demo data", () => {
  const src = new DemoSource();
  let landlord = "";
  let other = "";
  beforeAll(async () => {
    vi.stubEnv("PESTA_WORLD_PASSWORD", ON.PESTA_WORLD_PASSWORD!);
    vi.stubEnv("PESTA_WORLD_SESSION_SECRET", ON.PESTA_WORLD_SESSION_SECRET!);
    vi.stubEnv("PESTA_WORLD_URL", "https://world.example.test");
    vi.stubEnv("DATABASE_URL", "");
    const p = await src.people("demo-org", "pm-5", null);
    if (!p.ok) throw new Error(p.missing);
    const free = p.value.landlords.filter((x) => x.state === "none");
    landlord = free[0]!.id;
    other = free[1]!.id;
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    jar.clear();
  });
  const open = async (token: string) => {
    try {
      return await openPortal(token);
    } catch (e) {
      if (e instanceof Redirect) return e.to;
      throw e;
    }
  };

  it("gives the office a link to send, and the link signs the phone in to that one landlord", async () => {
    const given = await changeAccess("pm-5", "landlord", landlord, "invite");
    if (!given.ok) throw new Error(given.problem);
    const link = given.value.link!;
    expect(link.url).toMatch(/^https:\/\/world\.example\.test\/world\/join\/[A-Za-z0-9_-]{43}$/);
    expect(link.days).toBe(7);
    expect((await src.accessOf("demo-org", "landlord", landlord)).ok && (await src.accessOf("demo-org", "landlord", landlord))).toEqual({ ok: true, value: "invited" });

    const token = link.url.split("/").pop()!;
    expect(await open(token)).toBe("/world/landlord");
    expect(jar.get(PORTAL_COOKIE)).toBeTruthy();
    expect(await open(token)).toEqual({ problem: "This link was already used. Ask your property manager for a new one." });
    expect(await src.accessOf("demo-org", "landlord", landlord)).toEqual({ ok: true, value: "active" });

    const me = await getCurrentUser();
    expect(me).toMatchObject({ portal: "landlord", ownerId: landlord, vendorId: null, residentId: null });
    // Asking for someone else in the address changes nothing: they only ever get their own.
    expect(await landlordViewer(other)).toEqual({ orgId: "demo-org", ownerId: landlord, demo: false });
    expect(await residentViewer("anyone")).toBeNull();
    expect(await portalGone()).toBeNull();
  });

  it("never lets a portal phone do anything the office does", async () => {
    expect(await hqViewer()).toBeNull();
    expect(await changeAccess("pm-5", "landlord", other, "invite")).toEqual({ ok: false, problem: "Only the office can give access." });
    expect(await newPortalLink("pm-5", "landlord", other)).toEqual({ ok: false, problem: "This is for the office only." });
    expect(await loadNeeds("pm-5")).toEqual({ ok: false, missing: "This is for the office only." });
    expect((await switchPortal("demo-org", "landlord", false)).ok).toBe(false);
    expect((await askAsResident("anyone", "fix", "Leak")).ok).toBe(false);
  });

  it("stops at once when the office turns access off", async () => {
    const phone = jar.get(PORTAL_COOKIE)!;
    jar.delete(PORTAL_COOKIE);
    const off = await changeAccess("pm-5", "landlord", landlord, "off");
    expect(off.ok).toBe(true);
    jar.set(PORTAL_COOKIE, phone);
    expect(await getCurrentUser()).toMatchObject({ portal: "landlord", ownerId: null });
    expect(await landlordViewer(landlord)).toBeNull();
    expect(await portalGone()).toBe("This phone is not signed in to your portal any more. Ask your property manager for a new link.");
    await expect(leavePortal()).rejects.toThrow("redirect /world/join?out=1");
    expect(jar.has(PORTAL_COOKIE)).toBe(false);
  });

  it("a new link stops the lost one", async () => {
    const first = await changeAccess("pm-5", "landlord", other, "invite");
    if (!first.ok) throw new Error(first.problem);
    const again = await newPortalLink("pm-5", "landlord", other);
    if (!again.ok) throw new Error(again.problem);
    expect(again.value.link!.url).not.toBe(first.value.link!.url);
    expect(await open(first.value.link!.url.split("/").pop()!)).toEqual({ problem: "This link was taken back. Ask your property manager for a new one." });
    const cancel = await changeAccess("pm-5", "landlord", other, "cancel");
    expect(cancel.ok).toBe(true);
    expect(await open(again.value.link!.url.split("/").pop()!)).toEqual({ problem: "This link was taken back. Ask your property manager for a new one." });
  });

  it("the proxy keeps a portal phone in its own portal, and sends people without one to the link page", async () => {
    const req = (path: string, cookies: Record<string, string> = {}) => {
      const r = new NextRequest(new URL(path, "https://world.example.test"));
      for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
      return r;
    };
    const phone = (await newPortalSession("resident", LINK_ID))!;
    const team = (await newSession())!;
    const where = (res: Response) => res.headers.get("location");
    expect(where(await proxy(req("/world/resident", { [PORTAL_COOKIE]: phone })))).toBeNull();
    expect(where(await proxy(req("/world/people", { [PORTAL_COOKIE]: phone, [SESSION_COOKIE]: team })))).toBe("https://world.example.test/world/resident");
    expect(where(await proxy(req("/world/vendor")))).toBe("https://world.example.test/world/join");
    expect(where(await proxy(req("/world/join/abc")))).toBeNull();
    expect(where(await proxy(req("/world/people")))).toMatch(/\/world\/sign-in\?next=/);
    expect(where(await proxy(req("/world/people", { [SESSION_COOKIE]: team })))).toBeNull();
  });
});

// Against a real Postgres when one is given (WORLD_TEST_DATABASE_URL); skipped otherwise.
const url = process.env.WORLD_TEST_DATABASE_URL;
describe.skipIf(!url)("the Postgres link store", () => {
  let pool: import("pg").Pool;
  let store: import("@/lib/world/portal-access").PgLinkStore;
  const org = `console-test-${Date.now()}`;
  const person = { orgId: org, portal: "vendor" as const, personId: "v-1", personName: "Ray Plumbing", createdBy: "Owen" };
  beforeAll(async () => {
    const { Pool } = await import("pg");
    const { PgLinkStore } = await import("@/lib/world/portal-access");
    pool = new Pool({ connectionString: url });
    store = new PgLinkStore(pool);
  });
  afterAll(async () => {
    await pool.query("DELETE FROM world_portal_links WHERE org_id = $1", [org]);
    await pool.end();
  });

  it("leaves one invite that opens when several are made at the same moment", async () => {
    const who = { ...person, personId: "v-2" };
    const made = await Promise.all(Array.from({ length: 6 }, () => store.create(who, NOW)));
    const opened = await Promise.all(made.map((m) => (m.ok ? store.use(m.value.token, NOW + 1000) : null)));
    expect(opened.filter((x) => x?.ok)).toHaveLength(1);
  });

  it("makes, replaces, uses once, and turns off links", async () => {
    const a = await store.create(person, NOW);
    const b = await store.create(person, NOW + 1000);
    if (!a.ok || !b.ok) throw new Error("should save");
    expect(await store.use(a.value.token, NOW + 2000)).toEqual({ ok: false, problem: "This link was taken back. Ask your property manager for a new one." });
    const twice = await Promise.all([store.use(b.value.token, NOW + 2000), store.use(b.value.token, NOW + 2000)]);
    expect(twice.filter((x) => x.ok).length).toBe(1);
    const newest = await store.newest(org);
    expect(newest.ok && newest.value.get("vendor:v-1")?.id).toBe(b.value.link.id);
    expect(newest.ok && linkState(newest.value.get("vendor:v-1")!, NOW + 3000).state).toBe("active");
    expect(await store.takeBack(org, "vendor", "v-1", "cancel", NOW + 4000)).toEqual({ ok: true, value: { count: 0 } });
    expect(await store.takeBack(org, "vendor", "v-1", "off", NOW + 5000)).toEqual({ ok: true, value: { count: 1 } });
    const after = await store.byId(b.value.link.id);
    expect(after.ok && after.value?.revokeHow).toBe("off");
    const peek = await store.peek(b.value.token);
    expect(peek.ok && peek.value?.personName).toBe("Ray Plumbing");
    const c = await store.create(person, NOW + 6000);
    if (!c.ok) throw new Error();
    expect(await store.use(c.value.token, NOW + 6000 + LINK_DAYS * DAY)).toEqual({ ok: false, problem: "This link is too old. Ask your property manager for a new one." });
  });
});
