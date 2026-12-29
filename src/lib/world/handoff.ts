// Pure, and safe in the browser.
//
// Who has this conversation (docs/competitors.md, console ask 36). Every conversation with the agents is held by the
// agent or by a person in the office. "I'll take it" pauses the agent for that caller: the person answers them from
// their own phone, and the agent stops replying. "Give it back" hands the caller back to the agent. World keeps who
// holds each caller and the voice console reads it; World never calls, texts or answers anyone.

import type { FactFix, FactLine } from "./fact-fix";

/** One conversation as the office sees it: a caller and their latest talk with the agents. */
export interface Conversation {
  /** The caller's number in full international form ("+13105550142"). The key the console knows them by. */
  caller: string;
  name: string;
  /** "+1 310 555 0142", and as a tel: link the office taps on its own phone. */
  phone: string;
  callBack: string;
  /** The agent who talked with them last. null: the console did not say. */
  agent: string | null;
  /** What they asked last, in a sentence or two. */
  asked: string;
  /** Their last talk: "Dec 23, 4:10 PM", and in milliseconds. */
  when: string;
  at: number;
  /** How many times they called or wrote in what World read. */
  times: number;
  /** Their last call in the console, to read and hear it. null in the demo. */
  callId: string | null;
  /** The fact sheet line the agent answered from (fact-fix.ts). null: the console did not say (console ask 34). */
  fact: FactLine | null;
  /** A person holds it. null: the agent has it. */
  heldBy: Held | null;
}

export interface Held {
  name: string;
  /** ISO time. */
  since: string;
}

export interface ConversationsView {
  list: Conversation[];
  /** How far back World read: "the last 300 calls". */
  reach: string;
  /** False when holding cannot be saved here (no database yet). */
  canSave: boolean;
  /** The fixes the office saved, newest first (fact-fix.ts). */
  fixes: FactFix[];
  /** For a report over a period: false while older calls are still being read, so the list starts later than asked. */
  covered?: boolean;
  /** A real client's World: the requests people filed in its property system, each waiting for the office. */
  tickets?: TicketsView;
}

/**
 * Requests filed in the client's property system (Buildium): a resident files a ticket and waits for the office. Every
 * time here comes from the request and its own history in the console's copy; a time the copy does not give is null.
 */
export interface TicketsView {
  system: string;
  /** The day of the copy: "Dec 14". Open tickets are measured up to it. */
  copied: string | null;
  /** The last this many days before the copy. */
  days: number;
  filed: number;
  /** Of those, how many the office wrote on, and the middle wait before it did ("2 days"). */
  answered: number;
  medianAnswer: string | null;
  /** Still open at the copy, and how many of those nobody from the office had written on. */
  open: number;
  unanswered: number;
  /** Marked done, and the middle time from filed to done. */
  done: number;
  medianDone: string | null;
  /** The newest tickets of the period, newest first. */
  list: Ticket[];
  /** Whether the office's answer times are known: read, still being read (the first time), or not in the copy. */
  times: "ready" | "reading" | "missing";
}

export interface Ticket {
  id: string;
  name: string;
  /** Who filed it: a resident, an owner, someone else. */
  from: "resident" | "owner" | "other";
  place: string | null;
  asked: string;
  state: "new" | "working" | "done";
  filed: string;
  at: number;
  /** "Office first wrote after 2 days", "No answer from the office in 15 days", "Office wrote on it". */
  wait: string;
  /** "Done after 4 days". null: not done, or the copy does not say when. */
  doneAfter: string | null;
  /** True when it waited a day or more for the office's first answer, or is still waiting. */
  slow: boolean;
}

/** One saved step: a person took a caller, or gave them back. */
export interface HandoffMove {
  caller: string;
  take: boolean;
  by: string;
  at: string;
}

export const NAME_MAX = 60;

/** A caller key World accepts: a full international number. */
export function callerOk(v: unknown): v is string {
  return typeof v === "string" && /^\+[1-9]\d{6,14}$/.test(v);
}

/** Who holds each caller now, from every saved step: the newest step wins. */
export function heldNow(moves: HandoffMove[]): Map<string, Held> {
  const last = new Map<string, HandoffMove>();
  for (const m of [...moves].sort((a, b) => a.at.localeCompare(b.at))) last.set(m.caller, m);
  const out = new Map<string, Held>();
  for (const [caller, m] of last) if (m.take) out.set(caller, { name: m.by, since: m.at });
  return out;
}

/** The conversations with who holds each one. The ones a person holds come first, then the newest. */
export function withHolders(list: Omit<Conversation, "heldBy">[], held: Map<string, Held>): Conversation[] {
  return list
    .map((c) => ({ ...c, heldBy: held.get(c.caller) ?? null }))
    .sort((a, b) => Number(b.heldBy !== null) - Number(a.heldBy !== null) || b.at - a.at);
}

/** "Sarah has it", "Dana has it". */
export function holderWords(c: Pick<Conversation, "agent" | "heldBy">): string {
  if (c.heldBy) return `${c.heldBy.name} has it`;
  return `${c.agent ?? "The agent"} has it`;
}

/** The step as the voice console reads it: the outbox (kind handoff). */
export function handoffWire(m: HandoffMove) {
  return { caller: m.caller, held_by: m.take ? "person" : "agent", person: m.take ? m.by : null, changed_by: m.by, changed_at: m.at } as const;
}
