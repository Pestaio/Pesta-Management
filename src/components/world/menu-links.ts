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
