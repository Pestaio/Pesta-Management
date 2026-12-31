// Pure, and safe in the browser.
//
// Fix a wrong answer in one tap (docs/competitors.md, console ask 34). Other AI agents keep giving a wrong answer even
// after the office fixed it. In World, the office opens a talk in Conversations, taps "Joy got this wrong", sees the
// fact the agent answered from (when the console says), and writes what is right. The fix is kept and the voice console
// collects it, so the agents answer with it from the next call. World never answers anyone itself.

import { secretIn } from "./redact";

/** The fact sheet line an agent answered from. */
export interface FactLine {
  /** The fact sheet's title: "Pool and gym". */
  sheet: string;
  line: string;
}

/** One fix the office saved. */
export interface FactFix {
  id: string;
  /** The caller of the talk the fix came from ("+13105550142"). */
  caller: string;
  /** The agent who gave the wrong answer. null: the console did not say. */
  agent: string | null;
  /** What the talk was about, in a sentence or two. */
  about: string;
  /** The fact the agent answered from. null: the console did not say. */
  fact: FactLine | null;
  /** What is right, in the office's words. */
  right: string;
  by: string;
  /** ISO time. */
  at: string;
}

export const FIX_MAX = 500;

/** Words World never keeps or shows: codes, passwords, Social Security, bank and card numbers (CLAUDE.md). */
export const NEVER_SAY = /\b((?<!\b(?:dress|zip|postal|area)\s)codes?|passcodes?|passwords?|pin|lock ?box(es)?|keypad|alarm|ssn|social security|routing|account (number|no)|bank account|card number|credit card)\b/i;

/** What is wrong with a fix, in plain words. null: it can be saved. */
export function fixProblem(right: unknown): string | null {
  if (typeof right !== "string" || !right.trim()) return "Write what is right first.";
  if (right.trim().length > FIX_MAX) return `Keep it under ${FIX_MAX} letters.`;
  if (NEVER_SAY.test(right) || secretIn(right)) return "Leave out codes, passwords and bank or card numbers. The agents must never say them.";
  return null;
}

/** "Joy got this wrong". */
export const wrongWords = (agent: string | null) => `${agent ?? "The agent"} got this wrong`;

/** The fix as the voice console reads it: the outbox (kind fact_fix) and GET /world/api/console/fixes. */
export function fixWire(f: FactFix) {
  return { fix_id: f.id, caller: f.caller, agent: f.agent, about: f.about, old_fact: f.fact ? { sheet: f.fact.sheet, line: f.fact.line } : null, right: f.right, fixed_by: f.by, fixed_at: f.at } as const;
}
