import { describe, expect, it } from "vitest";
import { isProspectCall, leasingFrom, tourOf } from "@/lib/world/console/leasing";
import type { PmsUnit } from "@/lib/world/console/pms";
import type { WorldTown } from "@/lib/world/model";

// Made-up calls and homes only. No real client.
const now = Date.parse("2026-12-18T20:00:00Z");
const town: WorldTown = {
  orgId: "console-alder-homes",
  manager: { id: "office", name: "Alder Homes" },
  timeZone: "America/Los_Angeles",
  districts: [],
  buildings: [
    { id: "b1", districtId: "x", kind: null, address: "12 Alder Way", place: { city: null, state: null, zip: null, lat: null, lng: null }, windows: "ro", yearBuilt: null },
  ],
};
const unit = (number: string, occupied: boolean, listed: boolean, marketRent: number | null): PmsUnit => ({ pmsId: null, number, bedrooms: 1, bathrooms: 1, sizeSqFt: 600, marketRent, occupied, listed });
const world = {
  name: "Alder Homes",
  zone: "America/Los_Angeles",
  town,
  units: new Map([["b1", [unit("2", false, true, 2100), unit("1", true, false, 2000), unit("3", false, false, null)]]]),
  sheets: [
    { title: "Applying and leasing", paragraphs: ["Apply online. Income of three times the rent."] },
    { title: "Who we are", paragraphs: ["A family company."] },
  ],
  placeOf: (p: unknown) => (typeof p === "string" && p.startsWith("The Alder") ? "b1" : null),
};
const CALLS = [
  { id: "c1", at: "2026-12-18T18:00:00Z", agent: "Sarah", caller_type: "prospect", caller_name: "Lena P", summary: "Asked about a one-bedroom.", property: "The Alder", booking: { kind: "tour", what: "Tour of The Alder, unit 2", when_text: "Saturday, 11am", who: "Lena P" } },
  { id: "c2", at: "2026-12-17T18:00:00Z", agent: "Sarah", caller_type: "prospect", caller_name: "Omar K", summary: "Wants to see a studio. The gate code is 1234." },
  { id: "c3", at: "2026-12-16T18:00:00Z", agent: "Joy", caller_type: "resident", summary: "Leaky faucet." },
  { id: "c4", at: "2026-12-15T18:00:00Z", agent: "Joy", caller_type: "prospect", call_type: "spam", summary: "Robocall." },
  { id: "c1", at: "2026-12-18T18:00:00Z", agent: "Sarah", caller_type: "prospect", caller_name: "Lena P", summary: "Asked about a one-bedroom." },
];
const WAITING = [
  { id: "m1", kind: "Visit to schedule", at: "2026-12-17T18:05:00Z", call_id: "c2", from: "Omar K", summary: "Wants to visit a studio this week.", where: "The Alder" },
  { id: "m2", kind: "Message for the office", at: "2026-12-17T19:00:00Z", from: "Ana R", summary: "Call me back about a deposit." },
];

describe("Leasing in a client's World", () => {
  it("knows a prospect's call", () => {
    expect(CALLS.map((c) => isProspectCall(c))).toEqual([true, true, false, false, true]);
    expect(tourOf({ what: "Tour of unit 2", when_text: "Saturday, 11am" })).toBe("Tour of unit 2, Saturday, 11am");
    expect(tourOf(null)).toBeNull();
  });

  it("logs each prospect once, newest first, with where they stand", () => {
    const v = leasingFrom(world, CALLS, WAITING, null, now);
    expect(v.prospects.map((p) => [p.name, p.stage, p.wantsVisit, p.tour, p.address])).toEqual([
      ["Lena P", "Tour booked", false, "Tour of The Alder, unit 2, Saturday, 11am", "12 Alder Way"],
      ["Omar K", "Contacted", true, null, null],
    ]);
    // A sentence about a code never reaches the screen.
    expect(v.prospects[1].asked).toBe("Wants to see a studio.");
    expect(v.toSchedule.map((x) => [x.name, x.what, x.where])).toEqual([["Omar K", "Wants to visit a studio this week.", "The Alder"]]);
    expect(v.span).toBe("Dec 17 to Dec 18");
    // The leasing agent is named as the console names them, from who took the calls; never a name typed into World.
    expect(v.agent).toBe("Sarah");
    expect(leasingFrom(world, CALLS.map((c) => ({ ...c, agent: "Ava" })), WAITING, null, now).agent).toBe("Ava");
    expect(leasingFrom(world, [], WAITING, null, now).agent).toBeNull();
  });

  it("keeps a caller who rings again as one prospect, with a call back link", () => {
    const calls = [
      { id: "c9", at: "2026-12-18T19:00:00Z", agent: "Sarah", caller_type: "prospect", caller_number: "+14155550134", summary: "Called again about the tour.", booking: { what: "Tour of unit 2", when_text: "Sunday" } },
      { id: "c8", at: "2026-12-16T19:00:00Z", agent: "Sarah", caller_type: "prospect", caller_number: "+14155550134", caller_name: "Rae T", summary: "Asked about a studio." },
      { id: "c7", at: "2026-12-15T19:00:00Z", agent: "Sarah", caller_type: "prospect", caller_number: "not a number", caller_name: "Bo", summary: "Asked about parking." },
    ];
    const waiting = [{ id: "m9", kind: "Visit to schedule", at: "2026-12-16T19:05:00Z", from: "Rae T", phone: "+14155550134", summary: "Wants to visit." }];
    const v = leasingFrom(world, calls, waiting, null, now);
    expect(v.prospects.map((p) => [p.key, p.aliases, p.name, p.calls, p.stage, p.tour, p.phone, p.callBack, p.asked])).toEqual([
      ["p-c8", ["p-c9", "p-c8"], "Rae T", 2, "Tour booked", "Tour of unit 2, Sunday", "+1 415 555 0134", "tel:+14155550134", "Called again about the tour."],
      ["p-c7", ["p-c7"], "Bo", 1, "Contacted", null, null, null, "Asked about parking."],
    ]);
    expect(v.toSchedule.map((x) => [x.phone, x.callBack])).toEqual([["+1 415 555 0134", "tel:+14155550134"]]);
    expect([v.zone, v.toScheduleRead, v.detailsRead]).toEqual(["America/Los_Angeles", true, true]);
    // A list the console could not give is said so, never shown as "nobody waiting".
    const blind = leasingFrom(world, calls, [], null, now, { waiting: false, details: false });
    expect([blind.toScheduleRead, blind.detailsRead]).toEqual([false, false]);
  });

  it("lists only homes listed for rent, and only the sheets about renting", () => {
    const v = leasingFrom(world, CALLS, WAITING, null, now);
    expect(v.homes).toEqual([{ buildingId: "b1", address: "12 Alder Way", home: "2", beds: 1, baths: 1, sizeSqFt: 600, rent: 2100 }]);
    expect(v.facts.map((f) => f.title)).toEqual(["Applying and leasing"]);
    expect(leasingFrom({ ...world, units: new Map() }, CALLS, WAITING, null, now).homes).toBeNull();
  });

  it("says whether a showing calendar is connected, from the console", () => {
    const none = leasingFrom(world, [], [], { connected_accounts: [], pms: "knock", console_url: "https://console.example.com/org/alder" }, now);
    expect(none).toMatchObject({ calendar: { connected: false, since: null }, system: "Knock", consoleUrl: "https://console.example.com/org/alder", span: null });
    const on = leasingFrom(world, [], [], { connected_accounts: [{ kind: "CALENDAR", status: "connected", since: "2026-10-01T15:00:00Z" }], pms: "buildium" }, now);
    expect(on).toMatchObject({ calendar: { connected: true, since: "Oct 1" }, system: "Buildium", consoleUrl: null });
  });
});

describe("A call's words in Leasing", () => {
  it("keeps numbers and emails in the console, and cuts at a whole sentence", async () => {
    const { tidy } = await import("@/lib/world/console/leasing");
    expect(tidy("- Looking for a studio. Could you spell that? 845-55-86875. Mail me at a.b@example.com. Your email is ab16mail. com. Wants to move in January.")).toBe("Looking for a studio. Wants to move in January.");
    expect(tidy("One. Two two two. Three three three three.", 12)).toBe("One.");
    // No dash as punctuation: a range, a new sentence, a pause.
    expect(tidy("Are you looking to move in? - Sarah: We have 2 - 3 bedrooms \u2014 all near the park. Pets ok - small dogs only.")).toBe("Are you looking to move in? Sarah: We have 2 to 3 bedrooms, all near the park. Pets ok, small dogs only.");
    expect(tidy("Budget 1800\u20132000, move-in soon.")).toBe("Budget 1800 to 2000, move-in soon.");
    expect(tidy("The lockbox opens with 4417. Ask for Sam.")).toBe("Ask for Sam.");
  });
});

describe("A call Joy hands to Sarah", () => {
  // Made-up lines: the front line rings Joy, the leasing line rings Sarah. Sarah's leg comes from Joy's line.
  const FRONT = "+15550000001", LEASING = "+15550000002", PERSON = "+15550001234", OTHER = "+15550005678";
  const lines: [string, string][] = [[FRONT, "Joy"], [LEASING, "Sarah"]];
  const joy = { id: "j1", at: "2026-12-18T17:00:00Z", agent: "Joy", caller_number: PERSON, line_called: FRONT, duration_sec: 70, caller_type: "prospect", summary: "Wants a tour." };
  const sarah = { id: "s1", at: "2026-12-18T17:01:05Z", agent: "Sarah", caller_number: FRONT, line_called: LEASING, duration_sec: 200, caller_type: "prospect", caller_name: "Lena P", summary: "Booked a tour.", booking: { what: "Tour of The Alder", when_text: "Saturday, 11am" } };
  // Someone else's call, handed on a few minutes later from the same front line.
  const joy2 = { ...joy, id: "j2", at: "2026-12-18T17:10:00Z", caller_number: OTHER };
  const sarah2 = { ...sarah, id: "s2", at: "2026-12-18T17:11:02Z", caller_name: "Omar K" };

  it("is one conversation: the caller's own number, counted once, never the client's line", () => {
    const v = leasingFrom({ ...world, lines }, [sarah2, joy2, sarah, joy], [], null, now, undefined, { bookings: { calls: [sarah2, sarah], near: [joy2, joy], complete: true, first: joy.at } });
    expect(v.bookings.map((b) => [b.who, b.phone, b.callId])).toEqual([["Omar K", "+1 555 000 5678", "s2"], ["Lena P", "+1 555 000 1234", "s1"]]);
    expect(v.prospects.map((p) => [p.name, p.calls, p.phone])).toEqual([["Omar K", 1, "+1 555 000 5678"], ["Lena P", 1, "+1 555 000 1234"]]);
  });

  it("never offers a client's own line to call back when the first leg is not known", () => {
    const v = leasingFrom({ ...world, lines }, [sarah], [], null, now, undefined, { bookings: { calls: [sarah], complete: false, first: null } });
    expect(v.bookings[0]).toMatchObject({ who: "Lena P", phone: null, callBack: null });
  });
});

describe("The four tour facts on a client's tours", () => {
  const call = { id: "f1", at: "2026-12-18T18:00:00Z", agent: "Sarah", caller_type: "prospect", caller_name: "Lena P", summary: "Booked a tour.", property: "The Alder" };
  const booked = (booking: Record<string, unknown>) => leasingFrom(world, [], [], null, now, undefined, { bookings: { calls: [{ ...call, booking }], complete: true, first: call.at } });

  it("says once that the console does not send them yet, instead of calling every tour short", () => {
    const v = booked({ what: "Tour of The Alder", when_text: "Saturday, 11am" });
    expect(v.factsSent).toBe(false);
    expect(v.bookings[0].facts).toEqual({ moveIn: null, budget: null, pets: null, home: null });
  });

  it("shows what the console sent, and a fact that is not right as missing", () => {
    const v = booked({ what: "Tour", move_in: "2027-03-01", budget: 2450, pets: "A small dog", unit: "2" });
    expect(v.factsSent).toBe(true);
    expect(v.bookings[0].facts).toEqual({ moveIn: "2027-03-01", budget: 2450, pets: "A small dog", home: "Unit 2" });
    const bad = booked({ what: "Tour", move_in: "March", budget: "a lot", pets: "  " });
    expect(bad.factsSent).toBe(true);
    expect(bad.bookings[0].facts).toEqual({ moveIn: null, budget: null, pets: null, home: null });
  });

  it("knows which home in a building with only one", () => {
    const one = leasingFrom({ ...world, units: new Map([["b1", [unit("1", false, true, 2100)]]]) }, [], [], null, now, undefined, { bookings: { calls: [{ ...call, booking: { what: "Tour", budget: 3000 } }], complete: true, first: call.at } });
    expect(one.bookings[0].facts.home).toBe("The house");
  });
});

describe("A visit to schedule", () => {
  it("takes the number as the console's message writes it, and the call it came from", () => {
    const visit = { id: "m1", kind: "Visit to schedule", from: "Lena P", phone: "5550001234", at: "2026-12-18T17:05:00Z", call_id: "rt_call_abc", summary: "Wants a tour." };
    const v = leasingFrom(world, [], [visit], null, now);
    expect(v.toSchedule[0]).toMatchObject({ name: "Lena P", phone: "+1 555 000 1234", callBack: "tel:+15550001234", callId: "rt_call_abc" });
    expect(leasingFrom(world, [], [{ ...visit, phone: "12" }], null, now).toSchedule[0].callBack).toBeNull();
  });
});
