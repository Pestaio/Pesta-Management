import { rentView } from "./support/rent-view";
import { describe, expect, it } from "vitest";
import readXlsx from "read-excel-file/node";
import { DemoSource } from "@/lib/world/demo-source";
import { xlsx } from "@/lib/world/import/xlsx";
import type { AgentResults, RepairRow } from "@/lib/world/model";
import { emptyReport, homesReport, owingReport, repairsReport, reportFileName, reportSheet, savedReport, type ReportData, type ReportHome } from "@/lib/world/reports";

// Made-up homes only.
const home = (over: Partial<ReportHome>): ReportHome => ({
  landlord: "Maple Holdings",
  building: "12 Test Street",
  home: "1",
  state: "occupied",
  beds: 2,
  resident: "Pat Example",
  rent: 1000,
  leaseStart: "Jan 1, 2026",
  leaseEnd: "Dec 31, 2026",
  owes: 0,
  lastPaid: "Dec 2, 2026",
  ...over,
});

const repair = (over: Partial<RepairRow>): RepairRow => ({
  key: "k",
  buildingId: "b",
  address: "12 Test Street",
  home: "1",
  landlord: "Maple Holdings",
  problem: "Leaky sink",
  group: "on",
  status: "Being fixed",
  who: "Ace Plumbing",
  opened: "Dec 20",
  days: 4,
  ...over,
});

const DATA: ReportData = {
  month: "December 2026",
  homes: [
    home({ home: "10", owes: 300 }),
    home({ home: "2", owes: 900, resident: "Sam Sample" }),
    home({ home: "3", state: "forRent", resident: null, rent: 1200, owes: null, leaseStart: null, leaseEnd: null, lastPaid: null }),
    home({ home: "4", state: "down", resident: null, rent: 1100, owes: null, leaseStart: null, leaseEnd: null, lastPaid: null }),
    home({ home: "5", state: "movingIn", resident: "Lee New", owes: null, lastPaid: null }),
  ],
  repairs: [repair({ key: "a", days: 2 }), repair({ key: "b", group: "done", days: 9 }), repair({ key: "c", group: "emergency", status: "Emergency", days: 0 }), repair({ key: "d", days: 8 })],
};

describe("reports in one tap", () => {
  it("lists every home in unit order, with the month's rent of the rented ones", () => {
    const t = homesReport(DATA);
    expect(t.rows.map((r) => r[2])).toEqual(["2", "3", "4", "5", "10"]);
    expect(t.big).toBe("5");
    expect(t.small).toBe("homes, 3 rented for $3,000 a month");
    expect(t.total?.[6]).toBe(3000);
    expect(t.total?.[9]).toBe(1200);
    // An empty home shows no lease and no rent paid by anyone.
    const empty = t.rows.find((r) => r[2] === "3")!;
    expect(empty[4]).toBeNull();
    expect(empty[6]).toBeNull();
  });

  it("puts the biggest amount owed first and adds them up", () => {
    const t = owingReport(DATA);
    expect(t.rows.map((r) => r[0])).toEqual(["Sam Sample", "Pat Example"]);
    expect(t.big).toBe("$1,200");
    expect(t.small).toBe("owed by 2 homes for December 2026");
    expect(t.total?.[1]).toBe(1200);
  });

  it("says plainly when everyone has paid", () => {
    const t = owingReport({ ...DATA, homes: DATA.homes.map((h) => ({ ...h, owes: h.owes === null ? null : 0 })) });
    expect(t.rows).toEqual([]);
    expect(t.big).toBe("$0");
    expect(t.small).toBe("Everyone has paid for December 2026");
    expect(t.total).toBeUndefined();
  });

  it("counts empty homes, and which are ready to rent", () => {
    const t = emptyReport(DATA);
    expect(t.rows.map((r) => r[2])).toEqual(["3", "4"]);
    expect(t.small).toBe("empty homes, 1 ready to rent");
  });

  it("keeps open repairs only, emergencies first, then the oldest", () => {
    const t = repairsReport(DATA);
    expect(t.rows.map((r) => r[7])).toEqual([0, 8, 2]);
    expect(t.small).toBe("open repairs, 1 emergency");
  });

  it("turns the agents' report into hours, and says so when it is not counted", () => {
    const base = { span: "Dec 18 to Dec 24" } as AgentResults;
    expect(savedReport(base)).toEqual({ ok: false, missing: "The hours saved are not counted for this town yet." });
    const r = savedReport({
      ...base,
      report: {
        savedMinutes: 150,
        agents: [],
        notCounted: [],
        lines: [
          { task: "answer", what: "Answer a call", count: 30, each: 4, minutes: 120 },
          { task: "tour", what: "Book a tour", count: 0, each: 10, minutes: 0 },
          { task: "workOrder", what: "Write a work order", count: 3, each: 10, minutes: 30 },
        ],
      },
    });
    if (!r.ok) throw new Error(r.missing);
    expect(r.table.rows).toEqual([["Answer a call", 30, 4, 2], ["Write a work order", 3, 10, 0.5]]);
    expect(r.table.big).toBe("2.5");
    expect(r.table.total).toEqual(["All together", 33, null, 2.5]);
  });

  it("writes a spreadsheet Excel opens, with a title, the header and the total", async () => {
    const t = owingReport(DATA);
    const sheets = await readXlsx(Buffer.from(xlsx([{ name: "Who owes", rows: reportSheet(t, "Test company. Made Dec 24, 2026.") }])));
    const rows = sheets[0].data;
    expect(rows[0][0]).toBe("Who owes rent");
    expect(String(rows[1][0])).toContain("Test company.");
    expect(rows.find((r) => r[0] === "Resident")).toBeTruthy();
    expect(rows.at(-1)?.[0]).toBe("All together");
    expect(reportFileName("owing", "2026-12-24")).toBe("Who owes 2026-12-24.xlsx");
  });
});

describe("reports on the demo town", () => {
  const src = new DemoSource();

  it("agree with the Rent page on what is owed", async () => {
    const [data, rent] = await Promise.all([src.reportData("demo-org", "pm-1"), rentView(src.rent("demo-org", "pm-1", { find: null, show: "all", page: 1 }))]);
    if (!data.ok) throw new Error(data.missing);
    if (!rent.ok) throw new Error(rent.missing);
    const t = owingReport(data.value);
    expect(t.rows.length).toBe(rent.value.matching);
    expect(t.total?.[1]).toBe(rent.value.due - rent.value.paid);
  });

  it("agree with the Repairs page on what is open", async () => {
    const [data, list] = await Promise.all([src.reportData("demo-org", "pm-1"), src.repairList("demo-org", "pm-1", { find: null, show: "all", page: 1 })]);
    if (!data.ok) throw new Error(data.missing);
    if (!list.ok) throw new Error(list.missing);
    expect(repairsReport(data.value).rows.length).toBe(list.value.counts.all);
  });

  it("say what is missing for a company with no demo data", async () => {
    const r = await src.reportData("someone-else", "pm-1");
    expect(r.ok).toBe(false);
  });
});
