/** Where the main menu goes, for one property manager. The map can also show every manager at once. */
export interface MenuLinks {
  board: string;
  map: string;
  landlords: string;
  list: string;
  leasing: string;
  people: string;
}

export function menuLinks(pm: string, mapPm: string = pm): MenuLinks {
  const q = `?pm=${encodeURIComponent(pm)}`;
  return {
    board: `/world${q}`,
    map: `/world/map?pm=${encodeURIComponent(mapPm)}`,
    landlords: `/world/landlords${q}`,
    list: `/world/list${q}`,
    leasing: `/world/leasing${q}`,
    people: `/world/people${q}`,
  };
}
