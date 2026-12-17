// The town as the board sees it. This is a view model: it holds no sheet column names and no status words.
// Sources (FixtureSource now, SheetSource and ConsoleSource later) map their rows into it in src/lib/world/map/.

/** How a unit shows as a window. "unknown" means the data has no usable status: shown as missing, never guessed. */
export type WindowState = "occupied" | "forRent" | "movingIn" | "down" | "unknown";

export const WINDOW_STATES: readonly WindowState[] = ["occupied", "forRent", "movingIn", "down", "unknown"];

/** One character per window state, so a building's windows travel to the browser as one short string. */
export const WINDOW_CODE: Record<WindowState, string> = { occupied: "o", forRent: "r", movingIn: "m", down: "d", unknown: "u" };
export const CODE_WINDOW: Record<string, WindowState> = { o: "occupied", r: "forRent", m: "movingIn", d: "down", u: "unknown" };

/**
 * What kind of property it is, as the data says. null when the data does not say: the board then draws it by door count
 * alone and the card says the type is missing, never a guess. The sheet's own words map to these in src/lib/world/map/.
 */
export type PropertyKind = "singleFamily" | "smallMultifamily" | "townhomes" | "multifamily";

export const KIND_LABEL: Record<PropertyKind, string> = {
  singleFamily: "Single family",
  smallMultifamily: "Duplex to fourplex",
  townhomes: "Townhomes",
  multifamily: "Multifamily",
};

/**
 * How a building is drawn. Picked from the kind and the door count, so the size on the board always matches the doors:
 * house (1 door), plex (2 to 4), row (townhomes), walkup (up to 4 floors), midrise (5 to 12), highrise (13 and up).
 */
export type Archetype = "house" | "plex" | "row" | "walkup" | "midrise" | "highrise";

export interface WorldBuilding {
  id: string;
  districtId: string;
  kind: PropertyKind | null;
  /** Street address as written in the data. */
  address: string;
  /** Where it is, as the data has it. Any part can be missing. */
  place: Place;
  /** One character per unit, in unit order: see WINDOW_CODE. */
  windows: string;
  /** Year built, when the data has it. */
  yearBuilt: number | null;
}

export interface Place {
  city: string | null;
  /** Two letter state code. */
  state: string | null;
  zip: string | null;
  /** Exact position, only when the data (or a geocode stored in it) has one. */
  lat: number | null;
  lng: number | null;
}

export const NO_PLACE: Place = { city: null, state: null, zip: null, lat: null, lng: null };

export interface WorldDistrict {
  id: string;
  /** The landlord's display name. */
  name: string;
  buildingIds: string[];
}

export interface WorldManager {
  id: string;
  name: string;
}

export interface WorldTown {
  orgId: string;
  /** The town's manager. For the company view this is the company itself. */
  manager: WorldManager;
  /** IANA time zone of the town, when the data has it. Drives day and night. */
  timeZone: string | null;
  districts: WorldDistrict[];
  buildings: WorldBuilding[];
}

export type WindowCounts = Record<WindowState, number> & { total: number };

export function countWindows(windows: string): WindowCounts {
  const c: WindowCounts = { occupied: 0, forRent: 0, movingIn: 0, down: 0, unknown: 0, total: windows.length };
  for (let i = 0; i < windows.length; i++) c[CODE_WINDOW[windows[i]] ?? "unknown"]++;
  return c;
}

export function addCounts(a: WindowCounts, b: WindowCounts): WindowCounts {
  return {
    occupied: a.occupied + b.occupied,
    forRent: a.forRent + b.forRent,
    movingIn: a.movingIn + b.movingIn,
    down: a.down + b.down,
    unknown: a.unknown + b.unknown,
    total: a.total + b.total,
  };
}

export const EMPTY_COUNTS: WindowCounts = { occupied: 0, forRent: 0, movingIn: 0, down: 0, unknown: 0, total: 0 };

/**
 * A building's card details: units and residents, leases, work orders, emergencies, rent ledger, recent activity.
 * Each part is a plain table the source fills from its own records, with words already in plain English. A part the
 * data does not have stays out of the list; the card then says what is missing. Never a made-up row.
 */
export interface DetailColumn {
  label: string;
  /** Numbers, amounts and dates: drawn in the number font and right aligned. */
  numeric?: boolean;
}

export interface DetailSection {
  key: "units" | "leases" | "workOrders" | "emergencies" | "rent" | "activity";
  title: string;
  columns: DetailColumn[];
  rows: { id: string; cells: (string | null)[] }[];
  /** What to say when there are no rows, for example "No open work orders". */
  empty: string;
}

export interface BuildingDetail {
  sections: DetailSection[];
}
