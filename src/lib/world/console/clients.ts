import "server-only";
import { dateFormat } from "../dates";
import type { Loaded } from "../source";
import type { ConsoleClientCard, ConsoleClientProfile } from "../model";
import { signInOn } from "../sign-in";
import { redact } from "../requests/intake";
import { outcomeWord } from "./bridge";
import { callConsoleTool, consoleLink, listOf, type ConsoleLink } from "./mcp";

// Pesta HQ reading the real client companies live from the voice console, with a Pesta staff key (read only). Which
// clients are listed comes from the server's settings, and their names come from the console as the page loads: no
// client's name or data is written in World's code, git or demo data, and nothing read here is stored.
//
// Settings: PESTA_CONSOLE_URL, PESTA_CONSOLE_MCP_KEY (a staff key, read only), and
//   PESTA_CONSOLE_CLIENTS   "all" for every client in the console (read with list_clients, at most every 5 minutes),
//                           or the console ids (slugs) of the clients to show, separated by commas.
// Shown only while the team sign-in is on (sign-in.ts), so no real client's data is ever on an open page.

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

type Env = NodeJS.ProcessEnv;

/** Which clients World may open, as set: every client in the console ("all"), or the ones listed. Nothing while the
 *  sign-in is off or the console is not set up. */
export function clientsSetting(env: Env = process.env): "all" | string[] {
  if (!signInOn(env) || !consoleLink(env)) return [];
  const raw = (env.PESTA_CONSOLE_CLIENTS ?? "").trim().toLowerCase();
  if (raw === "all") return "all";
  return [...new Set(raw.split(",").map((s) => s.trim()).filter((s) => SLUG.test(s)))].slice(0, 50);
}

const EVERY_CLIENT_MS = 5 * 60_000;
const MAX_CLIENTS = 500;
let everyClient: { url: string; at: number; slugs: string[] } | null = null;

/** The clients HQ may show and who may sign in. With "all", the console's own list, read again after 5 minutes; when
 *  the console cannot be reached, the last list it gave (or none). */
export async function consoleClientSlugs(env: Env = process.env, now = Date.now(), fetcher: typeof fetch = fetch): Promise<string[]> {
  const set = clientsSetting(env);
  if (set !== "all") return set;
  const link = consoleLink(env)!;
  if (everyClient && everyClient.url === link.url && now - everyClient.at < EVERY_CLIENT_MS) return everyClient.slugs;
  const answer = await callConsoleTool<unknown>({ ...link, org: null }, "list_clients", {}, fetcher);
  if (!answer.ok) return everyClient?.url === link.url ? everyClient.slugs : [];
  const orgs = listOf<{ org?: unknown }>(answer, "clients").map((c) => (typeof c.org === "string" ? c.org.trim().toLowerCase() : ""));
  const slugs = [...new Set(orgs.filter((s) => SLUG.test(s)))].slice(0, MAX_CLIENTS);
  everyClient = { url: link.url, at: now, slugs };
  return slugs;
}

/** Forget the console's list (tests). */
export function forgetEveryClient(): void {
  everyClient = null;
}

async function linkFor(slug: string, env: Env): Promise<ConsoleLink | null> {
  if (!(await consoleClientSlugs(env)).includes(slug)) return null;
  const link = consoleLink(env);
  return link ? { ...link, org: slug } : null;
}

/** Runs fn on each item, a few at a time, keeping the order: the console is never asked dozens of things at once. */
async function fewAtATime<T, R>(items: T[], fn: (item: T) => Promise<R>, few = 6): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(few, items.length) }, worker));
  return out;
}

const str = (v: unknown, max = 300): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const strs = (v: unknown, max = 60): string[] => (Array.isArray(v) ? v.map((x) => str(x, 120)).filter((x): x is string => !!x).slice(0, max) : []);

const STATUS: Record<string, string> = { live: "Live", onboarding: "Getting set up", paused: "Paused", churned: "Left", trial: "On trial" };
const statusWord = (s: unknown) => STATUS[str(s)?.toLowerCase() ?? ""] ?? (str(s) ?? "Not known");
const agentState = (s: unknown): "live" | "paused" | "notLive" => (str(s) === "live" ? "live" : str(s) === "paused" ? "paused" : "notLive");
const CHANNEL: Record<string, string> = { voice: "Calls", sms: "Texts", email: "Email", web: "Website chat", widget: "Website chat" };

/** The time zone at the end of the console's office hours ("Mon-Fri 09:00-17:00 America/Los_Angeles"), when it is one. */
export function zoneOf(hours: string | null): string | null {
  const z = hours?.split(/\s+/).at(-1) ?? "";
  if (!/^[A-Za-z_]+\/[A-Za-z_]+(\/[A-Za-z_]+)?$/.test(z)) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z });
    return z;
  } catch {
    return null;
  }
}

/** The console's office hours in plain words: "Mon-Fri 09:00-17:00 America/Los_Angeles" reads "Mon-Fri 09:00-17:00, Los Angeles time". */
export function hoursWords(hours: string | null): string | null {
  const z = zoneOf(hours);
  if (!hours || !z) return hours;
  return `${hours.slice(0, hours.lastIndexOf(z)).trim()}, ${z.split("/").at(-1)!.replace(/_/g, " ")} time`;
}

export async function consoleClientCards(env: Env = process.env): Promise<ConsoleClientCard[]> {
  return fewAtATime(await consoleClientSlugs(env), async (slug): Promise<ConsoleClientCard> => {
      const link = (await linkFor(slug, env))!;
      const [c, a, s] = await Promise.all([
        callConsoleTool<Record<string, unknown>>(link, "get_client"),
        callConsoleTool<unknown>(link, "list_agents"),
        callConsoleTool<Record<string, unknown>>(link, "call_stats", { days: 7 }),
      ]);
      if (!c.ok) return { slug, name: "A client in the voice console", status: "Not known", agents: null, agentsLive: null, messagesWaiting: null, callsWeek: null, problem: c.problem };
      const agents = listOf(a, "agents");
      return {
        slug,
        name: str(c.value.name, 120) ?? "A client in the voice console",
        status: statusWord(c.value.status),
        agents: a.ok ? agents.length : null,
        agentsLive: a.ok ? agents.filter((x) => agentState(x.status) === "live").length : null,
        messagesWaiting: num(c.value.messages_waiting),
        callsWeek: s.ok ? num(s.value.calls) : null,
        problem: null,
      };
  });
}

export async function consoleClientProfile(slug: string, env: Env = process.env): Promise<Loaded<ConsoleClientProfile>> {
  const link = typeof slug === "string" ? await linkFor(slug, env) : null;
  if (!link) return { ok: false, missing: "This client is not one Pesta HQ shows." };
  const [c, a, s, l] = await Promise.all([
    callConsoleTool<Record<string, unknown>>(link, "get_client"),
    callConsoleTool<unknown>(link, "list_agents"),
    callConsoleTool<Record<string, unknown>>(link, "call_stats", { days: 7 }),
    callConsoleTool<unknown>(link, "list_calls", { limit: 25 }),
  ]);
  if (!c.ok) return { ok: false, missing: c.problem };
  const v = c.value;
  const officeHours = str(v.office_hours, 120);
  const zone = zoneOf(officeHours) ?? "UTC";
  const when = dateFormat({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
  const ec = v.emergency_contact && typeof v.emergency_contact === "object" ? (v.emergency_contact as Record<string, unknown>) : null;
  const href = str(v.console_url, 300);
  const stats = s.ok ? s.value : null;
  const byOutcome = stats?.by_outcome && typeof stats.by_outcome === "object" ? (stats.by_outcome as Record<string, unknown>) : {};
  return {
    ok: true,
    value: {
      slug,
      name: str(v.name, 120) ?? "A client in the voice console",
      status: statusWord(v.status),
      industry: str(v.industry, 60)?.replace(/[-_]/g, " ") ?? null,
      website: str(v.website, 200),
      officeHours: hoursWords(officeHours),
      emergencyContact: ec ? (str(ec.name, 80) ?? (str(ec.phone) ? "Set, without a name" : null)) : null,
      properties: strs(v.properties, 200),
      lines: (Array.isArray(v.phone_numbers) ? v.phone_numbers : []).slice(0, 40).map((n: Record<string, unknown>) => ({ number: str(n?.number, 20) ?? "", rings: str(n?.rings, 60) })).filter((n) => n.number),
      agents: listOf(a, "agents").slice(0, 40).map((x) => ({
        name: str(x.name, 60) ?? "Agent",
        job: str(x.job, 80),
        state: agentState(x.status),
        channels: [...new Set(strs(x.channels).map((ch) => CHANNEL[ch] ?? ch))],
        numbers: strs(x.phone_numbers, 10),
        greeting: (g => g && redact(g))(str(x.greeting, 400)),
      })),
      week: stats
        ? {
            calls: num(stats.calls),
            minutes: num(stats.minutes),
            waiting: num(stats.messages_waiting),
            outcomes: Object.entries(byOutcome)
              .map(([k, n]) => ({ word: outcomeWord(k), count: num(n) ?? 0 }))
              .filter((o) => o.count > 0)
              .sort((x, y) => y.count - x.count),
          }
        : null,
      calls: listOf(l, "calls").slice(0, 25).map((x) => {
        const at = str(x.at, 40);
        const t = at ? Date.parse(at) : NaN;
        const filed = str(x.filed_as, 40) ?? str(x.outcome, 40);
        return {
          at: Number.isFinite(t) ? when(t) : "Time not known",
          agent: str(x.agent, 60),
          channel: CHANNEL[str(x.channel, 20) ?? ""] ?? null,
          // The caller by name only: World does not show or keep callers' phone numbers.
          who: str(x.caller_name, 80),
          // Codes and card numbers are taken out, as in every request World shows.
          what: (w => w && redact(w))(str(x.summary, 400)),
          filed: filed ? outcomeWord(filed) : null,
          where: [str(x.property, 120), str(x.unit, 20) && `home ${str(x.unit, 20)}`].filter(Boolean).join(", ") || null,
          urgent: x.urgent === true,
        };
      }),
      consoleHref: href && link.url && href.startsWith(`${link.url}/`) ? href : null,
    },
  };
}
