import { describe, expect, it } from "vitest";
import { buildingLabel, buildingName, buildingTag } from "../src/lib/world/building-name";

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

describe("the tag over a building on the board", () => {
  it("is the building's own name when it has one", () => {
    expect(buildingTag({ name: "The Harbor", address: "12 Bay Street, Springfield, IL" })).toBe("The Harbor");
  });
  it("is the street address when the building has no name, so every building still shows a label", () => {
    expect(buildingTag({ name: null, address: "12 Bay Street, Springfield, IL" })).toBe("12 Bay Street");
    expect(buildingTag({ name: "12 Bay Street", address: "12 Bay Street, Springfield, IL" })).toBe("12 Bay Street");
  });
  it("stays short, and is missing only when there is nothing to show", () => {
    expect(buildingTag({ name: null, address: "4500 North Very Long Avenue Extension West, Springfield" })!.length).toBeLessThanOrEqual(28);
    expect(buildingTag({ name: null, address: "  " })).toBeNull();
  });
});
