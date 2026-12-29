import { describe, expect, it } from "vitest";
import { ticketsFrom, waitWords } from "@/lib/world/console/tickets";
import { historyFromPms, workFromPms } from "@/lib/world/console/work";
import type { WorldTown } from "@/lib/world/model";

// A made-up client, as the voice console's copy of its property system would give it.
const NOW = Date.parse("2026-12-28T18:00:00Z");
const DAY = 86_400_000;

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

const HOUR = 3_600_000;
const at = (ms: number) => new Date(NOW - ms).toISOString();
// Made-up requests as the copy gives them, filed by residents, an owner, and one office to-do.
const req = (id: number, type: string, status: string, property: number, openedAgo: number, by: { Type: string; FirstName: string; LastName: string } | null, description: string) => ({
  extId: String(id),
  data: { Id: id, Title: `Request ${id}`, TaskType: type, TaskStatus: status, Property: { Id: property }, UnitId: property === 100 ? 11 : null, CreatedDateTime: at(openedAgo), RequestedByUserEntity: by, Description: description },
});
const ana = { Type: "RentalTenant", FirstName: "Ana", LastName: "Ruiz" };
const owner = { Type: "RentalOwner", FirstName: "Bo", LastName: "Lind" };
const TASKS = [
  req(1, "ResidentRequest", "Completed", 100, 10 * DAY, ana, "Sink leaks. The gate code is 4521."),
  req(2, "ResidentRequest", "InProgress", 100, 4 * DAY, ana, "Heater noise"),
  req(3, "ResidentRequest", "New", 200, 3 * DAY, ana, "Door sticks"),
  req(4, "RentalOwnerRequest", "New", 200, 2 * HOUR, owner, "Question about my statement"),
  req(5, "ToDo", "New", 100, 1 * DAY, null, "Office to-do"),
  req(6, "ResidentRequest", "New", 100, 200 * DAY, ana, "Too old for the period"),
];
const step = (task: number, ago: number, who: string, status: string) => ({ parentId: String(task), data: { CreatedDateTIme: at(ago), CreatedByUser: { UserType: who, FirstName: "X", LastName: "Y" }, TaskStatus: status } });
const HISTORY = [
  step(1, 10 * DAY, "Staff", "New"), // the office filing it at once: not an answer
  step(1, 10 * DAY - 5 * HOUR, "Staff", "InProgress"),
  step(1, 7 * DAY, "Staff", "Completed"),
  step(2, 4 * DAY - 2 * DAY, "Staff", "InProgress"),
  step(3, 3 * DAY - HOUR, "Tenant", "New"),
];
const work = workFromPms(TASKS, [], [], [], NOW, HISTORY);

describe("tickets filed in the property system", () => {
  it("says waits in plain words", () => {
    expect([waitWords(10 * 60_000), waitWords(HOUR), waitWords(5 * HOUR), waitWords(DAY), waitWords(12 * DAY)]).toEqual(["under an hour", "1 hour", "5 hours", "1 day", "12 days"]);
  });

  it("takes the office's first answer and the day it was done from each ticket's history, and hides codes", () => {
    const one = work.tasks.find((t) => t.id === "1")!;
    expect(one.firstAnswer).toBe(NOW - 10 * DAY + 5 * HOUR);
    expect(one.doneAt).toBe(NOW - 7 * DAY);
    expect(one.from).toEqual({ name: "Ana Ruiz", kind: "resident" });
    expect(one.ask).not.toMatch(/4521/);
    expect(work.tasks.find((t) => t.id === "3")!.firstAnswer).toBeNull();
  });

  it("lists people's tickets of the last 90 days, newest first, with real waits up to the copy", () => {
    const v = ticketsFrom(world, work, "office", NOW)!;
    expect(v.list.map((k) => [k.id, k.state, k.wait, k.doneAfter, k.slow])).toEqual([
      ["4", "new", "No answer from the office in 2 hours", null, true],
      ["3", "new", "No answer from the office in 3 days", null, true],
      ["2", "working", "Office first wrote after 2 days", null, true],
      ["1", "done", "Office first wrote after 5 hours", "Done after 3 days", false],
    ]);
    expect(v.list[0]).toMatchObject({ name: "Bo Lind", from: "owner", place: "9 Ash Ln" });
    expect(v.list[3]!.place).toBe("40 Birch Rd, Unit 1A");
    expect(v).toMatchObject({ system: "Buildium", days: 90, filed: 4, answered: 2, medianAnswer: "1 day", open: 3, unanswered: 2, done: 1, medianDone: "3 days" });
  });

  it("while the history is read the first time, says only what is certain: never a missing answer", () => {
    const v = ticketsFrom(world, workFromPms(TASKS, [], [], [], NOW), "office", NOW, "reading")!;
    expect(v).toMatchObject({ times: "reading", medianAnswer: null, unanswered: 0 });
    expect(v.list.map((k) => [k.wait, k.slow])).toEqual([["Open for 2 hours", false], ["Open for 3 days", false], ["Open for 4 days", false], ["Done", false]]);
  });

  it("uses the history read on its own, once it is in", () => {
    const later = ticketsFrom(world, workFromPms(TASKS, [], [], [], NOW), "office", NOW, historyFromPms(HISTORY))!;
    expect(later.times).toBe("ready");
    expect(later.list.map((k) => k.wait)).toEqual(ticketsFrom(world, work, "office", NOW)!.list.map((k) => k.wait));
  });

  it("shows one manager only their buildings", () => {
    expect(ticketsFrom(world, work, "pm-5", NOW)!.list.map((k) => k.id)).toEqual(["4", "3"]);
    expect(ticketsFrom(world, work, "pm-9", NOW)).toBeNull();
  });
});
