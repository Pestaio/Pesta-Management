import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { clientsSetting, consoleClientSlugs } from "./console/clients";
import { callConsoleTool, type ConsoleLink } from "./console/mcp";
import { consoleOrigin } from "./live-agents";
import { CLIENT_SLUG } from "./sign-in";

// "Sign in with Pesta": a client signs in to World with the login they already have for the Pesta voice console, so
// there is no new password to learn (docs/plan.md, "Client sign-in"). It is the console's own OAuth sign-in for apps
// (app-pesta-io src/lib/oauth.ts), used read only and only to learn who signed in:
//   1. World sends the person to the console's approval page (PKCE S256, scope read). They sign in there, pick their
//      company and press Allow. World never sees their password.
//   2. The console sends them back with a one-time code. World trades it for a key, asks get_client which company the
//      key is for, and at once ends the connection again (revoke), so World keeps nothing of the console's.
//   3. World gives them its own session for that one company. Only a company the Pesta team switched on
//      (PESTA_CONSOLE_CLIENTS) gets in.
//
// Settings, on the server only:
//   PESTA_WORLD_URL                 World's own address (https), for the return link. On Render, RENDER_EXTERNAL_URL.
//   PESTA_CONSOLE_OAUTH_CLIENT_ID   optional: World's app id in the console. Unset, World registers itself once per start.

export const LOGIN_COOKIE = "pw_login";
export const LOGIN_MINUTES = 10;
export const BACK_PATH = "/world/sign-in/pesta/back";

type Env = NodeJS.ProcessEnv;
type Fetch = typeof fetch;

/** World's own address for the return link: set, or Render's, or (on this computer only) the address asked. */
export function worldOrigin(asked: string, env: Env = process.env): string | null {
  for (const raw of [env.PESTA_WORLD_URL, env.RENDER_EXTERNAL_URL]) {
    if (!raw) continue;
    try {
      const u = new URL(raw);
      if (u.protocol === "https:") return u.origin;
    } catch {
      // not an address; try the next
    }
  }
  try {
    const u = new URL(asked);
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1") ? u.origin : null;
  } catch {
    return null;
  }
}

/** Whether "Sign in with Pesta" can work here: the console's address is set and at least one client is switched on. */
export function pestaLoginOn(env: Env = process.env): boolean {
  const set = clientsSetting(env);
  return !!consoleOrigin(env.PESTA_CONSOLE_URL) && (set === "all" || set.length > 0);
}

const registered = new Map<string, string>();

/** World's app id in the console for this return link: set, or registered once (RFC 7591) and kept while World runs. */
export async function appId(console: string, back: string, env: Env = process.env, fetcher: Fetch = fetch): Promise<string | null> {
  const set = env.PESTA_CONSOLE_OAUTH_CLIENT_ID?.trim();
  if (set && /^[A-Za-z0-9_-]{4,100}$/.test(set)) return set;
  const kept = registered.get(`${console} ${back}`);
  if (kept) return kept;
  try {
    const res = await fetcher(`${console}/api/oauth/register`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: { "content-type": "application/json", "user-agent": "Pesta-World/1" },
      body: JSON.stringify({ client_name: "Pesta World", redirect_uris: [back] }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const id = ((await res.json()) as { client_id?: unknown }).client_id;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{4,100}$/.test(id)) return null;
    registered.set(`${console} ${back}`, id);
    return id;
  } catch {
    return null;
  }
}

/** A PKCE pair: the secret World keeps, and its S256 hash the console sees first. */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

/** What World keeps in a short cookie while the person is at the console: "<state>.<verifier>.<app id>". */
export function pendingOf(raw: string | undefined): { state: string; verifier: string; app: string } | null {
  const [state, verifier, app, ...rest] = (raw ?? "").split(".");
  if (rest.length || !state || !verifier || !app) return null;
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(state) || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier) || !/^[A-Za-z0-9_-]{4,100}$/.test(app)) return null;
  return { state, verifier, app };
}

export type Start = { ok: true; go: string; pending: string } | { ok: false; problem: string };

/** Step 1: where to send the person, and what to keep in the cookie meanwhile. */
export async function startLogin(asked: string, env: Env = process.env, fetcher: Fetch = fetch): Promise<Start> {
  const console = consoleOrigin(env.PESTA_CONSOLE_URL);
  const origin = worldOrigin(asked, env);
  if (!console || !origin || !pestaLoginOn(env)) return { ok: false, problem: "off" };
  const back = `${origin}${BACK_PATH}`;
  const app = await appId(console, back, env, fetcher);
  if (!app) return { ok: false, problem: "console" };
  const { verifier, challenge } = pkcePair();
  const state = randomBytes(24).toString("base64url");
  const q = new URLSearchParams({
    response_type: "code",
    client_id: app,
    redirect_uri: back,
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "read",
    state,
    resource: `${console}/api/mcp`,
  });
  return { ok: true, go: `${console}/oauth/authorize?${q.toString()}`, pending: `${state}.${verifier}.${app}` };
}

/** Why a sign-in with Pesta did not work, in words for the sign-in page. Only these fixed words are ever shown. */
export const LOGIN_PROBLEMS = {
  off: "Signing in with Pesta is not switched on yet. Ask the Pesta team.",
  console: "The Pesta voice console did not answer. Try again in a minute.",
  cancel: "You pressed Cancel, so you are not signed in. Press the button to try again.",
  again: "That sign-in took too long or was already used. Press the button to try again.",
  account: "Your company does not have Pesta World yet. Ask the Pesta team to switch it on.",
} as const;
export type LoginProblem = keyof typeof LOGIN_PROBLEMS;

export type Finish = { ok: true; slug: string } | { ok: false; problem: LoginProblem };

/** Steps 2 and 3: the code back from the console becomes the company the person signed in for. */
export async function finishLogin(
  q: { code?: string | null; state?: string | null; error?: string | null },
  pendingRaw: string | undefined,
  asked: string,
  env: Env = process.env,
  fetcher: Fetch = fetch,
): Promise<Finish> {
  if (q.error) return { ok: false, problem: q.error === "access_denied" ? "cancel" : "again" };
  const pending = pendingOf(pendingRaw);
  const console = consoleOrigin(env.PESTA_CONSOLE_URL);
  const origin = worldOrigin(asked, env);
  if (!console || !origin || !pestaLoginOn(env)) return { ok: false, problem: "off" };
  if (!pending || !q.code || !q.state || q.state !== pending.state || q.code.length > 300) return { ok: false, problem: "again" };

  let tokens: { access_token?: unknown; refresh_token?: unknown };
  try {
    const res = await fetcher(`${console}/api/oauth/token`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "Pesta-World/1" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: q.code,
        code_verifier: pending.verifier,
        client_id: pending.app,
        redirect_uri: `${origin}${BACK_PATH}`,
        resource: `${console}/api/mcp`,
      }).toString(),
      cache: "no-store",
    });
    if (res.status >= 500) return { ok: false, problem: "console" };
    if (!res.ok) return { ok: false, problem: "again" };
    tokens = await res.json();
  } catch {
    return { ok: false, problem: "console" };
  }
  const key = typeof tokens.access_token === "string" && /^pk_[A-Za-z0-9_-]{8,200}$/.test(tokens.access_token) ? tokens.access_token : null;
  if (!key) return { ok: false, problem: "again" };

  const link: ConsoleLink = { url: console, key, org: null };
  const client = await callConsoleTool<{ org?: unknown }>(link, "get_client", {}, fetcher);
  // World needed the key for this one question: the connection ends now, so nothing of the console's stays with World.
  await revoke(console, typeof tokens.refresh_token === "string" ? tokens.refresh_token : key, fetcher);
  if (!client.ok) return { ok: false, problem: "account" };
  const slug = typeof client.value?.org === "string" ? client.value.org.toLowerCase() : "";
  if (!CLIENT_SLUG.test(slug) || !(await consoleClientSlugs(env, Date.now(), fetcher)).includes(slug)) return { ok: false, problem: "account" };
  return { ok: true, slug };
}

async function revoke(console: string, token: string, fetcher: Fetch): Promise<void> {
  try {
    await fetcher(`${console}/api/oauth/revoke`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "Pesta-World/1" },
      body: new URLSearchParams({ token }).toString(),
      cache: "no-store",
    });
  } catch {
    // The key lasts an hour at most and can only read this one company; World never keeps it.
  }
}
