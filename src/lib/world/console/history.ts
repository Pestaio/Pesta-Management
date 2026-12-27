import "server-only";
import { callConsoleTool, listOf, type ConsoleLink } from "./mcp";

// A client's calls back to the first one, for the reports over a month or from the beginning. Read from the voice
// console's list_calls only: the newest calls first, then back through the history a few pages per visit until the
// period asked for is covered, so a long history never makes one page wait. Kept light (only what the reports read)
// and only for the clients whose reports were opened lately. Only reads.

type Rec = Record<string, unknown>;

/** What the reports read from a call: who, when, which agent, what was asked and how it was filed. */
const FIELDS = [
  "id", "at", "agent", "caller_name", "caller_number", "caller_type", "call_type", "channel", "summary", "outcome", "filed_as",
  "booking", "property", "unit", "urgent", "duration_sec", "line_called", "called_number",
] as const;
const SUMMARY_MAX = 600;

const PAGE = 100;
/** Pages read back per visit. The rest comes on the next visits. */
const BACK_PAGES = 25;
/** New calls are read again after this long. */
const FRESH_MS = 60_000;
/** The most calls kept for one client, newest first. Past it the history counts as read as far as it goes. */
const MOST_CALLS = 20_000;
/** Clients kept at once; the one not used the longest goes first. */
const MOST_CLIENTS = 24;

interface Kept {
  calls: Map<string, Rec>;
  newest: string | null;
  oldest: string | null;
  /** Every call the console has for this client has been read. */
  complete: boolean;
  at: number;
  used: number;
}

const shared = globalThis as typeof globalThis & { __pestaWorldHistory?: Map<string, Kept>; __pestaWorldHistoryBusy?: Map<string, Promise<unknown>> };
const store: Map<string, Kept> = (shared.__pestaWorldHistory ??= new Map());
const busy: Map<string, Promise<unknown>> = (shared.__pestaWorldHistoryBusy ??= new Map());

function light(c: Rec): Rec {
  const out: Rec = {};
  for (const f of FIELDS) if (c[f] !== undefined) out[f] = c[f];
  if (typeof out.summary === "string" && out.summary.length > SUMMARY_MAX) out.summary = out.summary.slice(0, SUMMARY_MAX);
  return out;
}

async function page(link: ConsoleLink, args: Record<string, unknown>): Promise<{ ok: true; calls: Rec[] } | { ok: false; problem: string }> {
  const r = await callConsoleTool<unknown>(link, "list_calls", { limit: PAGE, ...args });
  return r.ok ? { ok: true, calls: listOf<Rec>(r, "calls") } : { ok: false, problem: r.problem };
}

const covers = (k: Kept, since: number | null) => k.complete || (since !== null && k.oldest !== null && Date.parse(k.oldest) <= since);

async function refresh(link: ConsoleLink, slug: string, since: number | null, now: number): Promise<Kept | { problem: string }> {
  const k: Kept = store.get(slug) ?? { calls: new Map(), newest: null, oldest: null, complete: false, at: 0, used: now };
  const take = (calls: Rec[]) => {
    for (const c of calls) {
      const id = typeof c.id === "string" ? c.id : null;
      const at = typeof c.at === "string" && Number.isFinite(Date.parse(c.at)) ? c.at : null;
      if (!id || !at) continue;
      if (!k.newest || at > k.newest) k.newest = at;
      if (!k.oldest || at < k.oldest) k.oldest = at;
      k.calls.set(id, light(c));
    }
  };
  // New calls first, newest first, until the last one already seen.
  if (k.newest && now - k.at >= FRESH_MS) {
    let until: string | null = null;
    for (let i = 0; i < 10; i++) {
      const p = await page(link, until ? { since: k.newest, until } : { since: k.newest });
      if (!p.ok) return k.at ? k : { problem: p.problem };
      take(p.calls);
      const last = p.calls.at(-1)?.at;
      if (p.calls.length < PAGE || typeof last !== "string" || last === until) break;
      until = last;
    }
  }
  // Then back through the history, from where the last visit stopped, until the period asked for is covered.
  for (let i = 0; i < BACK_PAGES && !covers(k, since); i++) {
    const p = await page(link, k.oldest ? { until: k.oldest } : {});
    if (!p.ok) {
      if (!k.at && !k.newest) return { problem: p.problem };
      break;
    }
    const before = k.calls.size;
    take(p.calls);
    if (p.calls.length < PAGE || k.calls.size === before || k.calls.size >= MOST_CALLS) k.complete = true;
  }
  k.at = now;
  k.used = now;
  store.set(slug, k);
  // Room for the next client: the one not used the longest goes.
  while (store.size > MOST_CLIENTS) {
    const old = [...store.entries()].sort((a, b) => a[1].used - b[1].used)[0];
    if (!old || old[0] === slug) break;
    store.delete(old[0]);
  }
  return k;
}

export interface CallHistory {
  /** The calls at or after `since` (all of them with no `since`), newest first. */
  calls: Rec[];
  /** The oldest call read so far, as the console gives it. null: no call at all. */
  oldest: string | null;
  /** false: older calls are still to be read, so the period is covered only from `oldest` on. */
  covered: boolean;
}

/** A client's calls since a moment (milliseconds), or since the first one when `since` is null. Only reads. */
export async function callHistory(link: ConsoleLink, slug: string, since: number | null, now = Date.now()): Promise<{ ok: true; value: CallHistory } | { ok: false; problem: string }> {
  let k = store.get(slug);
  if (!k || now - k.at >= FRESH_MS || !covers(k, since)) {
    // One read per client at a time: a second visit waits for the first one's answer.
    let run = busy.get(slug) as Promise<Kept | { problem: string }> | undefined;
    if (!run) {
      run = refresh(link, slug, since, now).finally(() => busy.delete(slug));
      busy.set(slug, run);
    }
    const got = await run;
    if ("problem" in got) return { ok: false, problem: got.problem };
    k = got;
  }
  k.used = now;
  const calls = [...k.calls.values()].filter((c) => since === null || Date.parse(String(c.at)) >= since).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { ok: true, value: { calls, oldest: k.oldest, covered: covers(k, since) } };
}

/** Tests only. */
export function forgetHistory(): void {
  store.clear();
  busy.clear();
}
