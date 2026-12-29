import "server-only";
import { dateFormat } from "../dates";
import { matcher, paged } from "../lists";
import { REPAIR_SHOWS, type BuildingDetail, type DetailSection, type ListCopy, type ListQuery, type RepairList, type RepairRow, type RepairShow, type VendorList, type VendorRow, type WorldBuilding } from "../model";
import type { Loaded } from "../source";
import { NOT_READ } from "./mcp";
import { consoleLinkOf, consoleProperty, consoleWorld, townOf, type ConsoleWorld } from "./world";
import { readPmsWork, type PmsTask, type PmsWork } from "./work";

// A real client's Repairs and Vendors, from the voice console's copy of their own property system (work.ts). The rows
// are the client's own requests and work orders, exactly as their system keeps them: World adds no job and changes none.

const DAY = 86_400_000;
/** An open request nobody has touched in this many days shows under "No news in days". */
const NO_NEWS_DAYS = 7;
/** At most this many trades get their own chip; the rest are found by searching. */
const TRADE_CHIPS = 8;

export const NO_COPY = "Repairs and vendors come from your property system's copy in the voice console. Your company has no copy there yet. Ask the Pesta team to connect it.";
const NOT_NOW = "Your property system's copy in the voice console could not be read just now. Try again in a minute.";

/** A request is a repair when it has a work order, or its category says it is maintenance. */
const REPAIR_WORDS = /maint|repair|pest|plumb|electr|applian|inspect|hvac|heat|leak|mold|roof|lock/i;
export const isRepair = (t: Pick<PmsTask, "job" | "category">) => t.job || (!!t.category && REPAIR_WORDS.test(t.category));

export const STATUS_WORD: Record<string, string> = { New: "New", InProgress: "In progress", Deferred: "Put off", Completed: "Done", Closed: "Closed" };
export const isDone = (status: string) => status === "Completed" || status === "Closed";

/** "Contractors - Plumbing" reads "Plumbing"; no category, "No trade set". */
export function tradeWord(category: string | null): string {
  const c = category?.trim();
  if (!c || /^uncategori[sz]ed$/i.test(c)) return "No trade set";
  const parts = c.split(/\s+-\s+|\s*-\s+/).map((x) => x.trim()).filter(Boolean);
  return parts[parts.length - 1] ?? c;
}

export async function readBoth(orgId: string): Promise<Loaded<{ world: ConsoleWorld; work: PmsWork }>> {
  const link = await consoleLinkOf(orgId);
  if (!link) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const [world, work] = await Promise.all([consoleWorld(orgId), readPmsWork(link)]);
  if (!world.ok) return world;
  if (work === null) return { ok: false, missing: NO_COPY };
  if (work === NOT_READ) return { ok: false, missing: NOT_NOW };
  return { ok: true, value: { world: world.value, work } };
}

export function copyOf(work: PmsWork, zone: string | null, now: number): ListCopy {
  const day = dateFormat({ month: "short", day: "numeric", timeZone: zone ?? undefined });
  return { system: "Buildium", copied: work.copied ? day(work.copied) : null, days: work.copied ? Math.max(0, Math.floor((now - work.copied) / DAY)) : null };
}

type RepairWorld = Pick<ConsoleWorld, "town" | "managers" | "managerOf" | "pmsBuildings" | "pmsUnits" | "zone">;

/** Every repair, open or done, on the given buildings. Pure. */
function repairRows(world: RepairWorld, work: PmsWork, buildings: WorldBuilding[], now: number): RepairRow[] {
  const mine = new Map(buildings.map((b) => [b.id, b]));
  const vendorName = new Map(work.vendors.map((v) => [v.id, v.name]));
  const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: world.zone ?? undefined });
  const rows: RepairRow[] = [];
  for (const t of work.tasks) {
    if (!isRepair(t)) continue;
    const buildingId = t.propertyId ? world.pmsBuildings.get(t.propertyId) : undefined;
    const b = buildingId ? mine.get(buildingId) : undefined;
    if (!b) continue;
    const done = isDone(t.status);
    const vendor = t.vendorId ? (vendorName.get(t.vendorId) ?? null) : null;
    const who = vendor ?? t.staff;
    const group: RepairRow["group"] = done ? "done" : t.status === "New" && !who ? "nobody" : "on";
    const since = done ? t.changed : t.opened;
    const days = since ? Math.max(0, Math.floor((now - since) / DAY)) : 0;
    // Quiet days are counted up to the copy, not to today: what happened since the copy is not known yet.
    const quiet = !done && t.changed ? Math.floor(((work.copied ?? now) - t.changed) / DAY) : 0;
    rows.push({
      key: `pms-${t.id}`,
      buildingId: b.id,
      address: b.address,
      home: t.unitId ? (world.pmsUnits.get(t.unitId) ?? null) : null,
      landlord: "",
      problem: t.title,
      group,
      status: STATUS_WORD[t.status] ?? t.status,
      who: who ?? "Nobody yet",
      opened: done ? (t.changed ? `${STATUS_WORD[t.status] ?? "Done"} ${day(t.changed)}` : (STATUS_WORD[t.status] ?? "Done")) : t.opened ? day(t.opened) : "Date not known",
      days,
      ...(quiet >= NO_NEWS_DAYS ? { noNews: { vendor: who ?? "Nobody", days: quiet, asked: null, canAsk: false } } : {}),
    });
  }
  return rows;
}

/** The client's repairs for one manager's town ("office": the whole company). Pure. */
export function repairsFrom(world: RepairWorld, work: PmsWork, managerId: string, q: ListQuery, now: number): RepairList | null {
  const town = townOf(world, managerId);
  if (!town) return null;
  const rows = repairRows(world, work, town.buildings, now);
  const show: RepairShow = (REPAIR_SHOWS as string[]).includes(q.show) ? (q.show as RepairShow) : "all";
  const hit = matcher(q.find);
  const found = rows.filter((r) => hit(`${r.problem} ${r.address} ${r.home ?? ""} unit ${r.home ?? ""} ${r.who}`));
  const fits = (r: RepairRow, k: RepairShow) => (k === "all" ? r.group !== "done" : k === "nonews" ? !!r.noNews : r.group === k);
  const counts = Object.fromEntries(REPAIR_SHOWS.map((k) => [k, found.filter((r) => fits(r, k)).length])) as Record<RepairShow, number>;
  const list = found
    .filter((r) => fits(r, show))
    // Newest first, as in the client's own system; the long-forgotten ones have their own view, longest quiet first.
    .sort((a, b) => (show === "nonews" ? b.noNews!.days - a.noNews!.days : 0) || a.days - b.days);
  return { ...paged(list, q.page), counts, copy: copyOf(work, world.zone, now) };
}

/** The client's vendors: every active vendor for the whole company, and for one manager those who worked their buildings. Pure. */
export function vendorsFrom(world: Pick<ConsoleWorld, "town" | "managers" | "managerOf" | "pmsBuildings" | "zone">, work: PmsWork, managerId: string, q: ListQuery, now: number): VendorList | null {
  const town = townOf(world, managerId);
  if (!town) return null;
  const mine = new Set(town.buildings.map((b) => b.id));
  const whole = managerId === world.managers[0]?.id;
  const jobs = new Map<string, { all: number; open: number; buildings: Set<string> }>();
  for (const t of work.tasks) {
    if (!t.vendorId) continue;
    const b = t.propertyId ? world.pmsBuildings.get(t.propertyId) : undefined;
    if (!whole && (!b || !mine.has(b))) continue;
    const j = jobs.get(t.vendorId) ?? { all: 0, open: 0, buildings: new Set<string>() };
    j.all++;
    if (!isDone(t.status)) j.open++;
    if (b) j.buildings.add(b);
    jobs.set(t.vendorId, j);
  }
  const rows: VendorRow[] = [];
  for (const v of work.vendors) {
    const j = jobs.get(v.id);
    if (!v.active || (!whole && !j)) continue;
    rows.push({ id: `pms-${v.id}`, name: v.name, trade: tradeWord(v.trade), city: v.city ?? "", buildings: j?.buildings.size ?? 0, openJobs: j?.open ?? 0, unpaid: 0, unpaidAmount: 0, late: 0, jobsInAll: j?.all ?? 0 });
  }
  const hit = matcher(q.find);
  const found = rows.filter((v) => hit(`${v.name} ${v.trade} ${v.city}`));
  const counts: Record<string, number> = { all: found.length };
  for (const v of found) counts[v.trade] = (counts[v.trade] ?? 0) + 1;
  const byCount = Object.keys(counts).filter((k) => k !== "all").sort((a, b) => counts[b]! - counts[a]! || a.localeCompare(b));
  const chips = byCount.slice(0, TRADE_CHIPS);
  if (byCount.includes(q.show) && !chips.includes(q.show)) chips.push(q.show);
  const trades = ["all", ...chips];
  const show = byCount.includes(q.show) ? q.show : "all";
  const list = found
    .filter((v) => show === "all" || v.trade === show)
    .sort((a, b) => b.openJobs - a.openJobs || (b.jobsInAll ?? 0) - (a.jobsInAll ?? 0) || a.name.localeCompare(b.name));
  return { ...paged(list, q.page), bills: null, trades, counts, copy: copyOf(work, world.zone, now) };
}

export async function consoleRepairList(orgId: string, managerId: string, q: ListQuery, now = Date.now()): Promise<Loaded<RepairList>> {
  const got = await readBoth(orgId);
  if (!got.ok) return got;
  const v = repairsFrom(got.value.world, got.value.work, managerId, q, now);
  return v ? { ok: true, value: v } : { ok: false, missing: "This property manager is not in this company's World." };
}

export async function consoleVendorList(orgId: string, managerId: string, q: ListQuery, now = Date.now()): Promise<Loaded<VendorList>> {
  const got = await readBoth(orgId);
  if (!got.ok) return got;
  const v = vendorsFrom(got.value.world, got.value.work, managerId, q, now);
  return v ? { ok: true, value: v } : { ok: false, missing: "This property manager is not in this company's World." };
}

/** Done repairs a building's card lists under the open ones, newest first. */
const CARD_DONE = 10;

/** One building's repairs for its card: every open one, then the latest done. null when it has none. Pure. */
export function buildingRepairs(world: RepairWorld, work: PmsWork, buildingId: string, now: number): DetailSection | null {
  const b = world.town.buildings.find((x) => x.id === buildingId);
  if (!b) return null;
  const rows = repairRows(world, work, [b], now).sort((x, y) => x.days - y.days);
  const open = rows.filter((r) => r.group !== "done");
  const done = rows.filter((r) => r.group === "done");
  if (!rows.length) return null;
  const copy = copyOf(work, world.zone, now);
  return {
    key: "workOrders",
    title: "Repairs",
    columns: [{ label: "Repair" }, { label: "Home" }, { label: "Status" }, { label: "Who" }, { label: "When" }],
    rows: [...open, ...done.slice(0, CARD_DONE)].map((r) => ({ id: r.key, cells: [r.problem, r.home, r.status, r.who, r.opened] })),
    empty: "No repairs in this building",
    summary: `${open.length.toLocaleString("en-US")} open and ${done.length.toLocaleString("en-US")} done, from the client's ${copy.system}${copy.copied ? ` as copied on ${copy.copied}` : ""}.`,
  };
}

/** A client building's card, with its repairs from the property system copy when the console keeps one. */
export async function consoleBuilding(orgId: string, propertyId: string, now = Date.now()): Promise<Loaded<BuildingDetail>> {
  const card = await consoleProperty(orgId, propertyId, now);
  if (!card.ok) return card;
  const link = await consoleLinkOf(orgId);
  const [world, work] = await Promise.all([consoleWorld(orgId), link ? readPmsWork(link) : null]);
  if (!world.ok || !work || work === NOT_READ) return card;
  const section = buildingRepairs(world.value, work, propertyId, now);
  return section ? { ok: true, value: { ...card.value, sections: [...card.value.sections, section] } } : card;
}
