// DEMO DATA. The office's lists for one manager's town: Residents, Repairs, Rent and Vendors. Every row comes from the
// same made-up buildings the board, the cards and the portals show, read once per building, so the numbers always agree.
import { dateFormat } from "../dates";
import type { ListQuery, Paged, RentView, RepairList, RepairRow, RepairShow, ResidentList, ResidentRow, ResidentShow, VendorList, VendorRow } from "../model";
import { REPAIR_SHOWS, RESIDENT_SHOWS } from "../model";
import { demoOfficeSide, type DemoHome } from "./detail";
import { demoProperty, demoTown } from "./portfolio";
import { areaVendor, TRADE_WORD, VENDOR_TRADES, vendorId } from "./team";
import type { ReportData, ReportHome } from "../reports";

const DAY = 86_400_000;
/** Rows on one page: short enough for a phone. */
export const PAGE_SIZE = 25;
/** A lease ending within this many days shows under "Lease ending". */
const ENDING_DAYS = 60;

const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const shortDay = dateFormat({ month: "short", day: "numeric", timeZone: "UTC" });

function paged<T>(all: T[], page: number): Paged<T> {
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { rows: all.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), matching: all.length, page: p, pages };
}

/** Every word of the search must be somewhere in the row's text. */
function matcher(find: string | null): (text: string) => boolean {
  const words = (find ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return (text) => {
    const t = text.toLowerCase();
    return words.every((w) => t.includes(w));
  };
}

interface Side {
  buildingId: string;
  address: string;
  city: string | null;
  landlord: string;
  districtId: string;
  single: boolean;
  data: ReturnType<typeof demoOfficeSide>;
}

/** Each building of the town, read once. */
function sides(managerId: string, now: number): Side[] | null {
  const t = demoTown(managerId);
  if (!t) return null;
  const zone = t.town.timeZone ?? null;
  const out: Side[] = [];
  for (const b of t.town.buildings) {
    const p = demoProperty(b.id);
    if (!p) continue;
    out.push({ buildingId: b.id, address: b.address, city: b.place.city, landlord: p.landlord, districtId: b.districtId, single: p.units.length === 1, data: demoOfficeSide(p, zone, now) });
  }
  return out;
}

function residentRow(s: Side, h: DemoHome, now: number): ResidentRow | null {
  if (!h.resident) return null;
  return {
    id: h.id,
    name: h.resident,
    buildingId: s.buildingId,
    address: s.address,
    home: s.single ? null : h.label,
    landlord: s.landlord,
    rent: h.rent,
    balance: h.start > now ? null : h.balance,
    leaseEnd: day(h.end),
    daysLeft: Math.max(0, Math.ceil((h.end - now) / DAY)),
    movesIn: h.start > now ? `Moves in ${shortDay(h.start)}` : null,
    openRequests: h.requests.filter((q) => q.status !== "done" && (q.kind === "maintenance" || q.kind === "emergency")).length,
  };
}

const residentIs: Record<ResidentShow, (r: ResidentRow) => boolean> = {
  all: () => true,
  owing: (r) => (r.balance ?? 0) > 0,
  ending: (r) => !r.movesIn && r.daysLeft <= ENDING_DAYS,
  repairs: (r) => r.openRequests > 0,
  movingIn: (r) => !!r.movesIn,
};

const residentText = (r: ResidentRow) => `${r.name} ${r.address} ${r.home ?? ""} unit ${r.home ?? ""} ${r.landlord}`;

/** Everyone who lives in the town, or is about to. */
export function demoResidentList(managerId: string, q: ListQuery, now = Date.now()): ResidentList | null {
  const all = sides(managerId, now);
  if (!all) return null;
  const show: ResidentShow = (RESIDENT_SHOWS as string[]).includes(q.show) ? (q.show as ResidentShow) : "all";
  const hit = matcher(q.find);
  const found: ResidentRow[] = [];
  for (const s of all) for (const h of s.data.homes) {
    const r = residentRow(s, h, now);
    if (r && hit(residentText(r))) found.push(r);
  }
  const counts = Object.fromEntries(RESIDENT_SHOWS.map((k) => [k, found.filter(residentIs[k]).length])) as Record<ResidentShow, number>;
  const rows = found.filter(residentIs[show]);
  if (show === "owing") rows.sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0));
  if (show === "ending") rows.sort((a, b) => a.daysLeft - b.daysLeft);
  return { ...paged(rows, q.page), counts };
}

const GROUP_OF: Record<string, Exclude<RepairShow, "all" | "emergency" | "nonews">> = {
  New: "nobody",
  "Waiting on owner approval": "landlord",
  Assigned: "on",
  Scheduled: "on",
  "In progress": "on",
  "Waiting on parts": "parts",
  Completed: "done",
};
const STATUS_WORD: Record<string, string> = { New: "Nobody on it yet", "Waiting on owner approval": "Waiting for the landlord", Completed: "Done" };

/** Every work order and emergency in the town. Emergencies first, then the oldest open ones. */
export function demoRepairList(managerId: string, q: ListQuery, now = Date.now()): RepairList | null {
  const all = sides(managerId, now);
  if (!all) return null;
  const show: RepairShow = (REPAIR_SHOWS as string[]).includes(q.show) ? (q.show as RepairShow) : "all";
  const hit = matcher(q.find);
  const found = repairRows(all);
  const mine = found.filter((r) => hit(`${r.problem} ${r.address} ${r.home ?? ""} unit ${r.home ?? ""} ${r.landlord} ${r.who}`));
  const fits = (r: RepairRow, k: RepairShow) => (k === "all" ? r.group !== "done" : k === "nonews" ? !!r.noNews : r.group === k);
  const counts = Object.fromEntries(REPAIR_SHOWS.map((k) => [k, mine.filter((r) => fits(r, k)).length])) as Record<RepairShow, number>;
  const order = (r: RepairRow) => (r.group === "emergency" ? 0 : r.group === "done" ? 2 : 1);
  const rows = mine.filter((r) => fits(r, show)).sort((a, b) => order(a) - order(b) || (show === "nonews" ? b.noNews!.days - a.noNews!.days : 0) || (a.group === "done" ? a.days - b.days : b.days - a.days));
  return { ...paged(rows, q.page), counts };
}

/** Every work order and emergency of the town's buildings, done ones too. */
function repairRows(all: Side[]): RepairRow[] {
  const found: RepairRow[] = [];
  for (const s of all) {
    for (const n of s.data.needs) {
      if (n.kind !== "emergency") continue;
      found.push({ key: n.id, buildingId: s.buildingId, address: s.address, home: null, landlord: s.landlord, problem: n.what, group: "emergency", status: "Emergency", who: "Mike, agent", opened: n.since, days: 0 });
    }
    for (const j of s.data.summary.jobs) {
      const group = GROUP_OF[j.status];
      if (!group) continue;
      found.push({ key: j.key, buildingId: s.buildingId, address: s.address, home: j.home, landlord: s.landlord, problem: j.problem, group, status: STATUS_WORD[j.status] ?? j.status, who: j.who, opened: j.opened, days: j.days, ...(j.noNews ? { noNews: j.noNews } : {}) });
    }
  }
  return found;
}

/** Every home and every repair of the town, for the office's reports (reports.ts). */
export function demoReportData(managerId: string, now = Date.now()): ReportData | null {
  const all = sides(managerId, now);
  if (!all) return null;
  const homes: ReportHome[] = [];
  let month = "";
  for (const s of all) {
    month ||= s.data.summary.month;
    for (const h of s.data.homes) {
      const lives = !!h.resident;
      homes.push({
        landlord: s.landlord,
        building: s.address,
        home: s.single ? null : h.label,
        state: h.state,
        beds: h.beds,
        resident: h.resident,
        rent: h.rent,
        leaseStart: lives ? day(h.start) : null,
        leaseEnd: lives ? day(h.end) : null,
        owes: lives && h.start <= now ? h.balance : null,
        lastPaid: lives && h.lastPaid !== null ? day(h.lastPaid) : null,
      });
    }
  }
  return { month, homes, repairs: repairRows(all) };
}

/** Everyone in the town who still owes this month, biggest first, with their landlord's ID. */
export function demoOwing(managerId: string, now = Date.now()): (ResidentRow & { landlordId: string })[] | null {
  const all = sides(managerId, now);
  if (!all) return null;
  const out: (ResidentRow & { landlordId: string })[] = [];
  for (const s of all) for (const h of s.data.homes) {
    const r = residentRow(s, h, now);
    if (r && (r.balance ?? 0) > 0) out.push({ ...r, landlordId: s.districtId });
  }
  return out.sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0));
}

/** The month's rent. show is a landlord's ID to see only their residents who owe, or "all". */
export function demoRent(managerId: string, q: ListQuery, now = Date.now(), keep: (residentId: string) => boolean = () => true): Omit<RentView, "reminded" | "remindCounts" | "agent"> | null {
  const all = sides(managerId, now);
  const t = demoTown(managerId);
  if (!all || !t) return null;
  const hit = matcher(q.find);
  const byLandlord = new Map<string, { id: string; name: string; due: number; paid: number; homesOwing: number }>();
  let due = 0;
  let paid = 0;
  let homesOwing = 0;
  let month = "";
  const owing: ResidentRow[] = [];
  for (const s of all) {
    const sum = s.data.summary;
    month ||= sum.month;
    due += sum.rentDue;
    paid += sum.rentPaid;
    homesOwing += sum.homesOwing;
    const l = byLandlord.get(s.districtId) ?? { id: s.districtId, name: s.landlord, due: 0, paid: 0, homesOwing: 0 };
    l.due += sum.rentDue;
    l.paid += sum.rentPaid;
    l.homesOwing += sum.homesOwing;
    byLandlord.set(s.districtId, l);
  }
  const focus = byLandlord.get(q.show) ?? null;
  for (const r of demoOwing(managerId, now) ?? []) if ((!focus || r.landlordId === focus.id) && keep(r.id) && hit(residentText(r))) {
    const { landlordId, ...row } = r;
    void landlordId;
    owing.push(row);
  }
  const landlords = [...byLandlord.values()].sort((a, b) => b.due - b.paid - (a.due - a.paid));
  return { ...paged(owing, q.page), month, due, paid, homesOwing, landlords, focus };
}

/** The area vendors who cover the town, with their open jobs and unpaid bills. */
export function demoVendorList(managerId: string, q: ListQuery, now = Date.now()): VendorList | null {
  const all = sides(managerId, now);
  if (!all) return null;
  const hit = matcher(q.find);
  const cities = [...new Set(all.map((s) => s.city).filter((c): c is string => !!c))].sort();
  const rows = new Map<string, VendorRow>();
  for (const city of cities) for (const trade of VENDOR_TRADES) {
    const name = areaVendor(city, trade);
    if (name) rows.set(`${city}|${name}`, { id: vendorId(city, trade), name, trade: TRADE_WORD[trade], city, buildings: 0, openJobs: 0, unpaid: 0, unpaidAmount: 0, late: 0 });
  }
  const bills = { unpaid: 0, amount: 0, late: 0, toOk: 0 };
  for (const s of all) {
    for (const j of s.data.vendorJobs) {
      const v = rows.get(`${s.city}|${j.vendor}`);
      if (!v) continue;
      v.openJobs++;
    }
    for (const b of s.data.bills) {
      if (b.status === "Paid") continue;
      bills.unpaid++;
      bills.amount += b.amount;
      if (b.due < now) bills.late++;
      if (b.status === "Received") bills.toOk++;
      const v = rows.get(`${s.city}|${b.vendor}`);
      if (!v) continue;
      v.unpaid++;
      v.unpaidAmount += b.amount;
      if (b.due < now) v.late++;
    }
    // Every vendor of the building's city covers it, whether or not it has work there now.
    for (const v of rows.values()) if (v.city === s.city) v.buildings++;
  }
  const found = [...rows.values()].filter((v) => hit(`${v.name} ${v.trade} ${v.city}`));
  const trades = ["all", ...[...new Set(found.map((v) => v.trade))].sort()];
  const counts: Record<string, number> = { all: found.length };
  for (const v of found) counts[v.trade] = (counts[v.trade] ?? 0) + 1;
  const show = trades.includes(q.show) ? q.show : "all";
  const list = found.filter((v) => show === "all" || v.trade === show).sort((a, b) => b.late - a.late || b.unpaidAmount - a.unpaidAmount || b.openJobs - a.openJobs || a.name.localeCompare(b.name));
  return { ...paged(list, q.page), bills, trades, counts };
}
