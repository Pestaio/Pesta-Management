import "server-only";
import { consoleOrigin, liveAgents, websiteKey, type LiveAgent } from "../live-agents";
import { callConsoleTool, consoleLink, listOf } from "./mcp";
import { DEMO_ORG } from "../demo/portfolio";
import { consoleSlugOf } from "./world";
import type { RentAgent } from "../model";

/**
 * Who a resident can talk to, read from the voice console for every client by itself: the console's list_agents gives
 * each agent's name, job, the numbers that ring it and its channels. Nobody types a number or a key per agent, so a
 * new client's portal has its own agents the moment the client is in the console.
 *
 * Live chat needs each agent's website key. The console signs it with its own secret and does not give it to World
 * yet (docs/console-asks.md, ask 20): until it does, an agent with a key on its row gets "Talk now", the rest get
 * "Call". World only reads. It never places a call and never changes an agent.
 *
 * The demo company's portal shows Pesta's own demo account in the console: PESTA_WORLD_DEMO_AGENTS_ORG is its id.
 */

type Env = NodeJS.ProcessEnv;

export interface ConsoleAgentRow {
  id?: unknown;
  name?: unknown;
  job?: unknown;
  phone_numbers?: unknown;
  channels?: unknown;
  /** Not sent yet: the data-bot value of the agent's website snippet (console ask 20). */
  website_key?: unknown;
  /** Not sent yet: true when the website page also takes typed messages, answered at once (console ask 21). */
  website_chat?: unknown;
}

/** The three jobs a resident needs, in the order they show. The front desk answers general questions and hands rent
 *  to leasing; leasing does rent, leases, renewals and new prospects; maintenance does every repair, lockouts and
 *  emergencies. */
const JOBS: { test: RegExp; helps: string; urgent: boolean }[] = [
  { test: /front|reception|desk/i, helps: "Questions, pets, pool and amenities", urgent: false },
  { test: /leas|sales/i, helps: "Rent, your lease, renewing and new homes", urgent: false },
  { test: /mainten|service|emergenc/i, helps: "Repairs, lockouts and emergencies", urgent: true },
];

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** "+13478010067" as people read it: "+1 347 801 0067". Anything that is not a US number stays as it came. */
export function readableNumber(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+1 ${m[1]} ${m[2]} ${m[3]}` : e164;
}

/** The first number that rings this agent, as a tel: link. Anything odd is ignored. */
function firstNumber(v: unknown): { phone: string; tel: string } | null {
  if (!Array.isArray(v)) return null;
  for (const n of v) {
    const raw = text(n);
    if (/^\+[1-9]\d{6,14}$/.test(raw)) return { phone: readableNumber(raw), tel: `tel:${raw}` };
  }
  return null;
}

/**
 * The agents a resident sees, from the console's list (pure): one for each job (front desk, leasing, maintenance),
 * the first that can be reached. A client with none of those jobs shows every agent that can be reached.
 */
export function talkAgentsFrom(rows: ConsoleAgentRow[], origin: string | null): LiveAgent[] {
  const reach = rows.map((r) => {
    const name = text(r.name).split(/\s+[·|]\s+/)[0]!.trim();
    const number = firstNumber(r.phone_numbers);
    const has = (kind: string) => Array.isArray(r.channels) && r.channels.some((c) => text(c) === kind);
    const web = has("web_widget");
    const sms = number && has("sms") ? `sms:${number.tel.slice(4)}` : null;
    const key = web ? websiteKey(text(r.website_key)) : null;
    const page = origin && key ? `${origin}/embed/${encodeURIComponent(key)}` : null;
    const chatUrl = page && r.website_chat === true ? `${page}?mode=chat` : null;
    return { name, job: text(r.job), talkUrl: page, chatUrl, sms, phone: number?.phone ?? null, tel: number?.tel ?? null };
  }).filter((a) => a.name && (a.talkUrl || a.chatUrl || a.tel));

  const picked: LiveAgent[] = [];
  for (const j of JOBS) {
    const a = reach.find((x) => j.test.test(x.job) && !picked.some((p) => p.name === x.name));
    if (a) picked.push({ name: a.name, helps: j.helps, urgent: j.urgent, talkUrl: a.talkUrl, chatUrl: a.chatUrl, sms: a.sms, phone: a.phone, tel: a.tel });
  }
  if (picked.length) return picked;
  return reach.slice(0, 4).map((a) => ({ name: a.name, helps: a.job || "Anything you need", urgent: false, talkUrl: a.talkUrl, chatUrl: a.chatUrl, sms: a.sms, phone: a.phone, tel: a.tel }));
}

const FRESH_MS = 5 * 60_000;
const shared = globalThis as typeof globalThis & { __pestaWorldAgentRows?: Map<string, { at: number; rows: ConsoleAgentRow[] }> };
const cache: Map<string, { at: number; rows: ConsoleAgentRow[] }> = (shared.__pestaWorldAgentRows ??= new Map());

/** One client's agent list from the console, kept 5 minutes. null when the console cannot be read (the last list stays). */
async function consoleAgentRows(slug: string, env: Env, now: number, fetcher: typeof fetch): Promise<ConsoleAgentRow[] | null> {
  const link = consoleLink(env);
  if (!link || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const hit = cache.get(slug);
  if (hit && now - hit.at < FRESH_MS) return hit.rows;
  const answer = await callConsoleTool<unknown>({ ...link, org: slug }, "list_agents", {}, fetcher);
  if (!answer.ok) return hit?.rows ?? null;
  const rows = listOf<ConsoleAgentRow>(answer, "agents");
  cache.set(slug, { at: now, rows });
  return rows;
}

/** One client's agents from the console, kept 5 minutes. null when the console cannot be read (the last list stays). */
export async function consoleTalkAgents(slug: string, env: Env = process.env, now = Date.now(), fetcher: typeof fetch = fetch): Promise<LiveAgent[] | null> {
  const rows = await consoleAgentRows(slug, env, now, fetcher);
  return rows && talkAgentsFrom(rows, consoleOrigin(env.PESTA_CONSOLE_URL));
}

/** A rent collection agent's job, as a client names it in the console. Leasing, which also talks about rent, is not one. */
const COLLECTS = /collect|delinquen|arrear|receivable|past[ -]?due|rent remind/i;

/**
 * The rent collection agent, from the console's list (pure): the first agent whose job is collecting rent. It reminds
 * residents who owe, by text and call. null until the client has one in the console (docs/console-asks.md).
 */
export function rentAgentFrom(rows: ConsoleAgentRow[]): RentAgent {
  const a = rows.find((r) => COLLECTS.test(text(r.job)) && text(r.name));
  return { name: a ? text(a.name).split(/\s+[·|]\s+/)[0]!.trim().slice(0, 60) : null };
}

/** This organization's rent collection agent: a client's own from the console, the demo's from Pesta's demo account. */
export async function rentAgentOf(orgId: string, env: Env = process.env, now = Date.now(), fetcher: typeof fetch = fetch): Promise<RentAgent> {
  const slug = (await consoleSlugOf(orgId, env)) ?? (orgId === DEMO_ORG ? text(env.PESTA_WORLD_DEMO_AGENTS_ORG) || null : null);
  const rows = slug ? await consoleAgentRows(slug, env, now, fetcher) : null;
  return rentAgentFrom(rows ?? []);
}

export function forgetTalkAgents(): void {
  cache.clear();
}

/**
 * The agents for a resident of this organization. A client World reads only its own agents from the console: if the
 * console has none or cannot be read, the resident sees none, never another company's. The demo company reads Pesta's
 * demo account, and the per-agent settings (live-agents.ts) only ever fill in for the demo.
 */
export async function residentTalkAgents(orgId: string, env: Env = process.env): Promise<LiveAgent[]> {
  const client = await consoleSlugOf(orgId, env);
  if (client) return (await consoleTalkAgents(client, env)) ?? [];
  if (orgId !== DEMO_ORG) return []; // A client World may not open now: never the demo's agents in their place.
  const demo = text(env.PESTA_WORLD_DEMO_AGENTS_ORG);
  const fromConsole = demo ? await consoleTalkAgents(demo, env) : null;
  if (!fromConsole?.length) return liveAgents(env);
  // A website key put in by hand still opens the chat for that job until the console sends its own.
  const byHand = liveAgents(env);
  return fromConsole.map((a) => (a.talkUrl ? a : { ...a, talkUrl: byHand.find((h) => h.urgent === a.urgent && h.helps === a.helps)?.talkUrl ?? null }));
}
