// The four facts Sarah needs before a tour: when they move in, their budget, their pets, and which home. A tour booked
// without them wastes a showing agent's trip, so each showing says which ones are still missing, and the office can ask
// Sarah to get the rest. World only shows what the voice console sent: a fact it did not send shows as missing.

import type { TourFacts } from "./model";

export type FactKey = keyof TourFacts;
export const FACT_KEYS: FactKey[] = ["moveIn", "budget", "pets", "home"];

/** What each fact is called on screen, in a sentence after "Sarah does not know". */
export const FACT_WORDS: Record<FactKey, { label: string; inline: string }> = {
  moveIn: { label: "Move in", inline: "when they move in" },
  budget: { label: "Budget", inline: "their budget" },
  pets: { label: "Pets", inline: "if they have pets" },
  home: { label: "Home", inline: "which home" },
};

export const NO_FACTS: TourFacts = { moveIn: null, budget: null, pets: null, home: null };

/** The facts still missing, in the order Sarah asks for them. */
export function missingFacts(f: TourFacts): FactKey[] {
  return FACT_KEYS.filter((k) => f[k] === null || f[k] === "");
}

/** "when they move in and their budget": a list in plain words. */
export function factsInWords(keys: FactKey[]): string {
  const w = keys.map((k) => FACT_WORDS[k].inline);
  return w.length <= 1 ? (w[0] ?? "") : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`;
}

/** A move in date as the console sends it (2027-02-01), checked. null when it is not a real day. */
export function moveInDay(v: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? v : null;
}

/** "Feb 1, 2027" from 2027-02-01. */
export function moveInWords(day: string): string {
  const [y, mo, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, mo! - 1, d!)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** The console sent at least one of the facts on this booking: until it does, none of its bookings can show them. */
export function factsSent(b: unknown): boolean {
  if (!b || typeof b !== "object") return false;
  const r = b as Record<string, unknown>;
  return ["move_in", "budget", "pets"].some((k) => r[k] !== undefined && r[k] !== null);
}

/** The four facts from a booking as the console keeps it on a call (`move_in`, `budget`, `pets`, and `unit` for which
 *  home). Read leniently: a value that is not right is shown as missing, never guessed. oneHome: the building has a
 *  single home, so which home is known. */
export function factsFrom(b: unknown, oneHome: boolean): TourFacts {
  const r = b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  const moveIn = typeof r.move_in === "string" ? moveInDay(r.move_in.trim()) : null;
  const budget = typeof r.budget === "number" && Number.isFinite(r.budget) && r.budget > 0 && r.budget <= 100_000 ? Math.round(r.budget) : null;
  const pets = typeof r.pets === "string" && r.pets.trim() ? r.pets.trim().replace(/\s+/g, " ").slice(0, 80) : null;
  const unitRaw = [r.unit, r.home].find((x) => typeof x === "string" && x.trim()) as string | undefined;
  const unit = unitRaw ? unitRaw.trim().replace(/\s+/g, " ").slice(0, 20) : null;
  const home = oneHome ? "The house" : unit ? (/^(unit|apt|apartment|#)/i.test(unit) ? unit : `Unit ${unit}`) : null;
  return { moveIn, budget, pets, home };
}

/** The office asked the leasing agent to find out the missing facts before a tour (a client World's booked tour). */
export interface FactAsk {
  /** A new id from the store (a random UUID). */
  id: string;
  /** The console's call the tour was booked on. */
  callId: string;
  missing: FactKey[];
  at: string;
}

/** Each fact by the name the console uses for it. */
export const FACT_WIRE: Record<FactKey, string> = { moveIn: "move_in", budget: "budget", pets: "pets", home: "home" };

/** Which facts to ask about, from what the page sent: only real ones, once each, in Sarah's order. null when none. */
export function askedFacts(v: unknown): FactKey[] | null {
  if (!Array.isArray(v) || v.length > FACT_KEYS.length) return null;
  const keys = FACT_KEYS.filter((k) => v.includes(k));
  return keys.length && keys.length === v.length ? keys : null;
}

/** An ask as the console collects it. */
export function factAskWire(a: FactAsk): Record<string, unknown> {
  return { ask_id: a.id, call_id: a.callId, missing: a.missing.map((k) => FACT_WIRE[k]), asked_at: a.at };
}
