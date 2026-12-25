import { describe, expect, it } from "vitest";
import { PAGE_HELP } from "@/lib/world/page-help";

// Help inside each page: short, plain, and in the house words.

describe("page help", () => {
  it("gives every page a short what and three or four short steps, in plain words", () => {
    for (const [key, h] of Object.entries(PAGE_HELP)) {
      expect(h.title, key).toBeTruthy();
      expect(h.what.split(/\s+/).length, key).toBeLessThanOrEqual(30);
      expect(h.steps.length, key).toBeGreaterThanOrEqual(3);
      expect(h.steps.length, key).toBeLessThanOrEqual(4);
      for (const s of h.steps) {
        expect(s.split(/\s+/).length, `${key}: ${s}`).toBeLessThanOrEqual(25);
        expect(s, key).toMatch(/[.?]$/);
      }
      const words = JSON.stringify(h);
      expect(words, key).not.toMatch(/ - | – | — |\bbots?\b|\$\d|\bplan\b|price/i);
    }
  });
});
