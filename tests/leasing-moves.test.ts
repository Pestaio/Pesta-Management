import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { checkMove, checkTeam, nextSteps, NO_OFFICE, NO_SHOW_NOTE, OFFICE_STAGES, officeViews, prospectKeyOk, showingTeam, TEAM_CALENDAR, TEAM_PEOPLE, type LeasingMove } from "@/lib/world/leasing-moves";
import { movesStore, PgMovesStore } from "@/lib/world/moves-store";
import { withOffice } from "@/lib/world/console/leasing";
import type { ClientLeasingView, ClientProspect } from "@/lib/world/model";

// The office's leasing moves (leasing-moves.ts, moves-store.ts). Made-up prospects only.

const move = (prospect: string, kind: LeasingMove["kind"], value: string, at: string): LeasingMove => ({ id: `${prospect}-${at}`, prospect, kind, value, at });

describe("leasing moves", () => {
  it("add up in the order they were made, keeping every note", () => {
    const v = officeViews([
      move("p-1", "note", "Wants a ground floor home", "2026-12-18T10:05:00Z"),
      move("p-1", "stage", "Tour booked", "2026-12-18T10:00:00Z"),
      move("p-1", "stage", "Toured", "2026-12-18T15:00:00Z"),
      move("p-1", "shownBy", "Dana", "2026-12-18T11:00:00Z"),
      move("p-1", "note", "Liked the light", "2026-12-18T15:01:00Z"),
      move("p-2", "shownBy", "Dana", "2026-12-18T09:00:00Z"),
      move("p-2", "shownBy", "", "2026-12-18T09:30:00Z"),
      move("p-2", "stage", "not-a-stage", "2026-12-18T09:40:00Z"),
    ]);
    expect(v.get("p-1")).toEqual({
      stage: "Toured",
      stageAt: "2026-12-18T15:00:00Z",
      reached: "Toured",
      shownBy: "Dana",
      notes: [
        { text: "Wants a ground floor home", at: "2026-12-18T10:05:00Z" },
        { text: "Liked the light", at: "2026-12-18T15:01:00Z" },
      ],
    });
    // A name taken away is gone, and a stage World does not know is never shown.
    expect(v.get("p-2")).toEqual(NO_OFFICE);
  });

  it("offer the next sensible steps", () => {
    expect(nextSteps("Contacted")).toEqual(["Tour booked", "Lost"]);
    expect(nextSteps("Tour booked")).toEqual(["Toured", "Lost"]);
    expect(nextSteps("Toured")).toEqual(["Applied", "Lost"]);
    expect(nextSteps("Applied")).toEqual(["Approved", "Lost"]);
    expect(nextSteps("Approved")).toEqual(["Lease signed", "Lost"]);
    expect(nextSteps("Lease signed")).toEqual([]);
  });

  it("use the sheet's own Lead status words, and read moves saved before that", () => {
    expect(OFFICE_STAGES).toEqual(["Contacted", "Tour booked", "Toured", "Applied", "Approved", "Lease signed", "Lost"]);
    const v = officeViews([
      move("p-9", "stage", "tourBooked", "2026-12-18T10:00:00Z"),
      move("p-9", "stage", "noShow", "2026-12-18T12:00:00Z"),
      move("p-8", "stage", "leased", "2026-12-18T12:00:00Z"),
    ]);
    expect(v.get("p-9")).toMatchObject({ stage: "Tour booked", notes: [{ text: NO_SHOW_NOTE }] });
    expect(v.get("p-8")!.stage).toBe("Lease signed");
  });

  it("check what the office types before it is kept", () => {
    expect(checkMove("stage", "Applied")).toEqual({ ok: true, kind: "stage", value: "Applied" });
    expect(checkMove("stage", "applied").ok).toBe(false);
    expect(checkMove("stage", "New").ok).toBe(false);
    expect(checkMove("stage", "deleted").ok).toBe(false);
    expect(checkMove("note", "  Can   move in Feb 1  ")).toEqual({ ok: true, kind: "note", value: "Can move in Feb 1" });
    expect(checkMove("note", "Card 4111 1111 1111 1111").ok).toBe(false);
    expect(checkMove("note", "SSN 123-45-6789").ok).toBe(false);
    expect(checkMove("note", "The gate code is 4417").ok).toBe(false);
    expect(checkMove("note", "x").ok).toBe(false);
    // A phone number, a zip code and a date are everyday notes, so they are kept.
    expect(checkMove("note", "Called back on 415 555 0134, wants 94110").ok).toBe(true);
    expect(checkMove("note", "Her cell is +1 (415) 555-0134").ok).toBe(true);
    expect(checkMove("note", "Zip code 94110 only").ok).toBe(true);
    expect(checkMove("note", "Moving 12/01/2027 with 2 cats").ok).toBe(true);
    // A bank number, an unformatted Social Security number and a door code are not.
    expect(checkMove("note", "Account 000123456789").ok).toBe(false);
    expect(checkMove("note", "Her number 123456789").ok).toBe(false);
    expect(checkMove("note", "Door code 4417").ok).toBe(false);
    expect(checkMove("note", "lockbox 9920 on the back door").ok).toBe(false);
    expect(checkMove("shownBy", "Dana")).toEqual({ ok: true, kind: "shownBy", value: "Dana" });
    expect(checkMove("shownBy", "").ok).toBe(true);
    expect(checkMove("shownBy", "Dana 555 0100").ok).toBe(false);
    expect(checkMove("shownBy", "dana@example.test").ok).toBe(false);
    expect(checkMove("delete", "everything").ok).toBe(false);
    expect(prospectKeyOk("p-cmabc123")).toBe(true);
    expect(prospectKeyOk("p-1; DROP TABLE")).toBe(false);
  });

  it("show on each prospect, and say when saving is not switched on", () => {
    const p: ClientProspect = { key: "p-1", callId: "1", aliases: ["p-1"], name: "Rae", when: "Dec 18", at: 0, firstAt: 0, calls: 1, phone: null, callBack: null, asked: "Asked about a studio.", agent: "Sarah", stage: "Contacted", wantsVisit: false, tour: null, buildingId: null, address: null, office: NO_OFFICE };
    const view: ClientLeasingView = { client: "Maple Homes", agent: null, zone: "UTC", toScheduleRead: true, detailsRead: true, span: null, prospects: [p], toSchedule: [], homes: null, facts: [], calendar: { connected: false, since: null }, system: null, consoleUrl: null, saving: { on: false, problem: null }, bookings: [], factsSent: false, bookingsRead: true, now: 0, bookingsComplete: true, bookingsSince: null, forRent: null, forRentProblem: null, team: [], showing: { people: [], calendarOwner: null } };
    expect(withOffice(view, null).saving).toEqual({ on: false, problem: null });
    // A move kept under any of a caller's calls shows on that caller.
    const again: ClientLeasingView = { ...view, prospects: [{ ...p, key: "p-1", aliases: ["p-2", "p-1"] }] };
    const seen = withOffice(again, { ok: true, value: [move("p-2", "stage", "Toured", "2026-12-18T10:00:00Z"), move("p-1", "note", "Liked it", "2026-12-18T11:00:00Z")] });
    expect([seen.prospects[0].office.stage, seen.prospects[0].office.notes.map((n) => n.text)]).toEqual(["Toured", ["Liked it"]]);
    expect(withOffice(view, { ok: false, missing: "Could not read." }).saving).toEqual({ on: true, problem: "Could not read." });
    const done = withOffice(view, { ok: true, value: [move("p-1", "stage", "Applied", "2026-12-18T10:00:00Z")] });
    expect(done.prospects[0]!.office.stage).toBe("Applied");
    expect(done.saving).toEqual({ on: true, problem: null });
  });

  it("close a visit to schedule once the office says how the call back went, but never a later ask", () => {
    const p: ClientProspect = { key: "p-9", callId: "9", aliases: ["p-7", "p-9"], name: "Rae", when: "Dec 18", at: 0, firstAt: 0, calls: 2, phone: null, callBack: null, asked: "Wants to see a studio.", agent: "Sarah", stage: "Contacted", wantsVisit: true, tour: null, buildingId: null, address: null, office: NO_OFFICE };
    const visit = (key: string, callId: string | null, at: string) => ({ key, name: "Rae", when: "Dec 18", at: Date.parse(at), what: "Wants a visit.", where: null, phone: null, callBack: null, callId, saveAs: key, office: NO_OFFICE });
    const view: ClientLeasingView = {
      client: "Maple Homes", agent: null, zone: "UTC", toScheduleRead: true, detailsRead: true, span: null, prospects: [p],
      toSchedule: [visit("v-a", "7", "2026-12-18T10:00:00Z"), visit("v-b", null, "2026-12-18T10:00:00Z"), visit("v-c", "9", "2026-12-20T10:00:00Z")],
      homes: null, facts: [], calendar: { connected: false, since: null }, system: null, consoleUrl: null, saving: { on: false, problem: null }, bookings: [], factsSent: false,
      bookingsRead: true, now: 0, bookingsComplete: true, bookingsSince: null, forRent: null, forRentProblem: null, team: [], showing: { people: [], calendarOwner: null },
    };
    // Nothing saved yet: every visit waits, each saved under its caller's prospect when World found the call.
    const none = withOffice(view, { ok: true, value: [] });
    expect(none.toSchedule.map((v) => [v.key, v.saveAs])).toEqual([["v-a", "p-9"], ["v-b", "v-b"], ["v-c", "p-9"]]);
    // "Tour set" on the caller on Dec 19 closes their Dec 18 ask, not their Dec 20 one. A visit with no call closes on its own key.
    const after = withOffice(view, { ok: true, value: [move("p-9", "stage", "Tour booked", "2026-12-19T09:00:00Z"), move("v-b", "stage", "Contacted", "2026-12-19T09:00:00Z")] });
    expect(after.toSchedule.map((v) => v.key)).toEqual(["v-c"]);
    expect(after.toSchedule[0]!.office.stage).toBe("Tour booked");
    // A note alone does not close anything.
    expect(withOffice(view, { ok: true, value: [move("p-9", "note", "Left a voicemail", "2026-12-21T09:00:00Z")] }).toSchedule).toHaveLength(3);
    expect(prospectKeyOk("v-b") && prospectKeyOk("p-9")).toBe(true);
  });

  it("are kept only in a database, never in memory", () => {
    expect(movesStore({} as NodeJS.ProcessEnv)).toBeNull();
    expect(movesStore({ DATABASE_URL: "not a database" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

// Against a real Postgres when one is given (WORLD_TEST_DATABASE_URL); skipped otherwise.
const url = process.env.WORLD_TEST_DATABASE_URL;
describe.skipIf(!url)("the Postgres store", () => {
  const pool = new Pool({ connectionString: url });
  const store = new PgMovesStore(pool);
  const org = `console-test-${Date.now()}`;
  afterAll(async () => {
    await pool.query("DELETE FROM world_leasing_moves WHERE org_id = $1", [org]);
    await pool.end();
  });

  it("adds moves with new random ids, keeps each company apart, and reads them back in order", async () => {
    const a = await store.add(org, { prospect: "p-1", kind: "stage", value: "Tour booked" });
    const b = await store.add(org, { prospect: "p-1", kind: "note", value: "Wants parking" });
    await store.add(`${org}-other`, { prospect: "p-1", kind: "stage", value: "lost" });
    if (!a.ok || !b.ok) throw new Error("should save");
    expect(a.value.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.value.id).not.toBe(b.value.id);
    const mine = await store.list(org);
    if (!mine.ok) throw new Error("should read");
    expect(mine.value.map((m) => m.value)).toEqual(["Tour booked", "Wants parking"]);
    expect(officeViews(mine.value).get("p-1")!.stage).toBe("Tour booked");
    await pool.query("DELETE FROM world_leasing_moves WHERE org_id = $1", [`${org}-other`]);
  });

  it("says so in plain words when the database is not there", async () => {
    const gone = new PgMovesStore(new Pool({ connectionString: "postgres://nobody:wrong@127.0.0.1:1/none", connectionTimeoutMillis: 2000 }));
    expect(await gone.add(org, { prospect: "p-1", kind: "note", value: "Hello there" })).toEqual({ ok: false, problem: "Your update was not saved. Try again in a minute." });
    expect((await gone.list(org)).ok).toBe(false);
  });
});

describe("The showing team", () => {
  const move = (prospect: string, value: string, at: string) => ({ id: at, prospect, kind: "shownBy" as const, value, at });
  it("reads the newest team and whose calendar it is", () => {
    const moves = [
      move(TEAM_PEOPLE, "Rae", "2026-12-18T10:00:00Z"),
      move(TEAM_PEOPLE, "Rae, Tom", "2026-12-18T11:00:00Z"),
      move(TEAM_CALENDAR, "Tom", "2026-12-18T12:00:00Z"),
      move("call-1", "Rae", "2026-12-18T13:00:00Z"),
    ];
    expect(showingTeam(moves)).toEqual({ people: ["Rae", "Tom"], calendarOwner: "Tom" });
    // Taken off the team: no longer the calendar's owner either.
    expect(showingTeam([...moves, move(TEAM_PEOPLE, "Rae", "2026-12-18T14:00:00Z")])).toEqual({ people: ["Rae"], calendarOwner: null });
  });
  it("keeps names only, once each", () => {
    expect(checkTeam(["Rae", " rae ", "Tom"], "Tom")).toEqual({ ok: true, value: { people: ["Rae", "Tom"], calendarOwner: "Tom" } });
    expect(checkTeam(["Rae 415 555 0134"], null).ok).toBe(false);
    expect(checkTeam(["rae@example.com"], null).ok).toBe(false);
    expect(checkTeam(["Rae, Tom"], null).ok).toBe(false);
    expect(checkTeam(["Rae"], "Tom").ok).toBe(false);
  });
});
