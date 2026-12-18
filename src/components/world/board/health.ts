import type { WindowCounts } from "@/lib/world/model";
import type { BuildingAlert } from "./alerts";

// How well each building is being looked after, from what is open on it right now. Not a score: four plain levels,
// each with the reasons that put it there, so a manager sees why and what fixes it. Every action that settles a
// request, a yes or a bill moves the building back toward Good on the next look.
//   emergency:  an emergency is open
//   behind:     much waits on the office for its size (1 for every 20 homes, at least 3), or many homes are down
//   care:       something waits on the office
//   good:       nothing waits
export type Health = "emergency" | "behind" | "care" | "good";
export const HEALTH_ORDER: Health[] = ["emergency", "behind", "care", "good"];
export const HEALTH_WORD: Record<Health, string> = { emergency: "Emergency", behind: "Behind", care: "Needs care", good: "Good" };

export interface BuildingHealth {
  level: Health;
  /** Plain reasons, most urgent first. Empty when Good. */
  why: string[];
}

/** How much can wait on the office before a building is Behind. */
export const behindAt = (homes: number) => Math.max(3, Math.ceil(homes / 20));

export function healthOf(a: BuildingAlert | undefined, counts: WindowCounts): BuildingHealth {
  const why: string[] = [];
  const ems = a?.emergency ?? 0;
  const waiting = a?.needsYou ?? 0;
  const downShare = counts.total > 0 ? counts.down / counts.total : 0;
  if (ems) why.push(ems === 1 ? "1 emergency open" : `${ems} emergencies open`);
  if (waiting) why.push(waiting === 1 ? "1 thing waits on you" : `${waiting} things wait on you`);
  const manyDown = counts.down >= 2 && downShare > 0.05;
  if (manyDown) why.push(`${counts.down} homes down`);
  const level: Health = ems ? "emergency" : waiting >= behindAt(counts.total) || manyDown ? "behind" : waiting ? "care" : "good";
  return { level, why };
}

export type HealthTally = Record<Health, number>;

export function tally(levels: Iterable<Health>): HealthTally {
  const t: HealthTally = { emergency: 0, behind: 0, care: 0, good: 0 };
  for (const l of levels) t[l] += 1;
  return t;
}

/** A landlord's or a town's level: the worst of its buildings. */
export function worst(t: HealthTally): Health {
  return HEALTH_ORDER.find((h) => t[h] > 0) ?? "good";
}
