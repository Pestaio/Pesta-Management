import "server-only";
import type { Loaded } from "../source";
import { dateFormat } from "../dates";
import type { Conversation } from "../handoff";
import { consoleLink } from "./mcp";
import { consoleSlugOf, consoleWorld, type ConsoleWorld } from "./world";
import { nameOf, spoken } from "./calls";
import { conversationRoots, legOf, type Leg } from "./legs";
import { asE164, callBackOf, readCalls, tidy } from "./leasing";

// A client's conversations with its agents (handoff.ts), read live from the voice console's calls: one per caller,
// newest first. Only what the console says: a caller with no number is left out, because the agent could not be
// paused for them, and the client's own lines are never a caller (a transfer from Joy to Sarah is one conversation).

type Rec = Record<string, unknown>;

const MOST = 60;
const SOMEONE = "Someone who called";
const text = (v: unknown, max = 60) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);

/** One conversation per caller, newest first. Pure. */
export function conversationsFrom(w: Pick<ConsoleWorld, "zone" | "lines">, calls: Rec[], now: number): Omit<Conversation, "heldBy">[] {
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
      // A transferred call's other leg is the same talk, not a second one.
      if (roots.get(id) !== roots.get(same.callId ?? "")) same.times += 1;
      if (same.name === SOMEONE) same.name = text(nameOf(c.caller_name)) ?? same.name;
      continue;
    }
    if (out.size >= MOST) continue;
    const back = callBackOf(caller);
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
  const calls = await readCalls({ ...base, org: slug });
  if (!calls.ok) return { ok: false, missing: calls.problem };
  return { ok: true, value: conversationsFrom(w.value, calls.calls, now) };
}
