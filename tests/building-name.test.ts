import { describe, expect, it } from "vitest";
import { buildingLabel, buildingName } from "../src/lib/world/building-name";

describe("a building's own name", () => {
  it("leads, and the address follows", () => {
    expect(buildingLabel({ name: "The Harbor", address: "12 Bay Street" })).toBe("The Harbor, 12 Bay Street");
    expect(buildingName({ name: "  The   Harbor ", address: "12 Bay Street" })).toBe("The Harbor");
  });

  it("is no name when it only repeats the address, or is missing", () => {
    expect(buildingName({ name: "12 Bay Street", address: "12 Bay Street" })).toBeNull();
    expect(buildingName({ name: "12 Bay St", address: "12 Bay St, Unit 4" })).toBeNull();
    expect(buildingName({ name: null, address: "12 Bay Street" })).toBeNull();
    expect(buildingLabel({ address: "12 Bay Street" })).toBe("12 Bay Street");
  });
});
