import { describe, expect, it } from "vitest";
import readXlsx from "read-excel-file/node";
import { build, type Plan } from "@/lib/world/import/build";
import { match } from "@/lib/world/import/match";
import { sheetFromText, toTable } from "@/lib/world/import/read";
import { PACKAGE_VERSION, packageSheets, packageWorkbook, portfolioPackage } from "@/lib/world/import/send";
import { colName, crc32, xlsx } from "@/lib/world/import/xlsx";

// Made-up files only: every name, address and number here is invented.

const plan = (csv: string, file: string): Plan => {
  const t = toTable(sheetFromText(csv, file))!;
  return { table: t, match: match(t) };
};

const OWNERS = "Name,Phone,Properties\nMaple Way Holdings LLC,2135550110,Maple Way Apartments\nSpringfield Homes,2135550120,Oak Court\n";
const ROLL = [
  "Property,Unit,Tenant,Phone,Email,Rent,Lease From,Lease To",
  "Maple Way Apartments,101,Pat Lane,2135550101,pat@example.com,1500,01/01/2026,12/31/2026",
  "Maple Way Apartments,102,Sam Rivera and Lee Chen,2135550102,,1650,02/01/2026,01/31/2027",
  "Oak Court,1,=SUM(A1:A9),2135550103,,1200,03/01/2026,02/28/2027",
].join("\n");

const portfolio = () => build([plan(OWNERS, "Owner list.csv"), plan(ROLL, "rent roll.csv")]);

describe("the package for the voice console", () => {
  it("links every record by ref, and makes no ids", () => {
    const pkg = portfolioPackage(portfolio(), "maple-way-test", new Date("2026-12-23T12:00:00Z"));
    expect(pkg.version).toBe(PACKAGE_VERSION);
    expect(pkg.client).toBe("maple-way-test");
    expect(pkg.counts.Owners).toBe(2);
    expect(pkg.counts.Properties).toBe(2);
    expect(pkg.counts.Units).toBe(3);
    expect(pkg.counts.Residents).toBe(4);

    const refs = (t: keyof typeof pkg.records) => new Set(pkg.records[t].map((r) => r.ref));
    for (const t of Object.keys(pkg.records) as (keyof typeof pkg.records)[]) expect(refs(t).size).toBe(pkg.records[t].length);
    for (const p of pkg.records.Properties) expect(refs("Owners").has(p.links.landlord!)).toBe(true);
    for (const u of pkg.records.Units) expect(refs("Properties").has(u.links.building!)).toBe(true);
    for (const r of pkg.records.Residents) expect(refs("Units").has(r.links.home!)).toBe(true);
    for (const l of pkg.records.Leases) for (const r of l.links.residents ?? []) expect(refs("Residents").has(r)).toBe(true);

    // The console gives ids: no schema id column is ever filled.
    const json = JSON.stringify(pkg.records);
    for (const id of ["Owner ID", "Property ID", "Unit ID", "Resident ID", "Lease ID", "Vendor ID"]) expect(json).not.toContain(`"${id}"`);
  });

  it("gives the same refs for the same files, whatever their order", () => {
    const a = portfolioPackage(portfolio(), "x", new Date(0));
    const b = portfolioPackage(build([plan(ROLL, "rent roll.csv"), plan(OWNERS, "Owner list.csv")]), "x", new Date(0));
    const refs = (p: typeof a) => Object.values(p.records).flatMap((list) => list.map((r) => r.ref)).sort();
    expect(refs(b)).toEqual(refs(a));
    expect(a.records.Properties.map((r) => r.ref)).not.toContain("p-1");
  });
});

describe("the Excel file", () => {
  it("names columns in the schema's words, with where each record belongs", () => {
    const sheets = packageSheets(portfolio());
    expect(sheets.map((s) => s.name)).toEqual(["Landlords", "Buildings", "Homes", "Residents", "Leases"]);
    const homes = sheets.find((s) => s.name === "Homes")!;
    expect(homes.rows[0]![0]).toBe("Building");
    expect(homes.rows[0]).toContain("Unit number");
    const buildings = sheets.find((s) => s.name === "Buildings")!;
    expect(buildings.rows.slice(1).map((r) => r[0]).sort()).toEqual(["Maple Way Holdings LLC", "Springfield Homes"]);
  });

  it("opens in a spreadsheet reader with every row, and a cell that looks like a formula stays text", async () => {
    const bytes = packageWorkbook(portfolio());
    const sheets = await readXlsx(Buffer.from(bytes));
    const residents = sheets.find((s) => s.sheet === "Residents")!.data;
    expect(residents.length).toBe(5);
    const all = residents.flat().map(String);
    expect(all).toContain("Pat");
    expect(all.some((c) => c.includes("=SUM(A1:A9)"))).toBe(true);
  });

  it("writes text, numbers and names Excel accepts", async () => {
    const bytes = xlsx([
      { name: "A/B: one?", rows: [["Name", "Rent"], ["Pat & Lee <Home>", 1500], ["Line\u0001break", null]] },
      { name: "A/B: one?", rows: [["Only"]] },
    ]);
    const sheets = await readXlsx(Buffer.from(bytes));
    expect(sheets.map((s) => s.sheet)).toEqual(["A B  one", "A B  one 2"]);
    expect(sheets[0]!.data[1]).toEqual(["Pat & Lee <Home>", 1500]);
    expect(sheets[0]!.data[2]![0]).toBe("Linebreak");
  });

  it("counts columns and checks bytes the way Excel and zip do", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(colName)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});
