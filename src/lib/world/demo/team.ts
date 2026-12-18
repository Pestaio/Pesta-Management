// DEMO DATA. Who works each building, made up.
//   In-house team: per building (a maintenance tech and a leasing agent from the area's team, and the property manager).
//   Vendors: per area and trade. One vendor covers every building in its city for its trade, whoever the landlord is,
//   the way the console's Vendor record covers a list of properties (or all of them).
//   Agents: Joy, Sarah and Mike, who answer every channel in the console.
import type { CalendarKind, TeamView } from "../model";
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

/** The trades that have an area vendor (handyman work stays with the building's tech). */
export const VENDOR_TRADES = Object.keys(VENDOR_TAIL);

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A demo vendor's ID: one vendor per trade and city, like the console's Vendor ID. Trades have no dashes. */
export function vendorId(city: string, trade: string): string {
  return `v-${trade}-${slug(city)}`;
}

export function vendorIdParts(id: string): { trade: string; citySlug: string } | null {
  const m = /^v-([a-z]+)-([a-z0-9-]+)$/.exec(id);
  return m && VENDOR_TAIL[m[1]] ? { trade: m[1], citySlug: m[2] } : null;
}
export const citySlug = slug;

export type PaperState = "ok" | "soon" | "expired";
const DAY = 86_400_000;

/**
 * DEMO DATA. A vendor's insurance and license end dates, counted from today so the demo stays current. Most are good
 * for months; about one in ten runs out within a month and one in twenty has run out (the Operations template keeps
 * this as Vendors, Insurance status).
 */
export function vendorPapers(city: string, trade: string, now: number): { insurance: { until: number; state: PaperState }; license: { until: number; state: PaperState } } {
  const r = seeded(`papers:${city}:${trade}`);
  const today = Math.floor(now / DAY) * DAY;
  const x = r();
  const ins = x < 0.05 ? -Math.floor(3 + r() * 40) : x < 0.15 ? Math.floor(4 + r() * 25) : Math.floor(45 + r() * 320);
  const lic = Math.floor(60 + r() * 640);
  const state = (d: number): PaperState => (d < 0 ? "expired" : d <= 30 ? "soon" : "ok");
  return { insurance: { until: today + ins * DAY, state: state(ins) }, license: { until: today + lic * DAY, state: state(lic) } };
}

/** Whether the office can give this vendor a new job: not when their insurance has run out. */
export function canTakeNewJobs(city: string, trade: string, now: number): boolean {
  return vendorPapers(city, trade, now).insurance.state !== "expired";
}

/** The area's leasing agents: the people who show homes in a city. */
export function areaLeasing(city: string): string[] {
  return areaStaff(city).leasing;
}

/** A showing agent's demo ID: their city and name. */
export function showingAgentId(city: string, name: string): string {
  return `sa-${slug(city)}-${slug(name)}`;
}

/**
 * DEMO DATA. The calendar each showing agent connected in the console, so Sarah can book them. Most use Google
 * Calendar, some Outlook, a few Apple Calendar or Calendly, and about one in six has not connected one yet: Sarah cannot
 * book them, and the office picks someone else.
 */
export function demoCalendar(city: string, name: string): { kind: CalendarKind | null; connected: boolean } {
  const r = seeded(`cal6:${city}:${name}`);
  const x = r();
  if (x < 0.17) return { kind: null, connected: false };
  const y = r();
  return { kind: y < 0.66 ? "google" : y < 0.86 ? "microsoft" : y < 0.94 ? "apple" : "calendly", connected: true };
}

/** Every showing agent in a manager's town, by city: the two leasing agents of each city the town has buildings in. */
export function townShowingAgents(managerId: string): { id: string; name: string; city: string }[] {
  const t = demoTown(managerId);
  if (!t) return [];
  const cities = [...new Set(t.town.buildings.map((b) => b.place.city ?? "").filter(Boolean))].sort();
  const seen = new Set<string>();
  const out: { id: string; name: string; city: string }[] = [];
  for (const city of cities)
    for (const name of areaLeasing(city)) {
      const id = showingAgentId(city, name);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name, city });
    }
  return out;
}
