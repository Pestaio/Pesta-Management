import "server-only";
import { NAME_MAX, usDigits, type OnCallPerson } from "../on-call";
import { buildingLabel, buildingName } from "../building-name";
import type { Loaded } from "../source";
import { HOMES_NOT_KNOWN, NEED_ORDER, NO_LANDLORD, type BuildingDetail, type ConsoleStatus, type NeedItem, type WorldBuilding, type WorldManager, type WorldTown } from "../model";
import { Journal, needOf, toRequestView } from "../requests/intake";
import { money } from "../dates";
import { callEvents, type ConsoleCall } from "./calls";
import { activeLines, agentState, consoleClientSlugs, zoneOf } from "./clients";
import { CONSOLE_ZONE } from "./hours";
import { consoleStatus } from "./bridge";
import { readCalls } from "./call-pages";
import { callConsoleTool, consoleLink, listOf, NOT_READ, type ConsoleLink } from "./mcp";
import { readPmsBuildings, type PmsUnit } from "./pms";
import { readPmsWork } from "./work";
import { readFactSheets, sheetBuildings, type FactSheet } from "./knowledge";
import { lineOwners } from "./legs";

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
/** A property manager's id in a client's World: this prefix and the manager's id in the client's property system. */
const MANAGER = "pm-";
const FRESH_MS = 60_000;
/** How old a read may be to show buildings, homes and names at once, while a new read runs behind it (quickWorld). */
const QUICK_MS = 30 * 60_000;
/** The requests and leases are read this long after the board opened, so Rent and Residents are ready when tapped. */
const READY_MS = 1_500;
/** Pages of 100 calls read for the board: enough for a busy day, so an emergency stays its whole 24 hours. */
const CALL_PAGES = 5;
/** How old the last full read may be to stand in when the console does not answer. */
const STAND_IN_MS = 10 * 60_000;

export const consoleOrgId = (slug: string) => `${PREFIX}${slug}`;

/** The console link that reads one client World's company, when World may open it. */
export async function consoleLinkOf(orgId: string, env: NodeJS.ProcessEnv = process.env): Promise<ConsoleLink | null> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  return slug && base ? { ...base, org: slug } : null;
}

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

/** The console's emergency contact as a person to call: a name and a US number, or null when either is missing. */
export function emergencyOf(v: unknown): OnCallPerson | null {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  const phone = usDigits(o?.phone);
  if (!phone) return null;
  const name = typeof o?.name === "string" && o.name.trim() ? o.name.trim().slice(0, NAME_MAX) : "On call";
  return { name, phone };
}

export interface ConsoleWorld {
  name: string;
  /** The whole company: every building. Its manager is the company itself (id "office"). */
  town: WorldTown;
  /** The Town of picker: the whole company first, then each property manager the client's property system names. */
  managers: WorldManager[];
  /** The property manager of each building, when the client's property system names one. */
  managerOf: Map<string, string>;
  journal: Journal;
  zone: string | null;
  agents: { name: string; role: string }[];
  /** Every agent the console lists for the client, and whether callers reach it now (live, or a line rings it). */
  allAgents: { name: string; role: string; live: boolean }[];
  /** Each building's homes, from the console's copy of the client's property system. */
  units: Map<string, PmsUnit[]>;
  /** The building of each property in that copy, by the property's own id there. */
  pmsBuildings: Map<string, string>;
  /** Each unit's number in that copy, by the unit's own id there. */
  pmsUnits: Map<string, string>;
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
  /** Who the console rings first for an emergency (get_client's emergency_contact). null: none set. */
  emergency: OnCallPerson | null;
  /** Which agent each of the client's own phone lines rings: [line, agent]. A call from one of them is a transfer. */
  lines: [string, string][];
  /** The client's office hours as the console keeps them ("Mon-Fri 09:00-17:00 America/Los_Angeles"). null: none. */
  hours: string | null;
  /** When the console was read. */
  at: number;
}

const shared = globalThis as typeof globalThis & { __pestaWorldConsoleWorlds?: Map<string, ConsoleWorld> };
const fresh: Map<string, ConsoleWorld> = (shared.__pestaWorldConsoleWorlds ??= new Map());
// A client's fact sheets seldom change, so they are read at most every ten minutes. The copy of their property system
// is kept by copy-keep.ts.
// A read that failed (the console did not answer, or World waited too long for its turn) is never kept as "no buildings":
// the last good read stays, and the next page load after half a minute asks again.
const PMS_FRESH_MS = 10 * 60_000;
const PMS_RETRY_MS = 30_000;
type Known = { sheets: FactSheet[] | null };
const sharedPms = globalThis as typeof globalThis & {
  __pestaWorldConsoleKnown?: Map<string, { at: number; value: Known }>;
  __pestaWorldConsoleReading?: Map<string, Promise<Loaded<ConsoleWorld>>>;
};
const knownKept: Map<string, { at: number; value: Known }> = (sharedPms.__pestaWorldConsoleKnown ??= new Map());
const readKnown = async (link: Parameters<typeof readPmsBuildings>[0], before: Known | null): Promise<{ value: Known; whole: boolean }> => {
  const sheets = await readFactSheets(link);
  return { value: { sheets: sheets === NOT_READ ? (before?.sheets ?? null) : sheets }, whole: sheets !== NOT_READ };
};
// One read of a client at a time: every part of a page asks for the same client's World as it opens, and they all wait
// for the one read instead of each starting its own (which used up the client's share of the console and failed).
const reading: Map<string, Promise<Loaded<ConsoleWorld>>> = (sharedPms.__pestaWorldConsoleReading ??= new Map());

export async function consoleWorld(orgId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<Loaded<ConsoleWorld>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const kept = fresh.get(slug);
  if (kept && now - kept.at < FRESH_MS) return { ok: true, value: kept };
  const key = `${base.url} ${slug}`;
  const going = reading.get(key);
  if (going) return going;
  const read = readConsoleWorld(orgId, slug, { ...base, org: slug }, now, kept ?? null).finally(() => reading.delete(key));
  reading.set(key, read);
  return read;
}

/**
 * The client's World for a page that only needs its buildings, homes, managers and names: the last read shows at once,
 * and a new one runs behind it for the next tap. Never for calls, needs or emergencies: those wait for the newest
 * read (consoleWorld), so a quiet board always means nobody called.
 */
export async function quickWorld(orgId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<Loaded<ConsoleWorld>> {
  const slug = await consoleSlugOf(orgId, env);
  const kept = slug ? fresh.get(slug) : undefined;
  if (!kept || now - kept.at >= QUICK_MS) return consoleWorld(orgId, env, now);
  if (now - kept.at >= FRESH_MS) void consoleWorld(orgId, env, now).catch(() => undefined);
  return { ok: true, value: kept };
}

async function readConsoleWorld(orgId: string, slug: string, link: NonNullable<ReturnType<typeof consoleLink>>, now: number, kept: ConsoleWorld | null): Promise<Loaded<ConsoleWorld>> {
  const hit = knownKept.get(slug);
  const stale = !hit || now - hit.at >= PMS_FRESH_MS;
  const [c, a, l, got, copy] = await Promise.all([
    callConsoleTool<Record<string, unknown>>(link, "get_client"),
    callConsoleTool<unknown>(link, "list_agents"),
    readCalls(link, CALL_PAGES, now - EMERGENCY_HOURS * 3_600_000),
    stale ? readKnown(link, hit?.value ?? null) : { value: hit.value, whole: true },
    readPmsBuildings(link, now),
  ]);
  // A whole read is kept ten minutes; a read with a gap only until the next try, half a minute on.
  if (stale) knownKept.set(slug, { at: got.whole ? now : now - PMS_FRESH_MS + PMS_RETRY_MS, value: got.value });
  const known = got.value;
  const { sheets } = known;
  const pms = copy === NOT_READ ? null : copy;
  if (!c.ok) return { ok: false, missing: c.problem };
  if (!c.value || typeof c.value !== "object") return { ok: false, missing: "The voice console's answer could not be read." };
  // When the calls or the agents could not be read, the last full read stands in for a few minutes. After that the page
  // says the calls could not be read: a quiet board must mean nobody called, never that the console did not answer.
  const calls = l.ok && l.whole;
  if ((!calls || !a.ok) && kept && now - kept.at < STAND_IN_MS) return { ok: true, value: kept };
  const name = typeof c.value.name === "string" && c.value.name.trim() ? c.value.name.trim().slice(0, 120) : "A client in the voice console";
  // Times show in the client's zone; with none on record, in the console's own (it reads such a client the same way).
  const zone = zoneOf(typeof c.value.office_hours === "string" ? c.value.office_hours : null) ?? CONSOLE_ZONE;

  const buildings: WorldBuilding[] = [];
  const units = new Map<string, PmsUnit[]>();
  const pmsBuildings = new Map<string, string>();
  const pmsUnits = new Map<string, string>();
  const about = new Map<string, string[]>();
  const names = new Map<string, string>();
  const seen = new Set<string>();
  const managerOf = new Map<string, string>();
  const pmNames = new Map<string, string>();
  // "100 Main St" in two cities is two buildings. The first keeps the plain id; another place gets one of its own.
  const placeAt = new Map<string, WorldBuilding["place"]>();
  const elsewhere = (a: WorldBuilding["place"], b: WorldBuilding["place"]) => (a.zip && b.zip ? a.zip !== b.zip : !!a.city && !!b.city && sameAddress(a.city) !== sameAddress(b.city));
  const idFor = (address: string, place: WorldBuilding["place"]): string => {
    const id = buildingId(address);
    const first = placeAt.get(id);
    if (!first) placeAt.set(id, place);
    return first && elsewhere(first, place) ? buildingId(`${address} ${place.zip ?? place.city}`) : id;
  };
  // In a set order, so the same building is the first one on every read.
  const copied = [...(pms ?? [])].sort((x, y) => (x.pmsId ?? "").localeCompare(y.pmsId ?? "", "en", { numeric: true }));
  const idOfCopy = new Map(copied.map((p) => [p, idFor(p.building.address, p.building.place)]));
  for (const p of pms ?? []) {
    const id = idOfCopy.get(p)!;
    if (p.pmsId) pmsBuildings.set(p.pmsId, id);
    for (const u of p.units) if (u.pmsId) pmsUnits.set(u.pmsId, u.number);
    if (seen.has(id)) {
      // One building entered as two properties: its homes are all of them.
      const here = buildings.find((b) => b.id === id)!;
      if (p.units.length) {
        const had = units.get(id) ?? [];
        units.set(id, [...had, ...p.units]);
        here.windows = had.length ? here.windows + p.building.windows : p.building.windows;
      }
      continue;
    }
    seen.add(id);
    buildings.push({ id, districtId: NO_LANDLORD, ...p.building, name: buildingName({ name: p.name, address: p.building.address }) });
    if (p.manager) {
      const mid = `${MANAGER}${p.manager.id}`;
      managerOf.set(id, mid);
      pmNames.set(mid, p.manager.name);
    }
    if (p.units.length) units.set(id, p.units);
  }
  for (const line of Array.isArray(c.value.properties) ? c.value.properties.slice(0, 500) : []) {
    const p = typeof line === "string" ? propertyOf(line) : null;
    if (!p) continue;
    const place = { city: p.city, state: p.state, zip: p.zip, lat: null, lng: null };
    const id = idFor(p.address, place);
    if (seen.has(id)) continue;
    seen.add(id);
    // The console does not say how many homes a building has: the board draws the smallest building, and every
    // count of homes says it is not known.
    buildings.push({ id, districtId: NO_LANDLORD, kind: null, address: p.address, place, windows: HOMES_NOT_KNOWN, yearBuilt: null });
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
    // The fact sheets name the building when the property system does not.
    const here = buildings.find((x) => x.id === id);
    if (here && !here.name) here.name = buildingName({ name: b.name, address: here.address });
  }
  const manager: WorldManager = { id: OFFICE, name };
  const people = [...pmNames].map(([id, n]) => ({ id, name: n })).sort((x, y) => x.name.localeCompare(y.name));
  const managers: WorldManager[] = [manager, ...people];
  const town: WorldTown = {
    orgId,
    manager,
    timeZone: zone,
    districts: buildings.length ? [{ id: NO_LANDLORD, name: "Landlords not in the console yet", buildingIds: buildings.map((b) => b.id) }] : [],
    buildings,
  };

  // The latest calls, as requests: on the building whose address matches, otherwise in Needs you now for the office.
  // A call names its building by street address or, as people say it, by the building's name.
  const byAddress = new Map<string, string>();
  const shared = new Map<string, WorldBuilding[]>();
  for (const b of buildings) {
    const key = sameAddress(b.address);
    shared.set(key, [...(shared.get(key) ?? []), b]);
  }
  // A street line two buildings share names neither of them by itself: the city or the zip has to say which.
  for (const [key, list] of shared) if (list.length === 1) byAddress.set(key, list[0]!.id);
  const placeOf = (property: unknown): string | null => {
    if (typeof property !== "string") return null;
    const parts = property.split(",").map((x) => sameAddress(x)).filter(Boolean);
    for (const part of parts) {
      const id = byAddress.get(part) ?? names.get(part);
      if (id) return id;
      const same = shared.get(part);
      if (same) {
        const rest = ` ${sameAddress(property.replace(/,/g, " "))} `;
        const hit = same.filter((b) => (b.place.zip && rest.includes(` ${b.place.zip} `)) || (b.place.city && rest.includes(` ${sameAddress(b.place.city)} `)));
        return hit.length === 1 ? hit[0]!.id : null;
      }
    }
    return null;
  };
  // A call the console did not place, whose summary names one of the client's buildings ("trapped in the elevator at
  // 8 Elm Court"): it goes on that building. Only when exactly one building is named.
  const named = [...byAddress.entries(), ...names.entries()].filter(([k]) => k.length >= 6);
  const namedIn = (summary: unknown): string | null => {
    if (typeof summary !== "string") return null;
    const said = ` ${sameAddress(summary.replace(/[,;:!?()"]/g, " "))} `;
    const hit = new Set(named.filter(([k]) => said.includes(` ${k} `)).map(([, id]) => id));
    return hit.size === 1 ? [...hit][0] : null;
  };
  const journal = new Journal();
  for (const call of l.ok ? (l.calls as ConsoleCall[]) : []) {
    const events = callEvents(call, now);
    const where = placeOf(call.property) ?? (typeof call.property === "string" && call.property.trim() ? null : namedIn(call.summary));
    for (const e of events) journal.add(e, where);
  }
  const agent = (x: Record<string, unknown>) => ({ name: String(x.name ?? "Agent").slice(0, 60), role: typeof x.job === "string" ? x.job.slice(0, 60) : "Agent" });
  const all = listOf<Record<string, unknown>>(a, "agents");
  // An agent callers reach: live in the console, or a line that rings it (clients.ts, agentState).
  const lines = activeLines(c.value.phone_numbers);
  const agents: ConsoleWorld["agents"] = [];
  const allAgents: ConsoleWorld["allAgents"] = [];
  for (const x of all) {
    const state = agentState(x, lines);
    const one = agent(x);
    const live = state === "live" || state === "answering";
    if (live && !agents.some((g) => g.name === one.name)) agents.push(one);
    const seenOne = allAgents.find((g) => g.name === one.name);
    if (!seenOne) allAgents.push({ ...one, live });
    else if (live) seenOne.live = true;
  }

  const callsProblem = l.ok ? null : `The latest calls could not be read from the voice console just now, so this list may be missing some. ${l.problem}`;
  const hours = typeof c.value.office_hours === "string" && c.value.office_hours.trim() ? c.value.office_hours.trim().slice(0, 120) : null;
  const world: ConsoleWorld = { name, town, managers, managerOf, journal, zone, agents, allAgents, units, pmsBuildings, pmsUnits, about, sheets, placeOf, hours, lines: [...lineOwners(c.value.phone_numbers)], at: now, callsProblem, agentsRead: a.ok, emergency: emergencyOf(c.value.emergency_contact) };
  // Most people go on to Rent, Residents or Repairs: their records are read behind the board, once it has shown.
  if (pms) setTimeout(() => void readPmsWork(link).catch(() => undefined), READY_MS).unref();
  // A read with a gap is not kept, so the next page load asks the console again.
  if (calls && a.ok && got.whole && copy !== NOT_READ) fresh.set(slug, world);
  return { ok: true, value: world };
}

/** The client company's name, as the voice console has it. */
export async function consoleCompanyName(orgId: string): Promise<string | null> {
  const w = await quickWorld(orgId);
  return w.ok ? w.value.name : null;
}

export async function consoleManagers(orgId: string): Promise<Loaded<WorldManager[]>> {
  const w = await quickWorld(orgId);
  return w.ok ? { ok: true, value: w.value.managers } : w;
}

const NOT_HERE = "This property manager is not in this client's World.";

/**
 * One town of a client's World: the whole company for "office", or the buildings the client's property system gives
 * one property manager. null when no such manager is in this World. Pure.
 */
export function townOf(w: Pick<ConsoleWorld, "town" | "managers" | "managerOf">, managerId: string): WorldTown | null {
  if (managerId === OFFICE) return w.town;
  const manager = w.managers.find((m) => m.id === managerId);
  if (!manager) return null;
  const buildings = w.town.buildings.filter((b) => w.managerOf.get(b.id) === managerId);
  const ids = new Set(buildings.map((b) => b.id));
  const districts = w.town.districts.map((d) => ({ ...d, buildingIds: d.buildingIds.filter((id) => ids.has(id)) })).filter((d) => d.buildingIds.length);
  return { ...w.town, manager, districts, buildings };
}

export async function consoleTown(orgId: string, managerId: string): Promise<Loaded<WorldTown>> {
  const w = await quickWorld(orgId);
  if (!w.ok) return w;
  const town = townOf(w.value, managerId);
  return town ? { ok: true, value: town } : { ok: false, missing: NOT_HERE };
}

/**
 * How long an emergency from a call stays on the board and in Needs you now. A client's World cannot close a call
 * (the agent hands an emergency to the on-call line while the caller is still on), so without this a gas smell from two
 * weeks ago would still burn on the board. After this it shows only in the building's list of calls.
 */
export const EMERGENCY_HOURS = 24;

export async function consoleNeeds(orgId: string, managerId: string, now = Date.now()): Promise<Loaded<NeedItem[]>> {
  const w = await consoleWorld(orgId);
  if (!w.ok) return w;
  const town = townOf(w.value, managerId);
  if (!town) return { ok: false, missing: NOT_HERE };
  if (w.value.callsProblem) return { ok: false, missing: w.value.callsProblem };
  const byId = new Map(town.buildings.map((b) => [b.id, b]));
  const items: NeedItem[] = [];
  // A call that names no building belongs to the whole company, not to one property manager.
  const loose = managerId === OFFICE ? w.value.journal.unmatched() : [];
  for (const r of [...loose, ...town.buildings.flatMap((b) => w.value.journal.forProperty(b.id))]) {
    const b = r.propertyId ? byId.get(r.propertyId) : null;
    const n = needOf(r, b ? { id: b.id, address: buildingLabel(b) } : null, w.value.zone, now);
    if (n && !(n.kind === "emergency" && n.weight > EMERGENCY_HOURS * 3_600_000)) items.push(n);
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

export async function consoleProperty(orgId: string, propertyId: string, now = Date.now()): Promise<Loaded<BuildingDetail>> {
  const w = await consoleWorld(orgId);
  if (!w.ok) return w;
  if (!w.value.town.buildings.some((b) => b.id === propertyId)) return { ok: false, missing: "This building is not in the console's property list." };
  return {
    ok: true,
    value: {
      requests: w.value.journal
        .forProperty(propertyId)
        .map((r) => {
          const v = toRequestView(r, w.value.zone);
          return v.kind === "emergency" && now - r.events[0].at > EMERGENCY_HOURS * 3_600_000 ? { ...v, quiet: true } : v;
        })
        .reverse(),
      team: { staff: [], agents: w.value.agents, vendors: [] },
      // Residents, leases and repairs come from the property system copy, added by consoleBuilding (residents.ts).
      sections: homesSection(w.value.units.get(propertyId)),
      notes: w.value.about.get(propertyId),
    },
  };
}

/** The console's own numbers for this client's last seven days. World reads them live, so there is no pull. */
export async function consoleWorldStatus(orgId: string, managerId: string): Promise<Loaded<ConsoleStatus>> {
  const w = await consoleWorld(orgId);
  if (!w.ok) return w;
  if (!townOf(w.value, managerId)) return { ok: false, missing: NOT_HERE };
  const base = consoleLink();
  const slug = await consoleSlugOf(orgId);
  if (!base || !slug) return { ok: false, missing: "This client's World is not open in Pesta World." };
  return { ok: true, value: await consoleStatus(orgId, w.value.zone, process.env, { ...base, org: slug }) };
}


