// One conversation, however many calls the phone engine made of it. Copied from the console (its conversations.ts,
// conversationRoots), read only: when Joy hands a caller to Sarah, the engine places a second call, from Joy's line
// to Sarah's. The call log then has two rows, and the second one shows the client's own line as the caller. World
// reads them as one conversation, as the console's report does, so a transferred caller counts once and is never
// shown the client's own number to call back.

type Rec = Record<string, unknown>;

export interface Leg {
  id: string;
  /** The agent that answered this leg (the console's bot, by name). */
  agent: string;
  caller: string | null;
  /** The line that was dialled, when the console gives it. */
  called: string | null;
  start: number;
  durationSec: number | null;
}

/** How long before the next leg starts the first agent's call may have ended. */
const HANDOFF_BEFORE_MS = 60_000;
/** How long after the next leg starts the first agent's call may still end. */
const HANDOFF_AFTER_MS = 90_000;
/** How long a leg with no length yet is assumed to last. */
const OPEN_LEG_MS = 20 * 60_000;

const e164 = (v: unknown) => (typeof v === "string" && /^\+[1-9]\d{6,14}$/.test(v) ? v : null);

/** A list_calls or get_call row as a leg. null when it lacks an id, an agent or a time. */
export function legOf(c: Rec): Leg | null {
  const id = typeof c.id === "string" ? c.id : null;
  const agent = typeof c.agent === "string" ? c.agent : null;
  const start = typeof c.at === "string" ? Date.parse(c.at) : NaN;
  if (!id || !agent || !Number.isFinite(start)) return null;
  const d = typeof c.duration_sec === "number" && Number.isFinite(c.duration_sec) && c.duration_sec >= 0 ? c.duration_sec : null;
  return { id, agent, caller: e164(c.caller_number), called: e164(c.line_called ?? c.called_number), start, durationSec: d };
}

/** Which agent each of the client's own lines rings, from get_client's phone_numbers ({ number, rings }). */
export function lineOwners(phoneNumbers: unknown): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of Array.isArray(phoneNumbers) ? phoneNumbers : []) {
    const number = e164((n as Rec | null)?.number);
    const rings = (n as Rec | null)?.rings;
    if (number && typeof rings === "string" && rings.trim()) out.set(number, rings.trim());
  }
  return out;
}

/**
 * The first leg of each leg's conversation: roots.get(id) is the caller's own call. A leg that is nobody's
 * continuation is its own root. The console's rule, step for step: the leg came from a line that rings another
 * agent, was answered by a different agent (on its own line, when the dialled line is known), and one of the first
 * agent's calls ended just around when it began (one that ended after it began wins, then the closest end). Only
 * when none ended in that window does a call still going count, the one that began last.
 */
export function conversationRoots(legs: Leg[], owner: Map<string, string>): Map<string, string> {
  const byTime = [...legs].sort((a, b) => a.start - b.start);
  const parent = new Map<string, string>();
  const taken = new Set<string>();
  const longest = byTime.reduce((m, l) => Math.max(m, (l.durationSec ?? 0) * 1000), 0);
  const reach = Math.max(OPEN_LEG_MS, longest + HANDOFF_BEFORE_MS);
  const firstFrom = (from: number) => {
    let lo = 0, hi = byTime.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (byTime[mid]!.start < from) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  for (const b of byTime) {
    const from = b.caller ? owner.get(b.caller) : undefined;
    if (!from || from === b.agent) continue;
    if (b.called && owner.get(b.called) !== b.agent) continue;
    let ended: Leg | null = null, endedRank = Infinity;
    let open: Leg | null = null;
    for (let i = firstFrom(b.start - reach); i < byTime.length; i++) {
      const a = byTime[i]!;
      if (a.id === b.id || a.agent !== from || taken.has(`${a.id}|${b.agent}`)) continue;
      if (a.start > b.start) break;
      if (a.durationSec != null) {
        const gap = a.start + a.durationSec * 1000 - b.start;
        if (gap < -HANDOFF_BEFORE_MS || gap > HANDOFF_AFTER_MS) continue;
        const r = (gap >= 0 ? 0 : 1) * 1e9 + Math.abs(gap);
        if (r < endedRank) {
          ended = a;
          endedRank = r;
        }
      } else if (b.start - a.start <= OPEN_LEG_MS && (!open || a.start > open.start)) {
        open = a;
      }
    }
    const best = ended ?? open;
    if (best) {
      parent.set(b.id, best.id);
      taken.add(`${best.id}|${b.agent}`);
    }
  }
  const root = new Map<string, string>();
  for (const l of legs) {
    const seen = new Set<string>();
    let cur = l.id;
    while (parent.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = parent.get(cur)!;
    }
    root.set(l.id, cur);
  }
  return root;
}

/** The farthest back a leg's conversation can begin: what bookings.ts keeps of the calls around a booked one. */
export const CONVERSATION_SPAN_MS = 2 * 60 * 60_000;
