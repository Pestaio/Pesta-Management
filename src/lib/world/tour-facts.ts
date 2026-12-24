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
