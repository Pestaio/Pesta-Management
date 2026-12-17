// DEMO DATA. Who works each building, made up.
//   In-house team: per building (a maintenance tech and a leasing agent from the area's team, and the property manager).
//   Vendors: per area and trade. One vendor covers every building in its city for its trade, whoever the landlord is,
//   the way the console's Vendor record covers a list of properties (or all of them).
//   Agents: Joy, Sarah and Mike, who answer every channel in the console.
import type { TeamView } from "../model";
import { personName, pick, seeded, demoTown, type DemoProperty } from "./portfolio";

/** The console's trades (app-pesta-io src/lib/trade-scenarios.ts TRADES), in plain words. */
export const TRADE_WORD: Record<string, string> = {
  gas: "Gas",
  plumbing: "Plumbing",
  electrical: "Electrical",
  hvac: "Heating and cooling",
  appliance: "Appliances",
  locks: "Locks",
  roofing: "Roofing",
  pest: "Pest control",
  handyman: "Handyman",
  general: "General",
};
const VENDOR_TAIL: Record<string, string> = {
  gas: "Gas Service",
  plumbing: "Plumbing",
  electrical: "Electric",
  hvac: "Heating and Air",
  appliance: "Appliance Repair",
  locks: "Lock and Key",
  roofing: "Roofing",
  pest: "Pest Control",
};
const VENDOR_HEAD = ["Coastline", "Bright Star", "Keystone", "Northside", "Blue Ridge", "Allpro", "Sunrise", "Liberty", "Metro", "Evergreen", "Patriot", "Clearwater", "Five Point", "Lone Oak", "Ace High", "True North"];

export const AGENTS: TeamView["agents"] = [
  { name: "Joy", role: "Front desk and maintenance calls" },
  { name: "Sarah", role: "Leasing and new leads" },
  { name: "Mike", role: "Emergencies and after hours" },
];

/** The vendor for a trade in a city. Handyman work goes to the building's own tech, so it has no vendor. */
export function areaVendor(city: string, trade: string): string | null {
  if (!VENDOR_TAIL[trade]) return null;
  const r = seeded(`vendor:${city}:${trade}`);
  return `${pick(r, VENDOR_HEAD)} ${VENDOR_TAIL[trade]}`;
}

/** The area's in-house people: three techs and two leasing agents per city. */
function areaStaff(city: string) {
  const r = seeded(`staff:${city}`);
  return { techs: [personName(r), personName(r), personName(r)], leasing: [personName(r), personName(r)] };
}

export function buildingStaff(p: DemoProperty) {
  const city = p.building.place.city ?? "";
  const s = areaStaff(city);
  const r = seeded(`crew:${p.building.id}`);
  return { tech: pick(r, s.techs), leasing: pick(r, s.leasing) };
}

/** How many buildings, and for how many landlords, the area's vendors cover in this town. */
const reach = new Map<string, Map<string, { buildings: number; landlords: Set<string> }>>();
function areaReach(managerId: string, city: string) {
  let byCity = reach.get(managerId);
  const t = demoTown(managerId);
  if (!byCity && t) {
    byCity = new Map();
    for (const b of t.town.buildings) {
      const c = b.place.city ?? "";
      const e = byCity.get(c) ?? { buildings: 0, landlords: new Set<string>() };
      e.buildings++;
      e.landlords.add(b.districtId);
      byCity.set(c, e);
    }
    reach.set(managerId, byCity);
  }
  return byCity?.get(city) ?? { buildings: 0, landlords: new Set<string>() };
}

export function demoTeam(p: DemoProperty, managerId: string, managerName: string): TeamView {
  const city = p.building.place.city ?? "";
  const crew = buildingStaff(p);
  const area = areaReach(managerId, city);
  const vendors = Object.keys(VENDOR_TAIL).map((trade) => ({ name: areaVendor(city, trade)!, trade: TRADE_WORD[trade], buildings: area.buildings, landlords: area.landlords.size }));
  return {
    staff: [
      { name: managerName, role: "Property manager" },
      { name: crew.tech, role: "Maintenance tech, in house" },
      { name: crew.leasing, role: "Leasing agent, in house" },
    ],
    agents: AGENTS,
    vendors,
  };
}
