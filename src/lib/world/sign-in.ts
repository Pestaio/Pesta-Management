// The team sign-in for Pesta World (docs/deploy.md, "Turn on the sign-in"), until World moves into the console and uses
// its logins. One team password, kept only in the server's settings; a signed cookie that lasts 12 hours. Runs in the
// proxy and on the server, so it uses Web Crypto only, and never logs or returns the password or the secret.
//
// Settings:
//   PESTA_WORLD_PASSWORD        the team password. Unset: no sign-in, and World shows demo data only.
//   PESTA_WORLD_SESSION_SECRET  signs the cookie (Render makes a random one). Unset: derived from the password.

export const SESSION_COOKIE = "pw_session";
export const SESSION_HOURS = 12;
const MIN_PASSWORD = 12;

/** The sign-in is on when a password long enough is set. Real client data is shown only then. */
export function signInOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.PESTA_WORLD_PASSWORD ?? "").length >= MIN_PASSWORD;
}

const enc = new TextEncoder();

async function hmac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return Buffer.from(sig).toString("base64url");
}

function secretOf(env: NodeJS.ProcessEnv): string | null {
  const s = env.PESTA_WORLD_SESSION_SECRET ?? "";
  if (s.length >= 32) return s;
  return signInOn(env) ? `pesta-world-session:${env.PESTA_WORLD_PASSWORD}` : null;
}

/** Same length, same time, whatever the text: so how long a check takes tells nothing. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Whether the typed password is the team's. Both are hashed first, so their lengths tell nothing either. */
export async function passwordOk(typed: unknown, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (!signInOn(env) || typeof typed !== "string" || typed.length > 200) return false;
  const [a, b] = await Promise.all([hmac("pw-check", typed), hmac("pw-check", env.PESTA_WORLD_PASSWORD!)]);
  return same(a, b);
}

/** A new session: "<until>.<signature>". */
export async function newSession(now = Date.now(), env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const secret = secretOf(env);
  if (!secret) return null;
  const until = String(now + SESSION_HOURS * 3_600_000);
  return `${until}.${await hmac(secret, `session:${until}`)}`;
}

/** Whether a session cookie is ours and not over. */
export async function sessionOk(token: string | undefined, now = Date.now(), env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const secret = secretOf(env);
  if (!secret || !token || token.length > 200) return false;
  const [until, sig] = token.split(".");
  if (!/^\d{10,16}$/.test(until ?? "") || !sig) return false;
  if (Number(until) <= now || Number(until) > now + SESSION_HOURS * 3_600_000) return false;
  return same(sig, await hmac(secret, `session:${until}`));
}

/** Where to go after signing in: only a page of World itself, never another site. */
export function nextPath(raw: unknown): string {
  return typeof raw === "string" && /^\/world(\/[A-Za-z0-9/_?=&.%-]*)?$/.test(raw) && !raw.startsWith("/world/sign-in") ? raw : "/world";
}
