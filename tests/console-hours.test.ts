import { describe, expect, it } from "vitest";
import { openAt, parseConsoleHours } from "@/lib/world/console/hours";

describe("Console office hours", () => {
  it("reads a day range, a day list and the console's default zone", () => {
    expect(parseConsoleHours("Mon-Fri 09:00-17:00 America/Chicago")).toEqual({ days: [1, 2, 3, 4, 5], open: 540, close: 1020, zone: "America/Chicago" });
    expect(parseConsoleHours("Mon,Wed,Fri 08:30-12:00")).toEqual({ days: [1, 3, 5], open: 510, close: 720, zone: "America/Los_Angeles" });
    expect(parseConsoleHours("Sat-Mon 10:00-14:00 America/New_York")?.days).toEqual([6, 0, 1]);
  });

  it("gives nothing for a line it cannot read", () => {
    for (const bad of [null, "", "always", "Mon-Fri 17:00-09:00", "Mon-Fri 09:00-17:00 Not/A_Zone", "Funday 09:00-17:00"]) {
      expect(parseConsoleHours(bad)).toBeNull();
    }
  });

  it("knows when the office was open, in the office's own time", () => {
    const h = parseConsoleHours("Mon-Fri 09:00-17:00 America/Chicago")!;
    expect(openAt(h, Date.parse("2026-12-18T15:00:00Z"))).toBe(true); // Friday 9:00 in Chicago
    expect(openAt(h, Date.parse("2026-12-18T14:59:00Z"))).toBe(false); // Friday 8:59
    expect(openAt(h, Date.parse("2026-12-18T23:00:00Z"))).toBe(false); // Friday 17:00, closed
    expect(openAt(h, Date.parse("2026-12-19T18:00:00Z"))).toBe(false); // Saturday noon
  });
});
