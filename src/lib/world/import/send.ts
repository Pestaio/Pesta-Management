import { TABS } from "@/contracts/ops";
import { label, type Portfolio, type Rec } from "./build";
import { IMPORT_TABS, TAB_WORD, type ImportTab } from "./fields";
import type { Value } from "./clean";
import { xlsx, type Cell } from "./xlsx";

// The checked portfolio, ready to go: the package World sends to the console's import endpoint (docs/console-asks.md
// item 31), and the same records as an Excel workbook for people. Pure, and safe in the browser. Makes no ids: the
// console gives every record its id when it keeps it. Records point at each other by a ref that only means something
// inside one package, made from the record's own words, so the same files always give the same refs.

export const PACKAGE_VERSION = 1;

export interface PackageRecord {
  ref: string;
  /** Schema column to value, in the schema's own column names. Never an id column: the console gives those. */
  values: Record<string, Value>;
  /** Refs of the records this one belongs to. */
  links: { landlord?: string; building?: string; home?: string; residents?: string[] };
}

export interface PortfolioPackage {
  version: typeof PACKAGE_VERSION;
  schema: "Pesta Property Operations";
  /** The client's slug in the voice console. */
  client: string;
  made: string;
  counts: Record<ImportTab, number>;
  records: Record<ImportTab, PackageRecord[]>;
  /** Columns left out because they are never kept, by file. */
  leftOut: { file: string; sheet: string; header: string }[];
}

const PREFIX: Record<ImportTab, string> = { Owners: "o", Properties: "p", Units: "u", Residents: "r", Leases: "l", Vendors: "v" };

/** FNV-1a, 32 bits, in base 36: short and stable. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, "0");
}

/** Each record's ref, unique in its tab. */
function refsOf(p: Portfolio): Record<ImportTab, Map<string, string>> {
  const out = {} as Record<ImportTab, Map<string, string>>;
  for (const t of IMPORT_TABS) {
    const m = new Map<string, string>();
    const used = new Set<string>();
    for (const key of p.records[t].keys()) {
      const base = `${PREFIX[t]}-${hash(key)}`;
      let ref = base;
      for (let k = 2; used.has(ref); k++) ref = `${base}-${k}`;
      used.add(ref);
      m.set(key, ref);
    }
    out[t] = m;
  }
  return out;
}

/** Schema id columns are filled by the console, never by the file. "Old system ID" is the old system's own id, and stays. */
const isIdColumn = (tab: ImportTab, col: string) => {
  const c = (TABS[tab].columns as Record<string, { type: string }>)[col];
  return col === TABS[tab].key || c?.type === "id";
};

export function portfolioPackage(p: Portfolio, client: string, now: Date): PortfolioPackage {
  const refs = refsOf(p);
  const records = {} as Record<ImportTab, PackageRecord[]>;
  const counts = {} as Record<ImportTab, number>;
  for (const t of IMPORT_TABS) {
    records[t] = [...p.records[t].values()].map((r) => {
      const values: Record<string, Value> = {};
      for (const [col, v] of Object.entries(r.values)) if (!isIdColumn(t, col)) values[col] = v;
      const links: PackageRecord["links"] = {};
      if (r.links.landlord) links.landlord = refs.Owners.get(r.links.landlord);
      if (r.links.building) links.building = refs.Properties.get(r.links.building);
      if (r.links.home) links.home = refs.Units.get(r.links.home);
      if (r.links.people?.length) links.residents = r.links.people.map((k) => refs.Residents.get(k)).filter((x): x is string => !!x);
      return { ref: refs[t].get(r.key)!, values, links };
    });
    counts[t] = records[t].length;
  }
  return {
    version: PACKAGE_VERSION,
    schema: "Pesta Property Operations",
    client,
    made: now.toISOString(),
    counts,
    records,
    leftOut: p.dropped.map((d) => ({ file: d.file, sheet: d.sheet, header: d.header })),
  };
}

/** Plain words for the columns that say where a record belongs, in the workbook. */
const LINK_COLUMNS: Record<ImportTab, { word: string; of: (r: Rec, p: Portfolio) => string }[]> = {
  Owners: [],
  Properties: [{ word: "Landlord", of: (r, p) => name(p, "Owners", r.links.landlord) }],
  Units: [{ word: "Building", of: (r, p) => name(p, "Properties", r.links.building) }],
  Residents: [
    { word: "Building", of: (r, p) => name(p, "Properties", r.links.building) },
    { word: "Home", of: (r, p) => name(p, "Units", r.links.home) },
  ],
  Leases: [
    { word: "Building", of: (r, p) => name(p, "Properties", r.links.building) },
    { word: "Home", of: (r, p) => name(p, "Units", r.links.home) },
  ],
  Vendors: [],
};

function name(p: Portfolio, tab: ImportTab, key: string | undefined): string {
  const r = key ? p.records[tab].get(key) : undefined;
  return r ? label(r) : "";
}

/** The workbook's sheets: one per kind of record that has any, in the schema's column order, ids left out. */
export function packageSheets(p: Portfolio): { name: string; rows: Cell[][] }[] {
  const out: { name: string; rows: Cell[][] }[] = [];
  for (const t of IMPORT_TABS) {
    const list = [...p.records[t].values()];
    if (!list.length) continue;
    const used = new Set(list.flatMap((r) => Object.keys(r.values)));
    const cols = Object.keys(TABS[t].columns).filter((c) => used.has(c) && !isIdColumn(t, c));
    const links = LINK_COLUMNS[t];
    const word = TAB_WORD[t].many;
    out.push({
      name: word.charAt(0).toUpperCase() + word.slice(1),
      rows: [[...links.map((l) => l.word), ...cols], ...list.map((r) => [...links.map((l) => l.of(r, p)), ...cols.map((c) => r.values[c])])],
    });
  }
  return out;
}

/** The checked portfolio as an Excel file. */
export function packageWorkbook(p: Portfolio): Uint8Array {
  return xlsx(packageSheets(p));
}
