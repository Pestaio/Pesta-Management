// The town as the board sees it. This is a view model: it holds no sheet column names and no status words.
// Sources (FixtureSource now, SheetSource and ConsoleSource later) map their rows into it in src/lib/world/map/.

/** How a unit shows as a window. "unknown" means the data has no usable status: shown as missing, never guessed. */
export type WindowState = "occupied" | "forRent" | "movingIn" | "down" | "unknown";

export const WINDOW_STATES: readonly WindowState[] = ["occupied", "forRent", "movingIn", "down", "unknown"];

/** One character per window state, so a building's windows travel to the browser as one short string. */
export const WINDOW_CODE: Record<WindowState, string> = { occupied: "o", forRent: "r", movingIn: "m", down: "d", unknown: "u" };
export const CODE_WINDOW: Record<string, WindowState> = { o: "occupied", r: "forRent", m: "movingIn", d: "down", u: "unknown" };

export type BuildingSize = "house" | "block" | "tower";

export interface WorldBuilding {
  id: string;
  districtId: string;
  /** Street address as written in the data. */
  address: string;
  /** One character per unit, in unit order: see WINDOW_CODE. */
  windows: string;
  /** Year built, when the data has it. */
  yearBuilt: number | null;
}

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

/** A house holds up to 4 homes, a block up to 49, a tower 50 or more. */
export function sizeOf(units: number): BuildingSize {
  if (units <= 4) return "house";
  if (units < 50) return "block";
  return "tower";
}
