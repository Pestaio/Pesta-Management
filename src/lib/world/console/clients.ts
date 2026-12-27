import "server-only";
import { dateFormat } from "../dates";
import type { Loaded } from "../source";
import type { ConsoleClientCard, ConsoleClientPage, ConsoleClientProfile } from "../model";
import { signInOn } from "../sign-in";
import { redact } from "../requests/intake";
import { outcomeWord } from "./bridge";
import { clientListStore } from "./client-list-store";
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
/** After the console's list could not be read, World asks again this soon, not on every page. */
const LIST_RETRY_MS = 30_000;
/** When list_clients fails, World asks once more after this long: the console may be waking up. */
const LIST_AGAIN_MS = 800;
/** list_clients gives every client in one answer; World keeps up to this many. */
const MAX_CLIENTS = 20_000;

/** A client as list_clients gives it: enough for HQ's list without asking anything else. */
export interface ClientRow {
  slug: string;
  name: string | null;
  status: string | null;
}

// Kept on globalThis so every request in this server shares one copy (and a dev reload keeps it).
type ListKept = { url: string; at: number; rows: ClientRow[]; failedAt: number | null };
const kept = globalThis as unknown as { __pestaWorldEveryClient?: ListKept | null; __pestaWorldClientList?: Promise<ClientRow[]> | null };

/** Every client in the console, read with list_clients at most every 5 minutes and once at a time. When the console
 *  cannot be reached (asked twice), the last list it gave: from memory, or after a restart from World's database
 *  (client-list-store.ts). Only with neither is the list empty, and then it is asked again after 30 seconds. */
async function everyClientRow(link: ConsoleLink, now: number, fetcher: typeof fetch, env: Env): Promise<ClientRow[]> {
  const hit = kept.__pestaWorldEveryClient;
  if (hit && hit.url === link.url) {
    if (now - hit.at < EVERY_CLIENT_MS) return hit.rows;
    if (hit.failedAt !== null && now - hit.failedAt < LIST_RETRY_MS) return hit.rows;
  }
  const ask = (kept.__pestaWorldClientList ??= (async () => {
    try {
      let answer = await callConsoleTool<unknown>({ ...link, org: null }, "list_clients", {}, fetcher);
      if (!answer.ok) {
        await new Promise((r) => setTimeout(r, LIST_AGAIN_MS));
        answer = await callConsoleTool<unknown>({ ...link, org: null }, "list_clients", {}, fetcher);
      }
      const last = kept.__pestaWorldEveryClient?.url === link.url ? kept.__pestaWorldEveryClient : null;
      if (!answer.ok) {
        const rows = last?.rows.length ? last.rows : ((await clientListStore(env)?.read(link.url)) ?? []);
        kept.__pestaWorldEveryClient = { url: link.url, at: last?.at ?? 0, rows, failedAt: now };
        return rows;
      }
      const seen = new Set<string>();
      const rows: ClientRow[] = [];
      for (const c of listOf<Record<string, unknown>>(answer, "clients")) {
        const slug = typeof c.org === "string" ? c.org.trim().toLowerCase() : "";
        if (!SLUG.test(slug) || seen.has(slug)) continue;
        seen.add(slug);
        rows.push({ slug, name: str(c.name, 120), status: c.status === undefined || c.status === null ? null : statusWord(c.status) });
        if (rows.length >= MAX_CLIENTS) break;
      }
      kept.__pestaWorldEveryClient = { url: link.url, at: now, rows, failedAt: null };
      if (rows.length > 0) void clientListStore(env)?.save(link.url, rows);
      return rows;
    } finally {
      kept.__pestaWorldClientList = null;
    }
  })());
  // Just after a restart, nothing is in memory: the list kept in the database answers at once, and the console's
  // newer list replaces it as soon as it comes.
  if (!hit || hit.url !== link.url) {
    const saved = await clientListStore(env)?.read(link.url);
    if (saved?.length && !kept.__pestaWorldEveryClient?.rows.length) {
      void ask.catch(() => undefined);
      return saved;
    }
  }
  return ask;
}

/** The clients HQ may show, with their names when the console's list gives them. */
export async function consoleClientRows(env: Env = process.env, now = Date.now(), fetcher: typeof fetch = fetch): Promise<ClientRow[]> {
  const set = clientsSetting(env);
  if (set !== "all") return set.map((slug) => ({ slug, name: null, status: null }));
  return everyClientRow(consoleLink(env)!, now, fetcher, env);
}

/** The clients HQ may show and who may sign in: every client in the console ("all"), or the ones set. */
export async function consoleClientSlugs(env: Env = process.env, now = Date.now(), fetcher: typeof fetch = fetch): Promise<string[]> {
  return (await consoleClientRows(env, now, fetcher)).map((r) => r.slug);
}

/** Forget the console's list and the cards (tests). */
export function forgetEveryClient(): void {
  kept.__pestaWorldEveryClient = null;
  kept.__pestaWorldClientList = null;
  cards.__pestaWorldClientCards?.clear();
  cards.__pestaWorldKnownCards?.clear();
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

export const STATUS: Record<string, string> = { live: "Live", onboarding: "Getting set up", paused: "Paused", churned: "Left", trial: "On trial" };
const statusWord = (s: unknown) => STATUS[str(s)?.toLowerCase() ?? ""] ?? (str(s) ?? "Not known");
export type AgentState = "live" | "answering" | "paused" | "notLive";

/** The numbers that ring an agent today: the client's active lines, as get_client lists them. */
export function activeLines(phoneNumbers: unknown): Set<string> {
  return new Set((Array.isArray(phoneNumbers) ? phoneNumbers : []).map((n: Record<string, unknown>) => str(n?.number, 20)).filter((n): n is string => !!n));
}

/**
 * Where an agent stands. "answering": its profile in the console is not marked live (a draft, say), yet one of the
 * client's active lines rings it, so callers do reach it. Paused stays paused, whatever rings it.
 */
export function agentState(agent: Record<string, unknown>, lines: Set<string>): AgentState {
  const s = str(agent.status);
  if (s === "live") return "live";
  if (s === "paused") return "paused";
  return strs(agent.phone_numbers, 10).some((n) => lines.has(n)) ? "answering" : "notLive";
}
const takingCalls = (s: AgentState) => s === "live" || s === "answering";
const CHANNEL: Record<string, string> = { voice: "Calls", sms: "Texts", email: "Email", web: "Website chat", widget: "Website chat", web_widget: "Website chat", chat: "Website chat" };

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

/** "09:00" reads "9 AM", "17:30" reads "5:30 PM". */
function clockWords(hm: string): string {
  const [h, m] = hm.split(":").map(Number);
  const half = h >= 12 && h < 24 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${half}`;
}

/**
 * The console's office hours in plain words: "Mon-Fri 09:00-17:00 America/Los_Angeles" reads
 * "Mon to Fri, 9 AM to 5 PM, Los Angeles time". Hours written some other way are kept as written.
 */
export function hoursWords(hours: string | null): string | null {
  if (!hours) return hours;
  const z = zoneOf(hours);
  let when = (z ? hours.slice(0, hours.lastIndexOf(z)) : hours).trim();
  const m = /^([A-Za-z]{3})\s*-\s*([A-Za-z]{3})\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(when);
  if (m) when = `${m[1]} to ${m[2]}, ${clockWords(m[3])} to ${clockWords(m[4])}`;
  return z ? `${when}, ${z.split("/").at(-1)!.replace(/_/g, " ")} time` : when;
}

const CARD_MS = 60_000;
const CARD_RETRY_MS = 15_000;
/** Cards on one page of HQ: only these are read from the console, so HQ stays quick with thousands of clients. */
export const CARDS_PER_PAGE = 24;
const cards = globalThis as unknown as {
  __pestaWorldClientCards?: Map<string, { at: number; card: Promise<ConsoleClientCard> }>;
  __pestaWorldKnownCards?: Map<string, KnownCard>;
};

/** The last card read for a client, kept (without expiry) so Pesta HQ can count across every client. */
export interface KnownCard {
  /** When the card was read. */
  at: number;
  card: ConsoleClientCard;
  /** When the latest read failed, if it did. The card is then the last good one. */
  failedAt: number | null;
}

/** Every client's last read card, by slug. Filled by cardOf, from page views and from HQ's background reading. */
export function knownCards(): Map<string, KnownCard> {
  return (cards.__pestaWorldKnownCards ??= new Map());
}

/** One client's card, read from the console at most once a minute (15 seconds after a failure), and once at a time. */
export function cardOf(slug: string, env: Env, now: number): Promise<ConsoleClientCard> {
  const all = (cards.__pestaWorldClientCards ??= new Map());
  const hit = all.get(slug);
  if (hit && now - hit.at < CARD_MS) return hit.card;
  const card = readCard(slug, env);
  all.set(slug, { at: now, card });
  void card.then((c) => {
    if (c.problem && all.get(slug)?.card === card) all.set(slug, { at: now - CARD_MS + CARD_RETRY_MS, card });
    // A failed read does not hide what was known: the last good card stays, marked as failing now.
    const known = knownCards();
    const before = known.get(slug);
    known.set(slug, c.problem && before && !before.card.problem ? { ...before, failedAt: now } : { at: now, card: c, failedAt: c.problem ? now : null });
  });
  if (all.size > 5_000) all.delete(all.keys().next().value!);
  return card;
}

async function readCard(slug: string, env: Env): Promise<ConsoleClientCard> {
  const link = await linkFor(slug, env);
  if (!link) return { slug, name: "A client in the voice console", status: "Not known", agents: null, agentsLive: null, messagesWaiting: null, callsWeek: null, problem: "This client is not one Pesta HQ shows." };
  const [c, a, s] = await Promise.all([
    callConsoleTool<Record<string, unknown>>(link, "get_client"),
    callConsoleTool<unknown>(link, "list_agents"),
    callConsoleTool<Record<string, unknown>>(link, "call_stats", { days: 7 }),
  ]);
  if (!c.ok || !c.value || typeof c.value !== "object") return { slug, name: "A client in the voice console", status: "Not known", agents: null, agentsLive: null, messagesWaiting: null, callsWeek: null, problem: c.ok ? "The voice console's answer could not be read." : c.problem };
  const agents = listOf(a, "agents");
  return {
    slug,
    name: str(c.value.name, 120) ?? "A client in the voice console",
    status: statusWord(c.value.status),
    agents: a.ok ? agents.length : null,
    agentsLive: a.ok ? agents.filter((x) => takingCalls(agentState(x, activeLines(c.value.phone_numbers)))).length : null,
    messagesWaiting: num(c.value.messages_waiting),
    callsWeek: s.ok ? num(s.value.calls) : null,
    problem: null,
  };
}

/** Every client's card (small client lists and tests). HQ reads one page at a time with consoleClientPage. */
export async function consoleClientCards(env: Env = process.env, now = Date.now()): Promise<ConsoleClientCard[]> {
  return fewAtATime(await consoleClientSlugs(env, now), (slug) => cardOf(slug, env, now));
}

/** One page of HQ's client list: every client is counted and searched by name, but only this page's cards are read. */
export async function consoleClientPage(q: { query?: string; page?: number }, env: Env = process.env, now = Date.now()): Promise<ConsoleClientPage> {
  const rows = await consoleClientRows(env, now);
  const words = (q.query ?? "").trim().toLowerCase().slice(0, 80);
  const found = words ? rows.filter((r) => r.slug.includes(words) || (r.name ?? "").toLowerCase().includes(words)) : rows;
  const pages = Math.max(1, Math.ceil(found.length / CARDS_PER_PAGE));
  const page = Math.min(Math.max(1, Math.floor(q.page ?? 1) || 1), pages);
  const shown = found.slice((page - 1) * CARDS_PER_PAGE, page * CARDS_PER_PAGE);
  return { total: rows.length, found: found.length, page, pages, query: words, cards: await fewAtATime(shown, (r) => cardOf(r.slug, env, now)) };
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
        state: agentState(x, activeLines(v.phone_numbers)),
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
