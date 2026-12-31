// Dates and amounts in plain words, with the formatters kept. Making a new formatter for every date (toLocaleString)
// is slow enough to matter when a whole town is read at once.
const formats = new Map<string, Intl.DateTimeFormat>();

function kept(opts: Intl.DateTimeFormatOptions, locale = "en-US"): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(opts)}`;
  let f = formats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, opts);
    formats.set(key, f);
  }
  return f;
}

export function dateFormat(opts: Intl.DateTimeFormatOptions, locale = "en-US"): (t: number) => string {
  const f = kept(opts, locale);
  return (t: number) => f.format(t);
}

const dollars = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** Whole US dollars, like $2,350. */
export const money = (n: number) => `$${dollars.format(Math.round(n))}`;

/** Midnight in a time zone, for a moment in time. */
export function startOfDayIn(zone: string): (t: number) => number {
  const f = kept({ hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: zone }, "en-GB");
  const since = (t: number) => {
    const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
    return ((Number(p.hour) % 24) * 3600 + Number(p.minute) * 60 + Number(p.second)) * 1000;
  };
  return (t: number) => {
    const at = t - since(t) - (t % 1000);
    // The day the clocks change is an hour short or long, so the first guess can miss midnight by that hour.
    const off = since(at);
    return off === 0 ? at : off > 43_200_000 ? at + (86_400_000 - off) : at - off;
  };
}

/** Midnight of the day `days` days before today, in a time zone: the clocks may have changed since then. */
export function daysBackIn(zone: string): (now: number, days: number) => number {
  const start = startOfDayIn(zone);
  // Aim at noon of that day, so an hour more or less never lands on the day before or after.
  return (now, days) => (days <= 0 ? start(now) : start(start(now) - days * 86_400_000 + 43_200_000));
}

/** The year, month (1 to 12) and day of a moment, in a time zone. */
export function ymdIn(zone: string): (t: number) => { year: number; month: number; day: number } {
  const f = kept({ year: "numeric", month: "numeric", day: "numeric", timeZone: zone });
  return (t) => {
    const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
    return { year: Number(p.year), month: Number(p.month), day: Number(p.day) };
  };
}

const withCents = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** A bill's amount: whole dollars when it has no cents ($420), cents when it does ($420.50). */
export const amount = (n: number) => (Number.isInteger(n) ? money(n) : `$${withCents.format(n)}`);

/** How long ago, in plain words: "just now", "12 min ago", "3 hours ago", "2 days ago". */
export function ago(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  return `${Math.floor(h / 24)} days ago`;
}

const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
/** The local hour (0 to 23) and weekday (0 is Sunday) of a moment, in a time zone. */
export function clockIn(zone: string): (t: number) => { hour: number; weekday: number } {
  const f = kept({ hour: "2-digit", hourCycle: "h23", weekday: "short", timeZone: zone });
  return (t: number) => {
    const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
    return { hour: Number(p.hour) % 24, weekday: WEEKDAY[p.weekday] ?? 0 };
  };
}
