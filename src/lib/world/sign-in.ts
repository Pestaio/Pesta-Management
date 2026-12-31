// The team sign-in for Pesta World (docs/deploy.md, "Turn on the sign-in"), until World moves into the console and uses
// its logins. One team password, kept only in the server's settings; a signed cookie that lasts 12 hours. Runs in the
// proxy and on the server, so it uses Web Crypto only, and never logs or returns the password or the secret.
//
// A client signs in with their own Pesta voice console login instead (pesta-login.ts): their session names their company
// ("<until>.<slug>.<signature>") and opens only their own World.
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

/** A company's id in the voice console: lowercase letters, digits and dashes. */
export const CLIENT_SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** A new session for one client company, signed in with their Pesta login: "<until>.<slug>.<signature>". */
export async function newClientSession(slug: string, now = Date.now(), env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const secret = secretOf(env);
  if (!secret || !CLIENT_SLUG.test(slug)) return null;
  const until = String(now + SESSION_HOURS * 3_600_000);
  return `${until}.${slug}.${await hmac(secret, `client:${slug}:${until}`)}`;
}

/** Who a session is: the Pesta team, or one client company. Null when the cookie is not ours or is over. */
export type Session = { kind: "team" } | { kind: "client"; slug: string };

/**
 * signedOutBefore: from "Sign out everyone" (sign-out-all.ts). A session made before it is over too; a session is made
 * SESSION_HOURS before the time it carries.
 */
export async function sessionOf(token: string | undefined, now = Date.now(), env: NodeJS.ProcessEnv = process.env, signedOutBefore: number | null = null): Promise<Session | null> {
  const secret = secretOf(env);
  if (!secret || !token || token.length > 200) return null;
  const parts = token.split(".");
  const until = parts[0] ?? "";
  if (!/^\d{10,16}$/.test(until)) return null;
  if (Number(until) <= now || Number(until) > now + SESSION_HOURS * 3_600_000) return null;
  if (signedOutBefore !== null && Number(until) - SESSION_HOURS * 3_600_000 < signedOutBefore) return null;
  if (parts.length === 2 && parts[1]) return same(parts[1], await hmac(secret, `session:${until}`)) ? { kind: "team" } : null;
  if (parts.length === 3 && parts[2] && CLIENT_SLUG.test(parts[1] ?? "")) {
    const slug = parts[1]!;
    return same(parts[2], await hmac(secret, `client:${slug}:${until}`)) ? { kind: "client", slug } : null;
  }
  return null;
}

/** Whether a session cookie is ours and not over, team or client. */
export async function sessionOk(token: string | undefined, now = Date.now(), env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  return (await sessionOf(token, now, env)) !== null;
}

/** The places a client's own World has in its menu (menu-links.ts, CLIENT_KEYS). Which company they show comes only from the
 *  client's signed session (current-user.ts). */
const CLIENT_PAGES = new Set([
  "/world",
  "/world/real",
  "/world/conversations",
  "/world/results",
  "/world/reports",
  "/world/reports/download",
  "/world/list",
  "/world/landlords",
  "/world/residents",
  "/world/repairs",
  "/world/rent",
  "/world/vendors",
  "/world/people",
  "/world/emergency",
  "/world/leasing",
  "/world/map",
]);

/** The pages a client's session may open: their own World, and signing in or out. Everything else sends them home. */
export function clientMayOpen(path: string): boolean {
  return CLIENT_PAGES.has(path) || path === "/world/mine" || path.startsWith("/world/mine/") || path.startsWith("/world/media/") || path === "/world/sign-in" || path.startsWith("/world/sign-in/");
}

/** Where to go after signing in: only a page of World itself, never another site. */
export function nextPath(raw: unknown): string {
  return typeof raw === "string" && /^\/world(\/[A-Za-z0-9/_?=&.%-]*)?$/.test(raw) && !raw.startsWith("/world/sign-in") && !/\/\/|\.\.|%2e|%2f/i.test(raw.split("?")[0]!) ? raw : "/world";
}

// Portal sign-in (portal-access.ts). A landlord, vendor or resident opens their portal with a one-time link from their
// property manager. This phone then keeps a signed portal cookie, "<until>.<portal>.<link id>.<signature>", in a cookie
// of its own. It lasts 60 days from the last visit. The link's record decides on every page whether it still works, so
// "Turn off" works at once.

export const PORTAL_COOKIE = "pw_portal";
export const PORTAL_DAYS = 60;
const DAY_MS = 86_400_000;
const PORTALS = ["landlord", "vendor", "resident"] as const;
type Portal = (typeof PORTALS)[number];
const LINK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Portal links work only with the sign-in on: without it World shows demo data to anyone and keeps no sessions. */
export function portalLinksOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return signInOn(env) && secretOf(env) !== null;
}

/** A new portal session for the person a link was made for. */
export async function newPortalSession(portal: Portal, linkId: string, now = Date.now(), env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const secret = secretOf(env);
  if (!secret || !portalLinksOn(env) || !PORTALS.includes(portal) || !LINK_ID.test(linkId)) return null;
  const until = String(now + PORTAL_DAYS * DAY_MS);
  return `${until}.${portal}.${linkId}.${await hmac(secret, `portal:${portal}:${linkId}:${until}`)}`;
}

export interface PortalSession {
  portal: Portal;
  linkId: string;
  until: number;
}

/** The portal session on this phone, when the cookie is ours and not over. Says nothing yet about whether the link
 *  still works: that is read from its record (portal-access.ts). */
export async function portalSessionOf(token: string | undefined, now = Date.now(), env: NodeJS.ProcessEnv = process.env): Promise<PortalSession | null> {
  const secret = secretOf(env);
  if (!secret || !portalLinksOn(env) || !token || token.length > 200) return null;
  const [until = "", portal = "", linkId = "", sig = "", ...rest] = token.split(".");
  if (rest.length > 0 || !/^\d{10,16}$/.test(until) || !PORTALS.includes(portal as Portal) || !LINK_ID.test(linkId) || !sig) return null;
  if (Number(until) <= now || Number(until) > now + PORTAL_DAYS * DAY_MS) return null;
  return same(sig, await hmac(secret, `portal:${portal}:${linkId}:${until}`)) ? { portal: portal as Portal, linkId, until: Number(until) } : null;
}

/** Whether a portal session is old enough to give a fresh one, so the 60 days count from the last visit. */
export function portalSessionStale(s: PortalSession, now = Date.now()): boolean {
  return s.until < now + (PORTAL_DAYS - 1) * DAY_MS;
}

/** The pages a portal session may open: its own portal, and the link pages. Everything else sends them to their portal. */
export function portalMayOpen(path: string, portal: Portal): boolean {
  const own = `/world/${portal}`;
  return path === own || path.startsWith(`${own}/`) || path === "/world/join" || path.startsWith("/world/join/");
}

/** The cookie's settings: only for World's pages, never readable by scripts, sent on a link tap from a text. */
export function portalCookieOptions(env: NodeJS.ProcessEnv = process.env) {
  return { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: PORTAL_DAYS * 86_400 };
}
