import "server-only";
import type { Loaded } from "../source";
import { dateFormat, startOfDayIn } from "../dates";
import { CONSOLE_ZONE } from "./hours";
import type { Conversation } from "../handoff";
import { consoleLink } from "./mcp";
import { consoleSlugOf, consoleWorld, type ConsoleWorld } from "./world";
import { nameOf, spoken } from "./calls";
import { conversationRoots, legOf, type Leg } from "./legs";
import { callHistory } from "./history";
import { readCalls } from "./call-pages";
import { asE164, callBackOf, tidy } from "./leasing";

// A client's conversations with its agents (handoff.ts), read live from the voice console's calls: one per caller,
// newest first. Only what the console says: a caller with no number is left out, because the agent could not be
// paused for them, and the client's own lines are never a caller (a transfer from Joy to Sarah is one conversation).

type Rec = Record<string, unknown>;

const MOST = 60;
/** Pages of calls read for the page: the newest 300. */
const PAGES = 3;
const DAY = 86_400_000;
const SOMEONE = "Someone who called";
const text = (v: unknown, max = 60) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);

/** One conversation per caller, newest first, the newest `most` of them. Pure. */
export function conversationsFrom(w: Pick<ConsoleWorld, "zone" | "lines">, calls: Rec[], now: number, most = MOST): Omit<Conversation, "heldBy">[] {
  const when = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: w.zone ?? "UTC" });
  const owners = new Map(w.lines ?? []);
  const byId = new Map<string, Rec>();
  const legs: Leg[] = [];
  for (const c of calls) {
    const leg = legOf(c);
    if (!leg || byId.has(leg.id)) continue;
    byId.set(leg.id, c);
    legs.push(leg);
  }
  const roots = conversationRoots(legs, owners);
  const out = new Map<string, Omit<Conversation, "heldBy">>();
  const seen = new Set<string>();
  const talks = new Map<string, Set<string>>();
  for (const c of calls) {
    const id = text(c.id, 100);
    const t = typeof c.at === "string" ? Date.parse(c.at) : NaN;
    if (!id || seen.has(id) || !Number.isFinite(t) || t > now + 60_000) continue;
    seen.add(id);
    const root = byId.get(roots.get(id) ?? id) ?? c;
    let caller: string | null = null;
    for (const x of [c, root]) {
      const n = asE164(x.caller_number);
      if (n && !owners.has(n)) {
        caller = n;
        break;
      }
    }
    if (!caller) continue;
    const same = out.get(caller);
    if (same) {
      // A transferred call's other leg is the same talk, not a second one, whichever talk it belongs to.
      const known = talks.get(caller)!;
      known.add(roots.get(id) ?? id);
      same.times = known.size;
      if (same.name === SOMEONE) same.name = text(nameOf(c.caller_name)) ?? same.name;
      continue;
    }
    if (out.size >= most) continue;
    const back = callBackOf(caller);
    talks.set(caller, new Set([roots.get(id) ?? id]));
    out.set(caller, {
      caller,
      name: text(nameOf(c.caller_name)) ?? text(nameOf(root.caller_name)) ?? SOMEONE,
      phone: back.phone ?? caller,
      callBack: back.callBack ?? `tel:${caller}`,
      agent: text(c.agent),
      asked: tidy(spoken(typeof c.summary === "string" ? c.summary : null)) || "The call has no summary.",
      when: when(t),
      at: t,
      times: 1,
      callId: id,
      // Which fact the agent answered from waits on console ask 34.
      fact: null,
    });
  }
  return [...out.values()].sort((a, b) => b.at - a.at);
}

/** The client's conversations, read from the console now. */
export async function consoleConversations(orgId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<Loaded<Omit<Conversation, "heldBy">[]>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const w = await consoleWorld(orgId, env, now);
  if (!w.ok) return w;
  const calls = await readCalls({ ...base, org: slug }, PAGES);
  if (!calls.ok) return { ok: false, missing: calls.problem };
  return { ok: true, value: conversationsFrom(w.value, calls.calls, now) };
}

/**
 * Every conversation of the last `days` days (today included), or since the first call when `days` is null, for the
 * reports: all of them, not the newest few. `covered` is false while older calls are still being read.
 */
export async function consolePeriodConversations(orgId: string, days: number | null, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<Loaded<{ list: Omit<Conversation, "heldBy">[]; covered: boolean; reach: string }>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const w = await consoleWorld(orgId, env, now);
  if (!w.ok) return w;
  const since = days === null ? null : startOfDayIn(w.value.zone ?? CONSOLE_ZONE)(now) - (days - 1) * DAY;
  const h = await callHistory({ ...base, org: slug }, slug, since, now);
  if (!h.ok) return { ok: false, missing: h.problem };
  const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: w.value.zone ?? "UTC" });
  const first = h.value.oldest ? Date.parse(h.value.oldest) : NaN;
  const reach = days !== null ? `the last ${days} days` : Number.isFinite(first) ? `all the calls since ${day(first)}` : "all the calls";
  return { ok: true, value: { list: conversationsFrom(w.value, h.value.calls, now, Infinity), covered: h.value.covered, reach } };
}
