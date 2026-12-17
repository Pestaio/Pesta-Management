import { describe, expect, it } from "vitest";
import { districtColors, DISTRICT_SLOTS } from "@/lib/world/palette";

const hue = (c: string) => Number(c.match(/oklch\([^ ]+ [^ ]+ ([\d.]+)\)/)![1]);

describe("district colors", () => {
  it("never uses a pink or magenta hue", () => {
    for (let i = 0; i < DISTRICT_SLOTS; i++)
      for (const dark of [false, true]) {
        const c = districtColors(i, dark);
        for (const v of [c.fill, c.edge, c.roof]) {
          expect(hue(v)).toBeGreaterThanOrEqual(40);
          expect(hue(v)).toBeLessThanOrEqual(280);
        }
      }
  });

  it("has enough slots for a 20 landlord town", () => {
    expect(DISTRICT_SLOTS).toBeGreaterThanOrEqual(20);
  });
});
