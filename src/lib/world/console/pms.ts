import "server-only";
import { HOMES_NOT_KNOWN, WINDOW_CODE, type PropertyKind, type WorldBuilding } from "../model";
import { stateCode } from "../validate";
import { CopyKeeper } from "./copy-keep";
import { BUSY_WORDS, callConsoleTool, NOT_READ, type ConsoleLink } from "./mcp";

// A client's own property system, as the voice console copied it (read only, nothing is written to the system):
// the console's mirror_pms keeps a copy of a client's Buildium, and export_pms reads it one kind at a time. This turns
// that copy's properties and units into the client's buildings and homes. Only what the copy says: a field it leaves
// out stays missing. Leases, with their residents by name, are read with the repairs (work.ts).

const PAGE = 500;
/** At most this many of one kind are read, so one very large account cannot stall the board. */
const MOST = 30_000;
/** Pages of one kind read side by side. */
const SIDE_BY_SIDE = 4;
/** A patient read waits this long for its turn, this many times, before it gives up. */
const PATIENT_WAIT_MS = 2_000;
const PATIENT_TRIES = 60;

/** One unit as World keeps it. */
export interface PmsUnit {
  /** The unit's own id in the property system, so a request on the unit finds it. null when the copy gives none. */
  pmsId: string | null;
  number: string;
  bedrooms: number | null;
  bathrooms: number | null;
  sizeSqFt: number | null;
  marketRent: number | null;
  occupied: boolean | null;
  listed: boolean | null;
}

export interface PmsBuilding {
  /** The property's own id in the property system, so its requests and jobs find it. */
  pmsId: string | null;
  building: Omit<WorldBuilding, "id" | "districtId">;
  /** The property's own name in the system, when it has one. */
  name: string | null;
  /** The property manager the system names for this property, when it names one. Only an id and a name: never a phone or email. */
  manager: { id: string; name: string } | null;
  units: PmsUnit[];
}

/** Buildium's rental manager on a property: a person (first and last name) or a company. */
export function managerFromPms(v: unknown): { id: string; name: string } | null {
  const m = obj(v);
  if (!m || (typeof m.Id !== "number" && typeof m.Id !== "string")) return null;
  const person = [text(m.FirstName, 40), text(m.LastName, 40)].filter(Boolean).join(" ");
  const name = m.IsCompany === true ? text(m.CompanyName, 80) ?? person : person || text(m.CompanyName, 80);
  return name ? { id: String(m.Id).slice(0, 40), name } : null;
}

type Rec = Record<string, unknown>;
const obj = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const text = (v: unknown, max = 120) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const bool = (v: unknown) => (typeof v === "boolean" ? v : null);
/** A record's id in the property system, as text. */
export const idOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? String(v) : typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : null);

/** A home's number as people say it: the copy writes "# 1" or "Unit 4B", the screen says Unit 1 and Unit 4B. */
export function homeNumber(v: unknown): string | null {
  const t = text(v, 40)?.replace(/^(unit|apt\.?|apartment|suite|ste\.?)\s*/i, "").replace(/^#\s*/, "").trim();
  return t || null;
}

/** Buildium's own words for the type of a rental property. */
export function kindFromPms(subType: unknown, homes: number): PropertyKind | null {
  const s = typeof subType === "string" ? subType.toLowerCase() : "";
  if (s === "singlefamily") return "singleFamily";
  if (s === "condotownhome") return "townhomes";
  if (s === "multifamily") return homes >= 5 ? "multifamily" : homes >= 2 ? "smallMultifamily" : null;
  return null;
}

/** "2 bed" and the like come as words in Buildium ("TwoBed", "OneBath", "TwoPointFiveBath"). */
const WORDS: Record<string, number> = { studio: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
export function countFromPms(v: unknown): number | null {
  if (typeof v === "number") return num(v);
  if (typeof v !== "string") return null;
  const m = /^(studio|one|two|three|four|five|six|seven|eight|nine)(pointfive)?/i.exec(v);
  if (!m) return null;
  return WORDS[m[1].toLowerCase()] + (m[2] ? 0.5 : 0);
}

/** A unit's window on the board: lived in, or listed for rent. A vacant unit that is not listed is not known. */
export function windowOf(u: PmsUnit): string {
  if (u.occupied) return WINDOW_CODE.occupied;
  if (u.occupied === false && u.listed) return WINDOW_CODE.forRent;
  return WINDOW_CODE.unknown;
}

/** The copy's properties and units as buildings, active properties only, in the copy's order. Pure. */
export function buildingsFromPms(rentals: unknown[], units: unknown[]): PmsBuilding[] {
  const byProperty = new Map<string, PmsUnit[]>();
  for (const r of units) {
    const d = obj(obj(r)?.data);
    if (!d) continue;
    const pid = d.PropertyId ?? obj(r)?.parentId;
    if (pid === undefined || pid === null) continue;
    const u: PmsUnit = {
      pmsId: idOf(d.Id),
      number: homeNumber(d.UnitNumber)?.slice(0, 30) ?? "Unit",
      bedrooms: countFromPms(d.UnitBedrooms),
      bathrooms: countFromPms(d.UnitBathrooms),
      sizeSqFt: num(d.UnitSize) || null,
      marketRent: num(d.MarketRent) || null,
      occupied: bool(d.IsUnitOccupied),
      listed: bool(d.IsUnitListed),
    };
    const list = byProperty.get(String(pid)) ?? [];
    list.push(u);
    byProperty.set(String(pid), list);
  }
  const out: PmsBuilding[] = [];
  for (const r of rentals) {
    const d = obj(obj(r)?.data);
    if (!d || d.IsActive === false) continue;
    const a = obj(d.Address);
    const address = text(a?.AddressLine1);
    if (!address) continue;
    const list = (byProperty.get(String(d.Id)) ?? []).sort((x, y) => x.number.localeCompare(y.number, "en", { numeric: true }));
    const homes = list.length || num(d.NumberUnits) || 0;
    const zip = text(a?.PostalCode, 10);
    const year = num(d.YearBuilt);
    out.push({
      pmsId: idOf(d.Id),
      name: text(d.Name),
      manager: managerFromPms(d.RentalManager),
      units: list,
      building: {
        kind: kindFromPms(d.RentalSubType, homes),
        address: text(a?.AddressLine2) ? `${address}, ${text(a?.AddressLine2)}` : address,
        place: { city: text(a?.City, 60), state: stateCode(a?.State), zip: zip && /^\d{5}/.test(zip) ? zip.slice(0, 5) : null, lat: null, lng: null },
        // No units in the copy: the homes are not known, even when the property gives a count.
        windows: list.length ? list.map(windowOf).join("") : HOMES_NOT_KNOWN,
        yearBuilt: year && year > 1700 && year < 2100 ? year : null,
      },
    });
  }
  return out;
}

/** The kinds of record export_pms gives. */
export type PmsKind = "rental" | "unit" | "task" | "work_order" | "vendor" | "user" | "lease" | "task_history";

/** Every record of one kind in the console's copy, page by page. */
/**
 * One page of a kind. A long read (a big company's whole request history) may use up its company's share of the
 * console for the moment: with patient set, the page waits for its turn and tries again, rather than failing.
 */
async function exportPage(link: ConsoleLink, kind: PmsKind, offset: number, patient: boolean) {
  for (let tries = 0; ; tries++) {
    const got = await callConsoleTool<Rec>(link, "export_pms", { kind, offset, limit: PAGE });
    if (got.ok || !patient || got.problem !== BUSY_WORDS || tries >= PATIENT_TRIES) return got;
    await new Promise((r) => setTimeout(r, PATIENT_WAIT_MS));
  }
}

export async function exportAll(link: ConsoleLink, kind: PmsKind, most = MOST, patient = false): Promise<{ ok: true; records: unknown[] } | { ok: false; problem: string }> {
  const first = await exportPage(link, kind, 0, patient);
  if (!first.ok) return { ok: false, problem: first.problem };
  const records: unknown[] = Array.isArray(first.value.records) ? [...first.value.records] : [];
  const total = Number(first.value.total);
  if (total > most) console.warn(`World reads ${most} of a client's ${total} ${kind} records: raise MOST in pms.ts.`);
  // With the total known, the other pages are read a few at a time side by side: a long history reads in seconds.
  if (Number.isFinite(total) && records.length > 0) {
    const offsets: number[] = [];
    for (let o = records.length; o < Math.min(total, most); o += PAGE) offsets.push(o);
    for (let i = 0; i < offsets.length; i += patient ? 2 : SIDE_BY_SIDE) {
      const pages = await Promise.all(offsets.slice(i, i + (patient ? 2 : SIDE_BY_SIDE)).map((offset) => exportPage(link, kind, offset, patient)));
      for (const got of pages) {
        if (!got.ok) return { ok: false, problem: got.problem };
        if (Array.isArray(got.value.records)) records.push(...got.value.records);
      }
    }
    return { ok: true, records };
  }
  for (let offset = 0, next = first.value.next_offset, list = records; typeof next === "number" && next > offset && list.length && records.length < most; ) {
    offset = next;
    const got = await exportPage(link, kind, offset, patient);
    if (!got.ok) return { ok: false, problem: got.problem };
    list = Array.isArray(got.value.records) ? got.value.records : [];
    records.push(...list);
    next = got.value.next_offset;
  }
  return { ok: true, records };
}

const isBuildings = (v: unknown): v is PmsBuilding[] => Array.isArray(v) && v.every((b) => !!obj(obj(b)?.building) && Array.isArray(obj(b)?.units));
const shared = globalThis as typeof globalThis & { __pestaWorldBuildingsKeeper?: CopyKeeper<PmsBuilding[]> };

/** A client's buildings and homes, kept in memory and in World's database (copy-keep.ts). */
export const buildingsKeeper = (shared.__pestaWorldBuildingsKeeper ??= new CopyKeeper<PmsBuilding[]>(
  "buildings",
  async (link, { stored }) => {
    if (!(Number(stored.rental) > 0)) return null;
    const [rentals, units] = await Promise.all([exportAll(link, "rental"), exportAll(link, "unit")]);
    if (!rentals.ok || !units.ok) return NOT_READ;
    return buildingsFromPms(rentals.records, units.records);
  },
  isBuildings,
));

/**
 * The client's buildings from the console's copy of their property system. null when the console has no copy for this
 * client: the World then keeps the console's own property list. NOT_READ when the copy could not be read just now.
 */
export const readPmsBuildings = (link: ConsoleLink, now = Date.now()): Promise<PmsBuilding[] | null | typeof NOT_READ> => buildingsKeeper.get(link, now);
