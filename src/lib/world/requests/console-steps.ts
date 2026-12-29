// What the Pesta voice console sends World when a resident's live chat in the portal turns into a work request, and
// how World shows it under My requests. The contract is the console's own docs/world-requests.md:
//
//   One signed POST per step: request.opened, request.vendor_contacted, request.vendor_booked, request.done and
//   request.reopened, plus request.message_sent (a message the agent took for the office: it opens a request too). Headers Pesta-Event, Pesta-Delivery, Pesta-Timestamp (unix seconds, refused when more than five
//   minutes off) and Pesta-Signature ("v1=" + HMAC-SHA256 hex of "<timestamp>.<body>" with PESTA_WORLD_SECRET), checked
//   over the exact bytes before they are parsed. The body's id is the same on every retry, so a second copy is dropped.
//
// The console sends only what it can stand behind: the trade and never the tradesperson's name, a visit time in its own
// words, and done only when a person in the office says so. World shows exactly that and invents nothing in between.
//
// This file is pure: check, parse, and turn the steps into the resident's requests. No I/O.
import { createHmac, timingSafeEqual } from "node:crypto";
import { dateFormat } from "../dates";
import type { RequestLogEntry, ResidentRequest } from "../model";
import { redact } from "../redact";

export const STEP_TYPES = ["request.opened", "request.message_sent", "request.vendor_contacted", "request.vendor_booked", "request.done", "request.reopened", "request.added"] as const;
export type StepType = (typeof STEP_TYPES)[number];
/** What the console may send. request.added is World's own: the resident's words, kept once the console took them. */
const FROM_CONSOLE: readonly StepType[] = STEP_TYPES.filter((t) => t !== "request.added");

/** How far the console's clock may be from ours. */
export const SKEW_SEC = 5 * 60;
export const MAX_STEP_BODY = 16_384;
const MIN_SECRET = 32;
const ID = /^[A-Za-z0-9_.:-]{1,120}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** One step, as World keeps it: checked, trimmed, codes and card numbers taken out. */
export interface ConsoleStep {
  /** The body's id: the same on every retry. */
  id: string;
  type: StepType;
  /** The console's client slug. */
  client: string;
  residentId: string;
  requestId: string;
  /** Milliseconds since 1970, UTC. */
  at: number;
  /** request.opened and request.message_sent. */
  number?: number;
  what?: string;
  where?: string;
  urgent?: boolean;
  /** request.vendor_contacted and request.vendor_booked. */
  trade?: string;
  /** request.vendor_booked: the visit, in the console's own words ("Tuesday between 9 and 11"). */
  visit?: string;
  /** request.done: what somebody in the office wrote, word for word. null when they wrote nothing. */
  note?: string | null;
  /** request.added: the resident's own words. */
  text?: string;
}

/** The shared secret, or null when it is not set or too short. */
export function stepSecret(env: Record<string, string | undefined> = process.env): string | null {
  const s = (env.PESTA_WORLD_SECRET ?? "").trim();
  return s.length >= MIN_SECRET ? s : null;
}

export const signBody = (secret: string, ts: number, body: string) => `v1=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;

/** true when the signature holds over these exact bytes and the time is within five minutes. */
export function signedByConsole(raw: string, timestamp: string | null, signature: string | null, secret: string, now = Date.now()): boolean {
  const ts = Number(timestamp);
  if (!timestamp || !/^\d{1,12}$/.test(timestamp) || !Number.isFinite(ts) || Math.abs(Math.floor(now / 1000) - ts) > SKEW_SEC) return false;
  if (!signature) return false;
  const want = Buffer.from(signBody(secret, ts, raw));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

function words(v: unknown, n: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = redact(v.replace(/\s+/g, " ").trim()).slice(0, n);
  return t || undefined;
}

function when(v: unknown): number | null {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : null;
}

export type ParsedStep = { ok: true; step: ConsoleStep } | { ok: false; problem: string };

/** Checks one step from the console. Anything unknown or malformed is refused with a plain reason, never guessed. */
export function parseStep(body: unknown, now = Date.now()): ParsedStep {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, problem: "Send one step as a JSON object." };
  const b = body as Record<string, unknown>;
  const o = (k: string) => (b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) ? (b[k] as Record<string, unknown>) : {});
  const id = typeof b.id === "string" && ID.test(b.id) ? b.id : null;
  if (!id) return { ok: false, problem: "id is missing or not a plain ID." };
  const type = FROM_CONSOLE.find((t) => t === b.type);
  if (!type) return { ok: false, problem: `type must be one of: ${FROM_CONSOLE.join(", ")}.` };
  const client = typeof o("client").id === "string" && SLUG.test(o("client").id as string) ? (o("client").id as string) : null;
  if (!client) return { ok: false, problem: "client.id is missing." };
  const residentId = typeof o("resident").residentId === "string" ? (o("resident").residentId as string).trim().slice(0, 200) : "";
  if (!residentId) return { ok: false, problem: "resident.residentId is missing." };
  const r = o("request");
  const requestId = typeof r.id === "string" && ID.test(r.id) ? r.id : null;
  if (!requestId) return { ok: false, problem: "request.id is missing or not a plain ID." };
  const at = when(type === "request.opened" || type === "request.message_sent" ? r.opened_at : type === "request.done" ? o("done").at : b.at) ?? when(b.created_at);
  if (at === null) return { ok: false, problem: "The time of the step is missing." };
  if (at > now + SKEW_SEC * 1000) return { ok: false, problem: "The step is in the future." };
  const step: ConsoleStep = { id, type, client, residentId, requestId, at };
  switch (type) {
    case "request.opened":
    case "request.message_sent":
      step.what = words(r.what, 200);
      if (!step.what) return { ok: false, problem: "request.what is missing." };
      if (typeof r.number === "number" && Number.isInteger(r.number) && r.number > 0) step.number = r.number;
      step.where = words(r.where, 80);
      step.urgent = r.urgent === true;
      break;
    case "request.vendor_contacted":
    case "request.vendor_booked":
      step.trade = words(o("vendor").trade, 60);
      if (type === "request.vendor_booked") step.visit = words(o("visit").when, 120);
      break;
    case "request.done":
      step.note = words(o("done").note, 500) ?? null;
      break;
  }
  return { ok: true, step };
}

/** "plumbing" reads "A plumber", "electrical" reads "An electrician"; anything else is said as it came. */
const TRADE_PERSON: Record<string, string> = {
  plumbing: "plumber",
  electrical: "electrician",
  electric: "electrician",
  hvac: "heating and cooling tech",
  heating: "heating tech",
  appliance: "appliance tech",
  appliances: "appliance tech",
  locksmith: "locksmith",
  lock: "locksmith",
  pest: "pest control tech",
  "pest control": "pest control tech",
  roofing: "roofer",
  painting: "painter",
  cleaning: "cleaner",
  handyman: "handyman",
  general: "handyman",
  carpentry: "carpenter",
  landscaping: "landscaper",
};
export function tradePerson(trade: string | undefined): string {
  const t = (trade ?? "").toLowerCase().trim();
  const p = TRADE_PERSON[t] ?? (t ? `${t} tech` : "tradesperson");
  return `${/^[aeiou]/.test(p) ? "An" : "A"} ${p}`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The steps that start a request in the portal: a work order, or a message the agent took for the office. */
export const isOpening = (t: StepType): boolean => t === "request.opened" || t === "request.message_sent";

/**
 * The resident's requests from the console's steps, newest first. Only their own: the caller passes this resident's
 * steps. A request with no request.opened or request.message_sent (a step that arrived first, or one kept from before) is not shown: there is
 * nothing to name it by.
 */
export function consoleRequests(steps: ConsoleStep[], zone: string): ResidentRequest[] {
  const stamp = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
  const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: zone });
  const byRequest = new Map<string, ConsoleStep[]>();
  for (const s of [...steps].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))) byRequest.set(s.requestId, [...(byRequest.get(s.requestId) ?? []), s]);
  const out: (ResidentRequest & { at: number })[] = [];
  for (const [requestId, list] of byRequest) {
    const opened = list.find((s) => isOpening(s.type));
    if (!opened) continue;
    const message = opened.type === "request.message_sent";
    const log: RequestLogEntry[] = [];
    let status: ResidentRequest["status"] = "open";
    // A message for the office has no vendor and no steps after it: the office follows up with the resident itself.
    let next: string | null = message ? "Sent to the office. They will follow up with you." : "Waiting for the office to send someone.";
    for (const s of list) {
      const w = stamp(s.at);
      switch (s.type) {
        case "request.opened":
          log.push({ when: w, who: "Agent", what: `Opened work order${s.number ? ` ${s.number}` : ""}: ${s.what}${s.where ? `, in ${s.where}` : ""}.` });
          break;
        case "request.message_sent":
          log.push({ when: w, who: "Agent", what: `Sent your message to the office: ${s.what}${s.where ? `, in ${s.where}` : ""}.` });
          break;
        case "request.vendor_contacted":
          status = "inProgress";
          log.push({ when: w, who: "Agent", what: `Asked ${tradePerson(s.trade).toLowerCase()} to come.` });
          next = `Waiting for ${tradePerson(s.trade).toLowerCase()} to say when.`;
          break;
        case "request.vendor_booked":
          status = "inProgress";
          log.push({ when: w, who: "Agent", what: s.visit ? `${tradePerson(s.trade)} is booked for ${s.visit}.` : `${tradePerson(s.trade)} is booked.` });
          next = s.visit ? `${tradePerson(s.trade)} comes ${s.visit}.` : `Waiting for ${tradePerson(s.trade).toLowerCase()} to come.`;
          break;
        case "request.done":
          status = "done";
          // A message is closed when someone in the office presses Handled; they write no words with it.
          log.push({ when: w, who: "Office", what: s.note ? `Marked it done: "${s.note}"` : message ? "Handled your message." : "Marked it done." });
          next = null;
          break;
        case "request.reopened":
          status = "inProgress";
          log.push({ when: w, who: "Office", what: "Opened it again. The work is not finished yet." });
          next = "Waiting for the office to finish the work.";
          break;
        case "request.added":
          log.push({ when: w, who: "You", what: `Added: "${s.text ?? ""}"` });
          break;
      }
    }
    out.push({
      at: opened.at,
      key: `c:${requestId}`,
      title: cap(opened.what!),
      kind: opened.urgent ? "emergency" : message ? "other" : "maintenance",
      status,
      opened: day(opened.at),
      channel: "Live chat in the portal",
      steps: log,
      next,
      ref: status === "done" ? null : `c:${requestId}`,
      textOnly: true,
    });
  }
  return out.sort((a, b) => b.at - a.at).map(({ at, ...q }) => (void at, q));
}

/** The main time zone of a US state, for showing times. null when the state is not known. */
export function stateZone(state: string | null): string | null {
  const s = (state ?? "").toUpperCase().trim();
  for (const [zone, states] of ZONES) if (states.includes(s)) return zone;
  return null;
}
const ZONES: [string, string[]][] = [
  ["America/New_York", ["CT", "DE", "DC", "FL", "GA", "IN", "KY", "ME", "MD", "MA", "MI", "NH", "NJ", "NY", "NC", "OH", "PA", "RI", "SC", "VT", "VA", "WV"]],
  ["America/Chicago", ["AL", "AR", "IL", "IA", "KS", "LA", "MN", "MS", "MO", "NE", "ND", "OK", "SD", "TN", "TX", "WI"]],
  ["America/Denver", ["CO", "ID", "MT", "NM", "UT", "WY"]],
  ["America/Phoenix", ["AZ"]],
  ["America/Los_Angeles", ["CA", "NV", "OR", "WA"]],
  ["America/Anchorage", ["AK"]],
  ["Pacific/Honolulu", ["HI"]],
];
