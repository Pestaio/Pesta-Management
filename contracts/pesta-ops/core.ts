// The Pesta Operations sheet as a client's whole system (owner, 2026-12-17: "imagine Pesta Property Management does not have a CRM ...
// plug this sheet in and make it work along with the console like it was one"). This file is the pure part: which tabs and columns
// exist (docs/templates/operations-schema.json, written by scripts/build-operations-template.py), how a value is written so Google
// stores it as the right type and never runs it as a formula, and how the rows read back from the sheet become the small snapshot the
// agents answer from during a call. No network, no database: scripts/opsheet-test.ts checks all of it.
import schemaJson from "../../../docs/templates/operations-schema.json";

type Col = { name: string; type: string; formula?: string };
type Table = { name: string; primaryKey?: string; columns: Col[] };
const TABLES = (schemaJson as unknown as { tables: Table[] }).tables;
export const LISTS = (schemaJson as unknown as { lists: Record<string, string[]> }).lists;

export type TabName =
  | "Owners" | "Properties" | "Units" | "Staff" | "On-Call" | "Leads" | "Residents" | "Leases" | "Work Orders"
  | "Complaints and Messages" | "Emergencies" | "Activity Log" | "Calls (Pesta)" | "Knowledge Base" | "Building Rules";

/** The header row of a tab, in the template's order. */
export function headers(tab: TabName): string[] {
  const t = TABLES.find((x) => x.name === tab);
  if (!t) throw new Error(`The operations schema has no ${tab} tab`);
  return t.columns.map((c) => c.name);
}

/** Columns the sheet calculates itself (an ARRAYFORMULA in the header): never written, or the formula breaks with #REF!. */
export function calculated(tab: TabName): Set<string> {
  const t = TABLES.find((x) => x.name === tab);
  return new Set((t?.columns ?? []).filter((c) => c.type === "calculated").map((c) => c.name));
}

/** Each record kind's ID: the prefix and width the template and the demo book use (WO-000123). */
export const ID_FORMAT = {
  "Work Orders": { prefix: "WO-", width: 6 },
  Leads: { prefix: "LD-", width: 6 },
  Emergencies: { prefix: "EM-", width: 6 },
  "Complaints and Messages": { prefix: "TK-", width: 6 },
  "Activity Log": { prefix: "AC-", width: 7 },
} as const;
export type IdTab = keyof typeof ID_FORMAT;
/** The column that holds each ID kind (the first column of its tab in the template; found by name, since a person can move it). */
export const idHeader = (tab: IdTab): string => headers(tab)[0]!;
export const formatId = (tab: IdTab, n: number) => `${ID_FORMAT[tab].prefix}${String(n).padStart(ID_FORMAT[tab].width, "0")}`;
/** The number inside an ID of this kind ("WO-000123" -> 123), or null. */
export function idNumber(tab: IdTab, v: unknown): number | null {
  const m = typeof v === "string" ? v.trim().match(/^([A-Z]+-)(\d+)$/) : null;
  return m && m[1] === ID_FORMAT[tab].prefix ? Number(m[2]) : null;
}

// ---------------------------------------------------------------- writing

/** A value for one cell. Text is always stored as text; a date as a real date the sheet's formulas can do arithmetic on. */
export type Cell = string | number | boolean | null | undefined | { at: Date } | { day: Date };

/** "2026-12-17 14:05:00" in the sheet's own zone: Google reads it as a date and time in every locale. Pure. */
export function sheetDateTime(d: Date, timeZone: string, dayOnly = false): string {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(d);
  } catch { return sheetDateTime(d, "America/New_York", dayOnly); }
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return dayOnly ? `${p("year")}-${p("month")}-${p("day")}` : `${p("year")}-${p("month")}-${p("day")} ${p("hour")}:${p("minute")}:${p("second")}`;
}

/**
 * One cell as sent with valueInputOption=USER_ENTERED (so dates become dates). Text gets a leading apostrophe, which Google keeps as
 * "this is text" and never shows: a caller who says "=IMPORTXML(...)" or "+1 555..." is stored as those characters, never as a formula
 * or a number. null leaves the cell as it is. Pure.
 */
export function encodeCell(v: Cell, timeZone: string): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object") return "at" in v ? sheetDateTime(v.at, timeZone) : sheetDateTime(v.day, timeZone, true);
  const s = v.replace(/\s+/g, " ").trim().slice(0, 2000);
  return s ? `'${s}` : null;
}

/** Refuses a value for a column the template does not have, or for one the sheet calculates itself (writing it breaks the formula). */
export function checkColumns(tab: TabName, values: Partial<Record<string, Cell>>): void {
  const calc = calculated(tab);
  const known = new Set(headers(tab));
  for (const k of Object.keys(values)) {
    if (!known.has(k)) throw new Error(`${tab} has no column "${k}"`);
    if (calc.has(k)) throw new Error(`${tab}: "${k}" is calculated by the sheet and is never written`);
  }
}

/** A whole row for a tab, in the sheet's own column order (read from its header row, so a client who moved columns is still written
 *  correctly). Calculated columns and anything not given stay null. A header this code has never heard of is left alone. Pure. */
export function rowFor(tab: TabName, values: Partial<Record<string, Cell>>, sheetHeaders: string[], timeZone: string): (string | number | boolean | null)[] {
  checkColumns(tab, values);
  const calc = calculated(tab);
  return sheetHeaders.map((h) => (calc.has(h) ? null : encodeCell(values[h], timeZone)));
}

/** The row number an append landed on, from Google's updatedRange ("'Work Orders'!A1235:U1235" -> 1235). */
export function rowOfRange(range: string | undefined): number | null {
  const m = range?.match(/![A-Z]+(\d+)/);
  return m ? Number(m[1]) : null;
}

/** A1 column letter for a 0-based index. */
export function colLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// ---------------------------------------------------------------- reading

/** The last ten digits of a phone number ("+1 (619) 555-0142" -> "6195550142"); "" when it is too short to match anything. */
export function phone10(v: unknown): string {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.length >= 7 ? d.slice(-10) : "";
}
/** Which of the 100 resident and lead shards a phone lives in: its last two digits. */
export const shardOf = (p10: string) => p10.slice(-2).padStart(2, "0");

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return String(v ?? "").trim() !== "" && Number.isFinite(n) ? n : null;
};
const yes = (v: unknown) => /^(yes|y|true|1)$/i.test(str(v));

/** Rows as read from the API: the header row, then the values (UNFORMATTED, dates as formatted strings). */
export type Grid = { headers: string[]; rows: unknown[][] };
/** One row as header -> value, with its sheet row number (row 2 is the first record). */
export type Rec = Record<string, unknown> & { _row: number };
export function records(g: Grid): Rec[] {
  return g.rows.map((r, i) => Object.assign(Object.fromEntries(g.headers.map((h, j) => [h, r[j] ?? ""])), { _row: i + 2 }) as Rec)
    .filter((r) => g.headers.length && str(r[g.headers[0]!]) !== "");
}

export type PropertyLite = { id: string; name: string; code: string; street: string; city: string; zip: string; pm: string; owner: string };
export type ResidentLite = {
  id: string; first: string; last: string; phone: string; email: string; leaseId: string; unitId: string; unit: string;
  propertyId: string; property: string; address: string; status: string; leaseStatus: string; okText: boolean; okEmail: boolean;
  language: string; preferred: string; row: number;
  /** Resident type: Tenant, Co-tenant, Occupant or Guarantor (absent in a copy made before 2026-12-17). */
  type?: string;
};
export type LeadLite = { id: string; name: string; phone: string; email: string; propertyId: string; property: string; status: string; tour: string; row: number };
export type UnitLite = {
  id: string; propertyId: string; property: string; unit: string; type: string; beds: number | null; baths: number | null; sqft: number | null;
  rent: number | null; deposit: number | null; status: string; ready: string; available: string; pets: string; features: string; listing: string;
};
export type StaffLite = { id: string; name: string; role: string; phone: string; email: string };
export type ShiftLite = { id: string; day: string; start: string; end: string; staffId: string; properties: string; phone: string; backup: string };

/** What the agents answer from: built from the sheet on every sync, kept in the database so a lookup never waits on Google. */
export type Snapshot = {
  properties: PropertyLite[];
  residents: Record<string, ResidentLite[]>;
  leads: Record<string, LeadLite[]>;
  vacant: UnitLite[];
  staff: StaffLite[];
  onCall: ShiftLite[];
  /** The highest ID number of each kind already in the sheet, so a new record never reuses one. */
  maxIds: Record<IdTab, number>;
  counts: Record<string, number>;
};

const AVAILABLE = /^(vacant-unrented|notice-unrented)$/i;
const LIVE_LEASE = /^(current|notice|month-to-month|eviction|future)$/i;
const OPEN_LEAD = /^(new|contacted|tour booked|toured|applied|approved)$/i;

/** Build the snapshot from the tabs as read. Pure. */
export function buildSnapshot(t: Partial<Record<TabName, Grid>>): Snapshot {
  const get = (n: TabName) => records(t[n] ?? { headers: [], rows: [] });
  const props = get("Properties").map((r) => ({
    id: str(r["Property ID"]), name: str(r["Property name"]), code: str(r["Property code"]), street: str(r["Street address"]),
    city: str(r.City), zip: str(r.ZIP), pm: str(r["Property manager (Staff ID)"]), owner: str(r["Owner ID"]),
  }));
  const propById = new Map(props.map((p) => [p.id, p]));
  const units = get("Units");
  const unitById = new Map(units.map((u) => [str(u["Unit ID"]), u]));
  const leaseById = new Map(get("Leases").map((l) => [str(l["Lease ID"]), l]));
  const residents: Record<string, ResidentLite[]> = {};
  for (const r of get("Residents")) {
    const p = phone10(r.Phone);
    if (!p) continue;
    const u = unitById.get(str(r["Unit ID"]));
    const pr = propById.get(str(r["Property ID"]) || str(u?.["Property ID"]));
    const lease = leaseById.get(str(r["Lease ID"]));
    (residents[shardOf(p)] ??= []).push({
      id: str(r["Resident ID"]), first: str(r["First name"]), last: str(r["Last name"]), phone: p, email: str(r.Email),
      leaseId: str(r["Lease ID"]), unitId: str(r["Unit ID"]), unit: str(u?.["Unit number"]), propertyId: pr?.id ?? str(r["Property ID"]),
      property: pr?.name ?? "", address: pr ? [pr.street, pr.city].filter(Boolean).join(", ") : "", status: str(r["Resident status"]),
      leaseStatus: str(lease?.Status), okText: yes(r["OK to text"]), okEmail: yes(r["OK to email"]), language: str(r.Language),
      preferred: str(r["Preferred contact"]), row: r._row, type: str(r["Resident type"]),
    });
  }
  const leads: Record<string, LeadLite[]> = {};
  for (const l of get("Leads")) {
    const p = phone10(l.Phone);
    if (!p || !OPEN_LEAD.test(str(l.Status))) continue;
    (leads[shardOf(p)] ??= []).push({
      id: str(l["Lead ID"]), name: str(l.Name), phone: p, email: str(l.Email), propertyId: str(l["Property ID"]),
      property: propById.get(str(l["Property ID"]))?.name ?? "", status: str(l.Status), tour: str(l["Tour date and time"]), row: l._row,
    });
  }
  const vacant: UnitLite[] = units.filter((u) => AVAILABLE.test(str(u.Status)) && !/^no$/i.test(str(u.Rentable))).map((u) => ({
    id: str(u["Unit ID"]), propertyId: str(u["Property ID"]), property: propById.get(str(u["Property ID"]))?.name ?? "", unit: str(u["Unit number"]),
    type: str(u["Floor plan / unit type"]), beds: num(u.Bedrooms), baths: num(u.Bathrooms), sqft: num(u["Square feet"]), rent: num(u["Market rent ($)"]),
    deposit: num(u["Deposit ($)"]), status: str(u.Status), ready: str(u["Ready to show"]), available: str(u["Available date"]), pets: str(u["Pets allowed"]),
    features: str(u.Features), listing: str(u["Listing link"]),
  }));
  const staff = get("Staff").map((s) => ({ id: str(s["Staff ID"]), name: str(s.Name), role: str(s.Role), phone: str(s.Phone), email: str(s.Email) }));
  const onCall = get("On-Call").map((s) => ({
    id: str(s["Shift ID"]), day: str(s["Day or date"]), start: str(s.Start), end: str(s.End), staffId: str(s["Staff ID"]),
    properties: str(s["Properties covered"]), phone: str(s["Phone to ring"]), backup: str(s["Backup Staff ID"]),
  }));
  const maxIds = Object.fromEntries((Object.keys(ID_FORMAT) as IdTab[]).map((k) => {
    const g = t[k as TabName];
    let m = 0;
    for (const r of g?.rows ?? []) { const n = idNumber(k, r[0]); if (n !== null && n > m) m = n; }
    return [k, m];
  })) as Record<IdTab, number>;
  const lived = get("Leases").filter((l) => LIVE_LEASE.test(str(l.Status))).length;
  return {
    properties: props, residents, leads, vacant, staff, onCall, maxIds,
    counts: { properties: props.length, units: units.length, vacant: vacant.length, residents: Object.values(residents).reduce((a, x) => a + x.length, 0), leases: lived, staff: staff.length },
  };
}

// ---------------------------------------------------------------- who a phone number is

/**
 * Where a record on the Residents tab stands, by the template's own lists (Resident type: Tenant, Co-tenant, Occupant, Guarantor;
 * Resident status: Current, Notice, Future, Past, Applicant; Lease status ... Past). Only a resident who lives in the unit is one the
 * agents treat as verified: an applicant has no unit yet, and a guarantor pays but does not live there (review 2026-12-17: both were
 * announced as "Verified", which opens a vendor visit to a unit they do not live in). A blank type or status reads as a resident, as
 * before. Pure.
 */
export function residentStanding(r: { status?: string; leaseStatus?: string; type?: string }): "resident" | "future" | "not-resident" | "past" {
  const status = str(r.status), lease = str(r.leaseStatus), type = str(r.type);
  if (/^(past|former|moved)/i.test(status) || /^past$/i.test(lease)) return "past";
  if (/^applicant/i.test(status) || (type !== "" && !/^(tenant|co-?tenant|occupant)$/i.test(type))) return "not-resident";
  if (/^future$/i.test(status)) return "future";
  return "resident";
}
const STANDING_RANK = { resident: 0, future: 1, "not-resident": 2, past: 3 } as const;
/** A resident the agents may treat as verified: lives (or is about to live) in the unit. Pure. */
export const isVerifiedResident = (r: { status?: string; leaseStatus?: string; type?: string }) => STANDING_RANK[residentStanding(r)] <= 1;
/** The record a phone number means, when one number is on several rows: a current resident before a future one, before an applicant
 *  or guarantor, before a Past record (review 2026-12-17: a Past row listed first made a current resident "a former resident"). The
 *  sheet's own order breaks ties. Pure. */
export function bestResident<T extends { status?: string; leaseStatus?: string; type?: string }>(list: T[]): T | null {
  let best: T | null = null;
  for (const r of list) if (!best || STANDING_RANK[residentStanding(r)] < STANDING_RANK[residentStanding(best)]) best = r;
  return best;
}

// ---------------------------------------------------------------- making a sheet

/**
 * May an Operations sheet be made for this org now? One rule for the Integrations page (whether the links show) and the connect
 * callback (whether it runs): never over another property system, whose keys the connect would delete; and the 25,000-door demo book
 * only for a test org, because its agents would quote the book's made-up vacancies to real callers. `otherAccounts` counts the org's
 * PMS connections that are not an Operations sheet. Returns the notice the page shows, or null. Pure.
 */
export function opsheetConnectRefusal(org: { slug: string; internal?: boolean | null; pms?: string | null }, otherAccounts: number, book: "template" | "demo"): "sheet-other-system" | "sheet-demo-only" | null {
  if ((org.pms && org.pms !== "sheet") || otherAccounts > 0) return "sheet-other-system";
  if (book === "demo" && !/^test-/.test(org.slug) && org.internal !== true) return "sheet-demo-only";
  return null;
}

// ---------------------------------------------------------------- matching what a caller said

const norm = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/\b(the|apartments?|apts?|residences?|building)\b/g, " ").replace(/\s+/g, " ").trim();

/** The property a caller named ("the Ridgeway", "120 Harbor Drive", "RWT"), or null when it is not clear which one. Pure. */
export function findProperty(props: PropertyLite[], said: unknown): PropertyLite | null {
  const q = norm(str(said));
  if (!q) return null;
  const exact = props.filter((p) => [p.name, p.code, p.street, p.id].some((x) => x && norm(x) === q));
  if (exact.length === 1) return exact[0]!;
  const part = props.filter((p) => [p.name, p.street].some((x) => x && (norm(x).includes(q) || (q.length > 5 && q.includes(norm(x))))));
  return part.length === 1 ? part[0]! : null;
}

/** The kind of emergency, from the caller's words, in the sheet's own list. Pure. */
export function emergencyType(text: string): string {
  const t = text.toLowerCase();
  const rules: [RegExp, string][] = [
    [/carbon monoxide|\bco\b alarm|co detector/, "Carbon monoxide"], [/gas|smell.*(gas|rotten egg)/, "Gas smell"], [/fire|smoke|burning/, "Fire or smoke"],
    [/sewage|sewer|toilet.*(overflow|back)/, "Sewage backup"], [/flood|leak|water (is )?(coming|pouring|everywhere)|burst|pipe/, "Water leak or flood"],
    [/no heat|heater|furnace|heating/, "No heat"], [/no water|water (is )?(off|out)/, "No water"], [/power|electric|outage|no lights/, "Power out"],
    [/locked out|lockout|lock(ed)? out/, "Lockout"], [/break.?in|broken into|intruder|security/, "Break-in or security"], [/elevator|stuck/, "Elevator entrapment"],
    [/ceiling|collapse|structural|crack/, "Structural"],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? "Other";
}

/** The kind of message, from what was said, in the sheet's Ticket type list. Pure. */
export function ticketType(text: string): string {
  const t = text.toLowerCase();
  const rules: [RegExp, string][] = [
    [/noise|loud|music|party/, "Noise"], [/neighbou?r/, "Neighbor"], [/park|tow|garage|car\b/, "Parking"], [/rent|bill|charge|fee|payment|balance|deposit/, "Billing"],
    [/package|delivery|mail/, "Package"], [/pool|gym|amenit|laundry|clubhouse/, "Amenity"], [/staff|rude|manager|employee/, "Staff"],
    [/safety|unsafe|danger|threat/, "Safety"], [/lease|renew|sublet|roommate/, "Lease question"], [/move.?out|moving out|notice to vacate/, "Move-out"],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? "Other";
}

/** The sheet's urgency word for what the agent passed. Pure. */
export function urgencyWord(v: unknown, emergency: boolean): "Emergency" | "Urgent" | "Routine" {
  if (emergency) return "Emergency";
  const t = str(v).toLowerCase();
  return /emergenc/.test(t) ? "Emergency" : /urgent|high|asap|soon/.test(t) ? "Urgent" : "Routine";
}
