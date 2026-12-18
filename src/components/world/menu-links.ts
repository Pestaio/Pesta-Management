/** Where the main menu goes, for one property manager. The map can also show every manager at once. */
export interface MenuLinks {
  board: string;
  /** The board with Town Hall's card open: the office's briefing. */
  hall: string;
  map: string;
  landlords: string;
  list: string;
  leasing: string;
  results: string;
  residents: string;
  repairs: string;
  rent: string;
  vendors: string;
  people: string;
}

export function menuLinks(pm: string, mapPm: string = pm): MenuLinks {
  const q = `?pm=${encodeURIComponent(pm)}`;
  return {
    board: `/world${q}`,
    hall: `/world${q}&hall=1`,
    map: `/world/map?pm=${encodeURIComponent(mapPm)}`,
    landlords: `/world/landlords${q}`,
    list: `/world/list${q}`,
    leasing: `/world/leasing${q}`,
    results: `/world/results${q}`,
    residents: `/world/residents${q}`,
    repairs: `/world/repairs${q}`,
    rent: `/world/rent${q}`,
    vendors: `/world/vendors${q}`,
    people: `/world/people${q}`,
  };
}
