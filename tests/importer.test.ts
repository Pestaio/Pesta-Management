import { describe, expect, it } from "vitest";
import { build, label, preview, splitAddress, splitBuildings, splitNames, type Plan } from "@/lib/world/import/build";
import { date, listWord, money, phone, yesNo } from "@/lib/world/import/clean";
import { neverKept } from "@/lib/world/import/fields";
import { mainTab, match } from "@/lib/world/import/match";
import { cellText, findHeader, sheetFromText, toTable } from "@/lib/world/import/read";

// Made-up files only: every name, address and number here is invented.

const plan = (csv: string, file: string, sheet = ""): Plan => {
  const t = toTable(sheetFromText(csv, file, sheet))!;
  return { table: t, match: match(t) };
};
const all = (p: ReturnType<typeof build>) => JSON.stringify([...Object.values(p.records)].map((m) => [...m.values()]));

describe("reading cells and rows", () => {
  it("reads workbook cells as plain text", () => {
    expect(cellText(new Date(Date.UTC(2025, 2, 1)))).toBe("2025-03-01");
    expect(cellText(1250)).toBe("1250");
    expect(cellText(true)).toBe("Yes");
    expect(cellText(null)).toBe("");
  });

  it("skips a title banner to find the header row", () => {
    const grid = [["Rent Roll"], ["As of 12/01/2026", ""], [], ["Unit", "Tenant", "Rent", "Lease From"], ["101", "Pat Lane", "1,500.00", "01/01/2026"]];
    expect(findHeader(grid)).toBe(3);
  });

  it("reads semicolon and tab files", () => {
    expect(sheetFromText("Name;Phone\nPat;2135550101\n", "x.csv").grid[1]).toEqual(["Pat", "2135550101"]);
    expect(sheetFromText("Name\tPhone\nPat\t2135550101\n", "x.tsv").grid[1]).toEqual(["Pat", "2135550101"]);
  });
});

describe("cleaning cells", () => {
  it("reads dates in the ways files write them", () => {
    for (const s of ["2026-03-01", "3/1/2026", "03/01/26", "Mar 1, 2026", "March 1st, 2026", "1 Mar 2026", "46082"]) expect(date(s), s).toBe("2026-03-01");
    expect(date("13/45/2026")).toBeNull();
    expect(date("soon")).toBeNull();
  });

  it("reads money and phones", () => {
    expect(money("$1,250.00")).toBe(1250);
    expect(money("(45.00)")).toBe(-45);
    expect(money("1,500/mo")).toBe(1500);
    expect(money("call")).toBeNull();
    expect(phone("Mobile: (213) 555-0101, Home: 213-555-0199")).toBe("(213) 555-0101");
    expect(phone("+1 213.555.0101 ext 4")).toBe("(213) 555-0101");
    expect(phone("555-0101")).toBeNull();
  });

  it("maps other systems' words to the schema's list words", () => {
    expect(listWord("Unit status", "Vacant-Unrented")).toBe("Vacant-Unrented");
    expect(listWord("Unit status", "vacant")).toBe("Vacant-Unrented");
    expect(listWord("Lease status", "MTM")).toBe("Month-to-month");
    expect(listWord("Trade", "Plumber, HVAC")).toBe("Plumbing");
    expect(listWord("Trade", "Handyman")).toBe("General");
    expect(listWord("Property type", "Residential - Single Family")).toBe("Single-family home");
    expect(listWord("Resident status", "sideways")).toBeNull();
    expect(yesNo("No")).toBe("No");
    expect(yesNo("Y")).toBe("Yes");
  });

  it("splits addresses and names", () => {
    expect(splitAddress("12 Harbor View Rd, Apt 4, Long Beach, CA 90802")).toEqual({ street: "12 Harbor View Rd", home: "4", city: "Long Beach", state: "CA", zip: "90802" });
    expect(splitAddress("12 Harbor View Rd #4B")).toEqual({ street: "12 Harbor View Rd", home: "4B" });
    expect(splitNames("Lane, Pat")).toEqual([{ first: "Pat", last: "Lane" }]);
    expect(splitNames("Sam and Robin Ortiz")).toEqual([
      { first: "Sam", last: "Ortiz" },
      { first: "Robin", last: "Ortiz" },
    ]);
  });
});

describe("knowing what a file is about", () => {
  it("reads a rent roll as residents, a vendor list as vendors", () => {
    expect(mainTab({ headers: ["Unit", "Tenant", "Rent", "Deposit", "Lease From", "Lease To"], file: "export.csv", sheet: "" }).tab).toBe("Residents");
    expect(mainTab({ headers: ["Name", "Trade", "Phone", "Email"], file: "export.csv", sheet: "" }).tab).toBe("Vendors");
    expect(mainTab({ headers: ["Property", "City", "State", "Zip", "Property Type"], file: "a.csv", sheet: "" }).tab).toBe("Properties");
  });

  it("asks when nothing says what the file is about, and uses the file name when it does", () => {
    expect(mainTab({ headers: ["Name", "Phone", "Email"], file: "export.csv", sheet: "" }).sure).toBe(false);
    expect(mainTab({ headers: ["Name", "Phone", "Email"], file: "Owner list.csv", sheet: "" })).toEqual({ tab: "Owners", sure: true });
  });

  it("never reads Social Security, bank, card, password or gate code columns", () => {
    for (const h of ["SSN", "Social Security #", "Bank Account Number", "Routing", "Credit Card", "Password", "Gate Code", "Lockbox", "Door code", "Date of Birth", "Driver's License"]) expect(neverKept(h), h).toBe(true);
    for (const h of ["Tenant", "Unit", "Phone", "Email", "Lease Status", "Notes"]) expect(neverKept(h), h).toBe(false);
  });

  it("lets the person choose or skip a column", () => {
    const t = toTable(sheetFromText("Tenant,Cell #2,Misc\nPat Lane,2135550101,x\n", "r.csv"))!;
    const m = match(t, { misc: "Residents.Language", "cell number 2": "skip" });
    expect(m.bindings.map((b) => b.field)).toEqual(["link.fullName", null, "Residents.Language"]);
  });
});

const RENT_ROLL = `Pesta Property Management,,,,,,,
Rent Roll as of 12/01/2026,,,,,,,
Unit,Tenant,Phone Numbers,Emails,Status,Rent,Deposit,Lease From,Lease To,SSN,Gate Code
-> Sunny Court - 410 Maple Ave Los Angeles CA 90012,,,,,,,,,,
101,"Lane, Pat",Mobile: (213) 555-0101,pat.lane@example.com,Current,"1,500.00",1500,01/01/2026,12/31/2026,123-45-6789,4521
102,VACANT,,,Vacant-Unrented,,,,,,
103,Sam and Robin Ortiz,213-555-0103,ortiz@example.com,Notice,"1,725.00",900,03/01/2025,02/28/2026,987-65-4321,7788
104,Kim Doe,,,Current,"1,400.00",,soon,,,
Total,,,,,"4,625.00",,,,,
-> Palm Rows - 88 Ocean Blvd Long Beach CA 90802,,,,,,,,,,
A,Lee Park,(562) 555-0111,,Current,"2,100.00",2100,06/01/2026,05/31/2027,,
`;

describe("a rent roll", () => {
  const p = build([plan(RENT_ROLL, "rent roll.csv")]);
  const pre = preview(p);

  it("finds buildings, homes, residents and leases", () => {
    expect(pre.counts).toMatchObject({ Properties: 2, Units: 5, Residents: 5, Leases: 4, Owners: 0, Vendors: 0 });
    const sunny = [...p.records.Properties.values()].find((r) => r.values["Property name"] === "Sunny Court")!;
    expect(sunny.values).toMatchObject({ "Street address": "410 Maple Ave Los Angeles", State: "CA", ZIP: "90012" });
    const pat = [...p.records.Residents.values()].find((r) => label(r) === "Pat Lane")!;
    expect(pat.values).toMatchObject({ Phone: "(213) 555-0101", Email: "pat.lane@example.com", "Resident status": "Current" });
    const home = p.records.Units.get(pat.links.home!)!;
    expect(home.values["Unit number"]).toBe("101");
    expect(p.records.Properties.get(home.links.building!)!.values["Property name"]).toBe("Sunny Court");
  });

  it("keeps the second person on a row without the first person's phone", () => {
    const robin = [...p.records.Residents.values()].find((r) => label(r) === "Robin Ortiz")!;
    expect(robin.values.Phone).toBeUndefined();
    const lease = [...p.records.Leases.values()].find((r) => r.values["Residents on lease"] === "Sam Ortiz, Robin Ortiz")!;
    expect(lease.values).toMatchObject({ "Monthly rent ($)": 1725, "Deposit held ($)": 900, "Start date": "2025-03-01", "End date": "2026-02-28" });
    expect(lease.links.people).toHaveLength(2);
  });

  it("leaves out totals and group lines, and counts every problem by its row", () => {
    expect(pre.skipped).toBe(3);
    const bad = pre.problems.find((x) => x.kind === "badDate")!;
    expect(bad.count).toBe(1);
    expect(bad.examples[0]).toMatchObject({ where: { file: "rent roll.csv", line: 8 }, text: "soon" });
    // Robin is reached through Sam's phone in the same home; Kim has no phone or email at all.
    expect(pre.problems.find((x) => x.kind === "noReach")).toMatchObject({ count: 1, examples: [{ text: "Kim Doe" }] });
  });

  it("gives an empty home's status to the home, not to a resident", () => {
    const home = [...p.records.Units.values()].find((r) => r.values["Unit number"] === "102")!;
    expect(home.values.Status).toBe("Vacant-Unrented");
    expect(pre.problems.find((x) => x.kind === "unknownWord")).toBeUndefined();
  });

  it("drops never-kept columns whole: their values are nowhere", () => {
    expect(pre.dropped.map((d) => d.header)).toEqual(["SSN", "Gate Code"]);
    const text = all(p);
    for (const secret of ["123-45-6789", "987-65-4321", "4521", "7788"]) expect(text).not.toContain(secret);
  });
});

describe("several files make one portfolio", () => {
  const buildings = plan(`Property Name,Address,City,State,Zip,Property Type,Owner\nSunny Court,410 Maple Avenue,Los Angeles,CA,90012,Apartments,Harbor Lane Holdings LLC\n`, "properties.csv");
  const people = plan(
    `First Name,Last Name,Property,Unit,Phone,Email,Move In,Notes\nPat,Lane,Sunny Court,Unit 101,2135550101,PAT@EXAMPLE.COM,1/1/2026,Gate code is 4521. Has a cat.\nPat,Lane,Sunny Court,#101,,,,\n`,
    "tenants.csv",
  );
  const owners = plan(`Name,Phone,Email,Address\nHarbor Lane Holdings LLC,(310) 555-0150,owner@example.com,"1 Pier St, Santa Monica, CA 90401"\n`, "Owner list.csv");
  const vendors = plan(`Vendor Name,Trade,Phone,After Hours,Insurance Expiration,Bank Account\nBlue Pipe Co,Plumber,310-555-0160,Yes,2027-04-30,000123456789\n`, "vendors.csv");
  const p = build([buildings, people, owners, vendors]);

  it("matches the same building, home and landlord across files", () => {
    expect(preview(p).counts).toMatchObject({ Properties: 1, Units: 1, Residents: 1, Owners: 1, Vendors: 1 });
    const b = [...p.records.Properties.values()][0];
    expect(b.values).toMatchObject({ "Property name": "Sunny Court", Type: "Apartment building", City: "Los Angeles" });
    expect(p.records.Owners.get(b.links.landlord!)!.values).toMatchObject({ "Owner name": "Harbor Lane Holdings LLC", Phone: "(310) 555-0150", "Mailing address": "1 Pier St, Santa Monica, CA 90401" });
  });

  it("takes codes out of notes and says when one person is on two rows", () => {
    const pat = [...p.records.Residents.values()][0];
    expect(pat.values.Email).toBe("pat@example.com");
    expect(pat.values["Move-in date"]).toBe("2026-01-01");
    expect(JSON.stringify(pat)).not.toContain("4521");
    expect(p.problems.find((x) => x.kind === "twice")).toMatchObject({ tab: "Residents", count: 1 });
    // "410 Maple Avenue" in one file and nothing else in the other: the same street, so no disagreement.
    expect(p.problems.find((x) => x.kind === "differs")).toBeUndefined();
  });

  it("reads vendors with their trade and after hours word", () => {
    const v = [...p.records.Vendors.values()][0];
    expect(v.values).toMatchObject({ Company: "Blue Pipe Co", Trade: "Plumbing", "Takes after-hours calls": "Yes", "Insurance expires": "2027-04-30" });
    expect(all(p)).not.toContain("000123456789");
  });
});

describe("every building with its landlord", () => {
  const landlordOf = (p: ReturnType<typeof build>, building: string) => {
    const b = [...p.records.Properties.values()].find((r) => r.values["Property name"] === building)!;
    return b.links.landlord ? label(p.records.Owners.get(b.links.landlord)!) : null;
  };
  const kinds = (p: ReturnType<typeof build>) => p.problems.map((x) => x.kind);

  it("by the landlord's id in the buildings file, whichever file comes first", () => {
    const buildings = plan(`Property Name,Address,City,State,Zip,Owner ID\nSunny Court,410 Maple Ave,Los Angeles,CA,90012,OW-7\nPalm Rows,88 Ocean Blvd,Long Beach,CA,90802,OW-9\n`, "properties.csv");
    const owners = plan(`Owner ID,Name,Phone\nOW-7,Harbor Lane Holdings LLC,(310) 555-0150\n`, "owners.csv");
    const p = build([buildings, owners]);
    expect(landlordOf(p, "Sunny Court")).toBe("Harbor Lane Holdings LLC");
    expect(landlordOf(p, "Palm Rows")).toBeNull();
    expect(p.problems.find((x) => x.kind === "landlordNotFound")).toMatchObject({ count: 1, examples: [{ text: "Palm Rows: OW-9" }] });
    expect(p.problems.find((x) => x.kind === "noLandlord")).toMatchObject({ count: 1 });
  });

  it("by a landlords file that lists its buildings", () => {
    const owners = plan(`Name,Phone,Properties\nHarbor Lane Holdings LLC,(310) 555-0150,Sunny Court; Palm Rows\nOcean Gate Trust,(310) 555-0151,"Seaview Lofts, Dune House"\n`, "Owner list.csv");
    const buildings = plan(`Property Name,Address,City,State,Zip\nSunny Court,410 Maple Ave,Los Angeles,CA,90012\nPalm Rows,88 Ocean Blvd,Long Beach,CA,90802\n`, "properties.csv");
    const p = build([owners, buildings]);
    // The landlords file came first: its buildings are still the buildings file's, not new ones.
    expect(preview(p).counts).toMatchObject({ Owners: 2, Properties: 4 });
    expect(landlordOf(p, "Sunny Court")).toBe("Harbor Lane Holdings LLC");
    expect(landlordOf(p, "Palm Rows")).toBe("Harbor Lane Holdings LLC");
    expect(landlordOf(p, "Dune House")).toBe("Ocean Gate Trust");
    expect(kinds(p)).toEqual([]);
    expect(preview(p).buildingsOf).toEqual(Object.fromEntries([...p.records.Owners.values()].map((o) => [o.key, 2])));
  });

  it("by the landlord column of a rent roll, and says when a building has two landlords or none", () => {
    const roll = plan(`Property,Unit,Tenant,Phone,Owner\nSunny Court,101,Pat Lane,2135550101,Harbor Lane Holdings LLC\nSunny Court,102,Kim Doe,2135550102,Ocean Gate Trust\nPalm Rows,A,Lee Park,5625550111,\n`, "rent roll.csv");
    const p = build([roll]);
    expect(landlordOf(p, "Sunny Court")).toBe("Harbor Lane Holdings LLC");
    expect(p.problems.find((x) => x.kind === "twoLandlords")).toMatchObject({ count: 1, examples: [{ text: "Sunny Court" }] });
    expect(p.problems.find((x) => x.kind === "noLandlord")).toMatchObject({ count: 1, examples: [{ text: "Palm Rows" }] });
    expect(p.problems.find((x) => x.kind === "landlordAlone")).toMatchObject({ count: 1, examples: [{ text: "Ocean Gate Trust" }] });
  });

  it("cuts a list of buildings at commas, but never one address", () => {
    const none = () => false;
    expect(splitBuildings("Sunny Court, Palm Rows", none)).toEqual(["Sunny Court", "Palm Rows"]);
    expect(splitBuildings("12 Pier St, Santa Monica, CA 90401", none)).toEqual(["12 Pier St, Santa Monica, CA 90401"]);
    expect(splitBuildings("Smith, Jones Court\nPalm Rows", (x) => x === "Smith, Jones Court")).toEqual(["Smith, Jones Court", "Palm Rows"]);
  });
});

describe("a big portfolio", () => {
  it("reads 50,000 residents quickly", () => {
    const lines = ["Property,Unit,Tenant,Phone,Email,Rent,Lease Start,Lease End,Status,Owner"];
    for (let i = 0; i < 50_000; i++) {
      const b = `Block ${Math.floor(i / 200)}`;
      lines.push(`${b},${i % 200},Person ${i} Test,(213) 555-${String(i % 10_000).padStart(4, "0")},p${i}@example.com,"1,${String(i % 1000).padStart(3, "0")}.00",01/01/2026,12/31/2026,Current,Owner ${Math.floor(i / 2000)} LLC`);
    }
    const t0 = performance.now();
    const p = build([plan(lines.join("\n"), "big.csv")]);
    const ms = performance.now() - t0;
    expect(preview(p).counts).toMatchObject({ Owners: 25, Properties: 250, Units: 50_000, Residents: 50_000, Leases: 50_000 });
    expect(preview(p).withLandlord).toBe(250);
    expect(p.problems).toEqual([]);
    expect(ms).toBeLessThan(15_000);
  });
});
