// The plug for the Pesta voice console. Pesta World is a CRM target for the console, like Zoho or LeadSimple:
// after each step of a conversation the console posts one event to /world/api/console, and World adds it to that
// request's log. Every step, from the first word to the close, is kept, so each request reads from A to Z.
//
// Channels: from the resident portal (chat, voice note, photos), and from outside (call, text, email, website chat).
// The agents (Joy, Sarah, Mike) answer all of them in the console. World never calls, texts or emails anyone.
//
// This file is pure: parse an event, keep events, and turn them into the card's RequestView. No I/O.
// The contract is written out for the console team in docs/console-asks.md.
import { moveInDay } from "../tour-facts";
import { amount, dateFormat } from "../dates";
import { redact } from "../redact";

export { redact };
import { NET_DAYS, type Bill } from "../bills";
import { CALENDAR_WORD, type NeedItem, type RequestChannel, type RequestKind, type RequestLogEntry, type RequestStatus, type RequestView, type ShowingState } from "../model";

export const STEPS = ["received", "answered", "work_order", "dispatch", "scheduled", "started", "waiting", "finished", "bill", "showing", "applied", "told", "closed", "note"] as const;
/**
 * World's own steps, which the console cannot send: the office picked who fixes it, OKed the vendor's bill, wrote down
 * that the landlord said yes to it, or marked it paid; picked who shows a home, or wrote down whether the visitor came.
 */
export type OfficeStep = "picked" | "billApproved" | "billLandlordYes" | "billPaid" | "showingPicked" | "showingCame" | "showingNoShow" | "showingAskFacts";
export type Step = (typeof STEPS)[number] | OfficeStep;

const WIRE_CHANNEL: Record<string, RequestChannel> = {
  call: "call",
  sms: "sms",
  email: "email",
  web_chat: "webChat",
  portal_chat: "portalChat",
  portal_voice_note: "portalVoiceNote",
  portal_photo: "portalPhoto",
};
const KINDS: RequestKind[] = ["maintenance", "emergency", "leasing", "rent", "question", "other"];
const ROLES = ["resident", "lead", "owner", "vendor", "other"] as const;
const ROLE_WORD: Record<(typeof ROLES)[number], string> = { resident: "resident", lead: "new lead", owner: "landlord", vendor: "vendor", other: "" };
const VIA = ["sms", "email", "call"] as const;
const VIA_WORD: Record<(typeof VIA)[number], string> = { sms: "by text", email: "by email", call: "by phone" };
const OUTCOMES = ["sent", "accepted", "declined", "no_answer"] as const;
const MEDIA = ["recording", "photo", "voice_note"] as const;
/**
 * Where a showing stands, as Sarah or the showing agent says. wanted: the visitor asked for a time and nobody could be
 * booked. booked and moved: in the showing agent's calendar. came and no_show: after the time.
 */
export const SHOW_STATUS = ["wanted", "booked", "moved", "cancelled", "came", "no_show"] as const;
const CALENDARS = ["google", "microsoft", "apple", "calendly"] as const;

/** One step, as World keeps it: checked, trimmed, and with codes and card numbers taken out. */
export interface ConsoleEvent {
  eventId: string;
  requestId: string;
  /** Milliseconds since 1970, UTC. */
  at: number;
  step: Step;
  channel?: RequestChannel;
  kind?: RequestKind;
  from?: { name: string | null; role: (typeof ROLES)[number] };
  about?: string;
  property?: { address: string; zip: string; unit: string | null };
  media?: { type: (typeof MEDIA)[number]; count: number }[];
  /** Who did this step: an agent ("Joy"), a vendor, a staff member. */
  by?: string;
  byAgent?: boolean;
  /** For World's own steps: tapped by the office, or by the landlord in their portal. */
  byRole?: "office" | "landlord";
  problem?: string;
  trade?: string;
  vendor?: string;
  via?: (typeof VIA)[number];
  outcome?: (typeof OUTCOMES)[number];
  visitAt?: number;
  waitingFor?: "parts" | "owner";
  until?: number;
  to?: string;
  text?: string;
  /** For "bill": the amount in dollars and the vendor's invoice number. */
  amount?: number;
  invoice?: string;
  /** For "picked": who the office picked. */
  pickedRole?: "vendor" | "inHouse";
  /** For "showing": where it stands, who shows the home, and the calendar it is in. The time is visitAt. */
  showStatus?: (typeof SHOW_STATUS)[number];
  shownBy?: string;
  calendar?: (typeof CALENDARS)[number];
  /** For "showing": the four facts Sarah has before the tour (tour-facts.ts), each only when she has it. */
  moveIn?: string;
  budget?: number;
  pets?: string;
}

export type Parsed = { ok: true; event: ConsoleEvent } | { ok: false; problem: string };

export const MAX_BODY = 16_384;
const MAX_TEXT = 300;
const ID = /^[A-Za-z0-9_.:-]{1,120}$/;

function text(v: unknown, field: string, need = false): string | undefined {
  if (v === undefined || v === null || v === "") {
    if (need) throw new Error(`${field} is missing.`);
    return undefined;
  }
  if (typeof v !== "string") throw new Error(`${field} must be text.`);
  const t = redact(v.replace(/\s+/g, " ").trim()).slice(0, MAX_TEXT);
  if (need && !t) throw new Error(`${field} is missing.`);
  return t || undefined;
}

function time(v: unknown, field: string, need = false): number | undefined {
  if (v === undefined || v === null) {
    if (need) throw new Error(`${field} is missing.`);
    return undefined;
  }
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  if (!Number.isFinite(t)) throw new Error(`${field} must be a date and time like 2026-12-17T15:04:05Z.`);
  return t;
}

function oneOf<T extends string>(v: unknown, list: readonly T[], field: string, need = false): T | undefined {
  if (v === undefined || v === null) {
    if (need) throw new Error(`${field} is missing.`);
    return undefined;
  }
  if (typeof v !== "string" || !(list as readonly string[]).includes(v)) throw new Error(`${field} must be one of: ${list.join(", ")}.`);
  return v as T;
}

/** Checks one posted event. Anything unknown or malformed is refused with a plain reason, never guessed. */
export function parseEvent(body: unknown, now = Date.now()): Parsed {
  try {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Send one event as a JSON object.");
    const b = body as Record<string, unknown>;
    const eventId = typeof b.event_id === "string" && ID.test(b.event_id) ? b.event_id : null;
    const requestId = typeof b.request_id === "string" && ID.test(b.request_id) ? b.request_id : null;
    if (!eventId) throw new Error("event_id is missing or not a plain ID.");
    if (!requestId) throw new Error("request_id is missing or not a plain ID.");
    const at = time(b.at, "at", true)!;
    if (at > now + 10 * 60_000) throw new Error("at is in the future.");
    const step = oneOf(b.step, STEPS, "step", true)!;
    const e: ConsoleEvent = { eventId, requestId, at, step };

    const by = b.by as Record<string, unknown> | string | undefined;
    if (typeof by === "string") e.by = text(by, "by");
    else if (by && typeof by === "object") {
      e.by = text(by.name, "by.name");
      e.byAgent = by.agent === true;
    }

    switch (step) {
      case "received": {
        const ch = oneOf(b.channel, Object.keys(WIRE_CHANNEL), "channel", true)!;
        e.channel = WIRE_CHANNEL[ch];
        e.kind = oneOf(b.kind, KINDS, "kind") ?? "other";
        const from = b.from as Record<string, unknown> | undefined;
        e.from = { name: from ? (text(from.name, "from.name") ?? null) : null, role: (from && oneOf(from.role, ROLES, "from.role")) || "other" };
        e.about = text(b.about, "about", true);
        const p = b.property as Record<string, unknown> | undefined;
        if (p) {
          const address = text(p.address, "property.address");
          const zip = text(p.zip, "property.zip");
          if (address && zip) e.property = { address, zip, unit: text(p.unit, "property.unit") ?? null };
        }
        if (Array.isArray(b.media)) {
          e.media = b.media.slice(0, 10).map((m: unknown, i) => {
            const mm = (m ?? {}) as Record<string, unknown>;
            const count = typeof mm.count === "number" && Number.isInteger(mm.count) && mm.count > 0 && mm.count < 100 ? mm.count : 1;
            return { type: oneOf(mm.type, MEDIA, `media[${i}].type`, true)!, count };
          });
        }
        break;
      }
      case "answered":
        if (!e.by) throw new Error("by is missing: who answered.");
        e.byAgent = e.byAgent ?? true;
        break;
      case "work_order":
        e.problem = text(b.problem, "problem", true);
        e.trade = text(b.trade, "trade");
        break;
      case "dispatch":
        e.vendor = text(b.vendor, "vendor", true);
        e.via = oneOf(b.via, VIA, "via") ?? "sms";
        e.outcome = oneOf(b.outcome, OUTCOMES, "outcome", true);
        break;
      case "scheduled":
        e.visitAt = time(b.visit_at, "visit_at", true);
        break;
      case "waiting":
        e.waitingFor = oneOf(b.for, ["parts", "owner"] as const, "for", true);
        e.until = time(b.until, "until");
        break;
      case "told":
        e.to = text(b.to, "to", true);
        e.via = oneOf(b.via, VIA, "via") ?? "sms";
        e.text = text(b.message, "message");
        break;
      case "note":
        e.text = text(b.text, "text", true);
        break;
      case "showing": {
        // A showing, as Sarah booked it in the showing agent's calendar, or as the agent reported it after.
        e.visitAt = time(b.showing_at, "showing_at", true);
        e.showStatus = oneOf(b.status, SHOW_STATUS, "status", true);
        e.shownBy = text(b.shown_by, "shown_by");
        if ((e.showStatus === "booked" || e.showStatus === "moved") && !e.shownBy) throw new Error("shown_by is missing: who shows the home.");
        e.calendar = oneOf(b.calendar, CALENDARS, "calendar");
        if (b.move_in !== undefined && b.move_in !== null) {
          const day = typeof b.move_in === "string" ? moveInDay(b.move_in) : null;
          if (!day) throw new Error("move_in must be a day like 2027-02-01.");
          e.moveIn = day;
        }
        if (b.budget !== undefined && b.budget !== null) {
          if (typeof b.budget !== "number" || !Number.isFinite(b.budget) || b.budget <= 0 || b.budget > 100_000) throw new Error("budget must be dollars a month, like 2400.");
          e.budget = Math.round(b.budget);
        }
        e.pets = text(b.pets, "pets")?.slice(0, 80);
        break;
      }
      case "bill": {
        // The vendor's bill for the job, as the agents read it from the vendor's email or text.
        e.vendor = text(b.vendor, "vendor", true);
        const amount = b.amount;
        if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) throw new Error("amount must be a number of dollars, like 420.50.");
        e.amount = Math.round(amount * 100) / 100;
        e.invoice = text(b.number, "number");
        break;
      }
    }
    return { ok: true, event: e };
  } catch (err) {
    return { ok: false, problem: err instanceof Error ? err.message : "The event could not be read." };
  }
}

/** Every request World has heard about, with its events. Duplicate events (same event_id) are kept once. */
export interface RequestRecord {
  id: string;
  /** The building it belongs to, once matched by address and ZIP. null: not matched (yet). */
  propertyId: string | null;
  unit: string | null;
  events: ConsoleEvent[];
}

export class Journal {
  private seen = new Set<string>();
  private byRequest = new Map<string, RequestRecord>();

  /** Adds the event. Returns false when the same event came before. */
  /** When the console last sent an event (milliseconds, UTC), duplicates included: it is still talking. */
  lastHeard: number | null = null;

  add(e: ConsoleEvent, propertyId: string | null): { duplicate: boolean; record: RequestRecord } {
    this.lastHeard = Date.now();
    const key = `${e.requestId}/${e.eventId}`;
    let r = this.byRequest.get(e.requestId);
    if (this.seen.has(key) && r) return { duplicate: true, record: r };
    this.seen.add(key);
    if (!r) {
      r = { id: e.requestId, propertyId: null, unit: null, events: [] };
      this.byRequest.set(e.requestId, r);
    }
    if (propertyId) r.propertyId = propertyId;
    if (e.property?.unit) r.unit = e.property.unit;
    r.events.push(e);
    r.events.sort((a, b) => a.at - b.at);
    return { duplicate: false, record: r };
  }

  get(requestId: string): RequestRecord | null {
    return this.byRequest.get(requestId) ?? null;
  }

  forProperty(propertyId: string): RequestRecord[] {
    return [...this.byRequest.values()].filter((r) => r.propertyId === propertyId);
  }

  unmatched(): RequestRecord[] {
    return [...this.byRequest.values()].filter((r) => !r.propertyId);
  }
}

const ASKED: Record<RequestChannel, string> = {
  call: "Called",
  sms: "Texted",
  email: "Emailed",
  webChat: "Wrote in the website chat",
  portalChat: "Wrote in the resident portal chat",
  portalVoiceNote: "Left a voice note in the resident portal",
  portalPhoto: "Sent photos in the resident portal",
};
const MEDIA_WORD = { recording: ["Call recording", "Call recordings"], photo: ["Photo", "Photos"], voice_note: ["Voice note", "Voice notes"] } as const;

function who(e: ConsoleEvent): string {
  if (!e.by) return "Pesta World";
  return e.byAgent ? `${e.by}, agent` : e.by;
}

/** The card's view of one request: the whole log in plain words, times in the town's own time zone. */
export function toRequestView(r: RequestRecord, zone: string | null): RequestView {
  const tz = zone ?? "UTC";
  const when = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz });
  const slot = dateFormat({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz });
  const first = r.events.find((e) => e.step === "received");
  const from = first?.from ? [first.from.name, ROLE_WORD[first.from.role]].filter(Boolean).join(", ") || null : null;
  let status: RequestStatus = "open";
  let title = first?.about ?? "Request";
  const log: RequestLogEntry[] = [];

  for (const e of r.events) {
    let what: string;
    let by = who(e);
    switch (e.step) {
      case "received":
        by = from ?? "Someone";
        what = `${e.channel ? ASKED[e.channel] : "Reached out"}: ${e.about}`;
        break;
      case "answered":
        what = e.channel === "call" || first?.channel === "call" ? "Answered the call." : "Answered.";
        break;
      case "work_order":
        title = e.problem!;
        status = "inProgress";
        what = `Opened a work order: ${e.problem}.${e.trade ? ` Trade: ${e.trade.toLowerCase()}.` : ""}`;
        break;
      case "dispatch":
        status = "inProgress";
        by = e.outcome === "sent" ? by : e.vendor!;
        what =
          e.outcome === "sent" ? `Sent it to ${e.vendor} ${VIA_WORD[e.via!]}.`
          : e.outcome === "accepted" ? "Accepted the job."
          : e.outcome === "declined" ? "Turned down the job."
          : `Did not answer ${VIA_WORD[e.via!]}.`;
        break;
      case "scheduled":
        status = "inProgress";
        what = `Booked the visit for ${slot(e.visitAt!)}.`;
        break;
      case "started":
        status = "inProgress";
        what = "Arrived and started the job.";
        break;
      case "waiting":
        status = "inProgress";
        what = e.waitingFor === "parts" ? `Needs a part.${e.until ? ` It should arrive by ${slot(e.until)}.` : ""}` : "Waiting for the landlord to approve the cost.";
        break;
      case "finished":
        what = "Finished the job.";
        break;
      case "told":
        what = `Told ${e.to} ${VIA_WORD[e.via!]}${e.text ? `: ${e.text}` : "."}`;
        break;
      case "picked":
        status = "inProgress";
        by = `${e.by}, office`;
        what = `Picked ${e.vendor} to fix it.`;
        break;
      case "bill":
        by = e.vendor!;
        what = `Sent the bill: ${amount(e.amount!)}${e.invoice ? `, invoice ${e.invoice}` : ""}.`;
        break;
      case "billApproved":
        by = `${e.by}, office`;
        what = "Approved the bill.";
        break;
      case "billLandlordYes":
        by = `${e.by}, ${e.byRole === "landlord" ? "landlord" : "office"}`;
        what = e.byRole === "landlord" ? "Said yes to the bill." : "Wrote down that the landlord said yes to the bill.";
        break;
      case "billPaid":
        by = `${e.by}, office`;
        what = "Marked the bill paid.";
        break;
      case "showing": {
        const t = slot(e.visitAt!);
        if (e.showStatus === "came" || e.showStatus === "no_show") by = e.shownBy ?? by;
        what =
          e.showStatus === "wanted" ? `Could not book a showing for ${t}: nobody could be booked to show it.`
          : e.showStatus === "booked" ? `Booked a showing for ${t} with ${e.shownBy}${e.calendar ? `, in their ${CALENDAR_WORD[e.calendar]}` : ""}.`
          : e.showStatus === "moved" ? `Moved the showing to ${t}, with ${e.shownBy}.`
          : e.showStatus === "cancelled" ? "Cancelled the showing."
          : e.showStatus === "came" ? "Showed the home."
          : "The visitor did not come.";
        break;
      }
      case "applied":
        by = from ?? "The visitor";
        what = "Applied.";
        break;
      case "showingPicked":
        by = `${e.by}, office`;
        what = `Picked ${e.to} to show it.`;
        break;
      case "showingCame":
        by = `${e.by}, office`;
        what = "Wrote down that the visitor came.";
        break;
      case "showingNoShow":
        by = `${e.by}, office`;
        what = "Wrote down that the visitor did not come.";
        break;
      case "showingAskFacts":
        by = `${e.by}, office`;
        what = e.text ? `Asked Sarah to find out ${e.text}.` : "Asked Sarah to find out what is missing before the tour.";
        break;
      case "closed":
        status = "done";
        what = "Closed the request.";
        break;
      default:
        what = e.text ?? "";
    }
    log.push({ when: when(e.at), who: by, what });
  }

  const media = (first?.media ?? []).map((m) => (m.count === 1 ? MEDIA_WORD[m.type][0] : `${m.count} ${MEDIA_WORD[m.type][1].toLowerCase()}`));
  return {
    id: `live-${r.id}`,
    channel: first?.channel ?? null,
    kind: first?.kind ?? "other",
    status,
    title,
    from,
    home: r.unit,
    opened: when(r.events[0].at),
    media,
    log,
  };
}

/** A sentence with one full stop at its end: none added after a question mark or one already there. */
const ended = (s: string) => (/[.?!]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/**
 * What a console request still needs from a person. Emergencies until closed; maintenance until someone is sent;
 * a landlord's OK while waiting for it; and any request World could not place on a building.
 */
export function needOf(r: RequestRecord, building: { id: string; address: string } | null, zone: string | null, now = Date.now()): NeedItem | null {
  const v = toRequestView(r, zone);
  if (v.status === "done") return null;
  const first = r.events[0];
  const base = { id: `live-${r.id}`, buildingId: building?.id ?? null, address: building?.address ?? null, since: v.opened, weight: now - first.at };
  const home = v.home ? ` in Unit ${v.home}` : "";
  // An emergency is one first, found building or not: it is never filed away as a request with no building.
  if (!building && v.kind === "emergency") return { ...base, kind: "emergency", what: `${ended(v.title + home)} The agents are on it. Find the building in the console.` };
  if (!building) return { ...base, kind: "noBuilding", what: `${v.from ?? "Someone"} asked: ${ended(v.title)} Find the building in the console.` };
  if (v.kind === "emergency") return { ...base, kind: "emergency", what: `${ended(v.title + home)} The agents are on it.` };
  const last = [...r.events].reverse().find((e) => e.step !== "note" && e.step !== "told");
  if (last?.step === "waiting" && last.waitingFor === "owner") return { ...base, kind: "landlordOk", what: `${ended(v.title + home)} The landlord has to say yes to the cost.` };
  const show = showingOf(r);
  if (v.kind === "leasing" && show?.state === "needsAgent" && show.at > now) {
    const t = dateFormat({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone ?? "UTC" })(show.at).replace(":00 ", " ");
    return { ...base, kind: "showing", what: `Showing of ${v.home ? `Unit ${v.home}` : "the home"} for ${v.from?.split(",")[0] ?? "a visitor"}, ${t}. Nobody could be booked to show it.`, weight: 1e13 - show.at };
  }
  // The last word on who does it: a vendor who said no, or never answered, leaves the job with nobody again.
  const lastTry = [...r.events].reverse().find((e) => e.step === "picked" || e.step === "dispatch");
  const sent = lastTry?.step === "picked" || lastTry?.outcome === "sent" || lastTry?.outcome === "accepted";
  if (v.kind === "maintenance" && !sent) return { ...base, kind: "nobodyOnIt", what: ended(v.title + home) };
  return null;
}

/** The trade a console work order names, as one of the console's trade keys ("Plumbing" or "plumbing" both give plumbing). */
export function tradeOf(r: RequestRecord, words: Record<string, string>): string | null {
  const t = [...r.events].reverse().find((e) => e.step === "work_order" && e.trade)?.trade?.toLowerCase();
  if (!t) return null;
  return Object.keys(words).find((k) => k === t || words[k].toLowerCase() === t) ?? null;
}

/** The vendor's bill on a console request, as it stands after the office's taps. null: no bill yet. */
export function billOf(r: RequestRecord): Bill | null {
  const sent = [...r.events].reverse().find((e) => e.step === "bill");
  if (!sent) return null;
  const after = r.events.filter((e) => e.at >= sent.at);
  const paid = after.some((e) => e.step === "billPaid");
  const ok = after.some((e) => e.step === "billApproved");
  const title = [...r.events].reverse().find((e) => e.step === "work_order")?.problem ?? r.events.find((e) => e.step === "received")?.about ?? "Repair";
  return {
    key: `live-${r.id}-bill`,
    vendor: sent.vendor!,
    amount: sent.amount!,
    number: sent.invoice ?? null,
    problem: title,
    home: r.unit,
    status: paid ? "Paid" : ok ? "Approved" : "Received",
    landlordOk: after.some((e) => e.step === "billLandlordYes"),
    received: sent.at,
    due: sent.at + NET_DAYS * 86_400_000,
    paid: after.find((e) => e.step === "billPaid")?.at,
  };
}

/**
 * A console request's showing as it stands: when, who shows it, and whether the visitor came, after the office's taps.
 * null when the request has no showing (a question, or someone who has not picked a time).
 */
export interface LiveShowing {
  at: number;
  agent: string | null;
  state: ShowingState;
  applied: boolean;
  calendar: string | null;
  /** The newest of each fact the console sent with the showing. */
  facts: { moveIn: string | null; budget: number | null; pets: string | null };
  /** The office asked Sarah to get the missing facts: who and when (milliseconds). */
  factsAsked: { by: string; at: number } | null;
}

export function showingOf(r: RequestRecord): LiveShowing | null {
  let out = null as LiveShowing | null;
  const facts: LiveShowing["facts"] = { moveIn: null, budget: null, pets: null };
  let asked: LiveShowing["factsAsked"] = null;
  for (const e of r.events) {
    if (e.step === "showing") {
      if (e.moveIn) facts.moveIn = e.moveIn;
      if (e.budget !== undefined) facts.budget = e.budget;
      if (e.pets) facts.pets = e.pets;
    }
    if (e.step === "showingAskFacts") asked = { by: e.by ?? "The office", at: e.at };
  }
  const more = { facts, factsAsked: asked };
  for (const e of r.events) {
    if (e.step === "showing") {
      const st = e.showStatus!;
      const at = e.visitAt!;
      if (st === "wanted") out = { at, agent: null, state: "needsAgent", applied: false, calendar: null, ...more };
      else if (st === "booked" || st === "moved") out = { at, agent: e.shownBy ?? null, state: "booked", applied: out?.applied ?? false, calendar: e.calendar ? CALENDAR_WORD[e.calendar] : null, ...more };
      else if (out) out = { ...out, state: st === "cancelled" ? "cancelled" : st === "came" ? "came" : "noShow", agent: e.shownBy ?? out.agent };
    } else if (out && e.step === "showingPicked") out = { ...out, agent: e.to ?? null, state: "booked" };
    else if (out && e.step === "showingCame") out = { ...out, state: "came" };
    else if (out && e.step === "showingNoShow") out = { ...out, state: "noShow" };
    else if (out && e.step === "applied") out = { ...out, applied: true };
  }
  return out;
}
