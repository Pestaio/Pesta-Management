import { describe, expect, it } from "vitest";
import { weekOf } from "@/lib/world/console/company";
import { repairsFrom } from "@/lib/world/console/repairs";
import { rentRollFrom, residentsFrom } from "@/lib/world/console/residents";
import { resultsFrom } from "@/lib/world/console/results";
import { leasesFromPms, workFromPms } from "@/lib/world/console/work";
import { demoReportData } from "@/lib/world/demo/office";
import { demoLeasing } from "@/lib/world/demo/leasing";
import { ownerPortal } from "@/lib/world/demo/owner";
import { addProperty } from "@/lib/world/demo/store";
import { demoTown } from "@/lib/world/demo/portfolio";
import { build, label, splitNames, type Plan } from "@/lib/world/import/build";
import { money, phone } from "@/lib/world/import/clean";
import { match } from "@/lib/world/import/match";
import { sheetFromText, toTable } from "@/lib/world/import/read";
import type { WorldTown } from "@/lib/world/model";
import { demoLeasingRows } from "@/lib/world/report-read";
import { toursReport } from "@/lib/world/reports";

// Numbers that were wrong once: each is counted here the way a person would count it. Made-up names only.

const plan = (csv: string, file: string): Plan => {
  const t = toTable(sheetFromText(csv, file))!;
  return { table: t, match: match(t) };
};
const homes = (p: ReturnType<typeof build>) =>
  [...p.records.Units.values()].map((u) => `${label(p.records.Properties.get(u.links.building!)!)} ${u.values["Unit number"]}`);

describe("reading a file", () => {
  it("never makes one amount of a range, and reads every way to write a minus", () => {
    expect(money("$1,200-$1,400")).toBeNull();
    expect(money("1,200 1,400")).toBeNull();
    expect(money("$-45.00")).toBe(-45);
    expect(money("-$45")).toBe(-45);
    expect(money("45-")).toBe(-45);
    expect(money("(1,045.50)")).toBe(-1045.5);
    expect(money("$1,250.00")).toBe(1250);
  });

  it("reads a phone with an extension stuck to it, and the next one when the first is not whole", () => {
    expect(phone("(213) 555-0123x5")).toBe("(213) 555-0123");
    expect(phone("213-555-012; 213-555-0188")).toBe("(213) 555-0188");
  });

  it("tells one person from two", () => {
    expect(splitNames("John Smith, Jane Doe")).toEqual([{ first: "John", last: "Smith" }, { first: "Jane", last: "Doe" }]);
    expect(splitNames("Smith, John; Doe, Jane")).toEqual([{ first: "John", last: "Smith" }, { first: "Jane", last: "Doe" }]);
    expect(splitNames("Smith, John and Doe, Jane")).toEqual([{ first: "John", last: "Smith" }, { first: "Jane", last: "Doe" }]);
    expect(splitNames("Smith, John, Jr.")).toEqual([{ first: "John", last: "Smith Jr" }]);
    expect(splitNames("De La Cruz, Maria Elena")).toEqual([{ first: "Maria Elena", last: "De La Cruz" }]);
    // In a file that writes last names first, two last names are one person.
    expect(splitNames("Garcia Lopez, Ana Maria", true)).toEqual([{ first: "Ana Maria", last: "Garcia Lopez" }]);
    expect(splitNames("Smith, John & Jane")).toEqual([{ first: "John", last: "Smith" }, { first: "Jane", last: "Smith" }]);
  });

  it("keeps an empty home as a home of its building, never as a new building", () => {
    const p = build([plan("Unit,Tenant,Rent,Lease Start\nOak Court,,,\n101,Ann Lee,1500,1/1/2026\n103,,,\n104,Cy Poe,1700,1/1/2026\n", "rent roll.csv")]);
    expect(p.records.Properties.size).toBe(1);
    expect(homes(p)).toEqual(["Oak Court 101", "Oak Court 103", "Oak Court 104"]);
  });

  it("says so when a home has no building on its line, instead of losing it", () => {
    const p = build([plan("Property,Unit,Tenant,Rent,Lease Start\nOak Court,101,Ann Lee,1500,1/1/2026\n,103,,,\n", "rent roll.csv")]);
    expect(p.problems.find((x) => x.kind === "noBuilding")?.count).toBe(1);
  });

  it("does not lose a vendor or a building whose name starts with Total or Summary", () => {
    const v = build([plan("Vendor,Trade,Phone\nTotal Comfort Heating,HVAC,(213) 555-0123\nTotals:,,\n", "vendors.csv")]);
    expect([...v.records.Vendors.values()].map(label)).toEqual(["Total Comfort Heating"]);
    const b = build([plan("Property Name,Street Address,City,State,ZIP\nSummary Ridge,1 A St,Reno,NV,89501\nGrand Total,,,,\n", "properties.csv")]);
    expect([...b.records.Properties.values()].map(label)).toEqual(["Summary Ridge"]);
    const r = build([plan("Property,Unit,Tenant,Rent\nOak Court,101,Ann Lee,1500\nTotal Oak Court,,,1500\n", "rent roll.csv")]);
    expect(r.records.Properties.size).toBe(1);
  });

  it("makes no lease for an empty home", () => {
    const p = build([plan("Property,Unit,Tenant,Rent,Lease Start\nOak Court,101,Ann Lee,1500,1/1/2026\nOak Court,102,VACANT,0.00,\n", "rent roll.csv")]);
    expect(p.records.Leases.size).toBe(1);
    expect(p.records.Units.size).toBe(2);
  });

  it("points to the line in the file, empty lines counted", () => {
    const p = build([plan("Property,Unit,Tenant,Phone,Rent\n\nOak Court,101,Ann Lee,(213) 555-0123,1500\n\nOak Court,102,Bob Ray,12,1600\n", "rent roll.csv")]);
    expect(p.problems.find((x) => x.kind === "badPhone")?.examples[0]?.where.line).toBe(5);
  });

  it("knows the same street with and without its ZIP, but not in two cities", () => {
    const list = plan("Street Address,City,State,ZIP\n12 Main St,Reno,NV,89501\n", "properties.csv");
    const roll = plan("Property Address,Unit,Tenant,Rent\n12 Main Street,1,Ann Lee,1500\n", "rent roll.csv");
    expect(build([list, roll]).records.Properties.size).toBe(1);
    const two = plan("Street Address,City,State,ZIP\n12 Main St,Reno,NV,\n12 Main St,Sparks,NV,\n", "properties.csv");
    expect(build([two]).records.Properties.size).toBe(2);
  });
});

const NOW = Date.parse("2026-12-28T18:00:00Z");
const at = (min: number) => new Date(NOW - min * 60_000).toISOString();
const LINES: [string, string][] = [["+13105550100", "Joy"], ["+13105550200", "Sarah"]];
// Joy hands a caller to Sarah: the phone company makes two calls of it, and both carry the tour.
const TOUR = { what: "2 bedroom", when_text: "Friday at 2" };
const HANDED = [
  { id: "a", at: at(60), agent: "Joy", caller_number: "+13105550999", line_called: "+13105550100", duration_sec: 60, booking: TOUR },
  { id: "b", at: at(59), agent: "Sarah", caller_number: "+13105550100", line_called: "+13105550200", duration_sec: 120, booking: TOUR },
];

describe("tours booked", () => {
  const read = (calls: Record<string, unknown>[]) => resultsFrom({ calls, hours: null, zone: null, agents: [], toSchedule: 0, moves: null, talkMinutes: null, lines: LINES, now: NOW });

  it("counts a caller handed from Joy to Sarah as one tour, in Performance and in Pesta HQ", () => {
    expect(read(HANDED).tours.booked).toBe(1);
    expect(weekOf(HANDED, new Map(), true, LINES).tours).toBe(1);
  });

  it("does not count a tour the office filed as something else", () => {
    expect(read([{ ...HANDED[0], filed_as: "question" }]).tours.booked).toBe(0);
  });
});

describe("a client's leases", () => {
  const unit = (pmsId: string, number: string) => ({ pmsId, number, bedrooms: null, bathrooms: null, sizeSqFt: null, marketRent: null, occupied: null, listed: null });
  const town: WorldTown = {
    orgId: "console-elm-homes", manager: { id: "office", name: "Elm Homes" }, timeZone: "America/Los_Angeles",
    districts: [{ id: "nl", name: "Landlords not in the console yet", buildingIds: ["b1"] }],
    buildings: [{ id: "b1", districtId: "nl", kind: null, address: "40 Elm Rd", place: { city: "Fresno", state: "CA", zip: "93701", lat: null, lng: null }, windows: "OO", yearBuilt: null }],
  };
  const world = { town, managers: [town.manager], managerOf: new Map<string, string>(), pmsBuildings: new Map([["100", "b1"]]), pmsUnits: new Map([["11", "1A"]]), zone: "America/Los_Angeles", units: new Map([["b1", [unit("11", "1A"), unit("12", "1B")]]]) };
  const lease = (id: number, unitId: number, unitNo: string, to: string, rent: number) => ({
    extId: String(id),
    data: { Id: id, LeaseStatus: "Active", PropertyId: 100, UnitId: unitId, UnitNumber: unitNo, LeaseFromDate: "2026-01-01", LeaseToDate: to, AccountDetails: { Rent: rent }, CurrentTenants: [{ Id: id, FirstName: "Ana", LastName: "Ruiz" }] },
  });
  const task = (id: number, opened: string | null) => ({ extId: String(id), data: { Id: id, Title: `Leak ${id}`, TaskStatus: "New", Category: { Name: "Maintenance Request" }, Property: { Id: 100 }, UnitId: 11, CreatedDateTime: opened, LastUpdatedDateTime: opened } });
  const ALL = { find: null, show: "all", page: 1 };

  it("counts two roommates' leases on one home as one home rented", () => {
    const work = { ...workFromPms([], [], [], [], NOW), leases: leasesFromPms([lease(1, 11, "1A", "2027-06-01", 900), lease(2, 11, "1A", "2027-06-01", 900)]) };
    const roll = rentRollFrom(world, work, "office", ALL, NOW)!;
    expect(roll.rented).toBe(1);
    expect(roll.rows[0]).toMatchObject({ rented: 1, homes: 2, rent: 1800 });
  });

  it("does not call a lease that ended last year one that ends soon", () => {
    const work = { ...workFromPms([], [], [], [], NOW), leases: leasesFromPms([lease(1, 11, "1A", "2025-06-01", 900), lease(2, 12, "1B", "2027-01-15", 900)]) };
    expect(residentsFrom(world, work, "office", { ...ALL, show: "ending" }, NOW)!.rows.map((r) => r.home)).toEqual(["1B"]);
  });

  it("puts a repair with no date last, not first", () => {
    const work = workFromPms([task(1, null), task(2, at(60 * 24 * 3))], [], [], [], NOW);
    expect(repairsFrom(world, work, "office", ALL, NOW)!.rows.map((r) => r.problem)).toEqual(["Leak 2", "Leak 1"]);
  });
});

describe("the demo", () => {
  const pm = "pm-1";

  it("counts only booked showings as tours, and says how many need someone", () => {
    const v = demoLeasing(pm, NOW)!;
    const r = toursReport(demoLeasingRows(v));
    expect(r.rows).toHaveLength(v.today.length + v.later.length);
    if (v.needs.length) expect(r.small).toMatch(/someone to show the home/);
  });

  it("puts an added building in the reports, with its beds and rent missing, not zero", () => {
    const t = demoTown(pm)!.town;
    const before = demoReportData(pm, NOW)!.homes.length;
    const made = addProperty({ managerId: pm, ownerId: t.districts[0]!.id, kind: "multifamily", address: "77 Test Way", city: "Long Beach", state: "CA", zip: "90802", homes: 6, rented: 2, yearBuilt: null }, "Test", NOW);
    if (!made.ok) throw new Error(made.problem);
    const homesNow = demoReportData(pm, NOW)!.homes;
    expect(homesNow.length - before).toBe(6);
    expect(homesNow.filter((h) => h.building === "77 Test Way").every((h) => h.beds === null && h.rent === null)).toBe(true);
    const free = demoLeasing(pm, NOW)!.available.find((a) => a.address === "77 Test Way")!;
    expect(free.homes[0]).toMatchObject({ beds: null, rent: null });
    const owner = ownerPortal({ managerId: pm, town: t, district: t.districts[0]!, zone: t.timeZone, live: () => [] }, NOW);
    expect(owner.buildings.find((b) => b.address === "77 Test Way")?.due).toBe(0);
  });
});
