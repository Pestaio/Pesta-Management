// The signed resident note: when a resident taps Chat in their portal, World's server says who they are, so the agent
// knows the name and home without asking (docs/console-asks.md, ask 11). A compact JWT, HS256, signed with a secret
// shared only with the console (PESTA_WORLD_RESIDENT_NOTE_SECRET), never the session secret or the console key. It rides
// in the chat link's fragment (#pw=), which no server ever receives, and is good for five minutes: the window to start
// the chat. The console checks it before trusting a field; without it the chat works as before and the agent asks.
// Only who and where: never a phone, an email, money, ID numbers or door codes.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const NOTE_SECONDS = 300;
export const NOTE_KID = "pw1";
const MIN_SECRET = 32;

export interface ResidentNoteInput {
  /** The console's client slug: the company whose agent the resident is talking with. */
  org: string;
  /** The agent's first name, as the portal shows it. */
  agent: string;
  resident: { id: string; name: string };
  home: { address: string; unit: string | null; city: string | null; state: string | null };
}

export interface ResidentNote {
  iss: "pesta-world";
  aud: "pesta-console";
  iat: number;
  exp: number;
  jti: string;
  org: string;
  agent: string;
  sub: string;
  name: string;
  unit: string | null;
  address: string;
  city: string | null;
  state: string | null;
}

/** The shared secret, or null when it is not set or too short: then no note is made and the chat works as before. */
export function noteSecret(env: Record<string, string | undefined> = process.env): string | null {
  const s = (env.PESTA_WORLD_RESIDENT_NOTE_SECRET ?? "").trim();
  return s.length >= MIN_SECRET ? s : null;
}

const b64 = (v: string | Buffer) => Buffer.from(v).toString("base64url");
const sign = (secret: string, text: string) => createHmac("sha256", secret).update(text).digest("base64url");
const clip = (v: string | null, n: number): string | null => {
  const t = (v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  return t || null;
};

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const AGENT = /^[A-Za-z][A-Za-z '-]{0,39}$/;

/** The note for this resident and agent, or null when there is no secret or something needed is missing. */
export function mintResidentNote(input: ResidentNoteInput, now = Date.now(), env: Record<string, string | undefined> = process.env, jti = randomBytes(16).toString("base64url")): string | null {
  const secret = noteSecret(env);
  if (!secret) return null;
  const agent = input.agent.trim();
  const sub = clip(input.resident.id, 80);
  const name = clip(input.resident.name, 80);
  const address = clip(input.home.address, 120);
  if (!SLUG.test(input.org) || !AGENT.test(agent) || !sub || !name || !address) return null;
  const iat = Math.floor(now / 1000);
  const claims: ResidentNote = {
    iss: "pesta-world",
    aud: "pesta-console",
    iat,
    exp: iat + NOTE_SECONDS,
    jti,
    org: input.org,
    agent,
    sub,
    name,
    unit: clip(input.home.unit, 20),
    address,
    city: clip(input.home.city, 60),
    state: clip(input.home.state, 20),
  };
  const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT", kid: NOTE_KID }));
  const body = b64(JSON.stringify(claims));
  return `${head}.${body}.${sign(secret, `${head}.${body}`)}`;
}

/**
 * How the console checks a note, kept here as the reference and for the tests: the signature first, then the header,
 * who made it and for whom, and the time. null for anything else. (Refusing a jti seen before is the console's part.)
 */
export function readResidentNote(token: string, now = Date.now(), env: Record<string, string | undefined> = process.env): ResidentNote | null {
  const secret = noteSecret(env);
  const parts = typeof token === "string" ? token.split(".") : [];
  if (!secret || parts.length !== 3) return null;
  const [head, body, sig] = parts as [string, string, string];
  const want = Buffer.from(sign(secret, `${head}.${body}`));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const h = JSON.parse(Buffer.from(head, "base64url").toString("utf8")) as Record<string, unknown>;
    const c = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as ResidentNote;
    if (h.alg !== "HS256" || h.kid !== NOTE_KID) return null;
    if (c.iss !== "pesta-world" || c.aud !== "pesta-console") return null;
    const t = Math.floor(now / 1000);
    if (typeof c.exp !== "number" || typeof c.iat !== "number" || t >= c.exp || c.iat > t + 60) return null;
    return c;
  } catch {
    return null;
  }
}
