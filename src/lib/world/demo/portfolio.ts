// DEMO DATA. Made up to show how Pesta World works, for the made-up company "Pesta Property Management".
// Every name, address, amount and event here is invented. The screens say so wherever this data shows.
// Seeded, so the same building always has the same homes, residents and history.
import type { MediaKind } from "../media";
import { WINDOW_CODE, type LeasingRules, type ShowingAction, type AccessChange, type BillAction, type PortalKind, type ResidentAskKind, type AfterLive, type FixProblem, type VendorStep, type VendorAlerts, type PropertyKind, type WindowState, type WorldBuilding, type WorldDistrict, type WorldManager, type WorldTown } from "../model";
import { METRO, REGION, REGION_ZONE, rng } from "../places";

export const DEMO_ORG = "demo-org";
export const DEMO_COMPANY = "Pesta Property Management";

/** 5 managers. Pesta Property Management has 11 landlords, 31 properties and 6,001 homes; the other four have 20 landlords each. */
export const DEMO_MANAGERS: WorldManager[] = [
  { id: "pm-1", name: DEMO_COMPANY },
  { id: "pm-2", name: "Dana Brooks" },
  { id: "pm-3", name: "Marcus Reed" },
  { id: "pm-4", name: "Priya Nair" },
  { id: "pm-5", name: "Owen Castillo" },
];
const PROPERTIES = [0, 762, 762, 762, 762];
const DOORS = 5000;
const LANDLORDS = 20;

const LANDLORD_A = ["Cedar", "Harbor", "Juniper", "Summit", "Willow", "Granite", "Bayside", "Meadow", "Copper", "Northgate", "Sierra", "Lakeview", "Redwood", "Stonebridge", "Magnolia", "Silver Oak", "Bluebird", "Highland", "Sunset", "Ironwood"];
const LANDLORD_B = ["Holdings", "Homes", "Rentals", "Property Group", "Family Trust", "Residential", "Investments", "Living", "Estates", "Partners"];
const STREETS = ["Maple", "Oak", "Pine", "Elm", "Cedar", "Walnut", "Birch", "Laurel", "Sycamore", "Hillcrest", "Park", "Lake", "River", "Sunset", "Mission", "Grand", "Lincoln", "Jefferson", "Franklin", "Highland", "Orchard", "Willow", "Spring", "Valley", "Ridge"];
const SUFFIX = ["St", "Ave", "Blvd", "Dr", "Ln", "Way", "Ct", "Pl", "Rd"];
const FIRST = ["Ava", "Liam", "Mia", "Noah", "Zoe", "Ethan", "Leah", "Mateo", "Nora", "Caleb", "Ivy", "Jonah", "Elena", "Owen", "Grace", "Diego", "Hannah", "Isaac", "Maya", "Lucas", "Ruby", "Andre", "Clara", "Theo", "Sofia", "Malik", "Julia", "Ezra", "Naomi", "Felix"];
const LAST = ["Alvarez", "Bennett", "Chen", "Dawson", "Ellis", "Foster", "Garcia", "Hughes", "Ibarra", "Jensen", "Kim", "Lawson", "Morales", "Nguyen", "Okafor", "Patel", "Quinn", "Ramirez", "Shah", "Turner", "Underwood", "Vasquez", "Whitaker", "Young", "Zimmer", "Brooks", "Carter", "Delgado", "Monroe", "Sato"];

export const pick = <T>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length)];
export const personName = (r: () => number) => `${pick(r, FIRST)} ${pick(r, LAST)}`;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export const seeded = (key: string) => rng(hash(key));

export interface DemoUnit {
  label: string;
  state: WindowState;
  beds: number;
  rent: number;
}

export interface DemoProperty {
  building: WorldBuilding;
  landlord: string;
  units: DemoUnit[];
  /** Set when someone added it in the app: only what they entered is shown, nothing made up. */
  added?: { at: number; by: string };
}

/** Home labels the way buildings number them: Home, A to D, 1 to n, or floor and door (101, 102, 201). */
export function unitLabels(kind: PropertyKind, count: number): string[] {
  const perFloor = count <= 4 ? count : Math.min(12, Math.max(4, Math.ceil(count / Math.max(3, Math.ceil(count / 10)))));
  return Array.from({ length: count }, (_, i) =>
    kind === "singleFamily" ? "Home" : kind === "smallMultifamily" ? String.fromCharCode(65 + i) : kind === "townhomes" ? String(i + 1) : `${Math.floor(i / perFloor) + 1}${String((i % perFloor) + 1).padStart(2, "0")}`,
  );
}

/** Units for one property: labels, beds, rent and status, all from the property's own seed. */
function makeUnits(id: string, kind: PropertyKind, count: number, baseRent: number): DemoUnit[] {
  const r = seeded(`units:${id}`);
  const labels = unitLabels(kind, count);
  const out: DemoUnit[] = [];
  for (let i = 0; i < count; i++) {
    const label = labels[i];
    const beds = kind === "singleFamily" ? 3 + Math.floor(r() * 2) : kind === "townhomes" ? 2 + Math.floor(r() * 2) : 1 + Math.floor(r() * 3);
    const rent = Math.round((baseRent * (0.75 + beds * 0.18) * (0.92 + r() * 0.16)) / 25) * 25;
    const s = r();
    const state: WindowState = s < 0.928 ? "occupied" : s < 0.966 ? "forRent" : s < 0.982 ? "movingIn" : s < 0.996 ? "down" : "unknown";
    out.push({ label, state, beds, rent });
  }
  return out;
}

const RENT_BASE: Record<string, number> = { CA: 2300, TX: 1450, GA: 1500, NC: 1400, TN: 1450, FL: 1800, AZ: 1450, CO: 1750, NV: 1450, UT: 1500, WA: 2000, NY: 2900, MA: 2600, PA: 1600, IL: 1650, OH: 1150 };

interface DemoTown {
  town: WorldTown;
  byId: Map<string, DemoProperty>;
}
// One copy per server process. Next bundles pages, server functions and route handlers apart; on globalThis they all
// see the same demo towns, so a building added in the app is the same building the voice console's events land on.
/** Who the office picked for a job, by job key. */
export interface DemoPick {
  name: string;
  role: "vendor" | "inHouse";
  by: string;
  at: number;
}
/** What the office did to a vendor bill, by bill key, oldest first. role: who tapped (the landlord in their portal, or the office). */
export interface DemoBillMark {
  action: BillAction;
  by: string;
  at: number;
  role?: "office" | "landlord";
}

/** A landlord's answer on a repair cost waiting for them: yes, or call me first. */
export interface DemoOwnerAnswer {
  answer: "yes" | "callMe";
  by: string;
  at: number;
}
/**
 * A step on a job after the seeded story: the vendor's taps in their portal, and the office's picks after a vendor
 * said they can't do it. Oldest first.
 */
export interface DemoJobStep {
  step: VendorStep | "picked";
  /** Who tapped: the vendor's name, or the office person for "picked". */
  by: string;
  at: number;
  /** booked: when the visit is. */
  visit?: number;
  /** bill: dollars and the vendor's invoice number. */
  amount?: number;
  invoice?: string | null;
  /** bill: the photo of the bill, if the vendor took one. */
  photo?: string;
  /** picked: who the office gave it to. */
  name?: string;
  role?: "vendor" | "inHouse";
}
/** Something a resident asked for in their portal. */
export interface DemoResidentAsk {
  key: string;
  about: ResidentAskKind;
  text: string;
  at: number;
  /** Photos and videos sent with it, for Mike. */
  media?: { id: string; kind: MediaKind }[];
  /** What it is, when the resident tapped one (FIX_PROBLEMS). */
  problem?: FixProblem;
  /** What they added to it later, from My requests, oldest first. */
  more?: { text: string; at: number; media?: { id: string; kind: MediaKind }[] }[];
  /** Opened with one tap right after a live chat or call with this agent, because something still needs doing. */
  live?: AfterLive;
}
/** Pesta HQ turned a portal on or off for a company. */
export interface DemoPortalSwitch {
  portal: PortalKind;
  on: boolean;
  by: string;
  at: number;
}
/** The PM gave, took back or turned off one person's portal access. Keyed by "<portal>:<id>". */
export interface DemoAccessChange {
  manager: string;
  name: string;
  change: AccessChange;
  by: string;
  at: number;
}
/** What the office did to a showing, oldest first: picked who shows it, or wrote down whether the visitor came. */
export interface DemoShowingMark {
  action: ShowingAction;
  by: string;
  at: number;
  /** give: the showing agent picked. */
  to?: string;
}
/** The office asked a showing agent to connect their calendar. Keyed by the showing agent's ID. */
export interface DemoCalendarLink {
  by: string;
  at: number;
}
/** What Sarah tells callers it takes to rent, as the office set it, per manager. */
export interface DemoLeasingRules {
  income: LeasingRules["income"];
  deposit: LeasingRules["deposit"];
  pets: LeasingRules["pets"];
  by: string;
  at: number;
}
const shared = globalThis as typeof globalThis & {
  __pestaWorldDemo?: {
    towns: Map<string, DemoTown>;
    addedOwner: Map<string, string>;
    counters: Record<string, number>;
    picks: Map<string, DemoPick>;
    billMarks: Map<string, DemoBillMark[]>;
    ownerAnswers: Map<string, DemoOwnerAnswer[]>;
    jobSteps: Map<string, DemoJobStep[]>;
    residentAsks: Map<string, DemoResidentAsk[]>;
    portalSwitches: Map<string, DemoPortalSwitch[]>;
    access: Map<string, DemoAccessChange[]>;
    showingMarks: Map<string, DemoShowingMark[]>;
    calendarLinks: Map<string, DemoCalendarLink>;
    leasingRules: Map<string, DemoLeasingRules>;
    /** Residents the office asked the rent collection agent to remind, by the home's ID. */
    rentReminders: Map<string, { by: string; at: number }>;
    /** The office asked whoever has a job for an update, by job key. to: who had it then. */
    nudges: Map<string, { by: string; at: number; to: string }[]>;
    /** How each vendor wants to hear from the office, by vendor ID. */
    vendorAlerts: Map<string, { by: VendorAlerts; at: number }>;
  };
};
export const demoShared: NonNullable<typeof shared.__pestaWorldDemo> = (shared.__pestaWorldDemo ??= { towns: new Map(), addedOwner: new Map(), counters: { owners: 0, properties: 0, units: 0 }, picks: new Map(), billMarks: new Map(), ownerAnswers: new Map(), jobSteps: new Map(), residentAsks: new Map(), portalSwitches: new Map(), access: new Map(), showingMarks: new Map(), calendarLinks: new Map(), leasingRules: new Map(), rentReminders: new Map(), nudges: new Map(), vendorAlerts: new Map() });
// A process that started before these existed (dev reloads) gets the new maps too.
demoShared.billMarks ??= new Map();
demoShared.ownerAnswers ??= new Map();
demoShared.jobSteps ??= new Map();
demoShared.residentAsks ??= new Map();
demoShared.portalSwitches ??= new Map();
demoShared.access ??= new Map();
demoShared.showingMarks ??= new Map();
demoShared.calendarLinks ??= new Map();
demoShared.leasingRules ??= new Map();
demoShared.rentReminders ??= new Map();
demoShared.nudges ??= new Map();
demoShared.vendorAlerts ??= new Map();
// Every saved change bumps one counter, so work built from the saved state can be kept until something changes.
// The maps are only ever written with set, delete or clear (a list is replaced whole, never pushed to).
const changes = globalThis as typeof globalThis & { __pestaWorldDemoVersion?: number };
changes.__pestaWorldDemoVersion ??= 0;
for (const [name, v] of Object.entries(demoShared)) {
  if (name === "towns" || !(v instanceof Map) || (v as { watched?: true }).watched) continue;
  const m = v as Map<unknown, unknown> & { watched?: true };
  const bump = () => (changes.__pestaWorldDemoVersion = (changes.__pestaWorldDemoVersion ?? 0) + 1);
  const set = m.set.bind(m), del = m.delete.bind(m), clear = m.clear.bind(m);
  m.set = (k, x) => (bump(), set(k, x));
  m.delete = (k) => (bump(), del(k));
  m.clear = () => (bump(), clear());
  m.watched = true;
}
/** Changes when anything in the demo's saved state changes. */
export function demoVersion(): string {
  const c = demoShared.counters;
  return `${changes.__pestaWorldDemoVersion}.${c.owners}.${c.properties}.${c.units}`;
}

const cache = demoShared.towns;

export function demoTown(managerId: string): DemoTown | null {
  const hit = cache.get(managerId);
  if (hit) return hit;
  const n = DEMO_MANAGERS.findIndex((m) => m.id === managerId);
  if (n < 0) return null;
  const r = seeded(`town:${managerId}`);
  const region = REGION[n % REGION.length];

  if (n === 0) {
    const out = pestaTown(managerId, r, region);
    cache.set(managerId, out);
    return out;
  }

  // Landlords: a few big, many small.
  const weights = Array.from({ length: LANDLORDS }, (_, i) => 1 / Math.pow(i + 1, 0.75));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const counts = weights.map((w) => Math.max(3, Math.round((w / wsum) * PROPERTIES[n])));
  counts[0] += PROPERTIES[n] - counts.reduce((a, b) => a + b, 0);

  // Property shapes first, so the door total can be nudged to the target before units are made.
  const plan: { kind: PropertyKind; doors: number; district: number }[] = [];
  counts.forEach((c, di) => {
    for (let i = 0; i < c; i++) {
      const k = r();
      let kind: PropertyKind;
      let doors: number;
      if (k < 0.6) [kind, doors] = ["singleFamily", 1];
      else if (k < 0.78) [kind, doors] = ["smallMultifamily", 2 + Math.floor(r() * 3)];
      else if (k < 0.85) [kind, doors] = ["townhomes", 4 + Math.floor(r() * 7)];
      else if (k < 0.955) [kind, doors] = ["multifamily", 5 + Math.floor(r() * 20)];
      else if (k < 0.99) [kind, doors] = ["multifamily", 25 + Math.floor(r() * 60)];
      else [kind, doors] = ["multifamily", 100 + Math.floor(r() * 180)];
      plan.push({ kind, doors, district: di });
    }
  });
  // Nudge apartment buildings (never below 5 homes) until the town has exactly its share of doors.
  let diff = DOORS - plan.reduce((a, p) => a + p.doors, 0);
  const apts = plan.filter((p) => p.kind === "multifamily").sort((a, b) => b.doors - a.doors);
  for (let guard = 0; diff !== 0 && guard < 100_000; guard++) {
    const p = apts[guard % apts.length];
    const step = diff > 0 ? Math.min(diff, 5) : -Math.min(-diff, 5, p.doors - 5);
    p.doors += step;
    diff -= step;
  }

  // Every landlord in a town starts with a different word.
  const firsts = [...LANDLORD_A].sort(() => r() - 0.5);
  const districts: WorldDistrict[] = counts.map((_, di) => ({ id: `${managerId}-l${di + 1}`, name: `${firsts[di % firsts.length]} ${pick(r, LANDLORD_B)}`, buildingIds: [] }));

  const out = buildTown(managerId, n, r, region, plan, districts);
  cache.set(managerId, out);
  return out;
}

/**
 * Pesta Property Management, the company the team tests with, as a real company of its size would look:
 * 10 landlords with 3 apartment buildings of 200 homes each, and one friend of the office with a single family house.
 * 31 properties, 6,001 homes.
 */
const PESTA_LANDLORDS = ["Cedar Holdings", "Harbor Residential", "Juniper Living", "Summit Property Group", "Willow Investments", "Granite Partners", "Bayside Homes", "Meadow Estates", "Copper Rentals", "Northgate Family Trust"];
const PESTA_FRIEND = "Daniel Ortiz";

function pestaTown(managerId: string, r: () => number, region: readonly string[]): DemoTown {
  const plan: { kind: PropertyKind; doors: number; district: number }[] = [];
  PESTA_LANDLORDS.forEach((_, di) => {
    for (let i = 0; i < 3; i++) plan.push({ kind: "multifamily", doors: 200, district: di });
  });
  plan.push({ kind: "singleFamily", doors: 1, district: PESTA_LANDLORDS.length });
  const districts: WorldDistrict[] = [...PESTA_LANDLORDS, PESTA_FRIEND].map((name, di) => ({ id: `${managerId}-l${di + 1}`, name, buildingIds: [] }));
  return buildTown(managerId, 0, r, region, plan, districts);
}

/** Addresses, homes and the town itself, from a plan of property shapes. */
function buildTown(managerId: string, n: number, r: () => number, region: readonly string[], plan: { kind: PropertyKind; doors: number; district: number }[], districts: WorldDistrict[]): DemoTown {
  const byId = new Map<string, DemoProperty>();
  const buildings: WorldBuilding[] = [];
  const used = new Set<string>();
  plan.forEach((p, i) => {
    const d = districts[p.district];
    const home = region[p.district % region.length];
    const metroKey = r() < 0.85 ? home : pick(r, region);
    const [city, state, zips] = METRO[metroKey];
    let address = "";
    do address = `${100 + Math.floor(r() * 9800)} ${pick(r, STREETS)} ${pick(r, SUFFIX)}`;
    while (used.has(`${address}|${city}`));
    used.add(`${address}|${city}`);
    const id = `${managerId}-p${i + 1}`;
    const yearBuilt = p.kind === "multifamily" && p.doors > 60 ? 1985 + Math.floor(r() * 38) : 1925 + Math.floor(r() * 98);
    const units = makeUnits(id, p.kind, p.doors, RENT_BASE[state] ?? 1500);
    const building: WorldBuilding = {
      id,
      districtId: d.id,
      kind: p.kind,
      address,
      place: { city, state, zip: pick(r, zips), lat: null, lng: null },
      windows: units.map((u) => WINDOW_CODE[u.state]).join(""),
      yearBuilt,
    };
    d.buildingIds.push(id);
    buildings.push(building);
    byId.set(id, { building, landlord: d.name, units });
  });
  return {
    town: { orgId: DEMO_ORG, manager: DEMO_MANAGERS[n], timeZone: REGION_ZONE[n % REGION_ZONE.length], districts, buildings },
    byId,
  };
}

/** Which manager's town a property is in. Added properties are recorded when they are added. */
export const addedOwner = demoShared.addedOwner;

export function managerOf(propertyId: string): string {
  return addedOwner.get(propertyId) ?? propertyId.split("-p")[0];
}

const plain = (s: string) => s.toLowerCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim();

/** A building by its street address and ZIP code, in any of the demo towns. */
export function findDemoProperty(address: string, zip: string): DemoProperty | null {
  const a = plain(address);
  const z = zip.trim().slice(0, 5);
  for (const m of DEMO_MANAGERS) {
    const b = demoTown(m.id)?.town.buildings.find((x) => (x.place.zip ?? "").slice(0, 5) === z && plain(x.address) === a);
    if (b) return demoProperty(b.id);
  }
  return null;
}

export function demoProperty(propertyId: string): DemoProperty | null {
  return demoTown(managerOf(propertyId))?.byId.get(propertyId) ?? null;
}
