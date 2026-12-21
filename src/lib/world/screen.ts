import "server-only";
import { cookies } from "next/headers";
import type { ThemeChoice } from "@/components/world/ThemeToggle";
import type { ScreenLinks, WorldView } from "@/components/world/TownHeader";
import type { WorldManager, WorldTown } from "./model";

export async function themeChoice(): Promise<ThemeChoice> {
  const t = (await cookies()).get("w-theme")?.value;
  return t === "light" || t === "dark" ? t : "auto";
}

/** The map can show every manager at once. Board and list show one town at a time (the company board comes later). */
export const ALL_MANAGERS = "all";

/** Links for the header. base is the board path; the map and the list sit at base/map and base/list. */
export function screenLinks(base: string, managers: WorldManager[], current: string, view: WorldView): ScreenLinks {
  const q = (pm: string) => `?pm=${encodeURIComponent(pm)}`;
  const here = view === "board" ? base : `${base}/${view}`;
  // Leaving the company map for a board or list lands on the first manager's town.
  const one = current === ALL_MANAGERS ? (managers[0]?.id ?? "") : current;
  const options = managers.map((m) => ({ id: m.id, name: m.name, href: `${here}${q(m.id)}` }));
  if (view === "map" && managers.length > 1) options.unshift({ id: ALL_MANAGERS, name: "All managers", href: `${here}${q(ALL_MANAGERS)}` });
  return {
    board: `${base}${q(one)}`,
    real: `${base}/real${q(one)}`,
    map: `${base}/map${q(current)}`,
    list: `${base}/list${q(one)}`,
    managers: options,
  };
}

/** One town holding every manager's buildings, for the company map. Landlords stay per manager. */
export function companyTown(towns: WorldTown[], orgId: string): WorldTown {
  return {
    orgId,
    manager: { id: ALL_MANAGERS, name: "All managers" },
    timeZone: null,
    districts: towns.flatMap((t) => t.districts),
    buildings: towns.flatMap((t) => t.buildings),
  };
}
