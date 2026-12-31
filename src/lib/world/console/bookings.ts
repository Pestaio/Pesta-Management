import "server-only";
import { catchUp, closeGap, type Reach } from "./call-pages";
import { callConsoleTool, listOf, type ConsoleLink } from "./mcp";
import { CONVERSATION_SPAN_MS, conversationRoots, legOf, type Leg } from "./legs";

// Every tour or visit the agents booked for a client, from its first call on: the proof of what the agents bring in.
// The console keeps what each call booked on the call itself (its bookings.ts), and list_calls gives it as `booking`.
// World pages back through the whole history once, keeps only the booked calls, then reads just the new calls each
// time. Only reads.

type Rec = Record<string, unknown>;
const word = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

/**
 * Did this call book something? The console's own rule (its reporting.ts isBooked): how a person filed the call wins;
 * unfiled, the booking the console read on it, unless the call was an emergency handed to a person.
 */
export function isBookedCall(c: Rec): boolean {
  const filed = word(c.filed_as);
  if (filed) return filed === "booked" || filed === "tour_booked";
  return !!c.booking && typeof c.booking === "object" && word(c.outcome) !== "emergency_human";
}

/**
 * The calls that count as one booked tour each: a caller handed from one agent to another is one conversation, and only
 * its first booked call counts. Leasing, Performance, Reports and Pesta HQ all count with this, so they agree.
 */
export function bookedOnce(calls: Rec[], lines: [string, string][] = []): Set<Rec> {
  const legs = calls.map(legOf).filter((l): l is Leg => l !== null);
  const roots = conversationRoots(legs, new Map(lines));
  const at = (c: Rec) => (typeof c.at === "string" ? Date.parse(c.at) || 0 : 0);
  const seen = new Set<string>();
  const out = new Set<Rec>();
  for (const c of [...calls].sort((a, b) => at(a) - at(b))) {
    if (!isBookedCall(c)) continue;
    const id = typeof c.id === "string" ? c.id : null;
    const root = id ? (roots.get(id) ?? id) : null;
    if (root && seen.has(root)) continue;
    if (root) seen.add(root);
    out.add(c);
  }
  return out;
}

/** Only what the Leasing page shows of a booked call. */
function keep(c: Rec): Rec {
  const { id, at, agent, caller_name, caller_number, booking, property, unit, filed_as, outcome, summary, channel, duration_sec, line_called } = c;
  return { id, at, agent, caller_name, caller_number, booking, property, unit, filed_as, outcome, summary, channel, duration_sec, line_called };
}

/** What a call around a booked one keeps: enough to tell which conversation it belongs to (legs.ts), and who called. */
function light(c: Rec): Rec {
  const { id, at, agent, caller_name, caller_number, duration_sec, line_called } = c;
  return { id, at, agent, caller_name, caller_number, duration_sec, line_called };
}

const PAGE = 100;
/** Pages read back per visit while the history is not read whole yet. The rest comes on the next visits. */
const BACK_PAGES = 25;
const FRESH_MS = 60_000;

interface Kept extends Reach {
  booked: Map<string, Rec>;
  /** The calls just before a booked one (or the newest ones): a transferred booking's first leg is among them. */
  near: Map<string, Rec>;
  /** The newest call seen: new calls are read from here. */
  newest: string | null;
  /** Where reading back stopped: the oldest call seen. */
  oldest: string | null;
  /** The whole history has been read. */
  complete: boolean;
  /** The first call the console has for this client, once complete. */
  first: string | null;
  at: number;
}

const shared = globalThis as typeof globalThis & { __pestaWorldBookings?: Map<string, Kept>; __pestaWorldBookingsBusy?: Map<string, Promise<unknown>> };
const store: Map<string, Kept> = (shared.__pestaWorldBookings ??= new Map());
const busy: Map<string, Promise<unknown>> = (shared.__pestaWorldBookingsBusy ??= new Map());

type Page = { ok: true; calls: Rec[] } | { ok: false; problem: string };

async function page(link: ConsoleLink, args: Record<string, unknown>): Promise<Page> {
  const r = await callConsoleTool<unknown>(link, "list_calls", { limit: PAGE, ...args });
  return r.ok ? { ok: true, calls: listOf<Rec>(r, "calls") } : { ok: false, problem: r.problem };
}

async function refresh(link: ConsoleLink, slug: string, now: number): Promise<Kept | { problem: string }> {
  const k: Kept = store.get(slug) ?? { booked: new Map(), near: new Map(), newest: null, oldest: null, complete: false, first: null, at: 0 };
  const take = (calls: Rec[]) => {
    for (const c of calls) {
      const id = typeof c.id === "string" ? c.id : null;
      const at = typeof c.at === "string" && Number.isFinite(Date.parse(c.at)) ? c.at : null;
      if (!id || !at) continue;
      if (!k.newest || at > k.newest) k.newest = at;
      if (!k.oldest || at < k.oldest) k.oldest = at;
      if (isBookedCall(c)) k.booked.set(id, keep(c));
      else k.booked.delete(id); // Filed otherwise since: no longer a booking.
      k.near.set(id, light(c));
    }
  };
  // New calls first, newest first, down to the ones already seen.
  if (k.newest) {
    const stopped = await catchUp(k, (args) => page(link, args), take);
    if (stopped) return k.at ? k : { problem: stopped.problem };
  }
  // Then back through the history, from where the last visit stopped.
  for (let i = 0; i < BACK_PAGES && !k.complete; i++) {
    const p = await page(link, k.oldest ? { until: k.oldest } : {});
    if (!p.ok) {
      if (!k.at && !k.newest) return { problem: p.problem };
      break;
    }
    take(p.calls);
    closeGap(k, p.calls);
    if (p.calls.length < PAGE) {
      k.complete = true;
      k.first = k.oldest;
    }
  }
  // Keep only the calls a booked conversation can begin with, and the newest ones for the bookings still to come.
  const booked = [...k.booked.values()].map((c) => Date.parse(String(c.at))).sort((a, b) => a - b);
  const newest = k.newest ? Date.parse(k.newest) : -Infinity;
  for (const [id, c] of k.near) {
    const t = Date.parse(String(c.at));
    if (t >= newest - CONVERSATION_SPAN_MS) continue;
    // The first booked call at or after t: it is near when it began within the span after t.
    let lo = 0, hi = booked.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (booked[mid]! < t) lo = mid + 1;
      else hi = mid;
    }
    if (lo < booked.length && booked[lo]! - t <= CONVERSATION_SPAN_MS) continue;
    k.near.delete(id);
  }
  k.at = now;
  store.set(slug, k);
  return k;
}

/**
 * The client's booked calls, newest first. complete: false while World is still reading back through a long history
 * (the next visits finish it). first: the client's first call, once the history is read whole.
 */
export async function readBookings(link: ConsoleLink, slug: string, now = Date.now()): Promise<{ ok: true; calls: Rec[]; near: Rec[]; complete: boolean; first: string | null; oldest?: string | null } | { ok: false; problem: string }> {
  let k = store.get(slug);
  if (!k || now - k.at >= FRESH_MS) {
    // One read per client at a time: a second visit waits for the first one's answer.
    let run = busy.get(slug) as Promise<Kept | { problem: string }> | undefined;
    if (!run) {
      run = refresh(link, slug, now).finally(() => busy.delete(slug));
      busy.set(slug, run);
    }
    const got = await run;
    if ("problem" in got) return { ok: false, problem: got.problem };
    k = got;
  }
  const calls = [...k.booked.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { ok: true, calls, near: [...k.near.values()], complete: k.complete, first: k.first, oldest: k.oldest };
}

/** Tests only. */
export function forgetBookings(): void {
  store.clear();
  busy.clear();
}
