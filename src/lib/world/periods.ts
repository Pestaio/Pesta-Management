// The time filter on a client's Leasing page: the last 7 days, the last month, or everything World has read.

export type Period = "week" | "month" | "all";

export const PERIODS: { key: Period; label: string; words: string }[] = [
  { key: "week", label: "7 days", words: "in the last 7 days" },
  { key: "month", label: "1 month", words: "in the last month" },
  { key: "all", label: "All time", words: "" },
];

/** The first moment inside the period, in milliseconds. null: everything counts. */
export function periodStart(p: Period, now: number): number | null {
  if (p === "week") return now - 7 * 24 * 60 * 60 * 1000;
  if (p === "month") {
    // The same day last month, or that month's last day when it is shorter (Mar 31 goes back to Feb 28).
    const d = new Date(now);
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - 1);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d.getTime();
  }
  return null;
}

/** The items whose moment falls inside the period, in their own order. */
export function inPeriod<T extends { at: number }>(list: T[], p: Period, now: number): T[] {
  const from = periodStart(p, now);
  return from === null ? list : list.filter((x) => x.at >= from && x.at <= now + 60_000);
}
