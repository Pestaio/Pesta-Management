import { describe, expect, it } from "vitest";
import { buildingRepairs, isRepair, repairsFrom, tradeWord, vendorsFrom } from "@/lib/world/console/repairs";
import { workFromPms } from "@/lib/world/console/work";
import type { WorldTown } from "@/lib/world/model";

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
const work = workFromPms(TASKS, ORDERS, VENDORS, USERS, NOW);
const oldCopy = workFromPms(TASKS, ORDERS, VENDORS, USERS, NOW - 6 * DAY);
const ALL = { find: null, show: "all", page: 1 };

describe("a client's repairs from its property system copy", () => {
  it("keeps only repairs: a work order, or a maintenance category", () => {
    expect(isRepair({ job: false, category: "General Inquiry" })).toBe(false);
    expect(isRepair({ job: true, category: "General Inquiry" })).toBe(true);
    expect(isRepair({ job: false, category: "Maintenance- Plumber" })).toBe(true);
  });

  it("lists open repairs with where, who and how long, newest first, and says when the copy was made", () => {
    const r = repairsFrom(world, work, "office", ALL, NOW)!;
    expect(r.rows.map((x) => x.problem)).toEqual(["Kitchen sink leaks", "Mold in bathroom", "Heater makes noise"]);
    const heater = r.rows[2]!;
    expect(heater).toMatchObject({ address: "40 Birch Rd", home: "1A", who: "Lee Tran", status: "In progress", group: "on", days: 20, landlord: "" });
    // Nobody changed it in the 12 days before the copy was made (the 13 days since are not known): no news, and
    // nothing can be asked from World.
    expect(heater.noNews).toEqual({ vendor: "Lee Tran", days: 12, asked: null, canAsk: false });
    expect(r.rows[1]!.who).toBe("Remy Okafor");
    expect(r.rows[0]).toMatchObject({ group: "nobody", who: "Nobody yet", status: "New" });
    expect(r.counts).toMatchObject({ all: 3, nobody: 1, nonews: 1, on: 2, done: 1, emergency: 0 });
    expect(r.copy).toEqual({ system: "Buildium", copied: "Dec 28", days: 0 });
    // A copy made six days ago: the heater had been quiet six days then, not yet a week.
    const old = repairsFrom(world, oldCopy, "office", ALL, NOW)!;
    expect(old.counts.nonews).toBe(0);
    expect(old.copy).toEqual({ system: "Buildium", copied: "Dec 22", days: 6 });
    // A request on a property World does not know is left out, never guessed onto a building.
    expect(JSON.stringify(r)).not.toContain("Lost task");
    // Never a staff email.
    expect(JSON.stringify(r)).not.toContain("example.com");
  });

  it("shows done repairs, a manager's own buildings, and searches", () => {
    const done = repairsFrom(world, work, "office", { ...ALL, show: "done" }, NOW)!;
    expect(done.rows.map((x) => [x.problem, x.opened, x.who])).toEqual([["Door sticks", "Done Dec 25, 2026", "Ash Valley Doors"]]);
    const kai = repairsFrom(world, work, "pm-5", ALL, NOW)!;
    expect(kai.rows.map((x) => x.problem)).toEqual(["Mold in bathroom"]);
    expect(repairsFrom(world, work, "office", { ...ALL, find: "sink 1a" }, NOW)!.rows.map((x) => x.problem)).toEqual(["Kitchen sink leaks"]);
    expect(repairsFrom(world, work, "pm-9", ALL, NOW)).toBeNull();
  });
});

describe("a client's vendors from its property system copy", () => {
  it("lists active vendors in plain trade words, with open jobs first and no bills", () => {
    const v = vendorsFrom(world, work, "office", ALL, NOW)!;
    expect(v.rows.map((x) => [x.name, x.trade, x.city, x.openJobs, x.jobsInAll])).toEqual([
      ["Remy Okafor", "No trade set", "", 1, 1],
      ["Ash Valley Doors", "Carpentry", "Fresno", 0, 1],
    ]);
    expect(v.bills).toBeNull();
    expect(v.trades).toEqual(["all", "Carpentry", "No trade set"]);
    expect(vendorsFrom(world, work, "office", { ...ALL, show: "Carpentry" }, NOW)!.rows.map((x) => x.name)).toEqual(["Ash Valley Doors"]);
    // A manager sees the vendors who worked their buildings.
    expect(vendorsFrom(world, work, "pm-5", ALL, NOW)!.rows.map((x) => x.name)).toEqual(["Remy Okafor", "Ash Valley Doors"]);
  });

  it("reads trade words without dashes", () => {
    expect(tradeWord("Contractors - Plumbing")).toBe("Plumbing");
    expect(tradeWord("Maintenance- Electrical")).toBe("Electrical");
    expect(tradeWord("Uncategorized")).toBe("No trade set");
    expect(tradeWord(null)).toBe("No trade set");
    expect(tradeWord("Insurance")).toBe("Insurance");
  });
});

describe("a client building's card", () => {
  it("lists the building's open repairs, then its latest done, from the copy", () => {
    const s = buildingRepairs(world, work, "b2", NOW)!;
    expect(s.key).toBe("workOrders");
    expect(s.rows.map((r) => r.cells)).toEqual([
      ["Mold in bathroom", null, "In progress", "Remy Okafor", "Dec 23, 2026"],
      ["Door sticks", null, "Done", "Ash Valley Doors", "Done Dec 25, 2026"],
    ]);
    expect(s.summary).toBe("1 open and 1 done, from the client's Buildium as copied on Dec 28.");
    expect(buildingRepairs(world, workFromPms([], [], [], [], NOW), "b2", NOW)).toBeNull();
  });
});
