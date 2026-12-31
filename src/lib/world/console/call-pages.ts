import { callConsoleTool, listOf, type ConsoleLink } from "./mcp";

// Reading a client's calls from the voice console, page by page. The console gives them newest first.

type Rec = Record<string, unknown>;
const PAGE = 100;

/**
 * Up to `pages` pages of calls, newest first, each page starting before the oldest call of the one before. since: stop
 * once a page reaches calls older than this (milliseconds), so a week is read whole however busy it was.
 * whole: false when a later page could not be read or the pages ran out first, so older calls are missing.
 */
export async function readCalls(link: ConsoleLink, pages: number, since: number | null = null): Promise<{ ok: true; calls: Rec[]; whole: boolean } | { ok: false; problem: string }> {
  const calls: Rec[] = [];
  let until: string | null = null;
  for (let i = 0; i < pages; i++) {
    const r: Awaited<ReturnType<typeof callConsoleTool<unknown>>> = await callConsoleTool<unknown>(link, "list_calls", until ? { limit: PAGE, until } : { limit: PAGE });
    if (!r.ok) return i === 0 ? { ok: false, problem: r.problem } : { ok: true, calls, whole: false };
    const page: Rec[] = listOf<Rec>(r, "calls");
    calls.push(...page);
    const last: unknown = page.at(-1)?.at;
    if (page.length < PAGE || typeof last !== "string" || last === until) return { ok: true, calls, whole: true };
    if (since !== null && Date.parse(last) < since) return { ok: true, calls, whole: true };
    until = last;
  }
  return { ok: true, calls, whole: false };
}

/** A client's calls read so far, kept between visits (bookings.ts, history.ts). */
export interface Reach {
  /** The newest call seen: new calls are read from here. */
  newest: string | null;
  /** Where reading back stopped: the oldest call seen, down from the newest with nothing missing in between. */
  oldest: string | null;
  /** Every call has been read. */
  complete: boolean;
  /** Calls missing in the middle, after a catch-up that stopped half way: once reading back gets down to `below`, the
   *  calls under it are the ones already read, and the state from before the gap holds again. */
  gap?: { below: string; oldest: string | null; complete: boolean; gap?: Reach["gap"] } | null;
}

type Page = { ok: true; calls: Rec[] } | { ok: false; problem: string };
/** New calls are read from this far before the newest one seen: the console files a call after it ended, or files it
 *  otherwise later, and the first version must not stay. */
const OVERLAP_MS = 86_400_000;
const NEW_PAGES = 10;
const lastOf = (calls: Rec[]) => (typeof calls.at(-1)?.at === "string" ? (calls.at(-1)!.at as string) : null);

/** Reads the calls that came since the last visit. When it stops half way, the rest is left for reading back. */
export async function catchUp(k: Reach, page: (args: Record<string, unknown>) => Promise<Page>, take: (calls: Rec[]) => void): Promise<{ problem: string } | null> {
  if (!k.newest) return null;
  const before = { below: k.newest, oldest: k.oldest, complete: k.complete, gap: k.gap ?? null };
  const since = new Date(Date.parse(k.newest) - OVERLAP_MS).toISOString();
  let until: string | null = null;
  let problem: string | null = null;
  for (let i = 0; i < NEW_PAGES; i++) {
    const p = await page(until ? { since, until } : { since });
    if (!p.ok) {
      if (!until) return { problem: p.problem };
      problem = p.problem;
      break;
    }
    take(p.calls);
    const last = lastOf(p.calls);
    if (p.calls.length < PAGE || !last || last === until) return null;
    until = last;
  }
  // It stopped among calls already read: nothing is missing.
  if (!until || until <= before.below) return null;
  k.oldest = until;
  k.complete = false;
  k.gap = before;
  return problem ? { problem } : null;
}

/** After reading back one page: when it reached the calls under a gap, what was known before the gap holds again. */
export function closeGap(k: Reach, calls: Rec[]): void {
  if (calls.length < PAGE) {
    k.gap = null; // The very first call was reached.
    return;
  }
  const last = lastOf(calls);
  while (k.gap && last && last <= k.gap.below) {
    const g = k.gap;
    if (!g.oldest || last < g.oldest) {
      k.gap = g.gap ?? null;
      continue;
    }
    k.oldest = g.oldest;
    k.complete = g.complete;
    k.gap = g.gap ?? null;
  }
}
