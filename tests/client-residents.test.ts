import { describe, expect, it } from "vitest";
import { buildingResidents, rentRollFrom, residentsFrom } from "@/lib/world/console/residents";
import { homeNumber } from "@/lib/world/console/pms";
import { leasesFromPms, workFromPms } from "@/lib/world/console/work";
import type { WorldTown } from "@/lib/world/model";

const unit = (pmsId: string, number: string) => ({ pmsId, number, bedrooms: null, bathrooms: null, sizeSqFt: null, marketRent: null, occupied: null, listed: null });
// A made-up client, as the voice console's copy of its property system would give it.
const NOW = Date.parse("2026-12-28T18:00:00Z");
const DAY = 86_400_000;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

const town: WorldTown = {
  orgId: "console-birch-homes",
  manager: { id: "office", name: "Birch Homes" },
  timeZone: "America/Los_Angeles",
  districts: [{ id: "nl", name: "Landlords not in the console yet", buildingIds: ["b1", "b2"] }],
  buildings: [
    { id: "b1", districtId: "nl", kind: null, address: "40 Birch Rd", place: { city: "Fresno", state: "CA", zip: "93701", lat: null, lng: null }, windows: "OO", yearBuilt: null },
    { id: "b2", districtId: "nl", kind: null, address: "9 Ash Ln", place: { city: "Fresno", state: "CA", zip: "93701", lat: null, lng: null }, windows: "O", yearBuilt: null },
  ],
};
const world = {
  town,
  managers: [town.manager, { id: "pm-5", name: "Kai Moreno" }],
  managerOf: new Map([["b2", "pm-5"]]),
  pmsBuildings: new Map([["100", "b1"], ["200", "b2"]]),
  pmsUnits: new Map([["11", "1A"]]),
  zone: "America/Los_Angeles",
  units: new Map([["b1", [unit("11", "1A"), unit("12", "1B"), unit("13", "1C")]], ["b2", [unit("21", "A")]]]),
};

const task = (id: number, title: string, status: string, category: string, property: number, opened: number, changed: number, assignee?: number) => ({
  extId: String(id),
  data: { Id: id, Title: title, TaskStatus: status, Category: { Name: category }, Property: { Id: property }, UnitId: property === 100 ? 11 : null, CreatedDateTime: iso(opened), LastUpdatedDateTime: iso(changed), AssignedToUserId: assignee ?? null },
});
const TASKS = [
  task(1, "Kitchen sink leaks", "New", "Maintenance Request", 100, 2, 2),
  task(2, "Heater makes noise", "InProgress", "Maintenance Request", 100, 20, 12, 7),
  task(3, "When is rent due?", "New", "General Inquiry", 100, 1, 1),
  task(4, "Door sticks", "Completed", "General Inquiry", 200, 30, 3),
  task(5, "Mold in bathroom", "InProgress", "Maintenance Request", 200, 5, 1),
  task(6, "Lost task", "New", "Maintenance Request", 999, 1, 1),
];
const ORDERS = [
  { parentId: "4", extUpdatedAt: iso(3), data: { Id: 40, Task: { Id: 4 }, VendorId: 501 } },
  { parentId: "5", extUpdatedAt: iso(1), data: { Id: 50, Task: { Id: 5 }, VendorId: 502 } },
];
const VENDORS = [
  { data: { Id: 501, IsCompany: true, CompanyName: "Ash Valley Doors", Category: { Name: "Contractors - Carpentry" }, Address: { City: "Fresno" }, IsActive: true } },
  { data: { Id: 502, IsCompany: false, FirstName: "Remy", LastName: "Okafor", Category: { Name: "Uncategorized" }, Address: { City: "" }, IsActive: true } },
  { data: { Id: 503, IsCompany: true, CompanyName: "Closed Shop", Category: { Name: "Contractors - Roofing" }, IsActive: false } },
];
const USERS = [{ data: { Id: 7, FirstName: "Lee", LastName: "Tran", UserTypes: ["Staff"], Email: "lee@example.com" } }];

// Made-up leases as the copy gives them, with fields World must never keep.
const person = (id: number, first: string, last: string) => ({ Id: id, FirstName: first, LastName: last, Email: "x@example.com", DateOfBirth: "1990-01-01", PhoneNumbers: [{ Number: "555-0100" }] });
const lease = (id: number, status: string, property: number, unitId: number, unitNo: string, from: string, to: string | null, rent: number | null, people: ReturnType<typeof person>[]) => ({
  extId: String(id),
  data: { Id: id, LeaseStatus: status, PropertyId: property, UnitId: unitId, UnitNumber: unitNo, LeaseFromDate: from, LeaseToDate: to, AccountDetails: rent === null ? {} : { Rent: rent, SecurityDeposit: 500 }, CurrentTenants: people },
});
const LEASES = [
  lease(1, "Active", 100, 11, "1A", "2026-01-01", "2027-01-15", 2100, [person(1, "Ana", "Ruiz"), person(2, "Ben", "Lee")]),
  lease(2, "Active", 100, 12, "# 1B", "2025-06-01", null, 1850.5, [person(3, "Cy", "Park")]),
  lease(3, "Future", 100, 13, "1C", "2027-01-04", "2028-01-03", 2000, [person(4, "Di", "Moss")]),
  lease(4, "Past", 100, 13, "1C", "2024-01-01", "2025-01-01", 1700, [person(5, "Ed", "Old")]),
  lease(5, "Active", 200, 21, "A", "2026-02-01", "2027-02-01", null, []),
  lease(6, "Active", 999, 1, "9", "2026-02-01", "2027-02-01", 900, [person(6, "Lost", "Home")]),
];
const work = { ...workFromPms(TASKS, ORDERS, VENDORS, USERS, NOW), leases: leasesFromPms(LEASES) };
const ALL = { find: null, show: "all", page: 1 };

describe("leases from the property system copy", () => {
  it("keeps residents by name only: never an email, phone or birth date", () => {
    const l = leasesFromPms(LEASES)[0]!;
    expect(l).toMatchObject({ id: "1", propertyId: "100", unitId: "11", unitNumber: "1A", status: "Active", rent: 2100 });
    expect(l.residents).toEqual([{ id: "1", name: "Ana Ruiz" }, { id: "2", name: "Ben Lee" }]);
    expect(JSON.stringify(leasesFromPms(LEASES))).not.toMatch(/example\.com|1990|555-0100/);
    expect(leasesFromPms(LEASES)[1]!.to).toBeNull();
    expect(leasesFromPms(LEASES)[1]!.unitNumber).toBe("1B");
    expect([homeNumber("# 12"), homeNumber("Unit 4B"), homeNumber("Apt. 3"), homeNumber("#"), homeNumber("B")]).toEqual(["12", "4B", "3", null, "B"]);
  });
});

describe("a client's residents", () => {
  it("lists every current and coming lease in the town, by address and home", () => {
    const r = residentsFrom(world, work, "office", ALL, NOW)!;
    expect(r.rows.map((x) => [x.home, x.name])).toEqual([
      ["1A", "Ana Ruiz and Ben Lee"],
      ["1B", "Cy Park"],
      ["1C", "Di Moss"],
      ["A", "Name not in the copy"],
    ]);
    expect(r.rows[0]).toMatchObject({ address: "40 Birch Rd", rent: 2100, balance: null, landlord: "", leaseEnd: "Jan 15, 2027", daysLeft: 18, movesIn: null, openRequests: 2 });
    expect(r.rows[1]).toMatchObject({ leaseEnd: "No end date", rent: 1850.5 });
    expect(r.rows[2]!.movesIn).toBe("Moves in Jan 4");
    expect(r.rows[3]!.rent).toBeNull();
    expect(r.copy?.system).toBe("Buildium");
  });

  it("counts ending soon, moving in and open repairs, and never who owes", () => {
    const r = residentsFrom(world, work, "office", ALL, NOW)!;
    expect(r.counts).toEqual({ all: 4, owing: 0, ending: 2, repairs: 1, movingIn: 1 });
    expect(residentsFrom(world, work, "office", { ...ALL, show: "owing" }, NOW)!.rows).toHaveLength(4);
    expect(residentsFrom(world, work, "office", { ...ALL, show: "ending" }, NOW)!.rows.map((x) => x.home)).toEqual(["1A", "A"]);
    expect(residentsFrom(world, work, "office", { ...ALL, find: "ben" }, NOW)!.rows.map((x) => x.home)).toEqual(["1A"]);
  });

  it("shows one manager only their buildings", () => {
    expect(residentsFrom(world, work, "pm-5", ALL, NOW)!.rows.map((x) => x.address)).toEqual(["9 Ash Ln"]);
    expect(residentsFrom(world, work, "pm-9", ALL, NOW)).toBeNull();
  });
});

describe("a client's rent roll", () => {
  it("adds up what the current leases pay, and says how many homes are rented", () => {
    const r = rentRollFrom(world, work, "office", ALL, NOW)!;
    expect(r).toMatchObject({ kind: "roll", monthly: 3950.5, withRent: 2, leases: 3, homes: 4, rented: 3 });
    expect(r.rows).toEqual([
      { id: "b1", address: "40 Birch Rd", rent: 3950.5, rented: 2, homes: 3 },
      { id: "b2", address: "9 Ash Ln", rent: 0, rented: 1, homes: 1 },
    ]);
    expect(r.ending.map((x) => x.home)).toEqual(["1A", "A"]);
    expect(r.unsure).toBe(0);
  });

  it("leaves a building with no count of homes out of both numbers, and says so", () => {
    const gap = { ...world, units: new Map([...world.units].filter(([id]) => id !== "b2")) };
    // Its rented home is not counted against the homes of the others, so it never says more rented than there are.
    expect(rentRollFrom(gap, work, "office", ALL, NOW)).toMatchObject({ homes: 3, rented: 2, unsure: 1 });
    expect(rentRollFrom({ ...world, units: new Map() }, work, "office", ALL, NOW)).toMatchObject({ homes: null, rented: 0, unsure: 2 });
  });
});

describe("a client building's card", () => {
  it("lists its homes with residents, lease end and rent, and says who owes is missing", () => {
    const s = buildingResidents(world, work, "b1", NOW)!;
    expect(s.rows.map((x) => x.cells)).toEqual([
      ["1A", "Ana Ruiz and Ben Lee", "Jan 15, 2027", "$2,100"],
      ["1B", "Cy Park", "No end date", "$1,850.5"],
      ["1C", "Di Moss (moves in jan 4)", "Jan 3, 2028", "$2,000"],
    ]);
    expect(s.summary).toMatch(/not in the copy yet/);
    expect(buildingResidents(world, work, "b9", NOW)).toBeNull();
  });
});
