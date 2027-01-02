import "server-only";
import { consoleOrigin } from "../live-agents";
import { BUSY, consoleLimiter, type Limiter } from "./limit";

/**
 * World as a client of the Pesta voice console's MCP server (app-pesta-io src/app/api/mcp/route.ts): JSON-RPC 2.0 over
 * one HTTP POST, stateless, so each tool call stands alone. World only reads: list_calls, call_stats, get_client.
 *
 * Settings, on the server only (render.yaml, docs/deploy.md). The key never reaches the browser, git, logs or chat:
 *   PESTA_CONSOLE_URL       the console's address, e.g. https://app.pesta.io
 *   PESTA_CONSOLE_MCP_KEY   a console API key with the read scope, made in the console's Settings, API keys, for the
 *                           company whose calls World shows
 *   PESTA_CONSOLE_ORG       only for a Pesta staff key: the console's id for that company (its org)
 */

/** A read that failed just now (the console did not answer, or World waited too long for its turn), unlike an answer
 *  that says there is nothing. Kept apart so a failed read is never remembered as "nothing there". */
// Symbol.for, not Symbol: the built app holds this file once per kind of page, and what one page keeps in memory
// another reads. With a plain Symbol each would have its own NOT_READ and take the other's for data.
export const NOT_READ: unique symbol = Symbol.for("pesta.world.not-read");

export interface ConsoleLink {
  url: string;
  key: string;
  org: string | null;
}

/** The console connection, when both settings are there and the address is safe. */
export function consoleLink(env: NodeJS.ProcessEnv = process.env): ConsoleLink | null {
  const url = consoleOrigin(env.PESTA_CONSOLE_URL);
  const key = env.PESTA_CONSOLE_MCP_KEY?.trim();
  if (!url || !key || !/^pk_[A-Za-z0-9_-]{8,200}$/.test(key)) return null;
  const org = env.PESTA_CONSOLE_ORG?.trim();
  return { url, key, org: org && /^[a-z0-9-]{1,80}$/.test(org) ? org : null };
}

/**
 * The list in a tool's answer. The console puts each list under one name ({ calls: [...] }, { agents: [...] },
 * { clients: [...] }); a bare list is taken as it is. Anything else is an empty list, never a guess.
 */
export function listOf<T = Record<string, unknown>>(answer: ToolAnswer<unknown>, key: string): T[] {
  if (!answer.ok) return [];
  const v = answer.value;
  const inner = Array.isArray(v) ? v : v && typeof v === "object" ? (v as Record<string, unknown>)[key] : undefined;
  // Only rows that are objects: a null or a stray word in the list is dropped, never read as a row.
  return Array.isArray(inner) ? (inner.filter((x) => x !== null && typeof x === "object" && !Array.isArray(x)) as T[]) : [];
}

export type ToolAnswer<T> = { ok: true; value: T } | { ok: false; problem: string };

const TIMEOUT_MS = 15_000;
let nextId = 1;

/** What a read says when its company's share of the console is used up for the moment. */
export const BUSY_WORDS = "World is reading a lot from the voice console for this company right now. Try again in a minute.";

/** Calls one of the console's tools. Every failure comes back as one plain sentence, never the key or the raw error.
 *  Each company's reads take turns (limit.ts), so one busy company never slows the console down for the others. */
export async function callConsoleTool<T>(link: ConsoleLink, name: string, args: Record<string, unknown> = {}, fetcher: typeof fetch = fetch, limiter: Limiter = consoleLimiter()): Promise<ToolAnswer<T>> {
  const ask = async (): Promise<ToolAnswer<T>> => {
    const answer = await limiter.run(link.org ?? "", () => askConsole<T>(link, name, args, fetcher));
    return answer === BUSY ? { ok: false, problem: BUSY_WORDS } : answer;
  };
  if (!SHARED.has(name) || fetcher !== fetch || Object.keys(args).length > 0) return ask();
  const key = `${link.url} ${link.key} ${link.org ?? ""} ${name}`;
  const going = asking.get(key) as Promise<ToolAnswer<T>> | undefined;
  if (going) return going;
  const answer = ask().finally(() => asking.delete(key));
  asking.set(key, answer);
  return answer;
}

/** Short reads that several parts of World ask for at the same moment (the company list, the board, the copy's day):
 *  while one is on its way, the others wait for its answer instead of using up the company's share of the console.
 *  Nothing is kept once it has come. Whoever reads an answer never changes it. */
const SHARED = new Set(["get_client", "list_agents", "mirror_pms_status"]);
const asking = new Map<string, Promise<ToolAnswer<unknown>>>();

async function askConsole<T>(link: ConsoleLink, name: string, args: Record<string, unknown>, fetcher: typeof fetch): Promise<ToolAnswer<T>> {
  const body = { jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: link.org ? { ...args, org: link.org } : args } };
  let res: Response;
  try {
    res = await fetcher(`${link.url}/api/mcp`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${link.key}`, "user-agent": "Pesta-World/1" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return { ok: false, problem: "The voice console did not answer. Try again in a minute." };
  }
  if (res.status === 401) return { ok: false, problem: "The voice console did not accept World's key. Make a new read key in the console and put it in World's settings." };
  if (res.status === 429) return { ok: false, problem: "The voice console asked World to slow down. Try again in a minute." };
  if (!res.ok) return { ok: false, problem: `The voice console answered with an error (${res.status}). Try again later.` };
  let json: { result?: { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] }; error?: { message?: string } };
  try {
    json = await res.json();
  } catch {
    return { ok: false, problem: "The voice console's answer could not be read." };
  }
  if (json.error) return { ok: false, problem: "The voice console could not run that request." };
  const r = json.result;
  const text = r?.content?.find((c) => c.type === "text")?.text ?? "";
  // A tool that could not do it answers in plain words meant for people (the console's own ApiError messages).
  if (r?.isError) return { ok: false, problem: text.slice(0, 200) || "The voice console could not do that." };
  let value: unknown = r?.structuredContent;
  if (value && typeof value === "object" && !Array.isArray(value) && "result" in value && Object.keys(value).length === 1) value = (value as { result: unknown }).result;
  if (value === undefined || value === null) {
    try {
      value = JSON.parse(text);
    } catch {
      return { ok: false, problem: "The voice console's answer could not be read." };
    }
  }
  // An empty answer is not an answer: World never reads "nothing" as "nothing happened".
  if (value === undefined || value === null) return { ok: false, problem: "The voice console's answer was empty. Try again in a minute." };
  return { ok: true, value: value as T };
}
