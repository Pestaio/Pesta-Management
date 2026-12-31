import { describe, expect, it } from "vitest";
import { addressOf, MAX_WRONG, rightTry, waitMinutes, WINDOW_MS, wrongTry } from "@/lib/world/guesses";

describe("wrong password tries", () => {
  it("stops an address after 5 wrong tries for 15 minutes, and a right one clears it", () => {
    const t = 5_000_000;
    for (let i = 0; i < MAX_WRONG - 1; i++) wrongTry("1.2.3.4", t);
    expect(waitMinutes("1.2.3.4", t)).toBe(0);
    wrongTry("1.2.3.4", t);
    expect(waitMinutes("1.2.3.4", t + 60_000)).toBe(14);
    expect(waitMinutes("5.6.7.8", t)).toBe(0);
    expect(waitMinutes("1.2.3.4", t + WINDOW_MS)).toBe(0);
    rightTry("1.2.3.4");
    expect(waitMinutes("1.2.3.4", t + 60_000)).toBe(0);
  });

  it("reads the first forwarded address", () => {
    expect(addressOf("9.9.9.9, 10.0.0.1", null)).toBe("9.9.9.9");
    expect(addressOf(null, "8.8.8.8")).toBe("8.8.8.8");
    expect(addressOf(null, null)).toBe("unknown");
    // A guesser who makes up a new first address each time is still one address.
    expect(addressOf("1.2.3.4, 9.9.9.9", null, "9.9.9.9")).toBe("9.9.9.9");
  });
});
