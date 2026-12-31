import "server-only";
import { NEED_ORDER, type HqClientCompany, type NeedKind } from "../model";
import { managersOf } from "../company-managers";
import { movesStore } from "../moves-store";
import { bookedOnce } from "./bookings";
import { cardOf } from "./clients";
import { callConsoleTool, consoleLink, listOf, type ConsoleLink } from "./mcp";
import { consoleNeeds, consoleWorld } from "./world";

// Pesta HQ: one client company in full, for its section in the one company list. Everything is read live from the
// voice console (the card, the client's World, the last 7 days of calls) and the names of who manages it come from
// World's own saved moves. Nothing here is guessed: what is not known stays null and HQ draws it as a ghost.

const WEEK_MS = 7 * 86_400_000;
const PAGE = 100;
/** At most this many pages of a week's calls are read for one company: a very busy client never stalls HQ. */
const PAGES = 5;
const FRESH_MS = 60_000;
type Rec = Record<string, unknown>;

const kept = globalThis as unknown as { __pestaWorldHqWeeks?: Map<string, { at: number; week: Promise<HqClientCompany["week"]> }> };

/** Counts a week of calls: by agent, the urgent ones and the tours booked. Pure. */
export function weekOf(calls: Rec[], jobs: Map<string, string | null>, complete: boolean, lines: [string, string][] = []): NonNullable<HqClientCompany["week"]> {
  const by = new Map<string, number>();
  let urgent = 0;
  const tours = bookedOnce(calls, lines).size;
  for (const c of calls) {
    const agent = typeof c.agent === "string" && c.agent.trim() ? c.agent.trim().slice(0, 60) : null;
    if (agent) by.set(agent, (by.get(agent) ?? 0) + 1);
    if (c.urgent === true) urgent += 1;
  }
  const byAgent = [...by].map(([name, n]) => ({ name, job: jobs.get(name) ?? null, calls: n })).sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));
  return { byAgent, urgent, tours, complete };
}

/** The last 7 days of calls, newest first, a page at a time going back. */
async function readWeek(link: ConsoleLink, jobs: Map<string, string | null>, lines: [string, string][], now: number): Promise<HqClientCompany["week"]> {
  const since = new Date(now - WEEK_MS).toISOString();
  const calls: Rec[] = [];
  let until: string | null = null;
  for (let i = 0; i < PAGES; i++) {
    const got: Awaited<ReturnType<typeof callConsoleTool<unknown>>> = await callConsoleTool<unknown>(link, "list_calls", until ? { since, until, limit: PAGE } : { since, limit: PAGE });
    if (!got.ok) return calls.length ? weekOf(calls, jobs, false, lines) : null;
    const page: Rec[] = listOf<Rec>(got, "calls");
    const fresh = page.filter((c) => !calls.some((x) => x.id === c.id));
    calls.push(...fresh);
    if (page.length < PAGE || !fresh.length) return weekOf(calls, jobs, true, lines);
    const oldest: string | undefined = page.map((c) => (typeof c.at === "string" ? c.at : "")).filter(Boolean).sort()[0];
    if (!oldest || oldest === until) break;
    until = oldest;
  }
  return weekOf(calls, jobs, false, lines);
}

export async function consoleCompany(slug: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<HqClientCompany> {
  const card = await cardOf(slug, env, now);
  const empty: HqClientCompany = { card, managers: [], managersFrom: null, buildings: null, homes: null, occupied: null, unsure: 0, needs: null, week: null };
  const base = consoleLink(env);
  if (card.problem || !base) return empty;
  const orgId = `console-${slug}`;
  const store = movesStore(env);
  const [w, moves] = await Promise.all([consoleWorld(orgId, env, now), store ? store.list(orgId) : Promise.resolve(null)]);
  if (!w.ok) return empty;
  const world = w.value;

  const jobs = new Map(world.allAgents.map((a) => [a.name, a.role === "Agent" ? null : a.role]));
  const weeks = (kept.__pestaWorldHqWeeks ??= new Map());
  const hit = weeks.get(slug);
  let week: Promise<HqClientCompany["week"]>;
  if (hit && now - hit.at < FRESH_MS) week = hit.week;
  else {
    week = readWeek({ ...base, org: slug }, jobs, world.lines, now);
    weeks.set(slug, { at: now, week });
    void week.then((x) => {
      if (!x?.complete && weeks.get(slug)?.week === week) weeks.delete(slug);
    });
    if (weeks.size > 5_000) weeks.delete(weeks.keys().next().value!);
  }
  const [needList, weekNow] = await Promise.all([consoleNeeds(orgId, "office", now), week]);

  const needs = needList.ok ? (Object.fromEntries(NEED_ORDER.map((k) => [k, 0])) as Record<NeedKind, number>) : null;
  if (needs && needList.ok) for (const n of needList.value) needs[n.kind] += 1;

  // Homes: from the buildings that give theirs. The page says how many buildings do not.
  const buildings = world.town.buildings.length || null;
  const lists = world.town.buildings.map((b) => world.units.get(b.id) ?? []).filter((l) => l.length > 0);
  const unsure = world.town.buildings.length - lists.length;
  const homes = lists.length ? lists.reduce((a, l) => a + l.length, 0) : null;
  const sure = lists.length > 0 && lists.every((l) => l.every((u) => u.occupied !== null));
  const occupied = sure ? lists.reduce((a, l) => a + l.filter((u) => u.occupied).length, 0) : null;

  const saved = moves?.ok ? managersOf(moves.value) : [];
  const system = world.managers.slice(1).map((m) => ({ name: m.name, title: null }));
  const managers = saved.length ? saved : system;
  return { card, managers, managersFrom: saved.length ? "saved" : system.length ? "system" : null, buildings, homes, occupied, unsure, needs, week: weekNow };
}
