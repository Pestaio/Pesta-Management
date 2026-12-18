import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { render, typeName, SCHEMA_PATH, OUT_PATH, type Schema } from "../scripts/gen-types";
import { calculated, isListWord, LISTS, TABS } from "@/contracts/ops";

const schema = JSON.parse(readFileSync(SCHEMA_PATH, "utf8")) as Schema;

describe("Operations contract", () => {
  it("ops.ts is what the generator makes from the schema today", () => {
    expect(readFileSync(OUT_PATH, "utf8")).toBe(render(schema));
  });

  it("keeps the sheet's words and order", () => {
    expect(LISTS["Lead status"]).toEqual(schema.lists["Lead status"]);
    expect(Object.keys(TABS.Leads.columns)).toEqual(schema.tables.find((t) => t.name === "Leads")!.columns.map((c) => c.name));
    expect(TABS.Leads.columns.Status.list).toBe("Lead status");
  });

  it("leaves the Plans tab out, so no plan prices", () => {
    expect("Plans" in TABS).toBe(false);
  });

  it("names the calculated columns, which are never written", () => {
    const want = schema.tables.find((t) => t.name === "Work Orders")!.columns.filter((c) => c.type === "calculated").map((c) => c.name);
    expect(calculated("Work Orders")).toEqual(want);
  });

  it("checks a word against a list exactly", () => {
    expect(isListWord("Lead status", "Tour booked")).toBe(true);
    expect(isListWord("Lead status", "tour booked")).toBe(false);
    expect(typeName("Yes or No")).toBe("YesOrNo");
  });
});
