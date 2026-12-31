import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Made-up console answers. list_calls pages of 100, newest first, as the console gives them.
const pages: Record<string, unknown>[][] = [];
const asked: Record<string, unknown>[] = [];
vi.mock("@/lib/world/console/mcp", () => ({
  callConsoleTool: async (_link: unknown, _tool: string, args: Record<string, unknown>) => {
    asked.push(args);
    return { ok: true, value: { calls: pages.shift() ?? [] } };
  },
  listOf: (r: { value: { calls: unknown[] } }) => r.value.calls,
}));

import { forgetBookings, isBookedCall, readBookings } from "@/lib/world/console/bookings";
import { availabilityFrom, parseCsv, parseDay, sheetCsvUrl, sheetLinkOf } from "@/lib/world/console/sheet";
import { transcriptLines } from "@/lib/world/console/call";

const LINK = { url: "https://console.example", key: "pk_test_00000000", org: null };
const at = (i: number) => new Date(Date.UTC(2026, 11, 1) - i * 3_600_000).toISOString();
const call = (i: number, booked: boolean) => ({ id: `c${i}`, at: at(i), agent: "Sarah", ...(booked ? { booking: { what: "Tour", when_text: "Saturday at 11" } } : {}) });

describe("Booked calls, the console's rule", () => {
  it("lets a person's filing win, then the booking unless it was an emergency handed on", () => {
    expect(isBookedCall({ filed_as: "booked" })).toBe(true);
    expect(isBookedCall({ filed_as: "work_order", booking: { what: "Tour" } })).toBe(false);
    expect(isBookedCall({ booking: { what: "Tour" } })).toBe(true);
    expect(isBookedCall({ booking: { what: "Tour" }, outcome: "emergency_human" })).toBe(false);
    expect(isBookedCall({})).toBe(false);
  });
});

describe("Every booking since the first call", () => {
  beforeEach(() => {
    forgetBookings();
    pages.length = 0;
    asked.length = 0;
  });

  it("reads back through the whole history, keeps only booked calls, then reads just the new ones", async () => {
    pages.push(Array.from({ length: 100 }, (_, i) => call(i, i % 10 === 0)));
    pages.push(Array.from({ length: 30 }, (_, i) => call(100 + i, i === 5)));
    const first = await readBookings(LINK, "pesta-demo", 1_000);
    expect(first).toMatchObject({ ok: true, complete: true, first: at(129) });
    if (!first.ok) return;
    expect(first.calls.map((c) => c.id)).toEqual(["c0", "c10", "c20", "c30", "c40", "c50", "c60", "c70", "c80", "c90", "c105"]);
    expect(asked[1]).toMatchObject({ until: at(99) });

    // Within a minute: no new read.
    expect((await readBookings(LINK, "pesta-demo", 30_000)).ok).toBe(true);
    expect(asked).toHaveLength(2);

    // Later: only the calls since a day before the newest one (a call can be filed late), and not the history again.
    pages.push([{ id: "c-new", at: "2026-12-02T10:00:00.000Z", booking: { what: "Tour" } }]);
    const later = await readBookings(LINK, "pesta-demo", 90_000);
    expect(asked).toHaveLength(3);
    expect(asked[2]).toMatchObject({ since: at(24) });
    expect(later.ok && later.calls[0].id).toBe("c-new");
  });
});

describe("The homes for rent sheet", () => {
  const TODAY = { y: 2026, m: 11, d: 19 };
  it("only reads Google Sheets links, as CSV", () => {
    expect(sheetCsvUrl("https://docs.google.com/spreadsheets/d/abc123/edit#gid=42")).toBe("https://docs.google.com/spreadsheets/d/abc123/gviz/tq?tqx=out:csv&gid=42");
    expect(sheetCsvUrl("https://example.com/sheet.csv")).toBeNull();
    expect(sheetLinkOf("pesta-demo", { PESTA_WORLD_CLIENT_SHEETS: "other=x;pesta-demo=https://docs.google.com/spreadsheets/d/abc123/edit" } as unknown as NodeJS.ProcessEnv)).toBe("https://docs.google.com/spreadsheets/d/abc123/edit");
    expect(sheetLinkOf("nobody", {} as unknown as NodeJS.ProcessEnv)).toBeNull();
  });

  it("reads days the way sheets write them", () => {
    expect(parseDay("1/15/2027", TODAY)).toEqual([2027, 0, 15]);
    expect(parseDay("Jan 15", TODAY)).toEqual([2027, 0, 15]);
    expect(parseDay("2027-02-30", TODAY)).toBeNull();
  });

  it("keeps the free homes by building, holds back the rest, and never shows market rent", () => {
    const csv = [
      "Property,Unit,Beds,Baths,Market Rent,Quoted Rent,Available,Status,Special",
      "Maple Court,101,1,1,\"$2,100\",\"$1,950\",12/01/2026,Vacant,First month free",
      ",102,2,1,2600,2450,1/15/2027,,none",
      ",103,2,2,2700,2500,,Leased,",
      "Oak House,7,0,1,1500,1400,Now,Pending,",
      "Oak House,8,0,1,1500,1425,Now,Vacant,",
    ].join("\n");
    const a = availabilityFrom(parseCsv(csv), TODAY);
    expect(a.buildings.map((b) => [b.name, b.onSheet, b.homes.length])).toEqual([["Maple Court", 3, 2], ["Oak House", 2, 1]]);
    expect(a.buildings[0].homes[0]).toMatchObject({ unit: "101", beds: 1, rent: 1950, ready: "Now", special: "First month free" });
    expect(a.buildings[0].homes[1]).toMatchObject({ unit: "102", rent: 2450, ready: "Jan 15", special: null });
    expect(a.buildings[1].homes[0]).toMatchObject({ unit: "8", beds: 0, rent: 1425 });
  });
});

describe("A call's words", () => {
  it("splits who said what, joins the lines that go on, and takes codes out", () => {
    const lines = transcriptLines("Agent: Hi, this is Sarah.\nUser: I want to see the one bedroom.\nand my gate code is 4521\n\nAgent: Saturday at 11 works.");
    expect(lines.map((l) => l.who)).toEqual(["agent", "caller", "agent"]);
    expect(lines[1].text).toContain("one bedroom");
    expect(lines[1].text).not.toContain("4521");
    expect(transcriptLines(null)).toEqual([]);
  });
});

describe("A special on the sheet", () => {
  it("shows an offer, never a note written for the agent", () => {
    const csv = ["Property,Unit,Rent,Concession", "Maple Court,1,1900,One month free on a 13 month lease", "Maple Court,2,1950,When quoting the move in say the special price"].join("\n");
    const homes = availabilityFrom(parseCsv(csv), { y: 2026, m: 11, d: 19 }).buildings[0].homes;
    expect(homes.map((h) => h.special)).toEqual(["One month free on a 13 month lease", null]);
  });
});
