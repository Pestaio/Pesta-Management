import "server-only";
import type { ConsoleClientCard, HqHub, HqHubFilter, HqHubSort, HqReason } from "../model";
import { cardOf, clientsSetting, consoleClientRows, knownCards, STATUS, type ClientRow, type KnownCard } from "./clients";

// Pesta HQ's control center: every client counted, the ones that need someone found by plain rules, and one page of
// the list at a time. Built to stay quick with 10,000 clients:
// - Who the clients are and their status come from one list_clients answer (clients.ts), so those totals cover all.
// - Calls, messages and agents come from each client's card. Cards are read for the page someone looks at, and in the
//   background a few at a time, so in a while every client has been read. The totals say how many are counted.
// Nothing is scored or guessed: a client is counted only on what its own card says.

type Env = NodeJS.ProcessEnv;

export const HUB_PAGE = 25;
/** A card read longer ago than this is read again by the background reader. */
const STALE_MS = 30 * 60_000;
/** After a full pass, the next one starts no sooner than this, and only when someone opens HQ. */
const PASS_GAP_MS = 10 * 60_000;
/** Clients read at once in the background: the console is never asked dozens of things at once. */
const AT_ONCE = 3;

/** Plain rules, in the order they are shown. */
export const REASONS: { key: HqReason; word: string }[] = [
  { key: "failed", word: "Could not be read" },
  { key: "noAgent", word: "Live, no agent answering" },
  { key: "waiting", word: "Messages waiting" },
  { key: "quiet", word: "Live, no calls this week" },
];

/** Why a client needs someone, from its own card. Nothing when its card has not been read. */
export function reasonsOf(k: Pick<KnownCard, "card" | "failedAt"> | null | undefined): HqReason[] {
  if (!k) return [];
  const c = k.card;
  const out: HqReason[] = [];
  if (c.problem || k.failedAt !== null) out.push("failed");
  if (c.problem) return out;
  const live = c.status === STATUS.live;
  if (live && c.agentsLive === 0) out.push("noAgent");
  if ((c.messagesWaiting ?? 0) > 0) out.push("waiting");
  if (live && c.callsWeek === 0) out.push("quiet");
  return out;
}

/** The status a client shows: the console's list, else its card. */
const statusOf = (r: ClientRow, k: KnownCard | undefined) => r.status ?? (k && !k.card.problem ? k.card.status : null);
const nameOf = (r: ClientRow, k: KnownCard | undefined) => r.name ?? (k && !k.card.problem ? k.card.name : null);

const FILTERS: HqHubFilter[] = ["all", "attention", "live", "setup", "paused", "failed", "noAgent", "waiting", "quiet"];
const SORTS: HqHubSort[] = ["name", "calls", "waiting"];
export const hubFilter = (v: unknown): HqHubFilter => (FILTERS.includes(v as HqHubFilter) ? (v as HqHubFilter) : "all");
export const hubSort = (v: unknown): HqHubSort => (SORTS.includes(v as HqHubSort) ? (v as HqHubSort) : "name");

function keeps(f: HqHubFilter, r: ClientRow, k: KnownCard | undefined): boolean {
  if (f === "all") return true;
  const s = statusOf(r, k);
  if (f === "live") return s === STATUS.live;
  if (f === "setup") return s === STATUS.onboarding || s === STATUS.trial;
  if (f === "paused") return s === STATUS.paused;
  const why = reasonsOf(k);
  return f === "attention" ? why.length > 0 : why.includes(f);
}

/** The hub as numbers and one page of rows. Pure: the rows and the cards known so far go in. */
export function hubOf(rows: ClientRow[], known: Map<string, KnownCard>, q: { query?: string; filter?: HqHubFilter; sort?: HqHubSort; page?: number }, now: number): HqHub {
  const filter = q.filter ?? "all";
  const sort = q.sort ?? "name";
  const query = (q.query ?? "").trim().toLowerCase().slice(0, 80);

  const byStatus = new Map<string, number>();
  const attention = new Map<HqReason, number>();
  let read = 0, calls = 0, waiting = 0, agents = 0, agentsLive = 0, needy = 0, oldest: number | null = null;
  for (const r of rows) {
    const k = known.get(r.slug);
    const s = statusOf(r, k) ?? "Not known yet";
    byStatus.set(s, (byStatus.get(s) ?? 0) + 1);
    if (!k) continue;
    read++;
    oldest = oldest === null ? k.at : Math.min(oldest, k.at);
    const why = reasonsOf(k);
    if (why.length) needy++;
    for (const w of why) attention.set(w, (attention.get(w) ?? 0) + 1);
    if (k.card.problem) continue;
    calls += k.card.callsWeek ?? 0;
    waiting += k.card.messagesWaiting ?? 0;
    agents += k.card.agents ?? 0;
    agentsLive += k.card.agentsLive ?? 0;
  }

  const found = rows.filter((r) => {
    const k = known.get(r.slug);
    if (query && !(r.slug.includes(query) || (nameOf(r, k) ?? "").toLowerCase().includes(query))) return false;
    return keeps(filter, r, k);
  });
  const name = (r: ClientRow) => (nameOf(r, known.get(r.slug)) ?? r.slug).toLowerCase();
  const n = (r: ClientRow, f: (c: ConsoleClientCard) => number | null) => {
    const k = known.get(r.slug);
    return k && !k.card.problem ? f(k.card) : null;
  };
  const byNumber = (f: (c: ConsoleClientCard) => number | null) => (a: ClientRow, b: ClientRow) => {
    const x = n(a, f), y = n(b, f);
    // Unknown numbers go last, never counted as 0.
    if (x === null || y === null) return x === y ? name(a).localeCompare(name(b)) : x === null ? 1 : -1;
    return y - x || name(a).localeCompare(name(b));
  };
  found.sort(sort === "calls" ? byNumber((c) => c.callsWeek) : sort === "waiting" ? byNumber((c) => c.messagesWaiting) : (a, b) => name(a).localeCompare(name(b)));

  const pages = Math.max(1, Math.ceil(found.length / HUB_PAGE));
  const page = Math.min(Math.max(1, Math.floor(q.page ?? 1) || 1), pages);
  const ORDER = [STATUS.live, STATUS.onboarding, STATUS.trial, STATUS.paused, STATUS.churned];
  return {
    total: rows.length,
    byStatus: [...byStatus.entries()]
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => (ORDER.indexOf(a.word) + 1 || 99) - (ORDER.indexOf(b.word) + 1 || 99) || b.count - a.count),
    read,
    readAgoMin: oldest === null ? null : Math.max(0, Math.round((now - oldest) / 60_000)),
    week: read > 0 ? { calls, waiting, agents, agentsLive } : null,
    needy,
    attention: REASONS.map((r) => ({ key: r.key, word: r.word, count: attention.get(r.key) ?? 0 })),
    query,
    filter,
    sort,
    found: found.length,
    page,
    pages,
    rows: found.slice((page - 1) * HUB_PAGE, page * HUB_PAGE).map((r) => {
      const k = known.get(r.slug);
      return { slug: r.slug, name: nameOf(r, k), status: statusOf(r, k) };
    }),
  };
}

// The background reader: one pass over every client at a time, kept on globalThis so the whole server shares it.
type Reader = { running: boolean; endedAt: number };
const kept = globalThis as unknown as { __pestaWorldHubReader?: Reader };

/** Read every client's card that is missing or old, a few at a time. Starts only when none is running and the last
 *  pass ended a while ago. Returns at once; the reading goes on in the background. */
export function readEveryClient(env: Env = process.env, now = Date.now()): void {
  const set = clientsSetting(env);
  if (set !== "all" && set.length === 0) return;
  const r = (kept.__pestaWorldHubReader ??= { running: false, endedAt: 0 });
  if (r.running || now - r.endedAt < PASS_GAP_MS) return;
  r.running = true;
  void (async () => {
    try {
      const rows = await consoleClientRows(env);
      const known = knownCards();
      const todo = rows.filter((x) => {
        const k = known.get(x.slug);
        return !k || Date.now() - k.at > STALE_MS || k.failedAt !== null;
      });
      let next = 0;
      const worker = async () => {
        while (next < todo.length) {
          const slug = todo[next++]!.slug;
          await cardOf(slug, env, Date.now()).catch(() => null);
        }
      };
      await Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, worker));
    } finally {
      r.running = false;
      r.endedAt = Date.now();
    }
  })();
}

/** HQ's control center: every client counted, and one page of the list. */
export async function consoleHub(q: { query?: string; filter?: HqHubFilter; sort?: HqHubSort; page?: number }, env: Env = process.env, now = Date.now()): Promise<HqHub> {
  const rows = await consoleClientRows(env, now);
  readEveryClient(env, now);
  return hubOf(rows, knownCards(), q, now);
}

/** One row's card, read now (or from the last minute). */
export async function consoleCard(slug: string, env: Env = process.env, now = Date.now()): Promise<{ card: ConsoleClientCard; reasons: HqReason[] }> {
  const card = await cardOf(slug, env, now);
  return { card, reasons: reasonsOf(knownCards().get(slug) ?? { card, failedAt: card.problem ? now : null }) };
}
