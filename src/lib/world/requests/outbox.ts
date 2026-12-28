// What World hands back to the Pesta voice console: the office's decisions, for the agents to carry out.
// World never calls, texts or emails anyone. When the office picks who fixes a job, the pick waits here; the console
// collects it (GET /world/api/console/outbox), Joy sends the job to that vendor or tech, and the console posts the
// dispatch step back to /world/api/console, so the request's log carries on from A to Z.
// When the office marks a vendor bill paid, a notice waits here too, so the agents can tell the vendor.
// What landlords and vendors tap in their portals waits here as well, for the agents to pass on.

import type { FactKey } from "../tour-facts";
import { consoleMediaPath, type MediaKind } from "../media";
import { onCallWire, type OnCallList } from "../on-call";
import { handoffWire, type HandoffMove } from "../handoff";
import { fixWire, type FactFix } from "../fact-fix";
import type { AccessChange, AfterLive, LeasingRules, PortalKind, ResidentAskKind, ShowingAction, VendorAlerts, VendorStep } from "../model";

export interface Assignment {
  kind: "assign";
  /** Unique; the console keeps each once. */
  id: string;
  /** The console's request ID when the job came from the console. null for a job only World knows. */
  requestId: string | null;
  /** World's key for the job. */
  jobKey: string;
  property: { address: string; city: string | null; state: string | null; zip: string | null; unit: string | null };
  problem: string;
  /** The console's trade key, when known. */
  trade: string | null;
  to: { name: string; role: "vendor" | "inHouse" };
  /** Who picked, and when (milliseconds since 1970, UTC). */
  by: string;
  at: number;
}

/** A vendor bill the office marked paid (in the bank or the PMS: World never pays). The agents tell the vendor. */
export interface BillPaid {
  kind: "billPaid";
  id: string;
  requestId: string | null;
  billKey: string;
  property: Assignment["property"];
  problem: string;
  vendor: string;
  amount: number;
  /** The vendor's invoice number, when known. */
  invoice: string | null;
  by: string;
  at: number;
}

/**
 * A landlord answered in their portal. yes on a repair: the agents tell the vendor to go ahead. yes on a bill: nothing to
 * send, the office pays it. callMe: the agents call the landlord.
 */
export interface OwnerAnswer {
  kind: "ownerAnswer";
  id: string;
  /** The console's request, or null for a job only World knows (demo). */
  requestId: string | null;
  askKey: string;
  about: "repair" | "bill";
  answer: "yes" | "callMe";
  owner: { id: string; name: string };
  property: Assignment["property"];
  problem: string;
  amount: number;
  /** Who does the work or sent the bill. */
  vendor: string | null;
  at: number;
}

/**
 * A vendor tapped a step on a job in their portal. The agents pass it on: "on my way" and "booked" to the resident,
 * "can't do it" to the office, the bill to the office's Vendor Bills.
 */
export interface VendorUpdate {
  kind: "vendorUpdate";
  id: string;
  requestId: string | null;
  jobKey: string;
  vendor: { id: string; name: string };
  step: VendorStep;
  property: Assignment["property"];
  problem: string;
  /** booked: when the visit is (milliseconds, UTC). */
  visit: number | null;
  /** bill: dollars and the invoice number. */
  amount: number | null;
  invoice: string | null;
  /** bill: the photo of the bill, if the vendor took one. The console fetches it from its url (console ask 8). */
  photo?: { id: string; type: string; size: number } | null;
  at: number;
}

/**
 * A resident asked for something in their portal. The agents answer it from the console like any other message:
 * Mike for a repair, a lockout or an emergency, Sarah for rent and the lease, Joy for any other question. World
 * answers nobody itself.
 */
export interface ResidentAsk {
  kind: "residentAsk";
  id: string;
  /** World's key for the request, so the console's steps can come back to it. */
  requestKey: string;
  resident: { id: string; name: string };
  property: Assignment["property"];
  about: ResidentAskKind;
  /** What they wrote, as they wrote it, checked for card, bank and Social Security numbers and codes first. */
  text: string;
  /** Photos and videos for Mike. The console fetches each at consoleMediaPath with its key (console ask 26). */
  media?: { id: string; kind: MediaKind; type: string; size: number }[];
  /**
   * What needs fixing, when the resident tapped it, and the trade for it. A repair or an emergency is a work order from
   * the start: Mike opens it with this name and sends help (console ask 32), no call back first.
   */
  problem?: string;
  trade?: string;
  /** true when the resident added this to a request they had already sent (the same requestKey), from My requests. */
  adds?: boolean;
  /**
   * Opened with one tap right after a live chat or call, because something still needs doing. The agent may already
   * have opened a work order in that conversation: the console ties this to it instead of opening a second one.
   */
  live?: AfterLive;
  at: number;
}

/**
 * The PM gave a landlord, vendor or resident access to their portal, took back an invite not used yet, or turned access
 * off. The console makes the single-use invite tied to the person's record and has the agents send it to the phone or
 * email it holds for them; World never sees or shows the invite. Off ends their sign-ins at once.
 */
export interface PortalAccess {
  kind: "portalAccess";
  id: string;
  change: AccessChange;
  portal: PortalKind;
  person: { id: string; name: string };
  /** The resident's home, so the console can find the right person. null for landlords and vendors. */
  property: Assignment["property"] | null;
  by: string;
  at: number;
}

/**
 * The office acted on a showing. give: Sarah could not book anyone, so the office picked who shows the home; the console
 * books it in that person's calendar and Sarah tells the visitor. came: Sarah sends the application link. noShow: Sarah
 * offers a new time.
 */
export interface ShowingUpdate {
  kind: "showing";
  id: string;
  /** The console's request, or null for a showing only World knows (demo). */
  requestId: string | null;
  showingKey: string;
  change: ShowingAction;
  /** give: who shows it. */
  agent: { id: string; name: string } | null;
  visitor: string;
  property: Assignment["property"];
  /** When the showing is (milliseconds, UTC). */
  showingAt: number;
  /** askFacts: the facts Sarah should get from the visitor before the tour (tour-facts.ts). */
  missing?: FactKey[];
  by: string;
  at: number;
}

/** The office asked a showing agent to connect their calendar. The console sends them its own sign-in link. */
export interface CalendarLink {
  kind: "calendarLink";
  id: string;
  agent: { id: string; name: string; city: string };
  by: string;
  at: number;
}

/** A person in the office took a caller from the agent, or gave them back (handoff.ts). While a person holds them, the
 *  agent does not answer that caller. World never answers anyone. */
export interface HandoffChange {
  kind: "handoff";
  id: string;
  move: HandoffMove;
  at: number;
}

/** The office fixed what an agent says (fact-fix.ts): the agents answer with it from the next call. */
export interface FactFixChange {
  kind: "factFix";
  id: string;
  fix: FactFix;
  at: number;
}

/** The office saved who gets the emergency call in one property manager's buildings (on-call.ts). The console calls them,
 *  in order, when a resident reports an emergency. World never calls. */
export interface OnCallChange {
  kind: "onCall";
  id: string;
  managerId: string;
  list: OnCallList;
  by: string;
  at: number;
}

/** The office changed what Sarah tells callers it takes to rent in one property manager's buildings. */
export interface LeasingRulesChange {
  kind: "leasingRules";
  id: string;
  managerId: string;
  income: LeasingRules["income"];
  deposit: LeasingRules["deposit"];
  pets: LeasingRules["pets"];
  by: string;
  at: number;
}

/**
 * The office asked the rent collection agent to remind a resident who owes. The agent texts and calls them from the
 * console, and can offer a payment plan. World never sends the reminder itself.
 */
export interface RentReminder {
  kind: "rentReminder";
  id: string;
  resident: { id: string; name: string };
  property: Assignment["property"];
  landlord: string;
  /** Dollars still owed this month, and the month: "December". */
  owes: number;
  month: string;
  by: string;
  at: number;
}

/**
 * The office asked whoever has a job for an update: nobody heard from them in days. The agents send the ask the way the
 * vendor picked (text, email or both, see VendorAlertsChange), with the link to their portal, where one tap answers.
 */
export interface VendorNudge {
  kind: "vendorNudge";
  id: string;
  requestId: string | null;
  jobKey: string;
  /** id: the vendor's portal ID; null for the building's own tech. */
  vendor: { id: string | null; name: string };
  property: Assignment["property"];
  problem: string;
  /** Whole days since they last moved the job. */
  quietDays: number;
  by: string;
  at: number;
}

/** A vendor picked, in their portal, how the agents reach them. The console keeps it for every message to them. */
export interface VendorAlertsChange {
  kind: "vendorAlerts";
  id: string;
  vendor: { id: string; name: string };
  alerts: VendorAlerts;
  at: number;
}

export type OutboxItem = VendorNudge | VendorAlertsChange | RentReminder | Assignment | BillPaid | OwnerAnswer | VendorUpdate | ResidentAsk | PortalAccess | ShowingUpdate | CalendarLink | LeasingRulesChange | OnCallChange | HandoffChange | FactFixChange;

const VENDOR_STEP_WIRE = { took: "took", cantDo: "cant_do", booked: "booked", onTheWay: "on_the_way", started: "started", needPart: "need_part", backOn: "back_on", finished: "finished", bill: "bill" } as const;

/** The outbox as the console reads it: snake case, ISO times. */
export function toWire(a: OutboxItem) {
  if (a.kind === "vendorNudge") {
    return {
      id: a.id,
      kind: "vendor_nudge",
      request_id: a.requestId,
      job_key: a.jobKey,
      vendor: a.vendor,
      property: a.property,
      problem: a.problem,
      quiet_days: a.quietDays,
      asked_by: a.by,
      asked_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "vendorAlerts") {
    return { id: a.id, kind: "vendor_alerts", vendor: a.vendor, alerts: a.alerts, changed_at: new Date(a.at).toISOString() };
  }
  if (a.kind === "rentReminder") {
    return {
      id: a.id,
      kind: "rent_reminder",
      resident: a.resident,
      property: a.property,
      landlord: a.landlord,
      owes: a.owes,
      month: a.month,
      asked_by: a.by,
      asked_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "showing") {
    return {
      id: a.id,
      kind: "showing",
      request_id: a.requestId,
      showing_key: a.showingKey,
      change: a.change === "noShow" ? "no_show" : a.change === "askFacts" ? "ask_facts" : a.change,
      ...(a.missing ? { missing: a.missing.map((k) => FACT_WIRE[k]) } : {}),
      shown_by: a.agent,
      visitor: a.visitor,
      property: a.property,
      showing_at: new Date(a.showingAt).toISOString(),
      changed_by: a.by,
      changed_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "calendarLink") {
    return { id: a.id, kind: "calendar_link", agent: a.agent, asked_by: a.by, asked_at: new Date(a.at).toISOString() };
  }
  if (a.kind === "handoff") return { id: a.id, kind: "handoff", ...handoffWire(a.move) };
  if (a.kind === "factFix") return { id: a.id, kind: "fact_fix", ...fixWire(a.fix) };
  if (a.kind === "onCall") {
    return {
      id: a.id,
      kind: "on_call",
      manager_id: a.managerId,
      ...onCallWire(a.list),
      changed_by: a.by,
      changed_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "leasingRules") {
    return {
      id: a.id,
      kind: "leasing_rules",
      manager_id: a.managerId,
      income_times_rent: a.income,
      deposit_months: a.deposit,
      pets: a.pets,
      changed_by: a.by,
      changed_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "portalAccess") {
    return {
      id: a.id,
      kind: "portal_access",
      change: a.change,
      portal: a.portal,
      person: a.person,
      property: a.property,
      changed_by: a.by,
      changed_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "residentAsk") {
    return {
      id: a.id,
      // More words or photos for a request already sent: the same request_key, for the agent who has it (console ask 41).
      kind: a.adds ? "resident_more" : "resident_request",
      request_key: a.requestKey,
      resident: a.resident,
      property: a.property,
      about: a.about,
      channel: "portal_chat",
      text: a.text,
      media: (a.media ?? []).map((m) => ({ kind: m.kind, content_type: m.type, size: m.size, url: consoleMediaPath(m.id) })),
      // After a live chat or call the agent may already have opened it: the console ties the two (console ask 43).
      open_work_order: !a.adds && !a.live && (a.about === "fix" || a.about === "emergency"),
      after_live: a.live ? { agent: a.live.agent, channel: a.live.how === "chat" ? "web_chat" : "call" } : null,
      problem: a.problem ?? null,
      trade: a.trade ?? null,
      asked_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "vendorUpdate") {
    return {
      id: a.id,
      kind: "vendor_update",
      request_id: a.requestId,
      job_key: a.jobKey,
      vendor: a.vendor,
      step: VENDOR_STEP_WIRE[a.step],
      property: a.property,
      problem: a.problem,
      visit_at: a.visit === null ? null : new Date(a.visit).toISOString(),
      amount: a.amount,
      invoice: a.invoice,
      media: a.photo ? [{ kind: "photo", content_type: a.photo.type, size: a.photo.size, url: consoleMediaPath(a.photo.id) }] : [],
      tapped_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "ownerAnswer") {
    return {
      id: a.id,
      kind: "owner_answer",
      request_id: a.requestId,
      ask_key: a.askKey,
      about: a.about,
      answer: a.answer === "callMe" ? "call_me" : "yes",
      owner: a.owner,
      property: a.property,
      problem: a.problem,
      amount: a.amount,
      vendor: a.vendor,
      answered_at: new Date(a.at).toISOString(),
    };
  }
  if (a.kind === "billPaid") {
    return {
      id: a.id,
      kind: "bill_paid",
      request_id: a.requestId,
      bill_key: a.billKey,
      property: a.property,
      problem: a.problem,
      vendor: a.vendor,
      amount: a.amount,
      invoice: a.invoice,
      marked_by: a.by,
      marked_at: new Date(a.at).toISOString(),
    };
  }
  return {
    id: a.id,
    kind: "assign",
    request_id: a.requestId,
    job_key: a.jobKey,
    property: a.property,
    problem: a.problem,
    trade: a.trade,
    assign_to: { name: a.to.name, role: a.to.role === "inHouse" ? "in_house" : "vendor" },
    picked_by: a.by,
    picked_at: new Date(a.at).toISOString(),
  };
}

/** The four facts as the console names them. */
const FACT_WIRE: Record<FactKey, string> = { moveIn: "move_in", budget: "budget", pets: "pets", home: "home" };
