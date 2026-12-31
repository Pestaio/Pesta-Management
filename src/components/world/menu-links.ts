/** Where the main menu goes, for one property manager. The map can also show every manager at once. */
export interface MenuLinks {
  board: string;
  conversations: string;
  map: string;
  landlords: string;
  list: string;
  leasing: string;
  results: string;
  reports: string;
  residents: string;
  repairs: string;
  emergency: string;
  rent: string;
  vendors: string;
  people: string;
}

/** A link that keeps the property manager being looked at, so the way back leads to the same town. */
export function withPm(href: string, pm: string | null | undefined): string {
  return pm ? `${href}${href.includes("?") ? "&" : "?"}pm=${encodeURIComponent(pm)}` : href;
}

export function menuLinks(pm: string, mapPm: string = pm): MenuLinks {
  const q = `?pm=${encodeURIComponent(pm)}`;
  return {
    board: `/world${q}`,
    conversations: `/world/conversations${q}`,
    map: `/world/map?pm=${encodeURIComponent(mapPm)}`,
    landlords: `/world/landlords${q}`,
    list: `/world/list${q}`,
    leasing: `/world/leasing${q}`,
    results: `/world/results${q}`,
    reports: `/world/reports${q}`,
    residents: `/world/residents${q}`,
    repairs: `/world/repairs${q}`,
    emergency: `/world/emergency${q}`,
    rent: `/world/rent${q}`,
    vendors: `/world/vendors${q}`,
    people: `/world/people${q}`,
  };
}

/**
 * A real client's World opens the places its data fills today. The other places of a full portfolio stay in the menu
 * as faint ghosts, in their usual spot, so the client sees the whole World and where it grows. A ghost is no link and
 * says nothing: it lights up when the voice console sends what it needs.
 */
export const CLIENT_KEYS: (keyof MenuLinks)[] = ["board", "conversations", "results", "reports", "list", "landlords", "residents", "repairs", "rent", "vendors", "emergency", "leasing", "map", "people"];
