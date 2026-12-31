// DEMO DATA. Agent results for one manager's town, counted from the made-up requests the board and the cards show.
// Nothing here is a typed-in number: each one is counted from a request's own times.
import { clockIn, dateFormat, daysBackIn, startOfDayIn } from "../dates";
import type { AgentResults, OfficeHours, RequestChannel } from "../model";
import { demoResultsSide, type DemoFact } from "./detail";
import { demoProperty, demoTown } from "./portfolio";
import { reportFromFacts } from "../report";

const DAY = 86_400_000;
export const SPAN_DAYS = 7;

/** The demo office's hours. A real company's hours come from the console (docs/console-asks.md item 14). */
export const DEMO_HOURS: OfficeHours = { days: [1, 2, 3, 4, 5], open: 8, close: 18, words: "Weekdays 8 AM to 6 PM" };

const ROLE = { Joy: "Questions and messages", Sarah: "Rent, leasing and new leads", Mike: "Repairs, lockouts and emergencies" } as const;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function demoAgentResults(managerId: string, now = Date.now(), hours: OfficeHours = DEMO_HOURS): AgentResults | null {
  const t = demoTown(managerId);
  if (!t) return null;
  const zone = t.town.timeZone ?? "UTC";
  const clock = clockIn(zone);
  const closed = (at: number) => {
    const c = clock(at);
    return !hours.days.includes(c.weekday) || c.hour < hours.open || c.hour >= hours.close;
  };
  const first = daysBackIn(zone)(now, SPAN_DAYS - 1);
  const inSpan = (at: number) => at >= first && at <= now;
  const facts: DemoFact[] = [];
  const ems: { at: number; ack: number }[] = [];
  const tours = { booked: 0, came: 0, applied: 0, couldNotBook: 0 };
  for (const b of t.town.buildings) {
    const p = demoProperty(b.id);
    if (!p) continue;
    const side = demoResultsSide(p, t.town.timeZone ?? null, now);
    facts.push(...side.facts.filter((f) => inSpan(f.at)));
    ems.push(...side.ems.filter((e) => inSpan(e.at)));
    for (const s of side.showings) {
      if (inSpan(s.asked)) {
        if (s.state === "needsAgent") tours.couldNotBook++;
        else tours.booked++;
      }
      if (inSpan(s.at) && s.at <= now && s.state === "came") tours.came++;
      if (s.applied && inSpan(s.at)) tours.applied++;
    }
  }
  const after = facts.filter((f) => closed(f.at));
  const answered = facts.filter((f) => f.replyAt !== null);
  const replies = answered.map((f) => (f.replyAt! - f.at) / 1000);
  const med = median(replies);
  const help = median(ems.map((e) => e.ack));
  const channels = new Map<RequestChannel, number>();
  for (const f of facts) if (f.channel) channels.set(f.channel, (channels.get(f.channel) ?? 0) + 1);
  const dayLabel = dateFormat({ weekday: "short", timeZone: zone });
  const dayDate = dateFormat({ month: "short", day: "numeric", timeZone: zone });
  const byDay = Array.from({ length: SPAN_DAYS }, (_, i) => {
    const from = first + i * DAY + DAY / 2; // Noon, so a daylight saving change never moves the label.
    const start = startOfDayIn(zone)(from);
    const end = startOfDayIn(zone)(from + DAY); // Not always 24 hours on: the clocks change twice a year.
    const here = facts.filter((f) => f.at >= start && f.at < end);
    const a = here.filter((f) => closed(f.at)).length;
    return { label: dayLabel(from), date: dayDate(from), office: here.length - a, after: a };
  });
  return {
    span: `${dayDate(first + DAY / 2)} to ${dayDate(now)}`,
    hours,
    requests: facts.length,
    afterHours: after.length,
    afterHoursAnswered: after.filter((f) => f.replyAt !== null).length,
    answered: answered.length,
    waiting: facts.length - answered.length,
    medianReplySec: med === null ? null : Math.round(med),
    workOrders: facts.filter((f) => f.workOrder).length,
    tours,
    leasingAsked: facts.filter((f) => f.kind === "leasing").length,
    emergencies: { count: ems.length, medianHelpMin: help === null ? null : Math.round(help) },
    agents: (["Joy", "Sarah", "Mike"] as const).map((name) => ({
      name,
      role: ROLE[name],
      requests: facts.filter((f) => f.agents.includes(name)).length,
      afterHours: after.filter((f) => f.agents.includes(name)).length,
    })),
    channels: [...channels].map(([channel, count]) => ({ channel, count })).sort((a, b) => b.count - a.count),
    byDay,
    report: reportFromFacts(facts.map((f) => ({ at: f.at, kind: f.kind, status: f.status, after: closed(f.at), steps: f.steps, doneAt: f.doneAt })), ["Joy", "Sarah", "Mike"], tours),
  };
}
