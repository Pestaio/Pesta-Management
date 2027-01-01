import "server-only";
import { redact } from "../redact";
import { clientKey, CopyKeeper, copyState } from "./copy-keep";
import { copyStore } from "./copy-store";
import { NOT_READ, type ConsoleLink } from "./mcp";
import { exportAll, homeNumber, idOf } from "./pms";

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
  /** The system's kind of request: ResidentRequest, RentalOwnerRequest, ContactRequest, ToDo. */
  type: string | null;
  /** Who filed it, by name only. null: the copy does not say. */
  from: { name: string; kind: "resident" | "owner" | "other" } | null;
  /** What they wrote, with any code, card or account number taken out. */
  ask: string | null;
  /** From the request's history: the first time someone from the office wrote on it, and when it was marked done. */
  firstAnswer: number | null;
  doneAt: number | null;
}

/** What a request's history says about it: when the office first wrote on it, and when it was marked done. */
export interface TaskHistory {
  firstAnswer: number | null;
  doneAt: number | null;
}

/** An entry written less than this after the request opened is the office filing it, not answering it. */
const FILING_MS = 60_000;

/** Each request's history, by the request's id. Pure. */
export function historyFromPms(records: unknown[]): Map<string, { staff: number[]; done: number[] }> {
  const out = new Map<string, { staff: number[]; done: number[] }>();
  for (const r of records) {
    const rec = obj(r);
    const d = obj(rec?.data);
    const taskId = idOf(rec?.parentId) ?? idOf(d?.TaskId);
    if (!d || !taskId) continue;
    const at = time(d.CreatedDateTIme) ?? time(d.CreatedDateTime) ?? time(rec?.extCreatedAt);
    if (at === null) continue;
    const one = out.get(taskId) ?? { staff: [], done: [] };
    if (obj(d.CreatedByUser)?.UserType === "Staff") one.staff.push(at);
    if (d.TaskStatus === "Completed" || d.TaskStatus === "Closed") one.done.push(at);
    out.set(taskId, one);
  }
  return out;
}

export function historyOf(h: { staff: number[]; done: number[] } | undefined, opened: number | null): TaskHistory {
  if (!h || opened === null) return { firstAnswer: null, doneAt: null };
  const answers = h.staff.filter((t) => t - opened >= FILING_MS);
  const done = h.done.filter((t) => t >= opened);
  return { firstAnswer: answers.length ? Math.min(...answers) : null, doneAt: done.length ? Math.min(...done) : null };
}

const FROM_KIND: Record<string, "resident" | "owner"> = { RentalTenant: "resident", RentalOwner: "owner" };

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
export function workFromPms(tasks: unknown[], orders: unknown[], vendors: unknown[], users: unknown[], copied: number | null, history: unknown[] = []): PmsWork {
  const steps = historyFromPms(history);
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
    const by = obj(d.RequestedByUserEntity);
    const byName = personName(by);
    const opened = time(d.CreatedDateTime) ?? time(rec?.extCreatedAt);
    const ask = text(d.Description, 400);
    out.push({
      id,
      title: redact(text(d.Title, 120) ?? "A request with no title"),
      propertyId: idOf(obj(d.Property)?.Id),
      unitId: idOf(d.UnitId),
      status: text(d.TaskStatus, 20) ?? "New",
      category: text(obj(d.Category)?.Name, 60),
      opened,
      changed,
      staff: who ? (staff.get(who) ?? null) : null,
      vendorId: order?.vendorId ?? null,
      job: !!order,
      type: text(d.TaskType, 40),
      from: byName ? { name: byName, kind: FROM_KIND[String(by?.Type)] ?? "other" } : null,
      ask: ask ? redact(ask) : null,
      ...historyOf(steps.get(id), opened),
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

/** Request history entries read at most: a big company's whole history. */
const HISTORY_MOST = 60_000;
const shared = globalThis as typeof globalThis & {
  __pestaWorldWorkKeeper?: CopyKeeper<PmsWork>;
  __pestaWorldPmsHistory?: Map<string, { copied: number | null; value: HistoryMap | null }>;
};

const isWork = (v: unknown): v is PmsWork => {
  const w = obj(v);
  return !!w && Array.isArray(w.tasks) && Array.isArray(w.vendors) && Array.isArray(w.leases);
};

/** A client's requests, vendors and leases, kept in memory and in World's database (copy-keep.ts). */
export const workKeeper = (shared.__pestaWorldWorkKeeper ??= new CopyKeeper<PmsWork>(
  "work",
  async (link, { stored, copied }) => {
    if (!(Number(stored.task) > 0 || Number(stored.vendor) > 0)) return null;
    // Two kinds at a time, so the client's other reads from the console still get their turn.
    const [tasks, orders] = await Promise.all([exportAll(link, "task"), exportAll(link, "work_order")]);
    if (!tasks.ok || !orders.ok) return NOT_READ;
    const [vendors, users] = await Promise.all([exportAll(link, "vendor"), exportAll(link, "user")]);
    if (!vendors.ok || !users.ok) return NOT_READ;
    const leases: Awaited<ReturnType<typeof exportAll>> = Number(stored.lease) > 0 ? await exportAll(link, "lease") : { ok: true, records: [] };
    if (!leases.ok) return NOT_READ;
    return { ...workFromPms(tasks.records, orders.records, vendors.records, users.records, copied), leases: leasesFromPms(leases.records) };
  },
  isWork,
));

/**
 * A client's requests and vendors from the console's copy of their property system. null when the console keeps no
 * copy for this client, NOT_READ when it could not be read just now (and nothing was read before).
 */
export const readPmsWork = (link: ConsoleLink, now = Date.now()): Promise<PmsWork | null | typeof NOT_READ> => workKeeper.get(link, now);

// Each request's history says when the office first answered it and when it was done. It is long (a big company has
// tens of thousands of entries), so it is read on its own, patiently, once per copy, while the pages show at once.
export type HistoryMap = Map<string, { staff: number[]; done: number[] }>;
const histories = (shared.__pestaWorldPmsHistory ??= new Map());

/** The history as rows, for the database: each request's id, when the office wrote on it and when it was done. */
type HistoryRow = [string, number[], number[]];
const isHistory = (v: unknown): v is HistoryRow[] => Array.isArray(v) && v.every((r) => Array.isArray(r) && typeof r[0] === "string" && Array.isArray(r[1]) && Array.isArray(r[2]));
/** Forgets what is in memory, as a restart does. */
export function forgetWork() {
  workKeeper.forget();
  histories.clear();
}
const historyReads = new Map<string, Promise<void>>();

/**
 * The request history of a client's copy, as of the given copy day: the map when it has been read, "reading" while it
 * is being read (a first read starts here), null when the copy keeps none or it could not be read.
 */
export function pmsHistory(link: ConsoleLink, copied: number | null): HistoryMap | "reading" | null {
  const key = clientKey(link);
  const client = link.org ?? "";
  const hit = histories.get(key);
  if (hit && hit.copied === copied) return hit.value;
  if (!historyReads.has(key)) {
    const read = (async () => {
      // After a restart, the history World kept: the whole read is only for a newer copy.
      if (!hit) {
        const saved = await copyStore()?.read(link.url, client, "history");
        if (saved && isHistory(saved.value)) {
          histories.set(key, { copied: saved.copied, value: new Map(saved.value.map(([id, staff, done]) => [id, { staff, done }])) });
          if (saved.copied === copied) return;
        }
      }
      const state = await copyState(link);
      if (state === NOT_READ) return; // Not an answer either: the next visit asks again.
      if (!(Number(state.stored.task_history) > 0)) {
        histories.set(key, { copied, value: null });
        return void copyStore()?.drop(link.url, client, "history");
      }
      const got = await exportAll(link, "task_history", HISTORY_MOST, true);
      // A read that failed is not kept as an answer: the next visit tries again, and the old one stays meanwhile.
      if (!got.ok) return;
      const value = historyFromPms(got.records);
      histories.set(key, { copied, value });
      if (copied !== null) void copyStore()?.save(link.url, client, "history", copied, [...value].map(([id, h]): HistoryRow => [id, h.staff, h.done]));
    })()
      .catch(() => undefined)
      .finally(() => historyReads.delete(key));
    historyReads.set(key, read);
  }
  return hit ? hit.value : "reading";
}
