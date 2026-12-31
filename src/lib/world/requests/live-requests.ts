import "server-only";
import { consoleSlugOf } from "../console/world";
import { DEMO_ORG } from "../demo/portfolio";
import { residentHere } from "../demo/resident";
import { consoleOrigin } from "../live-agents";
import type { ResidentPortal } from "../model";
import type { Loaded, Saved } from "../source";
import { privateProblem } from "../validate";
import { consoleRequests, isOpening, signBody, stateZone, stepSecret, type ConsoleStep } from "./console-steps";
import { stepStore } from "./step-store";

/** A client World's organization id is this and the console's client slug (console/world.ts). */
const CONSOLE_PREFIX = "console-";

// A resident's requests from a live chat in their portal (console-steps.ts): the console sends each step here, the
// portal shows them under My requests, and what the resident adds goes back to the console onto the same work order
// (POST /api/world/requests/add, signed with PESTA_WORLD_SECRET). World never writes to the agent or anyone else.
//
// Settings, on the server only:
//   PESTA_WORLD_SECRET              shared with the console. Never in the browser, git or chat.
//   PESTA_CONSOLE_URL               the console's address, e.g. https://app.pesta.io
//   PESTA_WORLD_DEMO_AGENTS_ORG     the console client whose agents the demo portal talks to, if any.

/** The console client whose agents the demo portal talks to, or null when none is set. */
const demoAgentsClient = (env: NodeJS.ProcessEnv) => (env.PESTA_WORLD_DEMO_AGENTS_ORG ?? "").trim() || null;

/**
 * The World company a resident of a console client belongs to, or null when this World does not hold that client. The
 * demo portal borrows its agents from a console client, and World may open that client as a company of its own too
 * (PESTA_CONSOLE_CLIENTS=all), so for that one client the resident decides: someone who lives in the demo is the demo's.
 */
export async function orgOfClient(slug: string, residentId: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const demo = demoAgentsClient(env) === slug;
  if (demo && residentHere(residentId)) return DEMO_ORG;
  const org = `${CONSOLE_PREFIX}${slug}`;
  if ((await consoleSlugOf(org, env)) === slug) return org;
  return null;
}

/**
 * One resident's steps. Until 2026-12-30 a demo resident's steps were filed under the World of the client that lends the
 * demo its agents, so the demo reads those too: they are the same resident's, and a request sent then still shows.
 */
async function stepsOf(orgId: string, residentId: string, env: NodeJS.ProcessEnv = process.env): Promise<Loaded<ConsoleStep[]>> {
  const store = stepStore(env);
  const lender = orgId === DEMO_ORG && residentHere(residentId) ? demoAgentsClient(env) : null;
  const [own, old] = await Promise.all([store.forResident(orgId, residentId), lender ? store.forResident(`${CONSOLE_PREFIX}${lender}`, residentId) : null]);
  if (!own.ok || !old?.ok || old.value.length === 0) return own;
  const seen = new Set(own.value.map((s) => s.id));
  return { ok: true, value: [...own.value, ...old.value.filter((s) => !seen.has(s.id))].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)) };
}

/** The console client slug of a World company: the same one the chat note is signed for. */
export async function clientOfOrg(orgId: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  return (await consoleSlugOf(orgId, env)) ?? (orgId === DEMO_ORG ? demoAgentsClient(env) : null);
}

/** The portal with the resident's live chat requests added, newest first. If they cannot be read, the portal as it was. */
export async function withLiveRequests(orgId: string, portal: ResidentPortal): Promise<ResidentPortal> {
  const steps = await stepsOf(orgId, portal.resident.id);
  if (!steps.ok || steps.value.length === 0) return portal;
  const live = consoleRequests(steps.value, stateZone(portal.home.state) ?? "America/Chicago");
  return { ...portal, open: [...live.filter((q) => q.status !== "done"), ...portal.open], done: [...live.filter((q) => q.status === "done"), ...portal.done] };
}

const MAX_WORDS = 1000;
const SEND_MS = 10_000;
const NOT_NOW = "That did not go through. Try again in a minute, or tap Chat to tell the agent.";
const REFUSED: Record<string, string> = {
  no_such_request: "That request is not here any more. Send a new message instead.",
  not_your_request: "That request is not here any more. Send a new message instead.",
  no_such_client: NOT_NOW,
  not_configured: NOT_NOW,
  bad_signature: NOT_NOW,
};

/** The resident adds words to a live chat request. Only their own, still open, and only words. */
export async function addToLiveRequest(orgId: string, residentId: string, requestId: string, text: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<Saved<{ done: string }>> {
  const store = stepStore(env);
  const steps = await stepsOf(orgId, residentId, env);
  if (!steps.ok) return { ok: false, problem: NOT_NOW };
  const mine = steps.value.filter((s) => s.requestId === requestId);
  if (!mine.some((s) => isOpening(s.type))) return { ok: false, problem: REFUSED.no_such_request };
  const last = [...mine].reverse().find((s) => s.type === "request.done" || s.type === "request.reopened");
  if (last?.type === "request.done") return { ok: false, problem: "This request is done. Send a new message if something is still wrong." };
  const words = text.replace(/\s+/g, " ").trim().slice(0, MAX_WORDS);
  if (!words) return { ok: false, problem: "Write what you want to add." };
  const hidden = privateProblem(words);
  if (hidden) return { ok: false, problem: hidden };
  if (mine.some((s) => s.type === "request.added" && s.text === words && now - s.at < 5 * 60_000)) return { ok: false, problem: "That is already added. You can see it in the request." };

  const secret = stepSecret(env);
  const origin = consoleOrigin(env.PESTA_CONSOLE_URL);
  const client = await clientOfOrg(orgId, env);
  if (!secret || !origin || !client) return { ok: false, problem: NOT_NOW };
  const body = JSON.stringify({ client, resident_id: residentId, request_id: requestId, message: words });
  const ts = Math.floor(now / 1000);
  let answer: { ok?: boolean; error?: string } = {};
  try {
    const r = await fetch(`${origin}/api/world/requests/add`, {
      method: "POST",
      headers: { "content-type": "application/json", "pesta-timestamp": String(ts), "pesta-signature": signBody(secret, ts, body) },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(SEND_MS),
      cache: "no-store",
    });
    answer = (await r.json().catch(() => ({}))) as typeof answer;
    if (!r.ok || answer.ok !== true) return { ok: false, problem: REFUSED[answer.error ?? ""] ?? NOT_NOW };
  } catch {
    return { ok: false, problem: NOT_NOW };
  }
  // The console has it on the work order. Kept here too, so it shows in the request at once.
  const kept = await store.add(orgId, { id: `added-${crypto.randomUUID()}`, type: "request.added", client, residentId, requestId, at: now, text: words });
  if (!kept.ok) return { ok: true, value: { done: "Sent to the office. It may not show here yet, so there is no need to send it again." } };
  return { ok: true, value: { done: "Added. The office sees it on this work order now." } };
}
