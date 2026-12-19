import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ConsoleClientCard } from "@/lib/world/model";
import type { ClientRow, KnownCard } from "@/lib/world/console/clients";
import { HUB_PAGE, hubFilter, hubOf, hubSort, reasonsOf } from "@/lib/world/console/hub";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const card = (slug: string, over: Partial<ConsoleClientCard> = {}): ConsoleClientCard => ({
  slug,
  name: `Made Up ${slug}`,
  status: "Live",
  agents: 3,
  agentsLive: 3,
  messagesWaiting: 0,
  callsWeek: 10,
  problem: null,
  ...over,
});
const known = (c: ConsoleClientCard, failedAt: number | null = null, at = NOW - 60_000): KnownCard => ({ at, card: c, failedAt });
const row = (slug: string, status: string | null = "Live", name: string | null = null): ClientRow => ({ slug, name, status });

describe("why a client needs someone", () => {
  it("says nothing about a client not read yet", () => {
    expect(reasonsOf(undefined)).toEqual([]);
  });

  it("uses plain rules on the client's own card", () => {
    expect(reasonsOf(known(card("a")))).toEqual([]);
    expect(reasonsOf(known(card("a", { agentsLive: 0 })))).toEqual(["noAgent"]);
    expect(reasonsOf(known(card("a", { messagesWaiting: 2, callsWeek: 0 })))).toEqual(["waiting", "quiet"]);
    // Not live yet: no agent and no calls is expected, not a problem.
    expect(reasonsOf(known(card("a", { status: "Getting set up", agentsLive: 0, callsWeek: 0 })))).toEqual([]);
  });

  it("flags a client that could not be read, and never counts a missing number as 0", () => {
    expect(reasonsOf(known(card("a", { problem: "No answer" })))).toEqual(["failed"]);
    expect(reasonsOf(known(card("a"), NOW))).toEqual(["failed"]);
    expect(reasonsOf(known(card("a", { agentsLive: null, callsWeek: null })))).toEqual([]);
  });
});

describe("the control center", () => {
  const rows = [row("alpha"), row("bravo"), row("charlie", "Getting set up"), row("delta", "Paused"), row("echo")];
  const cards = new Map<string, KnownCard>([
    ["alpha", known(card("alpha", { callsWeek: 40, messagesWaiting: 1 }))],
    ["bravo", known(card("bravo", { agentsLive: 0, callsWeek: 0, agents: 2 }))],
    ["charlie", known(card("charlie", { status: "Getting set up", callsWeek: 2 }), null, NOW - 20 * 60_000)],
  ]);

  it("counts every client by status, and the week only over clients read", () => {
    const h = hubOf(rows, cards, {}, NOW);
    expect(h.total).toBe(5);
    expect(h.byStatus).toEqual([
      { word: "Live", count: 3 },
      { word: "Getting set up", count: 1 },
      { word: "Paused", count: 1 },
    ]);
    expect(h.read).toBe(3);
    expect(h.readAgoMin).toBe(20);
    expect(h.week).toEqual({ calls: 42, waiting: 1, agents: 8, agentsLive: 6 });
    expect(h.needy).toBe(2);
    expect(Object.fromEntries(h.attention.map((a) => [a.key, a.count]))).toEqual({ failed: 0, noAgent: 1, waiting: 1, quiet: 1 });
  });

  it("shows no week before any client is read", () => {
    const h = hubOf(rows, new Map(), {}, NOW);
    expect(h.week).toBeNull();
    expect(h.readAgoMin).toBeNull();
  });

  it("filters by status and by reason", () => {
    expect(hubOf(rows, cards, { filter: "attention" }, NOW).rows.map((r) => r.slug)).toEqual(["alpha", "bravo"]);
    expect(hubOf(rows, cards, { filter: "noAgent" }, NOW).rows.map((r) => r.slug)).toEqual(["bravo"]);
    expect(hubOf(rows, cards, { filter: "setup" }, NOW).rows.map((r) => r.slug)).toEqual(["charlie"]);
    expect(hubOf(rows, cards, { filter: "paused" }, NOW).found).toBe(1);
  });

  it("sorts by the most calls with unread clients last", () => {
    expect(hubOf(rows, cards, { sort: "calls" }, NOW).rows.map((r) => r.slug)).toEqual(["alpha", "charlie", "bravo", "delta", "echo"]);
  });

  it("finds a client by its name from the card, and pages 25 at a time", () => {
    expect(hubOf(rows, cards, { query: "made up bravo" }, NOW).rows.map((r) => r.slug)).toEqual(["bravo"]);
    const many = Array.from({ length: 10_000 }, (_, i) => row(`c${String(i).padStart(5, "0")}`));
    const h = hubOf(many, new Map(), { page: 400 }, NOW);
    expect(h.pages).toBe(10_000 / HUB_PAGE);
    expect(h.rows).toHaveLength(HUB_PAGE);
    expect(hubOf(many, new Map(), { page: 9_999 }, NOW).page).toBe(400);
  });

  it("takes only known filters and sorts from the address", () => {
    expect(hubFilter("noAgent")).toBe("noAgent");
    expect(hubFilter("<script>")).toBe("all");
    expect(hubSort("calls")).toBe("calls");
    expect(hubSort(undefined)).toBe("name");
  });
});
