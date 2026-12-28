import { describe, expect, it } from "vitest";
import { NOTE_SECONDS, mintResidentNote, noteSecret, readResidentNote, type ResidentNoteInput } from "@/lib/world/resident-note";

const env = { PESTA_WORLD_RESIDENT_NOTE_SECRET: "test-only-secret-0123456789-abcdefghij" };
const input: ResidentNoteInput = {
  org: "demo-agents",
  agent: "Mike",
  resident: { id: "pm-1-p1-h0", name: "Ana Rivera" },
  home: { address: "12 Maple Street", unit: "4B", city: "Springfield", state: "IL" },
};
const T = Date.UTC(2026, 11, 28, 17, 0, 0);

describe("the signed resident note for a live chat", () => {
  it("is made only with a long enough shared secret", () => {
    expect(noteSecret({})).toBeNull();
    expect(noteSecret({ PESTA_WORLD_RESIDENT_NOTE_SECRET: "short" })).toBeNull();
    expect(mintResidentNote(input, T, {})).toBeNull();
    expect(noteSecret(env)).not.toBeNull();
  });

  it("says who and where, for five minutes, and nothing else", () => {
    const note = mintResidentNote(input, T, env, "jti-1")!;
    const head = JSON.parse(Buffer.from(note.split(".")[0]!, "base64url").toString());
    expect(head).toEqual({ alg: "HS256", typ: "JWT", kid: "pw1" });
    const c = readResidentNote(note, T + 1000, env)!;
    expect(c).toEqual({
      iss: "pesta-world",
      aud: "pesta-console",
      iat: T / 1000,
      exp: T / 1000 + NOTE_SECONDS,
      jti: "jti-1",
      org: "demo-agents",
      agent: "Mike",
      sub: "pm-1-p1-h0",
      name: "Ana Rivera",
      unit: "4B",
      address: "12 Maple Street",
      city: "Springfield",
      state: "IL",
    });
    expect(Object.keys(c).some((k) => /phone|email|ssn|card|bank|code|rent|balance/i.test(k))).toBe(false);
  });

  it("is refused when changed, signed with another secret, or too old", () => {
    const note = mintResidentNote(input, T, env)!;
    const [h, b, s] = note.split(".") as [string, string, string];
    const other = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b, "base64url").toString()), sub: "someone-else" })).toString("base64url");
    expect(readResidentNote(`${h}.${other}.${s}`, T, env)).toBeNull();
    expect(readResidentNote(note, T, { PESTA_WORLD_RESIDENT_NOTE_SECRET: "another-secret-0123456789-abcdefghijkl" })).toBeNull();
    expect(readResidentNote(note, T + NOTE_SECONDS * 1000, env)).toBeNull();
    expect(readResidentNote("not.a.note", T, env)).toBeNull();
  });

  it("is not made for a bad company, agent or missing home", () => {
    expect(mintResidentNote({ ...input, org: "Not A Slug" }, T, env)).toBeNull();
    expect(mintResidentNote({ ...input, agent: "<script>" }, T, env)).toBeNull();
    expect(mintResidentNote({ ...input, home: { ...input.home, address: "  " } }, T, env)).toBeNull();
  });

  it("each note is different, so the console can refuse one used twice", () => {
    expect(mintResidentNote(input, T, env)).not.toBe(mintResidentNote(input, T, env));
  });
});
