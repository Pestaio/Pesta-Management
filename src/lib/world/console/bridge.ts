import "server-only";
import { signInOn } from "../sign-in";
import { dateFormat } from "../dates";
import type { ConsolePull, ConsoleStatus } from "../model";
import type { Saved } from "../source";
import type { ConsoleEvent } from "../requests/intake";
import { callEvents, type ConsoleCall } from "./calls";
import { callConsoleTool, consoleLink, listOf, type ConsoleLink, type ToolAnswer } from "./mcp";

// World and the voice console, working together over the console's MCP server. World reads the console's numbers and
// brings its calls into World's own log (the same log the console's intake posts to), so every call shows on the
// building's card, in Needs you now and in Leasing. World only reads from the console; it never changes anything there.

const DAY = 86_400_000;
/** How far back the first pull looks. */
const FIRST_DAYS = 7;
/** list_calls gives at most 100 at a time; a pull reads at most this many pages. */
const PAGES = 50;

const OUTCOME_WORD: Record<string, string> = {
  resolved: "Answered",
  unresolved: "Not settled on the call",
  tour_booked: "Tour booked",
  booked: "Booked",
  work_order: "Work order",
  message: "Message for the office",
  lead: "New lead",
  transferred: "Passed to a person",
  emergency: "Emergency",
  spam: "Spam",
  follow_up: "Call back",
  no_contact: "No one on the line",
  none: "Not filed yet",
};
export const outcomeWord = (k: string) => OUTCOME_WORD[k] ?? (k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) || "Other");

const shared = globalThis as typeof globalThis & { __pestaWorldConsole?: Map<string, { cursor: number; at: number }> };
/** Each company's last pull, by World's org id: the newest call it brought in (where the next pull starts) and when. */
const lastPulled: Map<string, { cursor: number; at: number }> = (shared.__pestaWorldConsole ??= new Map());

/** The company World's console link belongs to: the same one the console's intake posts for. Unset: this World's only one. */
function linkedTo(orgId: string, env: NodeJS.ProcessEnv): boolean {
  const org = env.PESTA_WORLD_INTAKE_ORG?.trim();
  return !org || org === orgId;
}

function ready(orgId: string, env: NodeJS.ProcessEnv): { link: ConsoleLink } | { why: string } {
  if (!linkedTo(orgId, env)) return { why: "This company is not linked to a voice console yet." };
  const link = consoleLink(env);
  if (!link) return { why: "World is not connected to the voice console yet. Pesta adds the console's address and a read key to World's settings." };
  // Real calls never reach a World anyone can open: the team sign-in must be on.
  if (!signInOn(env)) return { why: "World's sign-in is not switched on, so real calls stay in the console." };
  // A Pesta staff key reads every client: it must name which one, or it would bring in the wrong company's calls.
  if (link.key.startsWith("pk_staff_") && !link.org) return { why: "This company is not linked to a voice console yet." };
  return { link };
}

/** link: read this console company instead of the one World's settings link (a client's World from Pesta HQ). */
export async function consoleStatus(orgId: string, zone: string | null, env: NodeJS.ProcessEnv = process.env, link?: ConsoleLink): Promise<ConsoleStatus> {
  const r = link ? { link } : ready(orgId, env);
  const last = lastPulled.get(orgId)?.at;
  const lastPull = last ? dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone ?? "UTC" })(last) : null;
  if ("why" in r) return { connected: false, why: r.why, company: null, week: null, lastPull };
  const [client, stats] = await Promise.all([
    callConsoleTool<{ name?: unknown }>(r.link, "get_client"),
    callConsoleTool<{ calls?: unknown; minutes?: unknown; messages_waiting?: unknown; by_outcome?: unknown }>(r.link, "call_stats", { days: 7 }),
  ]);
  if (!client.ok) return { connected: false, why: client.problem, company: null, week: null, lastPull };
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const outcomes = stats.ok && stats.value.by_outcome && typeof stats.value.by_outcome === "object"
    ? Object.entries(stats.value.by_outcome as Record<string, unknown>).map(([k, v]) => ({ word: outcomeWord(k), count: num(v) ?? 0 })).filter((o) => o.count > 0).sort((a, b) => b.count - a.count)
    : [];
  return {
    connected: true,
    why: null,
    company: typeof client.value.name === "string" ? client.value.name.slice(0, 120) : null,
    week: stats.ok ? { calls: num(stats.value.calls), minutes: num(stats.value.minutes), waiting: num(stats.value.messages_waiting), outcomes } : null,
    lastPull,
  };
}

/**
 * Brings the console's new calls into World's log: since the last pull, or the last seven days the first time.
 * record is the source's own recordConsoleEvent, so a pulled call lands exactly where a posted one would.
 */
export async function pullConsoleCalls(orgId: string, record: (e: ConsoleEvent) => Promise<Saved<{ matched: boolean; duplicate: boolean }>>, now = Date.now(), env: NodeJS.ProcessEnv = process.env): Promise<Saved<ConsolePull>> {
  const r = ready(orgId, env);
  if ("why" in r) return { ok: false, problem: r.why };
  const since = lastPulled.get(orgId)?.cursor ?? now - FIRST_DAYS * DAY;
  const calls: ConsoleCall[] = [];
  let until: string | null = null;
  let whole = true;
  for (let page = 0; page < PAGES; page++) {
    const got: ToolAnswer<unknown> = await callConsoleTool<unknown>(r.link, "list_calls", { since: new Date(since).toISOString(), limit: 100, ...(until ? { until } : {}) });
    if (!got.ok) {
      if (!calls.length) return { ok: false, problem: got.problem };
      whole = false; // Keep what came in. The calls come newest first, so the next pull starts from the same day again.
      break;
    }
    const list = listOf<ConsoleCall>(got, "calls");
    calls.push(...list);
    const oldest: unknown = list[list.length - 1]?.at;
    if (list.length < 100 || typeof oldest !== "string") break;
    until = oldest;
  }
  const out: ConsolePull = { calls: 0, matched: 0, already: 0 };
  let newest = since;
  for (const c of calls) {
    const events = callEvents(c, now);
    if (!events.length) continue;
    newest = Math.max(newest, events[0].at);
    let first: { matched: boolean; duplicate: boolean } | null = null;
    for (const e of events) {
      const saved = await record(e);
      if (!saved.ok) return { ok: false, problem: saved.problem };
      first ??= saved.value;
    }
    if (first?.duplicate) out.already++;
    else {
      out.calls++;
      if (first?.matched) out.matched++;
    }
  }
  lastPulled.set(orgId, { cursor: whole ? newest : since, at: now });
  return { ok: true, value: out };
}
