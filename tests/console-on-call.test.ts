import { describe, expect, it } from "vitest";
import { emergencyOf } from "@/lib/world/console/world";
import { usDigits } from "@/lib/world/on-call";

describe("the voice console's emergency contact", () => {
  it("reads a US number as the console keeps it", () => {
    expect([usDigits("+15552345678"), usDigits("(555) 234-5678"), usDigits("15552345678"), usDigits("+445552345678"), usDigits("12"), usDigits(null)]).toEqual(["5552345678", "5552345678", "5552345678", null, null, null]);
  });

  it("is a person to call, or nobody when the number is missing", () => {
    expect(emergencyOf({ name: " Ana Ruiz ", phone: "+15552345678" })).toEqual({ name: "Ana Ruiz", phone: "5552345678" });
    expect(emergencyOf({ phone: "+15552345678" })).toEqual({ name: "On call", phone: "5552345678" });
    expect(emergencyOf({ name: "Ana Ruiz" })).toBeNull();
    expect(emergencyOf(null)).toBeNull();
  });
});
