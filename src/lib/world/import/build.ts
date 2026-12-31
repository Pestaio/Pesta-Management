import { stateCode } from "../validate";
import { FIELD, IMPORT_TABS, norm, type FieldKey, type ImportTab } from "./fields";
import { clean, listWord, text, words, type Value } from "./clean";
import type { Match } from "./match";
import type { Table } from "./read";

// Rows to linked records: buildings, homes, landlords, residents, leases and vendors, merged across every file,
// with each problem counted and shown by its row. Pure. Saves nothing: no ids are made here (new ids come from
// the console when it keeps them), only keys for matching rows to each other.

export interface Where {
  file: string;
  sheet: string;
  line: number;
}

export interface Links {
  building?: string;
  home?: string;
  landlord?: string;
  people?: string[];
}

export interface Rec {
  tab: ImportTab;
  key: string;
  /** Schema column to clean value. */
  values: Record<string, Value>;
  links: Links;
  from: Where;
}

export type ProblemKind =
  | "noName"
  | "noBuilding"
  | "noReach"
  | "badPhone"
  | "badEmail"
  | "badDate"
  | "badNumber"
  | "unknownWord"
  | "differs"
  | "twice"
  | "noLandlord"
  | "twoLandlords"
  | "landlordAlone"
  | "landlordNotFound";

export interface Problem {
  kind: ProblemKind;
  tab: ImportTab;
  /** For a cell problem: the field's words on screen. */
  field?: string;
  count: number;
  examples: { where: Where; text: string }[];
}

export interface Dropped {
  file: string;
  sheet: string;
  header: string;
}

export interface Portfolio {
  records: Record<ImportTab, Map<string, Rec>>;
  problems: Problem[];
  dropped: Dropped[];
  /** Rows read, and rows left out on purpose (totals, group headings). */
  rows: number;
  skipped: number;
}

export interface Plan {
  table: Table;
  match: Match;
}

const EXAMPLES = 3;
const NOBODY = /^(vacant|vacancy|none|n a|na|empty|available|model|down|unoccupied|no tenant|no resident)$/;
/** A line that adds up the ones above it. Whole words only: "Total Comfort Heating" is a vendor, "Summary Ridge" a building. */
const TOTAL = /^(grand )?(sub ?)?totals?( for .+)?$|^summary( for .+)?$/;
/** In a rent roll, "Total Sunny Court" with nobody and no home on its line is one too. */
const TOTAL_OF = /^(grand )?(sub ?)?totals?\b/;
/** A cell that names a home ("103", "#4B", "Unit 2", "PH1", "A"), not the building above a group of homes. */
const HOME_WORD = /^(?:(?:unit|apt|apartment|suite|ste|space|spc|no)\b\.?\s*)?#?\s*(?:[a-z]{0,3}-?\d[a-z0-9-]{0,6}|[a-z]|penthouse|basement|garage|studio|adu)$/i;

/** "Unit 4B", "#4B", "Apt. 4b" all read as 4b. */
export function homeKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b(unit|apt|apartment|suite|ste|space|spc|no|number)\b\.?/g, "")
    .replace(/[^a-z0-9]/g, "")
    .replace(/^0+(?=\d)/, "");
}

const STREET: [RegExp, string][] = [
  [/\bstreet\b/g, "st"],
  [/\bavenue\b/g, "ave"],
  [/\bboulevard\b/g, "blvd"],
  [/\broad\b/g, "rd"],
  [/\bdrive\b/g, "dr"],
  [/\blane\b/g, "ln"],
  [/\bcourt\b/g, "ct"],
  [/\bplace\b/g, "pl"],
  [/\bnorth\b/g, "n"],
  [/\bsouth\b/g, "s"],
  [/\beast\b/g, "e"],
  [/\bwest\b/g, "w"],
];

export function streetKey(s: string): string {
  let t = norm(s);
  for (const [re, w] of STREET) t = t.replace(re, w);
  return t;
}

/** "123 Main St, Apt 4, Los Angeles, CA 90001" to its parts. A part the address does not have stays out. */
export function splitAddress(s: string): { street?: string; home?: string; city?: string; state?: string; zip?: string } {
  const out: { street?: string; home?: string; city?: string; state?: string; zip?: string } = {};
  let parts = s.split(",").map((p) => p.trim()).filter(Boolean);
  const last = parts[parts.length - 1] ?? "";
  // "CA 90001", and the state written out: "California 90001", "New York 10001".
  const sz = last.match(/^(.*?)\b([A-Za-z]{2})\s+(\d{5})(?:-\d{4})?$/) ?? (stateCode(last.replace(/\s+\d{5}(?:-\d{4})?$/, "")) ? last.match(/^()(.+?)\s+(\d{5})(?:-\d{4})?$/) : null);
  if (sz) {
    out.state = stateCode(sz[2]) ?? sz[2].toUpperCase();
    out.zip = sz[3];
    const before = sz[1].trim();
    parts = parts.slice(0, -1);
    if (before) parts.push(before);
    if (parts.length >= 2) out.city = parts.pop();
  }
  if (!parts.length) return out;
  const homePart = parts.slice(1).find((p) => /^(unit|apt|apartment|suite|ste|#)/i.test(p));
  const street = parts[0];
  const inline = street.match(/^(.*?)\s+(?:#|unit\b|apt\.?\b|apartment\b|suite\b|ste\.?\b)\s*([a-z0-9-]+)$/i);
  if (inline) {
    out.street = inline[1];
    out.home = inline[2];
  } else {
    out.street = street;
    if (homePart) out.home = homePart.replace(/^(unit|apt\.?|apartment|suite|ste\.?|#)\s*/i, "");
  }
  return out;
}

const SUFFIX = /,?\s+(jr|sr|ii|iii|iv)\.?$/i;
/** Last names that start with a small word are one name, not two people: "De La Cruz, Maria Elena". */
const PARTICLE = /^(de|del|della|da|dos|di|du|la|las|le|los|san|santa|st|van|von|der|den|el|al|bin|ibn|abu|mac|mc|o)\b/i;
const twoWords = (p: string) => p.trim().split(" ").length >= 2;

/**
 * "Smith, John" and "John Smith" to first and last; "John and Jane Smith" to two people. "John Smith, Jane Doe" is two
 * people too, unless the file writes its names last name first (lastFirst), where "Garcia Lopez, Ana Maria" is one.
 */
export function splitNames(s: string, lastFirst = false): { first: string; last: string }[] {
  const t = s.replace(/\s+/g, " ").trim().replace(/[;,]$/, "").trim();
  if (!t) return [];
  if (t.includes(";")) return t.split(";").flatMap((p) => splitNames(p, lastFirst));
  // "Smith, John and Doe, Jane": each side has its own last name.
  const sides = t.split(/\s*(?:&|\band\b)\s*/i).filter(Boolean);
  if (sides.length > 1 && sides.every((p) => p.includes(","))) return sides.flatMap((p) => splitNames(p, lastFirst));
  // "Smith, John, Jr." and "John Smith Jr.": the ending stays with the last name.
  const end = sides.length === 1 ? t.match(SUFFIX) : null;
  if (end) {
    const [one, ...more] = splitNames(t.slice(0, end.index), lastFirst);
    if (one?.last && !more.length) return [{ first: one.first, last: `${one.last} ${end[1]}` }];
  }
  const listed = t.split(/\s*,\s*/).filter(Boolean);
  if (listed.length > 1 && listed.every(twoWords) && (listed.length > 2 || (!lastFirst && !PARTICLE.test(listed[0])))) return listed.flatMap((p) => splitNames(p, lastFirst));
  const comma = t.match(/^([^,&]+),\s*([^,]+)$/);
  if (comma) {
    // "Smith, John & Jane": the last name comes first, then everyone who shares it.
    return comma[2]
      .split(/\s*(?:&|\band\b|\/)\s*/i)
      .filter(Boolean)
      .map((first) => ({ first: first.trim(), last: comma[1].trim() }));
  }
  const people = t.split(/\s*(?:&|\band\b|;|\/)\s*/i).filter(Boolean);
  const named = people.map((p) => {
    const words = p.split(" ");
    return words.length === 1 ? { first: words[0], last: "" } : { first: words.slice(0, -1).join(" "), last: words[words.length - 1] };
  });
  // "John and Jane Smith": John shares the last name given after Jane.
  const lastName = named[named.length - 1]?.last ?? "";
  return named.map((p) => (p.last ? p : { first: p.first, last: lastName }));
}

/** Two values that say the same thing: "410 Maple Ave" and "410 Maple Avenue", "Unit 4" and "4". */
function same(col: string, a: Value, b: Value): boolean {
  if (a === b) return true;
  if (typeof a === "number" || typeof b === "number") return false;
  if (col === "Street address" || col === "Mailing address") return streetKey(a) === streetKey(b);
  if (col === "Unit number") return homeKey(a) === homeKey(b);
  return words(a) === words(b);
}

/**
 * A landlords file's list of buildings: "Sunny Court; Palm Rows", one per line, or "Sunny Court, Palm Rows". A piece
 * that is a known building, or reads as one address ("12 Pier St, Santa Monica, CA 90401"), is never cut at its commas.
 */
export function splitBuildings(cell: string, known: (piece: string) => boolean): string[] {
  const out: string[] = [];
  for (const piece of cell.split(/\s*[;|\n]\s*/).map((p) => p.trim()).filter(Boolean)) {
    if (known(piece) || /\b[A-Za-z]{2}\s+\d{5}\b/.test(piece)) {
      out.push(piece);
      continue;
    }
    out.push(...piece.split(/\s*,\s*/).filter(Boolean));
  }
  return out;
}

class Problems {
  private map = new Map<string, Problem>();
  add(kind: ProblemKind, tab: ImportTab, where: Where, said: string, field?: string) {
    const k = `${kind}|${tab}|${field ?? ""}`;
    let p = this.map.get(k);
    if (!p) {
      p = { kind, tab, field, count: 0, examples: [] };
      this.map.set(k, p);
    }
    p.count++;
    if (p.examples.length < EXAMPLES) p.examples.push({ where, text: said });
  }
  list(): Problem[] {
    return [...this.map.values()].sort((a, b) => IMPORT_TABS.indexOf(a.tab) - IMPORT_TABS.indexOf(b.tab) || b.count - a.count);
  }
}

class Book {
  readonly records = Object.fromEntries(IMPORT_TABS.map((t) => [t, new Map<string, Rec>()])) as Record<ImportTab, Map<string, Rec>>;
  /** Other names a record answers to: its old id, its name, its address. */
  private alias = Object.fromEntries(IMPORT_TABS.map((t) => [t, new Map<string, string>()])) as Record<ImportTab, Map<string, string>>;
  private streets = new Map<string, Rec[]>();
  private byHome = new Map<string, Rec[]>();
  constructor(private problems: Problems) {}

  /** Buildings on this street that nothing says are another one: a name, ZIP or city both have must be the same. */
  onStreet(street: string, is: { name: string; zip: string; city: string }): Rec[] {
    const agree = (a: string, b: Value | undefined) => !a || !b || norm(a) === norm(String(b));
    return (this.streets.get(streetKey(street)) ?? []).filter((r) => agree(is.name, r.values["Property name"]) && agree(is.zip, r.values["ZIP"]) && agree(is.city, r.values["City"]));
  }

  find(tab: ImportTab, names: string[]): Rec | undefined {
    for (const n of names) {
      const k = this.alias[tab].get(n);
      if (k) return this.records[tab].get(k);
    }
    return undefined;
  }

  /** The lease another person of this home is already on, when this row is the same lease: same start and end, one rent. */
  sharedLease(home: string, lv: Record<string, Value>): Rec | undefined {
    const alike = (x: Value | undefined, y: Value | undefined) => !x || !y || x === y;
    return (this.byHome.get(home) ?? []).find(
      (r) =>
        !r.values["Old system ID"] &&
        r.values["Start date"] === lv["Start date"] &&
        (["End date", "Monthly rent ($)", "Status"] as const).every((c) => alike(r.values[c], lv[c])),
    );
  }

  /** Gives a building its landlord; a second, different landlord is counted, never swapped in. */
  own(building: Rec, owner: Rec, where: Where) {
    if (!building.links.landlord) building.links.landlord = owner.key;
    else if (building.links.landlord !== owner.key) this.problems.add("twoLandlords", "Properties", where, label(building));
  }

  /** The record that answers to any of these names, filled with these values; or a new one. */
  /** watch: say when a row names a record an earlier row of the same sheet already gave (a person or home twice). */
  put(tab: ImportTab, names: string[], values: Record<string, Value>, links: Links, where: Where, sameRow: Set<string>, watch = false): Rec {
    const live = names.filter(Boolean);
    let rec = this.find(tab, live);
    if (!rec) {
      rec = { tab, key: live[0], values: {}, links: {}, from: where };
      this.records[tab].set(rec.key, rec);
      if (tab === "Leases" && links.home) this.byHome.set(links.home, [...(this.byHome.get(links.home) ?? []), rec]);
    } else if (watch && !sameRow.has(`${tab}|${rec.key}`) && rec.from.file === where.file && rec.from.sheet === where.sheet) {
      this.problems.add("twice", tab, where, label(rec));
    }
    sameRow.add(`${tab}|${rec.key}`);
    for (const n of live) if (!this.alias[tab].has(n)) this.alias[tab].set(n, rec.key);
    for (const [col, v] of Object.entries(values)) {
      const had = rec.values[col];
      if (had === undefined) rec.values[col] = v;
      else if (!same(col, had, v)) this.problems.add("differs", tab, where, `${col}: ${had} or ${v}`);
    }
    if (tab === "Properties" && rec.values["Street address"]) {
      const k = streetKey(String(rec.values["Street address"]));
      const there = this.streets.get(k);
      if (!there) this.streets.set(k, [rec]);
      else if (!there.includes(rec)) there.push(rec);
    }
    if (tab === "Properties" && links.landlord && rec.links.landlord && rec.links.landlord !== links.landlord) this.problems.add("twoLandlords", tab, where, label(rec));
    for (const k of ["building", "home", "landlord"] as const) if (links[k] && !rec.links[k]) rec.links[k] = links[k];
    if (links.people?.length) rec.links.people = [...new Set([...(rec.links.people ?? []), ...links.people])];
    return rec;
  }
}

/** A record's name on screen. */
export function label(r: Rec): string {
  const v = r.values;
  switch (r.tab) {
    case "Owners":
      return String(v["Owner name"] ?? v["Entity / LLC"] ?? "");
    case "Properties":
      return String(v["Property name"] ?? v["Street address"] ?? "");
    case "Units":
      return String(v["Unit number"] ?? "");
    case "Residents":
      return `${v["First name"] ?? ""} ${v["Last name"] ?? ""}`.trim();
    case "Leases":
      return String(v["Residents on lease"] ?? "");
    case "Vendors":
      return String(v["Company"] ?? "");
  }
}

/** Every file's rows to one portfolio. */
export function build(plans: Plan[]): Portfolio {
  const problems = new Problems();
  const book = new Book(problems);
  const dropped: Dropped[] = [];
  // Links that can only be made once every file is read: a building that names its landlord by the old system's id,
  // and a landlord whose row lists their buildings by name.
  const ownerIds: { building: Rec; id: string; where: Where }[] = [];
  const ownedNames: { owner: Rec; cell: string; where: Where }[] = [];
  let rows = 0;
  let skipped = 0;

  for (const { table, match } of plans) {
    for (const b of match.bindings) if (b.never) dropped.push({ file: table.file, sheet: table.sheet, header: b.header });
    const bound = match.bindings.filter((b) => b.field && !b.never);
    const main = match.main;
    const at = (...keys: string[]) => bound.filter((b) => keys.includes(b.field!)).map((b) => b.index);
    const homeCols = at("link.home", "Units.Unit number");
    const personCols = at("link.fullName", "Residents.First name", "Residents.Last name");
    // Does this file write last names first? One "Smith, John" anywhere in its names says so.
    const lastFirst = at("link.fullName").some((c) => table.rows.some((r) => /^[^\s,&;]+,\s*[^\s,&;]+(\s+\S+)?$/.test(r[c] ?? "")));
    // A rent roll groups its rows under a line that only names the building.
    let heading: { name?: string; address?: string } = {};

    table.rows.forEach((row, i) => {
      rows++;
      const where: Where = { file: table.file, sheet: table.sheet, line: table.lines?.[i] ?? table.firstLine + i };
      const filled = row.filter((c) => c);
      const rentRoll = main === "Residents" || main === "Leases" || main === "Units";
      const firstCol = row.findIndex((c) => c);
      const noHome = ![...homeCols, ...personCols].some((c) => c !== firstCol && row[c]);
      if (filled.length && (TOTAL.test(words(filled[0])) || (rentRoll && noHome && TOTAL_OF.test(words(filled[0]))))) {
        skipped++;
        return;
      }
      // A line with only a home on it is an empty home, not a new building.
      if (filled.length === 1 && bound.length > 2 && rentRoll && !(homeCols.includes(firstCol) && HOME_WORD.test(filled[0]))) {
        const [name, ...rest] = filled[0].replace(/^[-=>\s]+/, "").split(/\s+-\s+/);
        heading = { name: text(name), address: rest.length ? text(rest.join(" ")) : undefined };
        skipped++;
        return;
      }

      // Each field's clean value on this row. Phones and emails may have more than one column: the first filled wins.
      const got = new Map<FieldKey, Value>();
      for (const b of bound) {
        const raw = row[b.index];
        if (!raw || got.has(b.field!)) continue;
        const f = FIELD.get(b.field!)!;
        const c = clean(f, raw);
        // A rent roll's one Status column says Current for a resident and Vacant-Unrented for an empty home.
        const homeWord = !c.ok && f.key === "Residents.Resident status" ? listWord("Unit status", raw) : null;
        if (homeWord) {
          if (!got.has("Units.Status")) got.set("Units.Status", homeWord);
        } else if (c.ok) {
          if (c.value !== "") got.set(f.key, c.value);
        } else problems.add(c.why, f.tab ?? main, where, text(raw, 60), f.word);
      }
      const of = (tab: ImportTab) => {
        const out: Record<string, Value> = {};
        for (const [k, v] of got) if (k.startsWith(`${tab}.`)) out[k.slice(tab.length + 1)] = v;
        return out;
      };
      const s = (k: FieldKey) => (got.has(k) ? String(got.get(k)) : "");
      const sameRow = new Set<string>();

      // Landlord.
      const ownerVals = of("Owners");
      if (main !== "Owners" && s("link.landlord")) ownerVals["Owner name"] ??= s("link.landlord");
      let owner: Rec | undefined;
      const ownerName = String(ownerVals["Owner name"] ?? ownerVals["Entity / LLC"] ?? "");
      const ownerIdOnly = main !== "Owners" && !ownerName && ownerVals["Old system ID"] ? String(ownerVals["Old system ID"]) : "";
      if (main === "Owners" || ownerName) {
        if (!ownerName && !ownerVals["Old system ID"]) {
          if (main === "Owners") problems.add("noName", "Owners", where, filled.slice(0, 3).join(", "));
        } else {
          const names = [ownerVals["Old system ID"] ? `id:${ownerVals["Old system ID"]}` : "", ownerName ? `n:${norm(ownerName)}` : ""];
          owner = book.put("Owners", names, main === "Owners" ? ownerVals : { "Owner name": ownerName, ...(ownerVals["Old system ID"] ? { "Old system ID": ownerVals["Old system ID"] } : {}) }, {}, where, sameRow, main === "Owners");
        }
      }

      // Vendor.
      if (main === "Vendors") {
        const v = of("Vendors");
        const company = String(v["Company"] ?? "");
        if (!company && !v["Old system ID"]) problems.add("noName", "Vendors", where, filled.slice(0, 3).join(", "));
        else book.put("Vendors", [v["Old system ID"] ? `id:${v["Old system ID"]}` : "", company ? `n:${norm(company)}` : ""], v, {}, where, sameRow, true);
        return;
      }

      // Building.
      const pv = main === "Properties" || main === "Owners" ? of("Properties") : (() => {
        // Outside a buildings file, only the building's address parts are read from a row.
        const all = of("Properties");
        const out: Record<string, Value> = {};
        for (const c of ["Street address", "City", "State", "ZIP", "Property name"]) if (all[c] !== undefined) out[c] = all[c];
        return out;
      })();
      const addr = s("link.fullAddress") || (typeof pv["Street address"] === "string" && /,/.test(pv["Street address"]) ? String(pv["Street address"]) : "") || heading.address || "";
      const parts = addr ? splitAddress(addr) : {};
      if (parts.street && (!pv["Street address"] || pv["Street address"] === addr)) pv["Street address"] = parts.street;
      if (parts.city && !pv["City"]) pv["City"] = parts.city;
      if (parts.state && !pv["State"]) pv["State"] = parts.state;
      if (parts.zip && !pv["ZIP"]) pv["ZIP"] = parts.zip;
      const buildingName = s("link.building") || String(pv["Property name"] ?? "") || heading.name || "";
      if (buildingName) pv["Property name"] = buildingName;
      const street = String(pv["Street address"] ?? "");
      const zip = String(pv["ZIP"] ?? "");
      let building: Rec | undefined;
      if (main === "Owners" && owner && !street && buildingName) {
        // A landlords file that lists its buildings by name: linked once every file is read.
        ownedNames.push({ owner, cell: s("link.building"), where });
        return;
      }
      if (buildingName || street || pv["Old system ID"]) {
        const names = [
          main === "Properties" && pv["Old system ID"] ? `id:${pv["Old system ID"]}` : "",
          buildingName ? `n:${norm(buildingName)}` : "",
          street ? `a:${streetKey(street)}|${zip || norm(String(pv["City"] ?? ""))}` : "",
        ];
        // One file gives the ZIP or city and another does not: the same building, when only one fits.
        if (street && !book.find("Properties", names.filter(Boolean))) {
          const fits = book.onStreet(street, { name: buildingName, zip, city: String(pv["City"] ?? "") });
          if (fits.length === 1) names.push(fits[0].key);
        }
        building = book.put("Properties", names, pv, owner ? { landlord: owner.key } : {}, where, sameRow, main === "Properties");
        if (ownerIdOnly) ownerIds.push({ building, id: ownerIdOnly, where });
      } else if (main === "Properties") problems.add("noName", "Properties", where, filled.slice(0, 3).join(", "));
      if (main === "Properties" || main === "Owners") return;

      // Home.
      const uv = of("Units");
      const homeText = s("link.home") || parts.home || "";
      if (homeText) uv["Unit number"] = homeText;
      const people = splitNames(s("link.fullName"), lastFirst).filter((p) => !NOBODY.test(words(`${p.first} ${p.last}`)));
      const first = s("Residents.First name");
      const last = s("Residents.Last name");
      if (!people.length && (first || last) && !NOBODY.test(words(`${first} ${last}`))) people.push({ first, last });
      const anyLease = [...got.keys()].some((k) => k.startsWith("Leases."));
      let home: Rec | undefined;
      if (homeText || Object.keys(uv).length || people.length || anyLease) {
        if (!building) problems.add("noBuilding", people.length ? "Residents" : "Units", where, homeText || people.map((p) => `${p.first} ${p.last}`.trim()).join(", ") || filled.slice(0, 3).join(", "));
        else {
          const names = [main === "Units" && uv["Old system ID"] ? `id:${uv["Old system ID"]}` : "", `h:${building.key}|${homeKey(homeText)}`];
          home = book.put("Units", names, uv, { building: building.key }, where, sameRow, main === "Units");
        }
      }
      if (main === "Units") return;

      // Residents.
      const rv = of("Residents");
      const placed: Links = { building: building?.key, home: home?.key };
      const keys: string[] = [];
      if (!people.length) {
        if (rv["Old system ID"] || rv["Phone"] || rv["Email"]) problems.add("noName", "Residents", where, String(rv["Phone"] ?? rv["Email"] ?? rv["Old system ID"]));
      }
      people.forEach((p, n) => {
        // Only the first person named on a row gets the row's phone, email, status and ids.
        const mine: Record<string, Value> = n === 0 ? { ...rv } : {};
        if (p.first) mine["First name"] = text(p.first);
        if (p.last) mine["Last name"] = text(p.last);
        const who = norm(`${p.first} ${p.last}`);
        const names = [n === 0 && rv["Old system ID"] ? `id:${rv["Old system ID"]}` : "", `p:${home?.key ?? building?.key ?? ""}|${who}`];
        const r = book.put("Residents", names, mine, placed, where, sameRow, true);
        keys.push(r.key);
      });

      // Lease.
      if (anyLease && home) {
        const lv = of("Leases");
        const onLease = people.map((p) => `${p.first} ${p.last}`.trim()).filter(Boolean);
        // An empty home's rent of 0.00 is not a lease: someone is on it, or it has a start or an id of its own.
        if (!onLease.length && !lv["Start date"] && !lv["Old system ID"]) return;
        if (onLease.length) lv["Residents on lease"] = text(onLease.join(", "));
        const names = [lv["Old system ID"] ? `id:${lv["Old system ID"]}` : "", `l:${home.key}|${lv["Start date"] ?? ""}|${keys[0] ?? ""}`];
        // Roommates on rows of their own share one lease: the same home and start, and no second, different rent. Two
        // leases there would count the rent twice. Rooms rented one by one have their own rents or lease ids, and stay apart.
        const shared = !book.find("Leases", names) && !lv["Old system ID"] && lv["Start date"] ? book.sharedLease(home.key, lv) : undefined;
        if (shared) {
          const had = String(shared.values["Residents on lease"] ?? "");
          if (onLease.length) shared.values["Residents on lease"] = text([had, ...onLease].filter(Boolean).join(", "));
          delete lv["Residents on lease"];
          if (!lv["Monthly rent ($)"]) delete lv["Monthly rent ($)"];
          else if (!shared.values["Monthly rent ($)"]) delete shared.values["Monthly rent ($)"];
          names.unshift(shared.key);
        }
        book.put("Leases", names, lv, { ...placed, people: keys }, where, sameRow, main === "Leases" && !shared);
      }
    });
  }

  // Every building with its landlord.
  for (const { building, id, where } of ownerIds) {
    const owner = book.find("Owners", [`id:${id}`]);
    if (owner) book.own(building, owner, where);
    else problems.add("landlordNotFound", "Properties", where, `${label(building)}: ${id}`);
  }
  const isBuilding = (piece: string) => !!book.find("Properties", [`n:${norm(piece)}`]);
  for (const { owner, cell, where } of ownedNames) {
    for (const piece of splitBuildings(cell, isBuilding)) {
      const parts = splitAddress(piece);
      const names = [`n:${norm(piece)}`, parts.street && parts.zip ? `a:${streetKey(parts.street)}|${parts.zip}` : ""].filter(Boolean);
      const found = book.find("Properties", names);
      if (found) book.own(found, owner, where);
      else {
        const values: Record<string, Value> = { "Property name": text(piece) };
        if (parts.zip && parts.street) Object.assign(values, { "Street address": parts.street, ...(parts.city ? { City: parts.city } : {}), State: parts.state!, ZIP: parts.zip });
        book.put("Properties", names, values, { landlord: owner.key }, where, new Set());
      }
    }
  }
  const owned = new Set<string>();
  for (const b of book.records.Properties.values()) {
    if (b.links.landlord) owned.add(b.links.landlord);
    else problems.add("noLandlord", "Properties", b.from, label(b));
  }
  for (const o of book.records.Owners.values()) if (!owned.has(o.key)) problems.add("landlordAlone", "Owners", o.from, label(o));

  // Who the agents could not reach: residents with no phone and no email, alone in their home or with nobody in it who
  // has one. A household reached through one person's phone is reachable.
  const reached = new Set<string>();
  for (const r of book.records.Residents.values()) if ((r.values["Phone"] || r.values["Email"]) && r.links.home) reached.add(r.links.home);
  for (const r of book.records.Residents.values()) {
    if (r.values["Phone"] || r.values["Email"] || (r.links.home && reached.has(r.links.home))) continue;
    problems.add("noReach", "Residents", r.from, label(r));
  }

  return { records: book.records, problems: problems.list(), dropped, rows, skipped };
}

export interface Preview {
  counts: Record<ImportTab, number>;
  /** Buildings that have their landlord, and for the first look: each building's landlord, each landlord's buildings. */
  withLandlord: number;
  landlordOf: Record<string, string>;
  buildingsOf: Record<string, number>;
  samples: Record<ImportTab, Rec[]>;
  problems: Problem[];
  dropped: Dropped[];
  rows: number;
  skipped: number;
}

export function preview(p: Portfolio, n = 5): Preview {
  const counts = {} as Record<ImportTab, number>;
  const samples = {} as Record<ImportTab, Rec[]>;
  for (const t of IMPORT_TABS) {
    counts[t] = p.records[t].size;
    samples[t] = [...p.records[t].values()].slice(0, n);
  }
  let withLandlord = 0;
  const landlordOf: Record<string, string> = {};
  const buildingsOf: Record<string, number> = {};
  for (const b of p.records.Properties.values()) {
    const o = b.links.landlord ? p.records.Owners.get(b.links.landlord) : undefined;
    if (!o) continue;
    withLandlord++;
    landlordOf[b.key] = label(o);
    buildingsOf[o.key] = (buildingsOf[o.key] ?? 0) + 1;
  }
  return { counts, withLandlord, landlordOf, buildingsOf, samples, problems: p.problems, dropped: p.dropped, rows: p.rows, skipped: p.skipped };
}
