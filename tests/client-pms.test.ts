import { afterEach, describe, expect, it, vi } from "vitest";
import { buildingsFromPms, countFromPms, kindFromPms, managerFromPms } from "@/lib/world/console/pms";
import { DemoSource } from "@/lib/world/demo-source";
import { consoleAnswer } from "./support/console-answer";

// Made-up records in the shape of the console's copy of a property system. No real client.
const rental = (Id: number, line: string, sub: string, units: number, active = true) => ({
  extId: String(Id), parentId: null,
  data: { Id, Name: line, IsActive: active, YearBuilt: 1931, RentalType: "Residential", RentalSubType: sub, NumberUnits: units, Address: { AddressLine1: line, AddressLine2: "", City: "Springfield", State: "CA", PostalCode: "94110", Country: "UnitedStates" } },
});
const unit = (Id: number, PropertyId: number, UnitNumber: string, occupied: boolean, listed = false, extra: Record<string, unknown> = {}) => ({
  extId: String(Id), parentId: String(PropertyId),
  data: { Id, PropertyId, UnitNumber, IsUnitOccupied: occupied, IsUnitListed: listed, UnitBedrooms: "TwoBed", UnitBathrooms: "OnePointFiveBath", UnitSize: 0, MarketRent: 0, ...extra },
});
const RENTALS = [rental(1, "10 Birch St", "MultiFamily", 3), rental(2, "4 Cedar Ln", "SingleFamily", 1), rental(3, "9 Old Rd", "SingleFamily", 1, false), rental(4, "2 Fir Ct", "CondoTownhome", 1)];
const UNITS = [unit(11, 1, "10", true), unit(12, 1, "2", false, true, { MarketRent: 2450, UnitSize: 800 }), unit(13, 1, "3", false), unit(21, 2, "1", true, false, { UnitBedrooms: "Studio" })];

describe("A client's property system, as the console copied it", () => {
  it("reads Buildium's own words", () => {
    expect(kindFromPms("SingleFamily", 1)).toBe("singleFamily");
    expect(kindFromPms("MultiFamily", 3)).toBe("smallMultifamily");
    expect(kindFromPms("MultiFamily", 40)).toBe("multifamily");
    expect(kindFromPms("Commercial", 4)).toBeNull();
    expect(countFromPms("ThreeBed")).toBe(3);
    expect(countFromPms("OnePointFiveBath")).toBe(1.5);
    expect(countFromPms("Studio")).toBe(0);
    expect(countFromPms("NotSet")).toBeNull();
  });

  it("reads a property's manager as a name only, never a phone or email", () => {
    expect(managerFromPms({ Id: 7, FirstName: "Ada", LastName: "Lane", Email: "ada@example.com", PhoneNumbers: [{ Number: "555 0100" }], IsCompany: false })).toEqual({ id: "7", name: "Ada Lane" });
    expect(managerFromPms({ Id: 8, CompanyName: "Lane Homes", IsCompany: true })).toEqual({ id: "8", name: "Lane Homes" });
    expect(managerFromPms(null)).toBeNull();
    expect(managerFromPms({ Id: 9 })).toBeNull();
  });

  it("reads the state however the property system writes it", () => {
    const at = (State: unknown) => buildingsFromPms([{ ...RENTALS[0], data: { ...RENTALS[0].data, Address: { ...RENTALS[0].data.Address, State } } }], [])[0].building.place.state;
    expect(["CA", "ca", "California", " new york ", "D.C.", "Somewhere", "", null].map(at)).toEqual(["CA", "CA", "CA", "NY", "DC", null, null, null]);
  });

  it("makes active properties buildings, with a window for each unit", () => {
    const b = buildingsFromPms(RENTALS, UNITS);
    expect(b.map((x) => x.building.address)).toEqual(["10 Birch St", "4 Cedar Ln", "2 Fir Ct"]);
    // Units in number order: 2 (listed), 3 (empty, not listed), 10 (lived in).
    expect(b[0].building).toMatchObject({ kind: "smallMultifamily", windows: "ruo", yearBuilt: 1931, place: { city: "Springfield", state: "CA", zip: "94110" } });
    expect(b[0].units[0]).toEqual({ pmsId: "12", number: "2", bedrooms: 2, bathrooms: 1.5, sizeSqFt: 800, marketRent: 2450, occupied: false, listed: true });
    expect(b[1].building.windows).toBe("o");
    // No units in the copy: the homes are not known, never a guess from the property's own count.
    expect(b[2].building.windows).toBe("?");
  });
});

describe("A client's World with a property system copy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("draws the copy's buildings and lists each building's homes", async () => {
    vi.stubEnv("PESTA_WORLD_PASSWORD", "correct horse battery");
    vi.stubEnv("PESTA_CONSOLE_URL", "https://console.example.com");
    vi.stubEnv("PESTA_CONSOLE_MCP_KEY", "pk_staff_test-abcdefghijkl");
    vi.stubEnv("PESTA_CONSOLE_CLIENTS", "birch-homes");
    const page = (kind: string, records: unknown[]) => ({ kind, total: records.length, offset: 0, count: records.length, next_offset: records.length, records });
    vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      const args = body.params.arguments;
      const v: Record<string, unknown> = {
        get_client: { name: "Birch Homes", office_hours: "Mon-Fri 09:00-17:00", properties: [] },
        list_agents: [],
        list_calls: [],
        mirror_pms_status: { state: { phase: "done" }, stored: { rental: 4, unit: 4 } },
        export_pms: args.offset ? page(args.kind, []) : page(args.kind, args.kind === "rental" ? RENTALS : UNITS),
      };
      return consoleAnswer(body.id, body.params.name, v[body.params.name]);
    }));
    const src = new DemoSource();
    const town = await src.town("console-birch-homes", "office");
    if (!town.ok) throw new Error(town.missing);
    expect(town.value.buildings.map((b) => [b.address, b.windows])).toEqual([["10 Birch St", "ruo"], ["4 Cedar Ln", "o"], ["2 Fir Ct", "?"]]);
    const card = await src.property("console-birch-homes", town.value.buildings[0].id);
    if (!card.ok) throw new Error(card.missing);
    const homes = card.value.sections.find((s) => s.key === "units");
    expect(homes?.summary).toBe("1 of 3 lived in, from the client's property system.");
    expect(homes?.rows.map((r) => r.cells)).toEqual([
      ["2", "Listed for rent", "2", "1.5", "800 sq ft", "$2,450"],
      ["3", "Empty, not listed", "2", "1.5", null, null],
      ["10", "Lived in", "2", "1.5", null, null],
    ]);
  });
});

describe("A client's World with one town per property manager", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("lists the whole company first, then each property manager, each with their own buildings", async () => {
    vi.stubEnv("PESTA_WORLD_PASSWORD", "correct horse battery");
    vi.stubEnv("PESTA_CONSOLE_URL", "https://console.example.com");
    vi.stubEnv("PESTA_CONSOLE_MCP_KEY", "pk_staff_test-abcdefghijkl");
    vi.stubEnv("PESTA_CONSOLE_CLIENTS", "maple-homes");
    const ada = { Id: 7, FirstName: "Ada", LastName: "Lane", IsCompany: false };
    const ben = { Id: 8, FirstName: "Ben", LastName: "Ross", IsCompany: false };
    const withManager = (r: ReturnType<typeof rental>, m: unknown) => ({ ...r, data: { ...r.data, RentalManager: m } });
    const rentals = [withManager(RENTALS[0], ben), withManager(RENTALS[1], ada), RENTALS[3]];
    const page = (kind: string, records: unknown[]) => ({ kind, total: records.length, offset: 0, count: records.length, next_offset: records.length, records });
    vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      const args = body.params.arguments;
      const v: Record<string, unknown> = {
        get_client: { name: "Maple Homes", office_hours: "Mon-Fri 09:00-17:00", properties: [] },
        list_agents: [],
        list_calls: [],
        mirror_pms_status: { state: { phase: "done" }, stored: { rental: 3, unit: 4 } },
        export_pms: args.offset ? page(args.kind, []) : page(args.kind, args.kind === "rental" ? rentals : UNITS),
      };
      return consoleAnswer(body.id, body.params.name, v[body.params.name]);
    }));
    const src = new DemoSource();
    const managers = await src.managers("console-maple-homes");
    if (!managers.ok) throw new Error(managers.missing);
    expect(managers.value.map((m) => m.name)).toEqual(["Maple Homes", "Ada Lane", "Ben Ross"]);
    const all = await src.town("console-maple-homes", managers.value[0].id);
    const adas = await src.town("console-maple-homes", managers.value[1].id);
    const bens = await src.town("console-maple-homes", managers.value[2].id);
    if (!all.ok || !adas.ok || !bens.ok) throw new Error("a town is missing");
    expect(all.value.buildings.map((b) => b.address)).toEqual(["10 Birch St", "4 Cedar Ln", "2 Fir Ct"]);
    expect(adas.value.buildings.map((b) => b.address)).toEqual(["4 Cedar Ln"]);
    expect(adas.value.manager.name).toBe("Ada Lane");
    expect(adas.value.districts.flatMap((d) => d.buildingIds)).toEqual(adas.value.buildings.map((b) => b.id));
    expect(bens.value.buildings.map((b) => b.address)).toEqual(["10 Birch St"]);
    expect((await src.town("console-maple-homes", "pm-999")).ok).toBe(false);
    expect((await src.needs("console-maple-homes", managers.value[1].id)).ok).toBe(true);
  });
});
