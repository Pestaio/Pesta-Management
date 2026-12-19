// The leasing funnel from A to Z in a client's World: of the people who first asked about a home in a period, how many
// got a tour, came, applied, were approved and signed a lease (a new tenant). A tour the agent booked counts on its
// own; every later step counts what the office marked in Leasing, the furthest each person got. Pure.

import type { OfficeView } from "./leasing-moves";
import { periodStart, type Period } from "./periods";

export interface FunnelPerson {
  firstAt: number;
  /** The agent booked a tour on the call. */
  tour: string | null;
  office: Pick<OfficeView, "stage" | "reached">;
}

export interface Funnel {
  asked: number;
  tour: number;
  /** null: the office's marks are not kept (saving is off), so these are not known. */
  came: number | null;
  applied: number | null;
  approved: number | null;
  signed: number | null;
  lost: number | null;
}

const ORDER = ["Contacted", "Tour booked", "Toured", "Applied", "Approved", "Lease signed"] as const;
const rank = (s: string | null) => (s ? ORDER.indexOf(s as (typeof ORDER)[number]) : -1);

export function leasingFunnel(people: FunnelPerson[], period: Period, now: number, marked: boolean): Funnel {
  const from = periodStart(period, now);
  const list = people.filter((p) => (from === null || p.firstAt >= from) && p.firstAt <= now + 60_000);
  const at = (stage: (typeof ORDER)[number]) => list.filter((p) => rank(p.office.reached) >= rank(stage)).length;
  return {
    asked: list.length,
    tour: list.filter((p) => p.tour !== null || (marked && rank(p.office.reached) >= rank("Tour booked"))).length,
    came: marked ? at("Toured") : null,
    applied: marked ? at("Applied") : null,
    approved: marked ? at("Approved") : null,
    signed: marked ? at("Lease signed") : null,
    lost: marked ? list.filter((p) => p.office.stage === "Lost").length : null,
  };
}

/** A whole percent of the people who asked, or null when nobody asked. */
export function shareOf(n: number | null, asked: number): number | null {
  return n === null || asked === 0 ? null : Math.round((n / asked) * 100);
}
