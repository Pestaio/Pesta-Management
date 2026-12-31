import { describe, expect, it } from "vitest";
import { fixProblem } from "@/lib/world/fact-fix";
import { checkMove } from "@/lib/world/leasing-moves";
import { redact, secretIn } from "@/lib/world/redact";
import { checkAskText } from "@/lib/world/validate";

// Every place a person types free words uses one check: what World must never keep is refused, and nothing else is.
const FINE = [
  "Call me at 415 555 0134",
  "My number is (415) 555-0134, or +1 415 555 0135",
  "Apt 12 415 555 0134 has a leak",
  "It broke on 12-30-2026 4 pm",
  "The washer shows error code 404",
  "My zip code is 94110",
  "The gate does not close",
];
const NEVER = ["My card is 4111 1111 1111 1111", "4111-1111-1111-1111", "3782 822463 10005", "SSN 123-45-6789", "123 45 6789", "the gate code is 4821", "door code: 1234#", "my password is abc123", "routing 021000021", "account 12345678", "415 555 0134 4111 1111 1111 1111"];

describe("private numbers and codes", () => {
  it("lets phone numbers, dates and error codes through", () => {
    for (const t of FINE) {
      expect(secretIn(t), t).toBeNull();
      expect(checkAskText(t).ok, t).toBe(true);
      expect(checkMove("note", t).ok, t).toBe(true);
      expect(redact(t), t).toBe(t);
    }
    expect(fixProblem("Our zip code is 94110, and the office number is 415 555 0134")).toBeNull();
  });
  it("stops cards, bank numbers, Social Security numbers, passwords and door codes everywhere", () => {
    for (const t of NEVER) {
      expect(checkAskText(t).ok, t).toBe(false);
      expect(checkMove("note", t).ok, t).toBe(false);
      expect(fixProblem(t), t).not.toBeNull();
      expect(redact(t), t).toContain("(removed)");
    }
  });
});
