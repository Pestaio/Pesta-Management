import "server-only";
import { callConsoleTool, NOT_READ, type ConsoleLink } from "./mcp";
import { exportAll, idOf } from "./pms";

// A client's repairs, vendors and leases, from the voice console's read-only copy of their property system (export_pms
// kinds task, work_order, vendor, user and lease). Only what the copy says: a field it leaves out stays missing. Nothing
// is written back. Staff and residents appear by name only: never a phone number, an email or a birth date.

type Rec = Record<string, unknown>;
const obj = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const text = (v: unknown, max = 120) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);
const time = (v: unknown) => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : null;
};

/** One request in the property system (Buildium calls them tasks), with its work order when it has one. */
export interface PmsTask {
  id: string;
  title: string;
  /** The property and unit, by their ids in the property system. */
  propertyId: string | null;
  unitId: string | null;
  /** The system's own status word: New, InProgress, Completed, Deferred, Closed. */
  status: string;
  category: string | null;
  /** Opened, and last changed (the request or its work order, whichever is later). */
  opened: number | null;
  changed: number | null;
  /** The staff member it is given to, by name. */
  staff: string | null;
  /** The vendor on its work order, by id in the property system. */
  vendorId: string | null;
  /** True when the request has a work order. */
  job: boolean;
}

export interface PmsVendor {
  id: string;
  name: string;
  trade: string | null;
  city: string | null;
  active: boolean;
}

export interface PmsWork {
  /** When the console last finished copying the property system. null: not known. */
  copied: number | null;
  tasks: PmsTask[];
  vendors: PmsVendor[];
  /** Leases, current, coming and past. Empty when the copy keeps none. */
  leases: PmsLease[];
}

/**
 * One lease in the property system, with its residents by name only: never a birth date, phone, email or address, which
 * the copy also holds and World leaves where it is.
 */
export interface PmsLease {
  id: string;
  propertyId: string | null;
  unitId: string | null;
  unitNumber: string | null;
  /** The system's own word: Active, Future or Past. */
  status: string;
  from: number | null;
  /** null: no end date (month to month). */
  to: number | null;
  /** Monthly rent, when the copy gives it. */
  rent: number | null;
  residents: { id: string; name: string }[];
}

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
/** A lease date: "2026-03-01" is that day at noon UTC, so it reads as the same day in every US time zone. */
const leaseDay = (v: unknown) => (typeof v === "string" && DAY_ONLY.test(v) ? Date.parse(`${v}T12:00:00Z`) : time(v));

/** A home's number as people say it: the copy writes "# 1" or "Unit 4B", the screen says Unit 1 and Unit 4B. */
export function homeNumber(v: unknown): string | null {
  const t = text(v, 40)?.replace(/^(unit|apt\.?|apartment|suite|ste\.?)\s*/i, "").replace(/^#\s*/, "").trim();
  return t || null;
}

/** The copy's leases as World keeps them. Pure. */
export function leasesFromPms(records: unknown[]): PmsLease[] {
  const out: PmsLease[] = [];
  for (const r of records) {
    const d = obj(obj(r)?.data);
    const id = idOf(d?.Id);
    if (!d || !id) continue;
    const current = Array.isArray(d.CurrentTenants) ? d.CurrentTenants : [];
    const residents: PmsLease["residents"] = [];
    for (const t of current) {
      const o = obj(t);
      const tid = idOf(o?.Id);
      const name = personName(o);
      if (tid && name && !residents.some((x) => x.id === tid)) residents.push({ id: tid, name });
    }
    const rent = Number(obj(d.AccountDetails)?.Rent);
    out.push({
      id,
      propertyId: idOf(d.PropertyId),
      unitId: idOf(d.UnitId),
      unitNumber: homeNumber(d.UnitNumber),
      status: text(d.LeaseStatus, 20) ?? "",
      from: leaseDay(d.LeaseFromDate),
      to: leaseDay(d.LeaseToDate),
      rent: Number.isFinite(rent) && rent > 0 ? rent : null,
      residents,
    });
  }
  return out;
}

const personName = (d: Rec | null) => {
  if (!d) return null;
  const person = [text(d.FirstName, 40), text(d.LastName, 40)].filter(Boolean).join(" ");
  return d.IsCompany === true ? (text(d.CompanyName, 80) ?? (person || null)) : person || text(d.CompanyName, 80);
};

/** The copy's requests, work orders, vendors and staff as World keeps them. Pure. */
export function workFromPms(tasks: unknown[], orders: unknown[], vendors: unknown[], users: unknown[], copied: number | null): PmsWork {
  const staff = new Map<string, string>();
  for (const r of users) {
    const d = obj(obj(r)?.data);
    const id = idOf(d?.Id);
    const name = personName(d);
    if (id && name) staff.set(id, name);
  }
  // A request's work order: the vendor on it and when it last changed. The newest order wins when there are several.
  const orderOf = new Map<string, { vendorId: string | null; changed: number | null }>();
  for (const r of orders) {
    const rec = obj(r);
    const d = obj(rec?.data);
    const taskId = idOf(obj(d?.Task)?.Id) ?? idOf(rec?.parentId);
    if (!d || !taskId) continue;
    const changed = time(rec?.extUpdatedAt);
    const before = orderOf.get(taskId);
    if (before && (before.changed ?? 0) >= (changed ?? 0)) continue;
    orderOf.set(taskId, { vendorId: idOf(d.VendorId), changed });
  }
  const out: PmsTask[] = [];
  for (const r of tasks) {
    const rec = obj(r);
    const d = obj(rec?.data);
    const id = idOf(d?.Id);
    if (!d || !id) continue;
    const order = orderOf.get(id);
    const own = time(d.LastUpdatedDateTime) ?? time(rec?.extUpdatedAt);
    const changed = Math.max(own ?? 0, order?.changed ?? 0) || null;
    const who = idOf(d.AssignedToUserId);
    out.push({
      id,
      title: text(d.Title, 120) ?? "A request with no title",
      propertyId: idOf(obj(d.Property)?.Id),
      unitId: idOf(d.UnitId),
      status: text(d.TaskStatus, 20) ?? "New",
      category: text(obj(d.Category)?.Name, 60),
      opened: time(d.CreatedDateTime) ?? time(rec?.extCreatedAt),
      changed,
      staff: who ? (staff.get(who) ?? null) : null,
      vendorId: order?.vendorId ?? null,
      job: !!order,
    });
  }
  const list: PmsVendor[] = [];
  for (const r of vendors) {
    const d = obj(obj(r)?.data);
    const id = idOf(d?.Id);
    const name = personName(d);
    if (!d || !id || !name) continue;
    list.push({ id, name, trade: text(obj(d.Category)?.Name, 60), city: text(obj(d.Address)?.City, 60), active: d.IsActive !== false });
  }
  return { copied, tasks: out, vendors: list, leases: [] };
}

// The copy changes only when Pesta copies the property system again, so its work is read again only when the copy is
// newer, checked at most every ten minutes. A read that failed is never kept: the last good one stays.
const CHECK_MS = 10 * 60_000;
const shared = globalThis as typeof globalThis & {
  __pestaWorldPmsWork?: Map<string, { checked: number; copied: number | null; value: PmsWork | null }>;
  __pestaWorldPmsWorkReading?: Map<string, Promise<PmsWork | null | typeof NOT_READ>>;
};
const kept = (shared.__pestaWorldPmsWork ??= new Map());
const reading = (shared.__pestaWorldPmsWorkReading ??= new Map());

/**
 * A client's requests and vendors from the console's copy of their property system. null when the console keeps no
 * copy for this client, NOT_READ when it could not be read just now (and nothing was read before).
 */
export async function readPmsWork(link: ConsoleLink, now = Date.now()): Promise<PmsWork | null | typeof NOT_READ> {
  const key = `${link.url} ${link.org ?? ""}`;
  const hit = kept.get(key);
  if (hit && now - hit.checked < CHECK_MS) return hit.value;
  const going = reading.get(key);
  if (going) return going;
  const read = (async () => {
    const status = await callConsoleTool<Rec>(link, "mirror_pms_status");
    if (!status.ok) return hit ? hit.value : NOT_READ;
    const stored = obj(status.value.stored);
    if (!stored || !(Number(stored.task) > 0 || Number(stored.vendor) > 0)) {
      kept.set(key, { checked: now, copied: null, value: null });
      return null;
    }
    const copied = time(status.value.updated_at) ?? time(obj(status.value.state)?.finishedAt);
    if (hit?.value && hit.copied === copied) {
      kept.set(key, { ...hit, checked: now });
      return hit.value;
    }
    // Two kinds at a time, so the client's other reads from the console still get their turn.
    const [tasks, orders] = await Promise.all([exportAll(link, "task"), exportAll(link, "work_order")]);
    if (!tasks.ok || !orders.ok) return hit ? hit.value : NOT_READ;
    const [vendors, users] = await Promise.all([exportAll(link, "vendor"), exportAll(link, "user")]);
    if (!vendors.ok || !users.ok) return hit ? hit.value : NOT_READ;
    const leases: Awaited<ReturnType<typeof exportAll>> = Number(stored.lease) > 0 ? await exportAll(link, "lease") : { ok: true, records: [] };
    if (!leases.ok) return hit ? hit.value : NOT_READ;
    const value = { ...workFromPms(tasks.records, orders.records, vendors.records, users.records, copied), leases: leasesFromPms(leases.records) };
    kept.set(key, { checked: now, copied, value });
    return value;
  })().finally(() => reading.delete(key));
  reading.set(key, read);
  return read;
}
