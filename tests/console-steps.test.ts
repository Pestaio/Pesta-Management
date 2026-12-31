import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { consoleRequests, parseStep, signBody, signedByConsole, stateZone, tradePerson, type ConsoleStep } from "@/lib/world/requests/console-steps";
import { MemoryStepStore, PgStepStore } from "@/lib/world/requests/step-store";
import type { ResidentPortal } from "@/lib/world/model";

// Made-up data only: the demo company's own resident, never a real client.
const SECRET = "s".repeat(40);
const NOW = Date.parse("2026-12-29T18:00:00Z");
const base = { client: { id: "pesta-demo", name: "Pesta Property Management" }, resident: { residentId: "pm-1-p3-h2", name: "Ava Chen", property: "10 Birch Lane", unit: "2" } };
const opened = { id: "e1", type: "request.opened", created_at: "2026-12-29T15:00:00Z", ...base, request: { id: "wr_1", number: 118, what: "tap dripping", where: "kitchen", urgent: false, opened_at: "2026-12-29T15:00:00Z" } };

function step(body: unknown): ConsoleStep {
  const p = parseStep(body, NOW);
  if (!p.ok) throw new Error(p.problem);
  return p.step;
}

describe("the console's signed steps", () => {
  it("holds only over the exact bytes, within five minutes", () => {
    const raw = JSON.stringify(opened);
    const ts = Math.floor(NOW / 1000);
    expect(signedByConsole(raw, String(ts), signBody(SECRET, ts, raw), SECRET, NOW)).toBe(true);
    expect(signedByConsole(raw + " ", String(ts), signBody(SECRET, ts, raw), SECRET, NOW)).toBe(false);
    expect(signedByConsole(raw, String(ts), signBody("x".repeat(40), ts, raw), SECRET, NOW)).toBe(false);
    expect(signedByConsole(raw, String(ts - 301), signBody(SECRET, ts - 301, raw), SECRET, NOW)).toBe(false);
    expect(signedByConsole(raw, null, null, SECRET, NOW)).toBe(false);
  });

  it("refuses what it cannot file, with a plain reason", () => {
    expect(parseStep({ ...opened, type: "request.paid" }, NOW).ok).toBe(false);
    expect(parseStep({ ...opened, resident: {} }, NOW).ok).toBe(false);
    expect(parseStep({ ...opened, request: { id: "wr_1" } }, NOW).ok).toBe(false);
    expect(parseStep({ ...opened, client: { id: "Not A Slug" } }, NOW).ok).toBe(false);
  });

  it("shows the resident each step, with the trade and never a name", () => {
    const steps = [
      step(opened),
      step({ id: "e2", type: "request.vendor_contacted", created_at: "2026-12-29T15:05:00Z", ...base, request: { id: "wr_1" }, vendor: { trade: "plumbing" }, at: "2026-12-29T15:05:00Z" }),
      step({ id: "e3", type: "request.vendor_booked", created_at: "2026-12-29T16:00:00Z", ...base, request: { id: "wr_1" }, vendor: { trade: "plumbing" }, visit: { when: "Tuesday between 9 and 11" }, at: "2026-12-29T16:00:00Z" }),
    ];
    const [q] = consoleRequests(steps, "America/Los_Angeles");
    expect(q.title).toBe("Tap dripping");
    expect(q.status).toBe("inProgress");
    expect(q.ref).toBe("c:wr_1");
    expect(q.textOnly).toBe(true);
    expect(q.steps.map((s) => s.what)).toEqual(["Opened work order 118: tap dripping, in kitchen.", "Asked a plumber to come.", "A plumber is booked for Tuesday between 9 and 11."]);
    expect(q.next).toBe("A plumber comes Tuesday between 9 and 11.");
    expect(q.steps[0].when).toBe("Dec 29, 7:00 AM");
  });

  it("done is the office's word, and a done job taken back is open again", () => {
    const done = step({ id: "e4", type: "request.done", created_at: "2026-12-29T17:00:00Z", ...base, request: { id: "wr_1" }, done: { at: "2026-12-29T17:00:00Z", note: "tap replaced" } });
    let [q] = consoleRequests([step(opened), done], "UTC");
    expect(q.status).toBe("done");
    expect(q.ref).toBeNull();
    expect(q.steps.at(-1)).toMatchObject({ who: "Office", what: 'Marked it done: "tap replaced"' });
    const back = step({ id: "e5", type: "request.reopened", created_at: "2026-12-29T17:30:00Z", ...base, request: { id: "wr_1" }, at: "2026-12-29T17:30:00Z" });
    [q] = consoleRequests([step(opened), done, back], "UTC");
    expect(q.status).toBe("inProgress");
    expect(q.ref).toBe("c:wr_1");
  });

  it("a message the agent took for the office is a request of its own, sent and waiting for the office", () => {
    const msg = { id: "m1", type: "request.message_sent", created_at: "2026-12-29T15:00:00Z", ...base, request: { id: "msg_1", what: "noise from the flat above", where: "2", urgent: false, opened_at: "2026-12-29T15:00:00Z" } };
    let [q] = consoleRequests([step(msg)], "UTC");
    expect(q).toMatchObject({ title: "Noise from the flat above", kind: "other", status: "open", ref: "c:msg_1", textOnly: true });
    expect(q.steps.map((s) => s.what)).toEqual(["Sent your message to the office: noise from the flat above, in 2."]);
    expect(q.next).toBe("Sent to the office. They will follow up with you.");
    expect(parseStep({ ...msg, request: { id: "msg_1", opened_at: "2026-12-29T15:00:00Z" } }, NOW).ok).toBe(false);
    // Someone in the office pressed Handled: it is done, with no words of theirs.
    const done = step({ id: "m2", type: "request.done", created_at: "2026-12-29T17:00:00Z", ...base, request: { id: "msg_1" }, done: { at: "2026-12-29T17:00:00Z", note: null } });
    [q] = consoleRequests([step(msg), done], "UTC");
    expect(q.status).toBe("done");
    expect(q.steps.at(-1)).toMatchObject({ who: "Office", what: "Handled your message." });
    expect(q.next).toBeNull();
  });

  it("a step for a request it never heard open is not shown", () => {
    const lone = step({ id: "e9", type: "request.vendor_contacted", created_at: "2026-12-29T15:05:00Z", ...base, request: { id: "wr_9" }, vendor: { trade: "plumbing" } });
    expect(consoleRequests([lone], "UTC")).toEqual([]);
  });

  it("keeps a retried step once, and each resident sees only their own", async () => {
    const store = new MemoryStepStore();
    expect((await store.add("demo-org", step(opened))).ok).toBe(true);
    const again = await store.add("demo-org", step(opened));
    expect(again.ok && again.value.duplicate).toBe(true);
    const other = await store.forResident("demo-org", "pm-1-p3-h9");
    expect(other.ok && other.value).toEqual([]);
    const mine = await store.forResident("demo-org", "pm-1-p3-h2");
    expect(mine.ok && mine.value.length).toBe(1);
  });

  it("says the trade the way a person would", () => {
    expect(tradePerson("electrical")).toBe("An electrician");
    expect(tradePerson(undefined)).toBe("A tradesperson");
    expect(stateZone("ca")).toBe("America/Los_Angeles");
    expect(stateZone(null)).toBeNull();
  });
});

describe("the receiving door", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is shut without the secret, refuses a bad signature, and files a good step", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("PESTA_WORLD_SECRET", "");
    const { POST } = await import("@/app/(world)/world/api/console/requests/route");
    const raw = JSON.stringify({ ...opened, created_at: new Date().toISOString(), request: { ...opened.request, opened_at: new Date().toISOString() } });
    const ts = Math.floor(Date.now() / 1000);
    const send = (sig: string) => POST(new Request("http://x/world/api/console/requests", { method: "POST", body: raw, headers: { "pesta-event": "request.opened", "pesta-timestamp": String(ts), "pesta-signature": sig } }));
    expect((await send(signBody(SECRET, ts, raw))).status).toBe(503);
    vi.stubEnv("PESTA_WORLD_SECRET", SECRET);
    expect((await send("v1=00")).status).toBe(401);
    vi.stubEnv("PESTA_WORLD_DEMO_AGENTS_ORG", "pesta-demo");
    vi.stubEnv("PESTA_CONSOLE_CLIENTS", "");
    const ok = await send(signBody(SECRET, ts, raw));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, duplicate: false });
    expect(await (await send(signBody(SECRET, ts, raw))).json()).toEqual({ ok: true, duplicate: true });
    vi.stubEnv("PESTA_WORLD_DEMO_AGENTS_ORG", "");
    const raw2 = raw.replace('"e1"', '"e7"');
    const r = await POST(new Request("http://x", { method: "POST", body: raw2, headers: { "pesta-timestamp": String(ts), "pesta-signature": signBody(SECRET, ts, raw2) } }));
    expect(r.status).toBe(404);
  });
});

// The demo portal borrows its agents from a console company that World also opens as a client of its own. The live site
// runs like this (PESTA_CONSOLE_CLIENTS=all), and on 2026-12-30 a demo resident's requests were filed under that client.
describe("the demo portal's agents company is also a client World", () => {
  afterEach(() => vi.unstubAllEnvs());
  const live = () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("PESTA_WORLD_SECRET", SECRET);
    vi.stubEnv("PESTA_WORLD_PASSWORD", "correct horse battery");
    vi.stubEnv("PESTA_CONSOLE_URL", "https://console.example.com");
    vi.stubEnv("PESTA_CONSOLE_MCP_KEY", "pk_staff_test-abcdefghijkl");
    vi.stubEnv("PESTA_CONSOLE_CLIENTS", "pesta-demo,oak-homes");
    vi.stubEnv("PESTA_WORLD_DEMO_AGENTS_ORG", "pesta-demo");
  };
  const portalOf = (residentId: string) => ({ resident: { id: residentId }, home: { state: "CA" }, open: [], done: [] }) as unknown as ResidentPortal;

  it("files a demo resident's request in the demo, where their page looks", async () => {
    live();
    const { POST } = await import("@/app/(world)/world/api/console/requests/route");
    const { withLiveRequests } = await import("@/lib/world/requests/live-requests");
    const at = new Date().toISOString();
    const raw = JSON.stringify({ ...opened, id: "live-1", created_at: at, resident: { residentId: "pm-1-p4-h2", name: "Demo" }, request: { ...opened.request, id: "wr_live", opened_at: at } });
    const ts = Math.floor(Date.now() / 1000);
    const r = await POST(new Request("http://x", { method: "POST", body: raw, headers: { "pesta-timestamp": String(ts), "pesta-signature": signBody(SECRET, ts, raw) } }));
    expect(r.status).toBe(200);
    expect((await withLiveRequests("demo-org", portalOf("pm-1-p4-h2"))).open.map((q) => q.title)).toEqual(["Tap dripping"]);
  });

  it("keeps that company's own residents, and every other client's, in their own World", async () => {
    live();
    const { orgOfClient } = await import("@/lib/world/requests/live-requests");
    expect(await orgOfClient("pesta-demo", "pm-1-p4-h2")).toBe("demo-org");
    expect(await orgOfClient("pesta-demo", "48213")).toBe("console-pesta-demo");
    expect(await orgOfClient("oak-homes", "pm-1-p4-h2")).toBe("console-oak-homes");
    expect(await orgOfClient("elm-homes", "48213")).toBeNull();
  });

  it("shows, and lets them add to, the ones filed in the wrong place before the fix", async () => {
    live();
    const { addToLiveRequest, withLiveRequests } = await import("@/lib/world/requests/live-requests");
    const { stepStore } = await import("@/lib/world/requests/step-store");
    const mine = { ...step(opened), id: "old-1", residentId: "pm-1-p4-h1", requestId: "wr_old", at: Date.now() - 60_000 };
    await stepStore().add("console-pesta-demo", mine);
    await stepStore().add("console-oak-homes", { ...mine, id: "other-1", requestId: "wr_other" });
    expect((await withLiveRequests("demo-org", portalOf("pm-1-p4-h1"))).open.map((q) => q.key)).toEqual(["c:wr_old"]);
    // Another company's page never reads the demo's.
    expect((await withLiveRequests("console-elm-homes", portalOf("pm-1-p4-h1"))).open).toEqual([]);
    vi.stubGlobal("fetch", async () => Response.json({ ok: true }));
    expect((await addToLiveRequest("demo-org", "pm-1-p4-h1", "wr_old", "still leaking")).ok).toBe(true);
    vi.unstubAllGlobals();
    const after = await withLiveRequests("demo-org", portalOf("pm-1-p4-h1"));
    expect(after.open).toHaveLength(1);
    expect(after.open[0].steps.at(-1)).toMatchObject({ who: "You", what: 'Added: "still leaking"' });
  });
});

describe("what the resident adds", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("goes to the console signed, onto their own open request only", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("PESTA_WORLD_SECRET", SECRET);
    vi.stubEnv("PESTA_CONSOLE_URL", "https://console.example.com");
    vi.stubEnv("PESTA_WORLD_DEMO_AGENTS_ORG", "pesta-demo");
    const { addToLiveRequest } = await import("@/lib/world/requests/live-requests");
    const { stepStore } = await import("@/lib/world/requests/step-store");
    const resident = `pm-1-p3-h${Date.now() % 1000}`;
    await stepStore().add("demo-org", { ...step(opened), id: `o-${resident}`, residentId: resident, at: Date.now() - 60_000 });
    const sent: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return Response.json({ ok: true, request_id: "wr_1", notes: 1 });
    });
    expect((await addToLiveRequest("demo-org", "someone-else", "wr_1", "hello")).ok).toBe(false);
    // A card number or a gate code never leaves World, and is never kept.
    for (const words of ["my card is 4111 1111 1111 1111", "the gate code is 4821"]) expect((await addToLiveRequest("demo-org", resident, "wr_1", words)).ok, words).toBe(false);
    const r = await addToLiveRequest("demo-org", resident, "wr_1", "  it is worse now  ");
    expect(r.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://console.example.com/api/world/requests/add");
    const h = sent[0].init.headers as Record<string, string>;
    const body = sent[0].init.body as string;
    expect(JSON.parse(body)).toEqual({ client: "pesta-demo", resident_id: resident, request_id: "wr_1", message: "it is worse now" });
    expect(h["pesta-signature"]).toBe(signBody(SECRET, Number(h["pesta-timestamp"]), body));
    // Shown at once, and the same words twice are already on it.
    const mine = await stepStore().forResident("demo-org", resident);
    expect(mine.ok && consoleRequests(mine.value, "UTC")[0].steps.at(-1)).toMatchObject({ who: "You", what: 'Added: "it is worse now"' });
    expect((await addToLiveRequest("demo-org", resident, "wr_1", "it is worse now")).ok).toBe(false);
    // The console says no: nothing is kept.
    vi.stubGlobal("fetch", async () => Response.json({ ok: false, error: "not_your_request" }, { status: 403 }));
    const no = await addToLiveRequest("demo-org", resident, "wr_1", "one more thing");
    expect(no).toEqual({ ok: false, problem: "That request is not here any more. Send a new message instead." });
  });
});

// Against a real Postgres when one is given (WORLD_TEST_DATABASE_URL); skipped otherwise.
const url = process.env.WORLD_TEST_DATABASE_URL;
describe.skipIf(!url)("the Postgres step store", () => {
  const pool = new Pool({ connectionString: url });
  const store = new PgStepStore(pool);
  const org = `console-test-${Date.now()}`;
  afterAll(async () => {
    await pool.query("DELETE FROM world_console_steps WHERE org_id = $1", [org]);
    await pool.end();
  });

  it("keeps a retried step once, oldest first, and each resident apart", async () => {
    const a = step(opened);
    const b = step({ id: "e2", type: "request.vendor_contacted", created_at: "2026-12-29T15:05:00Z", ...base, request: { id: "wr_1" }, vendor: { trade: "plumbing" } });
    expect(await store.add(org, b)).toEqual({ ok: true, value: { duplicate: false } });
    expect(await store.add(org, a)).toEqual({ ok: true, value: { duplicate: false } });
    expect(await store.add(org, a)).toEqual({ ok: true, value: { duplicate: true } });
    const mine = await store.forResident(org, "pm-1-p3-h2");
    expect(mine.ok && mine.value.map((s) => s.id)).toEqual(["e1", "e2"]);
    expect(await store.forResident(org, "pm-1-p3-h9")).toEqual({ ok: true, value: [] });
  });
});
