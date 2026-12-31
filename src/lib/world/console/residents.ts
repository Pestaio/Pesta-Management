import "server-only";
import { dateFormat, startOfDayIn } from "../dates";
import { matcher, paged } from "../lists";
import { RESIDENT_SHOWS, type BuildingDetail, type DetailSection, type ListQuery, type RentRoll, type ResidentList, type ResidentRow, type ResidentShow, type RollBuilding, type WorldBuilding } from "../model";
import type { Loaded } from "../source";
import { NOT_READ } from "./mcp";
import { buildingRepairs, copyOf, isDone, isRepair, readBoth } from "./repairs";
import { consoleLinkOf, consoleProperty, consoleWorld, townOf, type ConsoleWorld } from "./world";
import { readPmsWork, type PmsLease, type PmsWork } from "./work";

// Residents and rent in a real client's World, from the voice console's copy of the client's property system: its
// leases, with each resident by name only. The copy keeps no payments or balances, so who paid and who owes stays
// missing, never guessed. Nothing is written back.

const DAY = 86_400_000;
/** A lease that ends within this many days "ends soon". */
const SOON_DAYS = 60;
export const NO_LEASES = "Your property system's copy in the voice console has no leases yet. Ask the Pesta team to copy them.";

type LeaseWorld = Pick<ConsoleWorld, "town" | "managers" | "managerOf" | "pmsBuildings" | "pmsUnits" | "units" | "zone">;

/** The leases that count now: lived in today, or signed and about to start. */
const current = (l: PmsLease) => l.status === "Active" || l.status === "Future";

/** "Ana Ruiz", "Ana Ruiz and Ben Lee", "Ana Ruiz and 2 more". */
function namesOf(l: PmsLease): string {
  const n = l.residents.map((r) => r.name);
  if (!n.length) return "Name not in the copy";
  return n.length === 1 ? n[0]! : n.length === 2 ? `${n[0]} and ${n[1]}` : `${n[0]} and ${n.length - 1} more`;
}

/** Each current lease on these buildings as a resident row, with its open repairs. Pure. */
function residentRows(world: LeaseWorld, work: PmsWork, buildings: WorldBuilding[], now: number): ResidentRow[] {
  const mine = new Map(buildings.map((b) => [b.id, b]));
  const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: world.zone ?? undefined });
  const short = dateFormat({ month: "short", day: "numeric", timeZone: world.zone ?? undefined });
  // Whole days on the calendar where the client is: a lease that ends today has 0 days left until midnight there.
  const dayStart = startOfDayIn(world.zone ?? "UTC");
  const today = dayStart(now);
  const repairs = new Map<string, number>();
  for (const t of work.tasks) if (t.unitId && !isDone(t.status) && isRepair(t)) repairs.set(t.unitId, (repairs.get(t.unitId) ?? 0) + 1);
  const rows: ResidentRow[] = [];
  for (const l of work.leases) {
    if (!current(l)) continue;
    const b = l.propertyId ? mine.get(world.pmsBuildings.get(l.propertyId) ?? "") : undefined;
    if (!b) continue;
    const coming = l.status === "Future" || (l.from !== null && l.from > now);
    rows.push({
      id: `pms-lease-${l.id}`,
      name: namesOf(l),
      buildingId: b.id,
      address: b.address,
      home: l.unitNumber ?? (l.unitId ? (world.pmsUnits.get(l.unitId) ?? null) : null),
      landlord: "",
      rent: l.rent,
      balance: null,
      leaseEnd: l.to === null ? "No end date" : day(l.to),
      daysLeft: l.to === null ? Number.MAX_SAFE_INTEGER : Math.round((dayStart(l.to) - today) / DAY),
      movesIn: coming && l.from !== null ? `Moves in ${short(l.from)}` : coming ? "Moving in" : null,
      openRequests: l.unitId ? (repairs.get(l.unitId) ?? 0) : 0,
    });
  }
  return rows;
}

const byPlace = (a: ResidentRow, b: ResidentRow) => a.address.localeCompare(b.address) || (a.home ?? "").localeCompare(b.home ?? "", "en", { numeric: true });

/** The client's residents for one manager's town ("office": the whole company). Pure. */
export function residentsFrom(world: LeaseWorld, work: PmsWork, managerId: string, q: ListQuery, now: number): ResidentList | null {
  const town = townOf(world, managerId);
  if (!town) return null;
  const rows = residentRows(world, work, town.buildings, now);
  const hit = matcher(q.find);
  const found = rows.filter((r) => hit(`${r.name} ${r.address} ${r.home ?? ""} unit ${r.home ?? ""}`));
  const fits = (r: ResidentRow, k: ResidentShow) =>
    k === "all" ? true : k === "ending" ? !r.movesIn && r.daysLeft >= 0 && r.daysLeft <= SOON_DAYS : k === "repairs" ? r.openRequests > 0 : k === "movingIn" ? !!r.movesIn : false;
  // Who owes is not in the copy: that chip counts nobody, and the page does not show it.
  const counts = Object.fromEntries(RESIDENT_SHOWS.map((k) => [k, found.filter((r) => fits(r, k)).length])) as Record<ResidentShow, number>;
  const show: ResidentShow = (RESIDENT_SHOWS as string[]).includes(q.show) && q.show !== "owing" ? (q.show as ResidentShow) : "all";
  const list = found.filter((r) => fits(r, show)).sort(show === "ending" ? (a, b) => a.daysLeft - b.daysLeft : byPlace);
  return { ...paged(list, q.page), counts, copy: copyOf(work, world.zone, now) };
}

/** The client's rent roll for one manager's town: what the current leases are set to pay, building by building. Pure. */
export function rentRollFrom(world: LeaseWorld, work: PmsWork, managerId: string, q: ListQuery, now: number): RentRoll | null {
  const town = townOf(world, managerId);
  if (!town) return null;
  const rows = residentRows(world, work, town.buildings, now).filter((r) => !r.movesIn);
  const per = new Map<string, RollBuilding>();
  let homes = 0;
  let unsure = 0;
  let rentedKnown = 0;
  for (const b of town.buildings) {
    const units = world.units.get(b.id);
    if (units?.length) homes += units.length;
    else unsure++;
    per.set(b.id, { id: b.id, address: b.address, rent: 0, rented: 0, homes: units?.length ? units.length : null });
  }
  let monthly = 0;
  let withRent = 0;
  // Homes, not leases: roommates on two leases rent one home. A lease with no home number is told apart by its unit.
  const rentedHomes = new Set<string>();
  const unitOf = new Map(work.leases.map((l) => [`pms-lease-${l.id}`, l.unitId]));
  for (const r of rows) {
    const b = per.get(r.buildingId)!;
    const home = `${r.buildingId} ${r.home ?? unitOf.get(r.id) ?? r.id}`;
    if (!rentedHomes.has(home)) {
      b.rented++;
      // Rented of homes only makes sense in the buildings that give their homes.
      if (b.homes !== null) rentedKnown++;
    }
    rentedHomes.add(home);
    if (r.rent !== null) {
      b.rent += r.rent;
      monthly += r.rent;
      withRent++;
    }
  }
  const hit = matcher(q.find);
  const list = [...per.values()].filter((b) => b.rented > 0 && hit(b.address)).sort((a, b) => b.rent - a.rent || a.address.localeCompare(b.address));
  const ending = rows.filter((r) => r.daysLeft >= 0 && r.daysLeft <= SOON_DAYS).sort((a, b) => a.daysLeft - b.daysLeft);
  return {
    kind: "roll",
    ...paged(list, q.page),
    copy: copyOf(work, world.zone, now),
    monthly: Math.round(monthly * 100) / 100,
    withRent,
    leases: rows.length,
    homes: homes > 0 ? homes : null,
    rented: rentedKnown,
    unsure,
    ending,
  };
}

/** One building's residents and leases for its card. null when the copy has no current lease there. Pure. */
export function buildingResidents(world: LeaseWorld, work: PmsWork, buildingId: string, now: number): DetailSection | null {
  const b = world.town.buildings.find((x) => x.id === buildingId);
  if (!b) return null;
  const rows = residentRows(world, work, [b], now).sort(byPlace);
  if (!rows.length) return null;
  const money = (n: number | null) => (n === null ? null : `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`);
  const copy = copyOf(work, world.zone, now);
  return {
    key: "leases",
    title: "Residents and leases",
    columns: [{ label: "Home" }, { label: "Residents" }, { label: "Lease ends" }, { label: "Rent", numeric: true }],
    rows: rows.map((r) => ({ id: r.id, cells: [r.home, r.movesIn ? `${r.name} (${r.movesIn.toLowerCase()})` : r.name, r.leaseEnd, money(r.rent)] })),
    empty: "No current leases in this building",
    summary: `${rows.length.toLocaleString("en-US")} current ${rows.length === 1 ? "lease" : "leases"}, from the client's ${copy.system}${copy.copied ? ` as copied on ${copy.copied}` : ""}. Who paid and who owes is not in the copy yet.`,
  };
}

async function readLeases(orgId: string) {
  const got = await readBoth(orgId);
  if (!got.ok) return got;
  if (!got.value.work.leases.length) return { ok: false as const, missing: NO_LEASES };
  return got;
}

export async function consoleResidentList(orgId: string, managerId: string, q: ListQuery, now = Date.now()): Promise<Loaded<ResidentList>> {
  const got = await readLeases(orgId);
  if (!got.ok) return got;
  const v = residentsFrom(got.value.world, got.value.work, managerId, q, now);
  return v ? { ok: true, value: v } : { ok: false, missing: "This property manager is not in this company's World." };
}

export async function consoleRentRoll(orgId: string, managerId: string, q: ListQuery, now = Date.now()): Promise<Loaded<RentRoll>> {
  const got = await readLeases(orgId);
  if (!got.ok) return got;
  const v = rentRollFrom(got.value.world, got.value.work, managerId, q, now);
  return v ? { ok: true, value: v } : { ok: false, missing: "This property manager is not in this company's World." };
}

/** A client building's card, with its residents, leases and repairs from the property system copy when the console keeps one. */
export async function consoleBuilding(orgId: string, propertyId: string, now = Date.now()): Promise<Loaded<BuildingDetail>> {
  const card = await consoleProperty(orgId, propertyId, now);
  if (!card.ok) return card;
  const link = await consoleLinkOf(orgId);
  const [world, work] = await Promise.all([consoleWorld(orgId), link ? readPmsWork(link) : null]);
  if (!world.ok || !work || work === NOT_READ) return card;
  const more = [buildingResidents(world.value, work, propertyId, now), buildingRepairs(world.value, work, propertyId, now)].filter((x): x is DetailSection => x !== null);
  return more.length ? { ok: true, value: { ...card.value, sections: [...card.value.sections, ...more] } } : card;
}
