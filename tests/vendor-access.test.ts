import { describe, expect, it } from "vitest";
import { NO_COPY_VENDORS, peopleWithoutCopy, vendorPeople, vendorPortalFrom, WAITING, CLIENT_PORTALS } from "@/lib/world/console/vendor-access";
import { workFromPms } from "@/lib/world/console/work";
import type { AccessState, WorldTown } from "@/lib/world/model";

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
  name: "Birch Homes",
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

const none = new Map<string, { state: AccessState; at: number | null }>();

describe("People with access in a client's World: vendors from the property system copy", () => {
  it("lists the active vendors with a job in this town, busiest first, nobody given access yet", () => {
    const all = vendorPeople(world, work, "office", none, NOW)!;
    expect(all.map((v) => v.name)).toEqual(["Remy Okafor", "Ash Valley Doors"]);
    expect(all[0]).toMatchObject({ kind: "vendor", id: "pms-502", state: "none", since: null, about: "1 open job" });
    expect(all[1]!.about).toBe("Carpentry, no open jobs");
    // One manager: only the vendors who worked their buildings.
    expect(vendorPeople(world, work, "pm-5", none, NOW)!.map((v) => v.id)).toEqual(["pms-502", "pms-501"]);
    expect(vendorPeople(world, work, "pm-9", none, NOW)).toBeNull();
  });

  it("keeps anyone given access in the list, with where they stand", () => {
    const kept = new Map([["vendor:pms-503", { state: "active" as AccessState, at: NOW - 3 * DAY }]]);
    const all = vendorPeople(world, work, "office", kept, NOW)!;
    expect(all.find((v) => v.id === "pms-503")).toMatchObject({ name: "Closed Shop", state: "active" });
    expect(all.find((v) => v.id === "pms-503")!.since).toMatch(/^since /);
  });

  it("opens only the vendor portal; landlords and residents say why they wait", () => {
    expect(CLIENT_PORTALS).toEqual({ landlord: false, vendor: true, resident: false });
    expect(WAITING.landlord).toMatch(/rental owners/);
    expect(WAITING.resident).toMatch(/tenants and leases/);
    expect(WAITING.vendor).toBeUndefined();
  });

  it("still opens for a client with no property system copy, and every tab says why it waits", () => {
    const p = peopleWithoutCopy(world, "office")!;
    expect(p.manager).toBe("Birch Homes");
    expect(p.vendors).toEqual([]);
    expect(p.portals).toEqual({ landlord: false, vendor: false, resident: false });
    expect(p.waiting).toEqual({ ...WAITING, vendor: NO_COPY_VENDORS });
    expect(peopleWithoutCopy(world, "pm-9")).toBeNull();
  });
});

describe("a client's vendor portal from the property system copy", () => {
  it("shows the vendor's own open jobs, read only, with the copy date", () => {
    const p = vendorPortalFrom(world, work, "pms-502", NOW)!;
    expect(p.vendor).toEqual({ id: "pms-502", name: "Remy Okafor", trade: "Vendor", city: "Fresno" });
    expect(p.company).toBe("Birch Homes");
    expect(p.papers).toBeNull();
    expect(p.bills).toBeNull();
    expect([...p.offered, ...p.today, ...p.toBook, ...p.toBill, ...p.later]).toEqual([]);
    expect(p.fromCopy!.open).toEqual([{ key: "pms-5", address: "9 Ash Ln", city: "Fresno", home: null, problem: "Mold in bathroom", status: "In progress", opened: expect.stringContaining("2026") }]);
    expect(p.fromCopy!.doneInAll).toBe(0);
    expect(p.fromCopy!.copy.system).toBe("Buildium");
  });

  it("counts done jobs and shows nobody else's", () => {
    const p = vendorPortalFrom(world, work, "pms-501", NOW)!;
    expect(p.fromCopy!.open).toEqual([]);
    expect(p.fromCopy!.doneInAll).toBe(1);
  });

  it("refuses a vendor who is not in the copy, or a made-up id", () => {
    expect(vendorPortalFrom(world, work, "pms-999", NOW)).toBeNull();
    expect(vendorPortalFrom(world, work, "v-502", NOW)).toBeNull();
    expect(vendorPortalFrom(world, work, "pms-5 02", NOW)).toBeNull();
  });
});
