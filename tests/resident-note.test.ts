import { describe, expect, it } from "vitest";
import { NOTE_WINDOW_SEC, noteFragment, noteSecret, propertyOf, readResidentNote, signResidentNote, type ResidentNoteInput } from "@/lib/world/resident-note";

const env = { PESTA_WORLD_SECRET: "test-only-secret-0123456789-abcdefghij" };
const input: ResidentNoteInput = {
  org: "demo-agents",
  resident: { id: "pm-1-p1-h0", name: "Ana Rivera" },
  home: { address: "12 Maple Street", unit: "4B", city: "Springfield", state: "IL" },
};
const T = Date.UTC(2026, 11, 28, 17, 0, 0);

describe("the signed resident note for a live chat (the console's format)", () => {
  it("is made only with a long enough shared secret", () => {
    expect(noteSecret({})).toBeNull();
    expect(noteSecret({ PESTA_WORLD_SECRET: "short" })).toBeNull();
    expect(signResidentNote(input, T, {})).toBeNull();
  });

  it("signs the five-string array the console reads, and says only who and where", () => {
    const n = signResidentNote(input, T, env)!;
    expect(JSON.parse(Buffer.from(n.note, "base64url").toString())).toEqual(["demo-agents", "pm-1-p1-h0", "Ana Rivera", "12 Maple Street, Springfield IL", "4B"]);
    expect(n.timestamp).toBe(String(T / 1000));
    expect(n.signature).toMatch(/^v1=[0-9a-f]{64}$/);
    expect(readResidentNote(n, "demo-agents", T + 30_000, env)).toEqual({ org: "demo-agents", residentId: "pm-1-p1-h0", name: "Ana Rivera", property: "12 Maple Street, Springfield IL", unit: "4B" });
    expect(noteFragment(n)).toBe(`${n.note}.${n.timestamp}.${n.signature}`);
  });

  it("is refused when changed, for another client, signed with another secret, or more than a minute old", () => {
    const n = signResidentNote(input, T, env)!;
    const other = Buffer.from(JSON.stringify(["demo-agents", "someone-else", "Ana Rivera", "", ""])).toString("base64url");
    expect(readResidentNote({ ...n, note: other }, "demo-agents", T, env)).toBeNull();
    expect(readResidentNote(n, "another-client", T, env)).toBeNull();
    expect(readResidentNote(n, "demo-agents", T, { PESTA_WORLD_SECRET: "another-secret-0123456789-abcdefghijkl" })).toBeNull();
    expect(readResidentNote(n, "demo-agents", T + (NOTE_WINDOW_SEC + 1) * 1000, env)).toBeNull();
  });

  it("is not made for a bad company or with no name", () => {
    expect(signResidentNote({ ...input, org: "Not A Slug" }, T, env)).toBeNull();
    expect(signResidentNote({ ...input, resident: { id: "x", name: "  " } }, T, env)).toBeNull();
  });

  it("writes the home as one line, leaving out what is missing", () => {
    expect(propertyOf({ address: "12 Maple Street", unit: null, city: null, state: null })).toBe("12 Maple Street");
  });
});
