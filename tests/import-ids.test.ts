import { describe, expect, it } from "vitest";
import { build, splitAddress } from "@/lib/world/import/build";
import { match } from "@/lib/world/import/match";
import { sheetFromText, toTable } from "@/lib/world/import/read";

// Made-up files only.
const read = (csv: string, file: string) => {
  const t = toTable(sheetFromText(csv, file, ""))!;
  return build([{ table: t, match: match(t) }]);
};
const rows = (p: ReturnType<typeof read>, tab: "Residents" | "Properties") => [...p.records[tab].values()].map((r) => r.values);

describe("ids from the old system", () => {
  it("nine digit ids never turn many people or buildings into one", () => {
    const people = read("Tenant ID,Tenant,Property,Unit,Status\n100200301,Pat Lane,10 Birch St,1,Current\n100200302,Sam Reed,10 Birch St,2,Current\n100200303,Lee Moss,10 Birch St,3,Current\n", "tenants.csv");
    expect(rows(people, "Residents").map((v) => v["Full name"] ?? v["Resident name"] ?? v["First name"])).toHaveLength(3);
    // Nine digits on a person could be a Social Security number: left out, never kept, and never shown as an id.
    expect(JSON.stringify(rows(people, "Residents"))).not.toMatch(/removed|100200301/);
    expect([splitAddress("10 Birch St, Springfield, California 94110"), splitAddress("10 Birch St, Albany, New York 12207")].map((a) => [a.city, a.state, a.zip])).toEqual([["Springfield", "CA", "94110"], ["Albany", "NY", "12207"]]);
    const homes = read("Property ID,Property Name,Street Address,City,State,Zip\n100200301,Birch House,10 Birch St,Springfield,California,94110\n100200302,Fir House,12 Fir Ct,Springfield,California,94110\n", "properties.csv");
    expect(rows(homes, "Properties").map((v) => [v["Old system ID"], v.State])).toEqual([["100200301", "CA"], ["100200302", "CA"]]);
  });
});

describe("roommates on rows of their own", () => {
  const leases = (rows: string) => [...read(`Tenant,Property,Unit,Lease From,Rent,Status\n${rows}`, "tenants.csv").records.Leases.values()].map((r) => [r.values["Residents on lease"], r.values["Monthly rent ($)"], r.links.people?.length]);
  it("share one lease, so the rent is counted once", () => {
    expect(leases("Pat Lane,10 Birch St,1,1/1/2026,2000,Current\nSam Reed,10 Birch St,1,1/1/2026,2000,Current\nLee Moss,10 Birch St,1,1/1/2026,,Current\n")).toEqual([["Pat Lane, Sam Reed, Lee Moss", 2000, 3]]);
    // The roommate with no rent comes first.
    expect(leases("Sam Reed,10 Birch St,1,1/1/2026,0,Current\nPat Lane,10 Birch St,1,1/1/2026,2000,Current\n")).toEqual([["Sam Reed, Pat Lane", 2000, 2]]);
  });
  it("stay apart when each rents a room, or one moved in after the other", () => {
    expect(leases("Pat Lane,10 Birch St,1,1/1/2026,900,Current\nSam Reed,10 Birch St,1,1/1/2026,1100,Current\n")).toHaveLength(2);
    expect(leases("Pat Lane,10 Birch St,1,1/1/2025,2000,Past\nSam Reed,10 Birch St,1,1/1/2026,2000,Current\n")).toHaveLength(2);
    expect(leases("Pat Lane,10 Birch St,1,1/1/2026,2000,Current\nSam Reed,10 Birch St,2,1/1/2026,2000,Current\n")).toHaveLength(2);
  });
});
