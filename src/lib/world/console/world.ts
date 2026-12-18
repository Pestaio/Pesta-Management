import "server-only";
import type { Loaded } from "../source";
import { HOMES_NOT_KNOWN, NEED_ORDER, type AgentWeek, type BuildingDetail, type DeskAgent, type ConsoleStatus, type NeedItem, type WorldBuilding, type WorldManager, type WorldTown } from "../model";
import { Journal, needOf, toRequestView } from "../requests/intake";
import { dateFormat, money } from "../dates";
import { callEvents, kindOf, type ConsoleCall } from "./calls";
import { consoleClientSlugs, hoursWords, zoneOf } from "./clients";
import { CONSOLE_ZONE, openAt, parseConsoleHours } from "./hours";
import { consoleStatus } from "./bridge";
import { callConsoleTool, consoleLink, listOf, type ToolAnswer } from "./mcp";
import { readPmsBuildings, type PmsBuilding, type PmsUnit } from "./pms";
import { readFactSheets, sheetBuildings, type FactSheet } from "./knowledge";

// A real client's World, built live from the voice console (docs/plan.md, "A client's World from the console"):
// their properties are the buildings, their latest calls are the requests on them and in Needs you now, and their
// agents are each building's team. When the console keeps a copy of the client's property system (pms.ts), its
// properties and units give the buildings, their homes and which are lived in. Only what the console has: anything
// else (landlords, and homes without such a copy) shows as missing, never guessed. Nothing is written anywhere.
//
// A client's World has the organization id "console-<the console's id>", and only the clients picked in the settings
// (clients.ts) open, only while the team sign-in is on.

const PREFIX = "console-";
const OFFICE = "office";
const NO_LANDLORD = "no-landlord";
const FRESH_MS = 60_000;
const CALLS = 100;

export const consoleOrgId = (slug: string) => `${PREFIX}${slug}`;

/** The console's id for a client World's organization id, when it is one World may open. */
export async function consoleSlugOf(orgId: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  if (typeof orgId !== "string" || !orgId.startsWith(PREFIX)) return null;
  const slug = orgId.slice(PREFIX.length);
  return (await consoleClientSlugs(env)).includes(slug) ? slug : null;
}

export const isConsoleOrg = (orgId: string) => typeof orgId === "string" && orgId.startsWith(PREFIX);

/** One line of the console's property list: "120 Main St, Springfield, CA 94110". Any part may be missing. */
export function propertyOf(line: string): { address: string; city: string | null; state: string | null; zip: string | null } | null {
  const parts = line.split(",").map((s) => s.trim()).filter(Boolean);
  const address = parts[0]?.slice(0, 120);
  if (!address) return null;
  const tail = parts.slice(1).join(", ");
  const sz = tail.match(/\b([A-Z]{2})\s+(\d{5})(?:-\d{4})?\b/);
  const zip = sz?.[2] ?? tail.match(/\b(\d{5})(?:-\d{4})?\b/)?.[1] ?? null;
  const city = parts.length >= 3 ? parts[1].slice(0, 60) : parts[1] && !/\d{5}/.test(parts[1]) ? parts[1].replace(/\b[A-Z]{2}$/, "").trim().slice(0, 60) || null : null;
  return { address, city, state: sz?.[1] ?? null, zip };
}

/** How an address is compared: case, dots and extra spaces do not matter. */
export const sameAddress = (s: string) => s.toLowerCase().replace(/[.#]/g, "").replace(/\s+/g, " ").trim();

/** A short id from the address, so a building keeps its id when the list changes order. */
function buildingId(address: string): string {
  let h = 5381;
  for (const ch of sameAddress(address)) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
  return `cb-${h.toString(36)}`;
}

export interface ConsoleWorld {
  name: string;
  town: WorldTown;
  journal: Journal;
  zone: string | null;
  agents: { name: string; role: string }[];
  /** Agents set up in the console but not live there (draft or paused), with their state in words. */
  notLive: { name: string; role: string; note: string }[];
  /** Each building's homes, from the console's copy of the client's property system. */
  units: Map<string, PmsUnit[]>;
  /** What the agents know about each building, from the client's fact sheets. */
  about: Map<string, string[]>;
  /** The client's fact sheets, as the agents answer from them. null when the console gives none. */
  sheets: FactSheet[] | null;
  /** The building a call's property words name, by street address or building name. */
  placeOf: (property: unknown) => string | null;
  /** Why the latest calls are missing, when the console did not give them. null: they were read. */
  callsProblem: string | null;
  /** False when the console did not give the agents, so "no agent live" is not known. */
  agentsRead: boolean;
  /** When the console was read. */
  at: number;
}

const shared = globalThis as typeof globalThis & { __pestaWorldConsoleWorlds?: Map<string, ConsoleWorld> };
const fresh: Map<string, ConsoleWorld> = (shared.__pestaWorldConsoleWorlds ??= new Map());
// The copy of a client's property system changes only when Pesta copies it again, so it is read at most every ten minutes.
const PMS_FRESH_MS = 10 * 60_000;
type Known = { pms: PmsBuilding[] | null; sheets: FactSheet[] | null };
const sharedPms = globalThis as typeof globalThis & { __pestaWorldConsoleKnown?: Map<string, { at: number; value: Known }> };
const knownKept: Map<string, { at: number; value: Known }> = (sharedPms.__pestaWorldConsoleKnown ??= new Map());
const readKnown = async (link: Parameters<typeof readPmsBuildings>[0]): Promise<Known> => {
  const [pms, sheets] = await Promise.all([readPmsBuildings(link), readFactSheets(link)]);
  return { pms, sheets };
};

export async function consoleWorld(orgId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<Loaded<ConsoleWorld>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const kept = fresh.get(slug);
  if (kept && now - kept.at < FRESH_MS) return { ok: true, value: kept };
  const link = { ...base, org: slug };
  const hit = knownKept.get(slug);
  const stale = !hit || now - hit.at >= PMS_FRESH_MS;
  const [c, a, l, known] = await Promise.all([
    callConsoleTool<Record<string, unknown>>(link, "get_client"),
    callConsoleTool<unknown>(link, "list_agents"),
    callConsoleTool<unknown>(link, "list_calls", { limit: CALLS }),
    stale ? readKnown(link) : hit.value,
  ]);
  if (stale) knownKept.set(slug, { at: now, value: known });
  const { pms, sheets } = known;
  if (!c.ok) return { ok: false, missing: c.problem };
  if (!c.value || typeof c.value !== "object") return { ok: false, missing: "The voice console's answer could not be read." };
  // When the calls or the agents could not be read, the last full read is shown if there is one: a quiet board must
  // mean nobody called, never that the console did not answer.
  if ((!l.ok || !a.ok) && kept) return { ok: true, value: kept };
  const name = typeof c.value.name === "string" && c.value.name.trim() ? c.value.name.trim().slice(0, 120) : "A client in the voice console";
  // Times show in the client's zone; with none on record, in the console's own (it reads such a client the same way).
  const zone = zoneOf(typeof c.value.office_hours === "string" ? c.value.office_hours : null) ?? CONSOLE_ZONE;

  const buildings: WorldBuilding[] = [];
  const units = new Map<string, PmsUnit[]>();
  const about = new Map<string, string[]>();
  const names = new Map<string, string>();
  const seen = new Set<string>();
  for (const p of pms ?? []) {
    const id = buildingId(p.building.address);
    if (seen.has(id)) continue;
    seen.add(id);
    buildings.push({ id, districtId: NO_LANDLORD, ...p.building });
    if (p.units.length) units.set(id, p.units);
  }
  for (const line of Array.isArray(c.value.properties) ? c.value.properties.slice(0, 500) : []) {
    const p = typeof line === "string" ? propertyOf(line) : null;
    if (!p) continue;
    const id = buildingId(p.address);
    if (seen.has(id)) continue;
    seen.add(id);
    // The console does not say how many homes a building has: the board draws the smallest building, and every
    // count of homes says it is not known.
    buildings.push({ id, districtId: NO_LANDLORD, kind: null, address: p.address, place: { city: p.city, state: p.state, zip: p.zip, lat: null, lng: null }, windows: HOMES_NOT_KNOWN, yearBuilt: null });
  }
  // The buildings the client's fact sheets describe: their notes go on the card, and without a copy of the client's
  // property system they are the client's buildings (homes not known).
  for (const b of sheetBuildings(sheets ?? [])) {
    const id = buildingId(b.address);
    if (!seen.has(id)) {
      if (pms) continue;
      seen.add(id);
      buildings.push({ id, districtId: NO_LANDLORD, kind: null, address: b.address, place: { city: b.city, state: null, zip: b.zip, lat: null, lng: null }, windows: HOMES_NOT_KNOWN, yearBuilt: null });
    }
    if (b.about.length) about.set(id, b.about);
    if (b.name) names.set(sameAddress(b.name), id);
  }
  const manager: WorldManager = { id: OFFICE, name };
  const town: WorldTown = {
    orgId,
    manager,
    timeZone: zone,
    districts: buildings.length ? [{ id: NO_LANDLORD, name: "Landlords not in the console yet", buildingIds: buildings.map((b) => b.id) }] : [],
    buildings,
  };

  // The latest calls, as requests: on the building whose address matches, otherwise in Needs you now for the office.
  // A call names its building by street address or, as people say it, by the building's name.
  const byAddress = new Map(buildings.map((b) => [sameAddress(b.address), b.id]));
  const placeOf = (property: unknown): string | null => {
    if (typeof property !== "string") return null;
    const parts = property.split(",").map((x) => sameAddress(x)).filter(Boolean);
    for (const part of parts) {
      const id = byAddress.get(part) ?? names.get(part);
      if (id) return id;
    }
    return null;
  };
  const journal = new Journal();
  for (const call of listOf<ConsoleCall>(l, "calls")) {
    const events = callEvents(call, now);
    const where = placeOf(call.property);
    for (const e of events) journal.add(e, where);
  }
  const agent = (x: Record<string, unknown>) => ({ name: String(x.name ?? "Agent").slice(0, 60), role: typeof x.job === "string" ? x.job.slice(0, 60) : "Agent" });
  const all = listOf<Record<string, unknown>>(a, "agents");
  const agents = all.filter((x) => x.status === "live").map(agent);
  const notLive: ConsoleWorld["notLive"] = [];
  for (const x of all) {
    const one = agent(x);
    if (x.status === "live" || agents.some((g) => g.name === one.name) || notLive.some((g) => g.name === one.name)) continue;
    notLive.push({ ...one, note: x.status === "paused" ? "Paused in the console" : x.status === "draft" ? "Draft in the console" : "Not live in the console yet" });
  }

  const callsProblem = l.ok ? null : `The latest calls could not be read from the voice console just now, so this list may be missing some. ${l.problem}`;
  const world: ConsoleWorld = { name, town, journal, zone, agents, notLive, units, about, sheets, placeOf, at: now, callsProblem, agentsRead: a.ok };
  // A read with a gap is not kept, so the next page load asks the console again.
  if (l.ok && a.ok) fresh.set(slug, world);
  return { ok: true, value: world };
}

export async function consoleManagers(orgId: string): Promise<Loaded<WorldManager[]>> {
  const w = await consoleWorld(orgId);
  return w.ok ? { ok: true, value: [w.value.town.manager] } : w;
}

export async function consoleTown(orgId: string, managerId: string): Promise<Loaded<WorldTown>> {
  const w = await consoleWorld(orgId);
  if (!w.ok) return w;
  if (managerId !== OFFICE) return { ok: false, missing: "This client's World has one office." };
  return { ok: true, value: w.value.town };
}

export async function consoleNeeds(orgId: string, managerId: string, now = Date.now()): Promise<Loaded<NeedItem[]>> {
  const w = await consoleWorld(orgId);
  if (!w.ok) return w;
  if (managerId !== OFFICE) return { ok: false, missing: "This client's World has one office." };
  if (w.value.callsProblem) return { ok: false, missing: w.value.callsProblem };
  const byId = new Map(w.value.town.buildings.map((b) => [b.id, b]));
  const items: NeedItem[] = [];
  for (const r of [...w.value.journal.unmatched(), ...w.value.town.buildings.flatMap((b) => w.value.journal.forProperty(b.id))]) {
    const b = r.propertyId ? byId.get(r.propertyId) : null;
    const n = needOf(r, b ? { id: b.id, address: b.address } : null, w.value.zone, now);
    if (n) items.push(n);
  }
  items.sort((x, y) => NEED_ORDER.indexOf(x.kind) - NEED_ORDER.indexOf(y.kind) || y.weight - x.weight);
  return { ok: true, value: items };
}

const half = (n: number | null) => (n === null ? null : n === 0 ? "Studio" : String(n));

/** The homes table on a building's card, from the copy of the client's property system. Nothing when there is no copy. */
function homesSection(list: PmsUnit[] | undefined): BuildingDetail["sections"] {
  if (!list?.length) return [];
  const lived = list.filter((u) => u.occupied).length;
  return [
    {
      key: "units",
      title: "Homes",
      columns: [{ label: "Home" }, { label: "Status" }, { label: "Beds", numeric: true }, { label: "Baths", numeric: true }, { label: "Size", numeric: true }, { label: "Market rent", numeric: true }],
      rows: list.map((u, i) => ({
        id: `h${i}`,
        cells: [
          u.number,
          u.occupied ? "Lived in" : u.occupied === false ? (u.listed ? "Listed for rent" : "Empty, not listed") : null,
          half(u.bedrooms),
          u.bathrooms === null ? null : String(u.bathrooms),
          u.sizeSqFt ? `${u.sizeSqFt.toLocaleString("en-US")} sq ft` : null,
          u.marketRent ? money(u.marketRent) : null,
        ],
      })),
      empty: "No homes in this building",
      summary: `${lived.toLocaleString("en-US")} of ${list.length.toLocaleString("en-US")} lived in, from the client's property system.`,
    },
  ];
}

export async function consoleProperty(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>> {
  const w = await consoleWorld(orgId);
  if (!w.ok) return w;
  if (!w.value.town.buildings.some((b) => b.id === propertyId)) return { ok: false, missing: "This building is not in the console's property list." };
  return {
    ok: true,
    value: {
      requests: w.value.journal.forProperty(propertyId).map((r) => toRequestView(r, w.value.zone)).reverse(),
      team: { staff: [], agents: w.value.agents, vendors: [] },
      // Residents, leases and rent are not in the console yet: the card says they are missing.
      sections: homesSection(w.value.units.get(propertyId)),
      notes: w.value.about.get(propertyId),
    },
  };
}

/** The console's own numbers for this client's last seven days, for Town Hall. World reads them live, so there is no pull. */
export async function consoleWorldStatus(orgId: string, managerId: string): Promise<Loaded<ConsoleStatus>> {
  const w = await consoleWorld(orgId);
  if (!w.ok) return w;
  if (managerId !== OFFICE) return { ok: false, missing: "This client's World has one office." };
  const base = consoleLink();
  const slug = await consoleSlugOf(orgId);
  if (!base || !slug) return { ok: false, missing: "This client's World is not open in Pesta World." };
  return { ok: true, value: await consoleStatus(orgId, w.value.zone, process.env, { ...base, org: slug }) };
}

/** The client's agents for Town Hall's front desk: live ones, then the rest with their state in the console. */
export async function consoleTeam(orgId: string): Promise<Loaded<DeskAgent[]>> {
  const w = await consoleWorld(orgId);
  return w.ok ? { ok: true, value: [...w.value.agents, ...w.value.notLive] } : w;
}

const DAY_MS = 86_400_000;
/** list_calls gives 100 at a time; a week reads at most this many pages, then says it counted the latest only. */
const WEEK_PAGES = 10;
const sharedWeeks = globalThis as typeof globalThis & { __pestaWorldConsoleWeeks?: Map<string, { at: number; value: AgentWeek }> };
const weeks: Map<string, { at: number; value: AgentWeek }> = (sharedWeeks.__pestaWorldConsoleWeeks ??= new Map());

const word = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

/**
 * The client's last seven days from their own calls (pure). A call is a request unless it was filed as spam or
 * nobody was on the line. After hours: outside the office hours on record in the console, read as the console
 * reads them; with none on record, after hours is not counted. How long callers waited is not in the console.
 */
export function weekFromCalls(calls: ConsoleCall[], officeHours: unknown, now: number, partial = false): AgentWeek {
  const hours = parseConsoleHours(officeHours);
  const since = now - 7 * DAY_MS;
  const day = dateFormat({ month: "short", day: "numeric", timeZone: hours?.zone ?? "UTC" });
  const seen = new Set<string>();
  const agents = new Map<string, { name: string; requests: number; afterHours: number | null }>();
  const w: AgentWeek = {
    span: `${day(since)} to ${day(now)}`,
    hours: null,
    requests: 0,
    answered: 0,
    waiting: 0,
    afterHours: hours ? 0 : null,
    afterHoursAnswered: hours ? 0 : null,
    medianReplySec: null,
    workOrders: 0,
    toursBooked: 0,
    emergencies: 0,
    agents: [],
    partial,
  };
  if (hours) {
    const raw = String(officeHours).trim();
    w.hours = zoneOf(raw) ? hoursWords(raw) : `${raw}, ${hours.zone.split("/").at(-1)!.replace(/_/g, " ")} time`;
  }
  for (const c of calls) {
    const t = typeof c.at === "string" ? Date.parse(c.at) : NaN;
    if (!Number.isFinite(t) || t < since || t > now + 60_000) continue;
    const id = typeof c.id === "string" ? c.id : null;
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    const filed = [word(c.filed_as), word(c.outcome)];
    if (filed.includes("spam") || filed.includes("no_contact")) continue;
    w.requests++;
    const agent = typeof c.agent === "string" && c.agent.trim() ? c.agent.trim().slice(0, 60) : null;
    const after = hours ? !openAt(hours, t) : null;
    if (agent) w.answered++;
    if (after) {
      w.afterHours!++;
      if (agent) w.afterHoursAnswered!++;
    }
    if (filed.includes("work_order")) w.workOrders++;
    if ((c.booking && typeof c.booking === "object") || filed.includes("tour_booked")) w.toursBooked++;
    if (kindOf(c) === "emergency") w.emergencies++;
    if (agent) {
      const a = agents.get(agent) ?? { name: agent, requests: 0, afterHours: hours ? 0 : null };
      a.requests++;
      if (after) a.afterHours!++;
      agents.set(agent, a);
    }
  }
  w.waiting = w.requests - w.answered;
  w.agents = [...agents.values()].sort((a, b) => b.requests - a.requests || a.name.localeCompare(b.name));
  return w;
}

/** The client's last seven days, read from the console a minute ago at most. Nothing is written. */
export async function consoleWeek(orgId: string, managerId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<Loaded<AgentWeek>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  if (managerId !== OFFICE) return { ok: false, missing: "This client's World has one office." };
  const kept = weeks.get(slug);
  if (kept && now - kept.at < FRESH_MS) return { ok: true, value: kept.value };
  const link = { ...base, org: slug };
  const c = await callConsoleTool<Record<string, unknown>>(link, "get_client");
  if (!c.ok) return { ok: false, missing: c.problem };
  const calls: ConsoleCall[] = [];
  let until: string | null = null;
  let partial = false;
  for (let page = 0; page < WEEK_PAGES; page++) {
    const got: ToolAnswer<unknown> = await callConsoleTool<unknown>(link, "list_calls", { since: new Date(now - 7 * DAY_MS).toISOString(), limit: 100, ...(until ? { until } : {}) });
    if (!got.ok) {
      if (!calls.length) return { ok: false, missing: got.problem };
      partial = true;
      break;
    }
    const list: ConsoleCall[] = listOf<ConsoleCall>(got, "calls");
    calls.push(...list);
    const oldest: unknown = list[list.length - 1]?.at;
    if (list.length < 100 || typeof oldest !== "string") break;
    until = oldest;
    if (page === WEEK_PAGES - 1) partial = true;
  }
  const value = weekFromCalls(calls, c.value.office_hours, now, partial);
  weeks.set(slug, { at: now, value });
  return { ok: true, value };
}

