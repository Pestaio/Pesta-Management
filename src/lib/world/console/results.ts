import "server-only";
import type { Loaded } from "../source";
import type { AgentResults, OfficeHours, RequestChannel } from "../model";
import { dateFormat, daysBackIn, startOfDayIn } from "../dates";
import type { LeasingMove } from "../leasing-moves";
import { movesStore, type MovesStore } from "../moves-store";
import { CONSOLE_ZONE, hoursOrUsual, openAt } from "./hours";
import { hoursWords } from "./clients";
import { bookedOnce } from "./bookings";
import { kindOf, type ConsoleCall } from "./calls";
import { readCalls } from "./call-pages";
import { isProspectCall, leasingFrom, withOffice } from "./leasing";
import { callConsoleTool, consoleLink, listOf } from "./mcp";
import { callHistory } from "./history";
import { consoleSlugOf, consoleWorld, type ConsoleWorld } from "./world";
import { reportFromCalls } from "../report";

// Performance in a client's World: what the client's agents did in the last seven days, counted from the voice
// console's own calls (list_calls), read live and never written. The same page as the demo's Agent results. What the
// console does not log (how fast a reply came, how fast help came) stays missing; tours held and applications count
// only what the office wrote down in Leasing.

const DAY = 86_400_000;
const SPAN_DAYS = 7;
/** A busy week can be long: up to fifty pages of 100 calls, stopping once a page reaches the week before. */
const PAGES = 50;

type Rec = Record<string, unknown>;
const word = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const text = (v: unknown, max = 60) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);

const CHANNEL: Record<string, RequestChannel> = { voice: "call", phone: "call", call: "call", sms: "sms", text: "sms", email: "email", web: "webChat", widget: "webChat", chat: "webChat" };
/** Office stages that mean the person came to see the home, and that they applied. */
const CAME = new Set(["Toured", "Applied", "Approved", "Lease signed"]);
const APPLIED = new Set(["Applied", "Approved", "Lease signed"]);

export interface ResultsInput {
  calls: Rec[];
  /** The console's office hours line. null: none, so nothing can count as after hours. */
  hours: string | null;
  zone: string | null;
  agents: ConsoleWorld["agents"];
  /** Visits a caller asked for that the agent could not book: they wait for a person (list_messages). null: the
   *  waiting messages could not be read just now. */
  toSchedule: number | null;
  /** What the office wrote down in Leasing. null: saving is not on, so tours held and applications are not known. */
  moves: LeasingMove[] | null;
  talkMinutes: number | null;
  /** The client's own phone lines and who each rings, so a call handed from one agent to another counts as one. */
  lines?: [string, string][];
  now: number;
  /** Days counted, today included: 7 unless a report asks for another period. null: from the first call given. */
  days?: number | null;
}

/** The client's last seven days, from the console's calls. Pure. */
export function resultsFrom(x: ResultsInput): AgentResults {
  // No office hours in the console: its usual weekdays 9 to 6, as the console's own report counts them.
  const { hours: h, usual } = hoursOrUsual(x.hours, x.zone);
  const zone = h.zone;
  const days = x.days === undefined ? SPAN_DAYS : x.days;
  const oldest = x.calls.reduce((m, c) => {
    const t = typeof c.at === "string" ? Date.parse(c.at) : NaN;
    return Number.isFinite(t) && t < m ? t : m;
  }, x.now);
  const first = days === null ? startOfDayIn(zone)(oldest) : daysBackIn(zone)(x.now, days - 1);
  const closed = (t: number) => !openAt(h, t);

  const seen = new Set<string>();
  const calls: { c: Rec; t: number; after: boolean; answered: boolean; agent: string | null }[] = [];
  for (const c of x.calls) {
    const id = text(c.id, 100);
    const t = typeof c.at === "string" ? Date.parse(c.at) : NaN;
    if (!id || seen.has(id) || !Number.isFinite(t) || t < first || t > x.now + 60_000) continue;
    seen.add(id);
    const agent = text(c.agent);
    // An agent picked up and someone was on the line.
    const answered = !!agent && word(c.outcome) !== "no_contact" && word(c.call_type) !== "no_contact";
    calls.push({ c, t, after: closed(t), answered, agent });
  }

  const after = calls.filter((k) => k.after);
  const filed = (c: Rec, what: string) => word(c.filed_as) === what || word(c.outcome) === what;
  const tours = bookedOnce(calls.map((k) => k.c), x.lines);
  const booked = tours.size;

  let came: number | null = null;
  let applied: number | null = null;
  if (x.moves) {
    const cameSet = new Set<string>();
    const appliedSet = new Set<string>();
    for (const m of x.moves) {
      const t = Date.parse(m.at);
      if (m.kind !== "stage" || !Number.isFinite(t) || t < first || t > x.now + 60_000) continue;
      if (CAME.has(m.value)) cameSet.add(m.prospect);
      if (APPLIED.has(m.value)) appliedSet.add(m.prospect);
    }
    came = cameSet.size;
    applied = appliedSet.size;
  }

  // Every agent the console lists, then any other name a call gives; busiest first.
  const role = new Map(x.agents.map((a) => [a.name, a.role]));
  const names = [...new Set([...x.agents.map((a) => a.name), ...calls.map((k) => k.agent).filter((n): n is string => !!n)])];
  const agents = names
    .map((name) => ({ name, role: role.get(name) ?? "Agent", requests: calls.filter((k) => k.agent === name).length, afterHours: after.filter((k) => k.agent === name).length }))
    .filter((a) => a.requests > 0 || role.has(a.name))
    .sort((a, b) => b.requests - a.requests || a.name.localeCompare(b.name))
    .slice(0, 8);

  const channels = new Map<RequestChannel, number>();
  for (const k of calls) {
    const ch = CHANNEL[word(k.c.channel)] ?? "call";
    channels.set(ch, (channels.get(ch) ?? 0) + 1);
  }

  const dayLabel = dateFormat({ weekday: "short", timeZone: zone });
  const dayDate = dateFormat({ month: "short", day: "numeric", timeZone: zone });
  // One bar a day for a week or a month; none from the beginning, which only the reports ask for.
  const byDay = Array.from({ length: days ?? 0 }, (_, i) => {
    const noon = first + i * DAY + DAY / 2; // Noon, so a daylight saving change never moves the label.
    const start = startOfDayIn(zone)(noon);
    const next = startOfDayIn(zone)(noon + DAY); // Not always 24 hours on: the clocks change twice a year.
    const here = calls.filter((k) => k.t >= start && k.t < next);
    const a = here.filter((k) => k.after).length;
    return { label: dayLabel(noon), date: dayDate(noon), office: here.length - a, after: a };
  });

  const hours: OfficeHours = { days: h.days, open: h.open / 60, close: h.close / 60, words: usual ? "weekdays 9 AM to 6 PM, as the voice console counts them until it has yours" : (hoursWords(x.hours) ?? "as set in the voice console") };

  return {
    span: `${dayDate(first + DAY / 2)} to ${dayDate(x.now)}`,
    hours,
    requests: calls.length,
    afterHours: after.length,
    afterHoursAnswered: after.filter((k) => k.answered).length,
    answered: calls.filter((k) => k.answered).length,
    // An agent takes every call as it comes in: nothing waits for an agent.
    waiting: 0,
    medianReplySec: null,
    workOrders: calls.filter((k) => filed(k.c, "work_order")).length,
    tours: { booked, came, applied, couldNotBook: x.toSchedule },
    leasingAsked: calls.filter((k) => isProspectCall(k.c)).length,
    emergencies: { count: calls.filter((k) => kindOf(k.c as ConsoleCall) === "emergency").length, medianHelpMin: null },
    agents,
    channels: [...channels].map(([channel, count]) => ({ channel, count })).sort((a, b) => b.count - a.count),
    byDay,
    talkMinutes: x.talkMinutes,
    live: true,
    report: reportFromCalls(
      calls.map((k) => ({ agent: k.agent, answered: k.answered, after: k.after, kind: kindOf(k.c as ConsoleCall), outcome: text(k.c.outcome) ?? text(k.c.filed_as), workOrder: filed(k.c, "work_order"), tour: tours.has(k.c) })),
      agents.map((a) => ({ name: a.name, role: a.role })),
      { came, applied },
    ),
  };
}

/**
 * What a client's agents did over a report's period, from the call history (history.ts): the last `days` days, today
 * included, or from the first call when `days` is null. `covered` is false while older calls are still being read, so the count starts later than asked.
 */
export async function consolePeriodResults(orgId: string, managerId: string, days: number | null, env: NodeJS.ProcessEnv = process.env, now = Date.now(), store: MovesStore | null = movesStore(env)): Promise<Loaded<AgentResults>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const w = await consoleWorld(orgId, env, now);
  if (!w.ok) return w;
  if (!w.value.managers.some((m) => m.id === managerId)) return { ok: false, missing: "This property manager is not in this client's World." };
  const since = days === null ? null : daysBackIn(w.value.zone ?? CONSOLE_ZONE)(now, days - 1);
  const [h, mv] = await Promise.all([callHistory({ ...base, org: slug }, slug, since, now), store ? store.list(orgId) : Promise.resolve(null)]);
  if (!h.ok) return { ok: false, missing: h.problem };
  const value = resultsFrom({ calls: h.value.calls, hours: w.value.hours, zone: w.value.zone, agents: w.value.agents, lines: w.value.lines, toSchedule: null, moves: mv && mv.ok ? mv.value : null, talkMinutes: null, now, days });
  return { ok: true, value: { ...value, covered: h.value.covered } };
}

/** A client's Performance, read live from the voice console. Only reads. */
export async function consoleResults(orgId: string, managerId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now(), store: MovesStore | null = movesStore(env)): Promise<Loaded<AgentResults>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const w = await consoleWorld(orgId, env, now);
  if (!w.ok) return w;
  if (!w.value.managers.some((m) => m.id === managerId)) return { ok: false, missing: "This property manager is not in this client's World." };
  const link = { ...base, org: slug };
  const since = startOfDayIn(w.value.zone ?? CONSOLE_ZONE)(now) - SPAN_DAYS * DAY;
  const [l, m, s, mv] = await Promise.all([
    readCalls(link, PAGES, since),
    callConsoleTool<unknown>(link, "list_messages"),
    callConsoleTool<{ minutes?: unknown }>(link, "call_stats", { days: SPAN_DAYS }),
    store ? store.list(orgId) : Promise.resolve(null),
  ]);
  if (!l.ok) return { ok: false, missing: l.problem };
  // Part of the week could not be read: a smaller number must never pass for the whole week.
  if (!l.whole) return { ok: false, missing: "Not every call of the last seven days could be read from the voice console just now. Try again in a minute." };
  // Visits still to schedule: the same as Leasing's "To call back", so a visit the office closed is not counted here.
  const visits = m.ok ? withOffice(leasingFrom(w.value, l.calls, listOf<Rec>(m, "waiting"), null, now), mv).toSchedule.length : null;
  const minutes = s.ok && typeof s.value?.minutes === "number" && Number.isFinite(s.value.minutes) && s.value.minutes >= 0 ? Math.round(s.value.minutes) : null;
  return {
    ok: true,
    value: resultsFrom({ calls: l.calls, hours: w.value.hours, zone: w.value.zone, agents: w.value.agents, lines: w.value.lines, toSchedule: visits, moves: mv && mv.ok ? mv.value : null, talkMinutes: minutes, now }),
  };
}
