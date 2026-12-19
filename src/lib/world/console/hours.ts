// A client's office hours as the voice console keeps them, one line: "Mon-Fri 09:00-17:00 America/Los_Angeles".
// Days are a range (Mon-Fri) or a list (Mon,Wed,Fri); the time zone may be left out. Read exactly as the console
// reads it (its office-hours.ts), so World and the console agree on which calls came in after hours. Pure.

/** The voice console's own time zone for a client whose office hours name none, or who has no office hours yet. */
export const CONSOLE_ZONE = "America/Los_Angeles";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Minutes from local midnight. zone: the console's own default when the line names none. */
export interface ConsoleHours {
  days: number[];
  open: number;
  close: number;
  zone: string;
}

/** null when there is no line or it cannot be read: then nothing can be counted as after hours. */
export function parseConsoleHours(raw: unknown): ConsoleHours | null {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text || text.length > 120) return null;
  const m = /^([A-Za-z,\- ]+?)\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})(?:\s+([A-Za-z_]+\/[A-Za-z_/]+))?$/.exec(text);
  if (!m) return null;
  const day = (s: string) => DAYS.indexOf(s.trim().slice(0, 3).toLowerCase());
  const days: number[] = [];
  for (const part of m[1].split(",")) {
    const [a, b] = part.split("-").map((x) => day(x));
    if (a === undefined || a < 0) return null;
    if (b === undefined) {
      days.push(a);
      continue;
    }
    if (b < 0) return null;
    for (let d = a; ; d = (d + 1) % 7) {
      days.push(d);
      if (d === b) break;
    }
  }
  const open = Number(m[2]) * 60 + Number(m[3]);
  const close = Number(m[4]) * 60 + Number(m[5]);
  if (!(open >= 0 && close <= 24 * 60 && open < close)) return null;
  const zone = m[6] ?? CONSOLE_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    return null;
  }
  return { days: [...new Set(days)], open, close, zone };
}

const fmts = new Map<string, Intl.DateTimeFormat>();

/** Was the office open at this moment (milliseconds, UTC)? */
export function openAt(h: ConsoleHours, t: number): boolean {
  let f = fmts.get(h.zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: h.zone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    fmts.set(h.zone, f);
  }
  const parts = f.formatToParts(t);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const d = DAYS.indexOf(get("weekday").slice(0, 3).toLowerCase());
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return h.days.includes(d) && minutes >= h.open && minutes < h.close;
}

/** The voice console's reports count a client with no office hours as open weekdays, 9 AM to 6 PM (its reporting.ts). */
export const USUAL_HOURS = { days: [1, 2, 3, 4, 5], open: 9 * 60, close: 18 * 60 } as const;

/** The client's office hours, or the console's usual ones when it has none, so World counts after hours as the console does. */
export function hoursOrUsual(raw: unknown, zone: string | null): { hours: ConsoleHours; usual: boolean } {
  const h = parseConsoleHours(raw);
  return h ? { hours: h, usual: false } : { hours: { days: [...USUAL_HOURS.days], open: USUAL_HOURS.open, close: USUAL_HOURS.close, zone: zone ?? CONSOLE_ZONE }, usual: true };
}
