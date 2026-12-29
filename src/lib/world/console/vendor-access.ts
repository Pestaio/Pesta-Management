import "server-only";
import { dateFormat } from "../dates";
import { linkKey, linkState, linkStore, mayKeepLinks, type PortalLink } from "../portal-access";
import { whose, type AccessChange, type AccessPerson, type AccessState, type PeopleAccess, type PortalKind, type VendorCopyJob, type VendorPortal } from "../model";
import type { Loaded, Saved } from "../source";
import { copyOf, isDone, NO_COPY, readBoth, STATUS_WORD, tradeWord } from "./repairs";
import { consoleWorld, townOf, type ConsoleWorld } from "./world";
import type { PmsWork } from "./work";

// People with access in a real client's World, vendors only for now. The client's vendors and their jobs come from the
// console's copy of the client's property system (work.ts), so a vendor can be given their own portal there: the
// office gets a sign-in link to send from its own phone (portal-access.ts). World sends nothing.
//
// The vendor portal shows their open jobs as last copied, read only: the vendor updates a job the way they do today
// with the client, and the next copy brings it in. Landlords and residents wait for owners, tenants and leases in that
// copy (docs/console-asks.md, ask 45).

const DAY = 86_400_000;
/** The vendor's trade in plain words, or null when their property system gives none. */
function tradeOf(trade: string | null): string | null {
  const t = tradeWord(trade);
  return t === tradeWord(null) ? null : t;
}
/** Words for the landlord and resident tabs until the copy has their people. */
export const WAITING: Partial<Record<PortalKind, string>> = {
  landlord: "Landlords get their portal once the voice console shares the rental owners from your property system. Pesta has asked for it.",
  resident: "Residents get their portal once the voice console shares tenants and leases from your property system. Pesta has asked for it.",
};
/** The vendor tab's words for a client whose property system the console has not copied. */
export const NO_COPY_VENDORS = "Vendors get their portal once the voice console has a copy of your property system, with your vendors and their jobs. Ask the Pesta team to connect it.";

/** People with access for a client with no property system copy: every tab says why it waits. Pure. */
export function peopleWithoutCopy(world: Pick<ConsoleWorld, "town" | "managers" | "managerOf">, managerId: string): PeopleAccess | null {
  const town = townOf(world, managerId);
  if (!town) return null;
  return { managerId, manager: town.manager.name, portals: { landlord: false, vendor: false, resident: false }, landlords: [], vendors: [], residents: [], lived: 0, found: null, log: [], waiting: { ...WAITING, vendor: NO_COPY_VENDORS } };
}

/** Only the vendor portal opens in a client's World for now. */
export const CLIENT_PORTALS: Record<PortalKind, boolean> = { landlord: false, vendor: true, resident: false };
const NO_LINKS = "Sign-in links need World's database, which is not set up here. Ask the Pesta team.";
const CHANGES: AccessChange[] = ["invite", "cancel", "off"];
const NOT_HERE = "That vendor is not in your property system's copy.";

/** The vendor's id in a client's World: "pms-" and their id in the property system. */
const pmsIdOf = (vendorId: string) => (typeof vendorId === "string" && /^pms-[A-Za-z0-9_.:-]{1,100}$/.test(vendorId) ? vendorId.slice(4) : null);

type AccessWorld = Pick<ConsoleWorld, "name" | "town" | "managers" | "managerOf" | "pmsBuildings" | "pmsUnits" | "zone">;
type Stored = Map<string, { state: AccessState; at: number | null }>;

function ago(now: number, at: number | null, zone: string | null): string | null {
  if (at === null) return null;
  const days = Math.floor((now - at) / DAY);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `since ${dateFormat({ month: "short", day: "numeric", timeZone: zone ?? undefined })(at)}`;
}

/** The vendors People with access lists: active ones with a job in this town, and anyone ever given access. Pure. */
export function vendorPeople(world: AccessWorld, work: PmsWork, managerId: string, stored: Stored, now: number): AccessPerson[] | null {
  const town = townOf(world, managerId);
  if (!town) return null;
  const mine = new Set(town.buildings.map((b) => b.id));
  const whole = managerId === world.managers[0]?.id;
  const jobs = new Map<string, { all: number; open: number }>();
  for (const t of work.tasks) {
    if (!t.vendorId) continue;
    const b = t.propertyId ? world.pmsBuildings.get(t.propertyId) : undefined;
    if (!whole && (!b || !mine.has(b))) continue;
    const j = jobs.get(t.vendorId) ?? { all: 0, open: 0 };
    j.all++;
    if (!isDone(t.status)) j.open++;
    jobs.set(t.vendorId, j);
  }
  const out: (AccessPerson & { open: number; all: number })[] = [];
  for (const v of work.vendors) {
    const id = `pms-${v.id}`;
    const kept = stored.get(linkKey("vendor", id));
    const j = jobs.get(v.id);
    if (!kept && (!v.active || !j)) continue;
    const open = j?.open ?? 0;
    const openWords = open === 0 ? "no open jobs" : `${open.toLocaleString("en-US")} open ${open === 1 ? "job" : "jobs"}`;
    const trade = tradeOf(v.trade);
    out.push({
      kind: "vendor",
      id,
      name: v.name,
      about: trade ? `${trade}, ${openWords}` : openWords[0]!.toUpperCase() + openWords.slice(1),
      state: kept?.state ?? "none",
      since: kept ? ago(now, kept.at, world.zone) : null,
      open,
      all: j?.all ?? 0,
    });
  }
  return out.sort((a, b) => b.open - a.open || b.all - a.all || a.name.localeCompare(b.name)).map(({ open, all, ...p }) => (void open, void all, p));
}

/** A vendor's own portal from the copy: their open jobs, newest first. null when they are not in it. Pure. */
export function vendorPortalFrom(world: AccessWorld, work: PmsWork, vendorId: string, now: number): VendorPortal | null {
  const pms = pmsIdOf(vendorId);
  const v = pms ? work.vendors.find((x) => x.id === pms) : undefined;
  if (!v) return null;
  const byId = new Map(world.town.buildings.map((b) => [b.id, b]));
  const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: world.zone ?? undefined });
  const open: (VendorCopyJob & { at: number })[] = [];
  let doneInAll = 0;
  for (const t of work.tasks) {
    if (t.vendorId !== v.id) continue;
    if (isDone(t.status)) {
      doneInAll++;
      continue;
    }
    const b = t.propertyId ? byId.get(world.pmsBuildings.get(t.propertyId) ?? "") : undefined;
    open.push({
      at: t.opened ?? 0,
      key: `pms-${t.id}`,
      address: b?.address ?? "Address not in the copy",
      city: b?.place.city ?? null,
      home: t.unitId ? (world.pmsUnits.get(t.unitId) ?? null) : null,
      problem: t.title,
      status: STATUS_WORD[t.status] ?? t.status,
      opened: t.opened ? day(t.opened) : "Date not known",
    });
  }
  const city = v.city ?? world.town.buildings[0]?.place.city ?? "";
  return {
    vendor: { id: vendorId, name: v.name, trade: tradeOf(v.trade) ?? "Vendor", city },
    company: world.name,
    papers: null,
    offered: [],
    today: [],
    toBook: [],
    toBill: [],
    later: [],
    finished: 0,
    alerts: null,
    bills: null,
    fromCopy: { copy: copyOf(work, world.zone, now), open: open.sort((a, b) => b.at - a.at).map(({ at, ...j }) => (void at, j)), doneInAll },
  };
}

async function storedOf(orgId: string, now: number): Promise<Loaded<{ stored: Stored; newest: Map<string, PortalLink> }>> {
  const newest = await linkStore().newest(orgId);
  if (!newest.ok) return newest;
  return { ok: true, value: { newest: newest.value, stored: new Map([...newest.value].map(([k, l]) => [k, linkState(l, now)])) } };
}

/** People with access for one manager's town in a client's World: vendors, and why the others wait. */
export async function consolePeople(orgId: string, managerId: string, now = Date.now()): Promise<Loaded<PeopleAccess>> {
  const got = await readBoth(orgId);
  if (!got.ok && got.missing === NO_COPY) {
    // No copy of the client's property system yet: the page still opens, and says what each tab waits for.
    const world = await consoleWorld(orgId);
    if (!world.ok) return world;
    const p = peopleWithoutCopy(world.value, managerId);
    return p ? { ok: true, value: p } : { ok: false, missing: "This property manager is not in this company's World." };
  }
  if (!got.ok) return got;
  const { world, work } = got.value;
  const kept = mayKeepLinks(orgId) ? await storedOf(orgId, now) : ({ ok: true, value: { stored: new Map(), newest: new Map() } } as const);
  if (!kept.ok) return kept;
  const vendors = vendorPeople(world, work, managerId, kept.value.stored, now);
  const town = townOf(world, managerId);
  if (!vendors || !town) return { ok: false, missing: "This property manager is not in this company's World." };
  const day = dateFormat({ month: "short", day: "numeric", timeZone: world.zone ?? undefined });
  const names = new Map(vendors.map((v) => [v.id, v.name]));
  const log = [...kept.value.newest.values()]
    .filter((l) => l.portal === "vendor" && names.has(l.personId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 30)
    .map((l) => ({ when: day(l.revokedAt ?? l.createdAt), who: l.createdBy, what: l.revokedAt ? `${l.revokeHow === "off" ? "Turned off" : "Took back"} ${whose(l.personName)} access.` : `Gave ${l.personName} a sign-in link.` }));
  return { ok: true, value: { managerId, manager: town.manager.name, portals: CLIENT_PORTALS, landlords: [], vendors, residents: [], lived: 0, found: null, log, waiting: WAITING, what: { vendor: `They see their own open jobs from your ${copyOf(work, world.zone, now).system}, as last copied. Nothing changes there: they update jobs the way they do today.` } } };
}

/** Where one vendor's access stands in a client's World. Anyone else: not given. */
export async function consoleAccessOf(orgId: string, portal: PortalKind, id: string, now = Date.now()): Promise<Loaded<AccessState>> {
  if (portal !== "vendor" || !mayKeepLinks(orgId)) return { ok: true, value: "none" };
  const kept = await storedOf(orgId, now);
  if (!kept.ok) return kept;
  return { ok: true, value: kept.value.stored.get(linkKey(portal, id))?.state ?? "none" };
}

/** Give, take back or turn off a vendor's access in a client's World. The link itself is made by the caller (actions.ts). */
export async function consoleSetAccess(orgId: string, input: { managerId: string; portal: PortalKind; id: string; change: AccessChange }, now = Date.now()): Promise<Saved<{ done: string; name: string }>> {
  if (input.portal !== "vendor") return { ok: false, problem: WAITING[input.portal] ?? "Pick a vendor." };
  if (!CHANGES.includes(input.change)) return { ok: false, problem: "Pick a person and what to do." };
  if (!mayKeepLinks(orgId)) return { ok: false, problem: NO_LINKS };
  const got = await readBoth(orgId);
  if (!got.ok) return { ok: false, problem: got.missing };
  const kept = await storedOf(orgId, now);
  if (!kept.ok) return { ok: false, problem: kept.missing };
  const person = vendorPeople(got.value.world, got.value.work, input.managerId, kept.value.stored, now)?.find((p) => p.id === input.id);
  if (!person) return { ok: false, problem: NOT_HERE };
  const name = person.name;
  const was = person.state;
  const refused: Record<AccessChange, [AccessState[], string]> = {
    invite: [["none", "off"], was === "invited" ? `A sign-in link for ${name} is already waiting. Make a new one if it got lost.` : `${name} already has access.`],
    cancel: [["invited"], `There is no link for ${name} to take back.`],
    off: [["active"], was === "invited" ? `${name} has not signed in yet. Take back the link instead.` : `${name} does not have access to turn off.`],
  };
  const [from, problem] = refused[input.change];
  if (!from.includes(was)) return { ok: false, problem };
  const done: Record<AccessChange, string> = {
    invite: `${name} can now see their own jobs.`,
    cancel: `The link for ${name} is taken back. It will not work.`,
    off: `${whose(name)} access is off. Their portal shows a note that it is turned off.`,
  };
  return { ok: true, value: { done: done[input.change], name } };
}

/** A vendor's own portal in a client's World. */
export async function consoleVendorPortal(orgId: string, vendorId: string, now = Date.now()): Promise<Loaded<VendorPortal>> {
  const got = await readBoth(orgId);
  if (!got.ok) return got;
  const p = vendorPortalFrom(got.value.world, got.value.work, vendorId, now);
  return p ? { ok: true, value: p } : { ok: false, missing: "Your jobs are not in the copy just now. Ask the office for a new link." };
}
