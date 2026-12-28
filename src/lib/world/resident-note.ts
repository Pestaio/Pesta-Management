// The signed resident note: when a resident taps Chat in their portal, World's server says who they are, so the agent
// knows the name and home without asking (docs/console-asks.md, ask 11). The format is the console's own
// (its src/lib/resident-note.ts, the scheme of its webhooks): the canonical JSON is a five-string array
// [org, residentId, name, property, unit], and the signature is "v1=" + HMAC-SHA256 hex of "<timestamp>.<canonical JSON>",
// with the secret shared only with the console (PESTA_WORLD_SECRET). The console believes a note for one minute, only
// for the client whose agent is being written to, and only with a name and a resident ID. Without one, or with a bad
// one, the chat works as before and the agent asks. Only who and where: never a phone, an email, money or door codes.
import { createHmac, timingSafeEqual } from "node:crypto";

/** How long the console believes a note: World signs one as the resident taps Chat. */
export const NOTE_WINDOW_SEC = 60;
const MIN_SECRET = 32;

export interface ResidentNoteInput {
  /** The console's client slug: the company whose agent the resident is writing to. */
  org: string;
  resident: { id: string; name: string };
  home: { address: string; unit: string | null; city: string | null; state: string | null };
}

/** The three values the console reads, as the headers pesta-resident, pesta-resident-timestamp and pesta-resident-signature. */
export interface SignedNote {
  note: string;
  timestamp: string;
  signature: string;
}

export interface ResidentNote {
  org: string;
  residentId: string;
  name: string;
  property?: string;
  unit?: string;
}

/** The shared secret, or null when it is not set or too short: then no note is made and the chat works as before. */
export function noteSecret(env: Record<string, string | undefined> = process.env): string | null {
  const s = (env.PESTA_WORLD_SECRET ?? "").trim();
  return s.length >= MIN_SECRET ? s : null;
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const clip = (v: string | null, n: number): string => (v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const canonical = (a: string[]) => JSON.stringify(a);
const sign = (secret: string, ts: number, body: string) => `v1=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;

/** The home as one line, the console's "property": the street address, then the city and state when known. */
export function propertyOf(home: ResidentNoteInput["home"]): string {
  const place = [clip(home.city, 60), clip(home.state, 20)].filter(Boolean).join(" ");
  return [clip(home.address, 120), place].filter(Boolean).join(", ").slice(0, 200);
}

/** The signed note for this resident, or null when there is no secret or something needed is missing. */
export function signResidentNote(input: ResidentNoteInput, now = Date.now(), env: Record<string, string | undefined> = process.env): SignedNote | null {
  const secret = noteSecret(env);
  if (!secret) return null;
  const id = clip(input.resident.id, 200);
  const name = clip(input.resident.name, 120);
  if (!SLUG.test(input.org) || !id || !name) return null;
  const body = canonical([input.org, id, name, propertyOf(input.home), clip(input.home.unit, 40)]);
  const ts = Math.floor(now / 1000);
  return { note: Buffer.from(body, "utf8").toString("base64url"), timestamp: String(ts), signature: sign(secret, ts, body) };
}

/** The note as it rides in the chat link's fragment, which no server receives: "<note>.<timestamp>.<signature>". */
export function noteFragment(n: SignedNote): string {
  return `${n.note}.${n.timestamp}.${n.signature}`;
}

/**
 * How the console checks a note (the same rules as its readResidentNote), kept here for the tests: fresh, signed over
 * the canonical form, for this client, with a resident ID and a name. null for anything else.
 */
export function readResidentNote(n: Partial<SignedNote>, org: string, now = Date.now(), env: Record<string, string | undefined> = process.env): ResidentNote | null {
  const secret = noteSecret(env);
  if (!secret || !n.note || !n.signature) return null;
  const ts = Number(n.timestamp);
  if (!Number.isFinite(ts) || Math.abs(Math.floor(now / 1000) - ts) > NOTE_WINDOW_SEC) return null;
  let a: unknown;
  try {
    a = JSON.parse(Buffer.from(n.note, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!Array.isArray(a) || a.length !== 5 || a.some((v) => typeof v !== "string")) return null;
  const [o, residentId, name, property, unit] = a as string[];
  const want = Buffer.from(sign(secret, ts, canonical([o!, residentId!, name!, property!, unit!])));
  const got = Buffer.from(n.signature);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (!o || o !== org || !residentId!.trim() || !name!.trim()) return null;
  return { org: o, residentId: residentId!.trim(), name: name!.trim(), ...(property!.trim() ? { property: property!.trim() } : {}), ...(unit!.trim() ? { unit: unit!.trim() } : {}) };
}
