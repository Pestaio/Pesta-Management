import "server-only";
import { factsFrom, factsSent, type FactAsk } from "../tour-facts";
import { factAskStore } from "../fact-ask-store";
import { buildingLabel, buildingName } from "../building-name";
import type { Loaded } from "../source";
import type { ClientLeasingView, ClientProspect } from "../model";
import { dateFormat, startOfDayIn } from "../dates";
import { consoleLink, callConsoleTool, listOf, type ConsoleLink } from "./mcp";
import { scrub } from "./knowledge";
import { NO_OFFICE, NO_TEAM, officeViews, showingTeam, type LeasingMove } from "../leasing-moves";
import { movesStore, type MovesStore } from "../moves-store";
import { consoleSlugOf, consoleWorld, type ConsoleWorld } from "./world";
import { readableNumber } from "./agents";
import { nameOf, spoken } from "./calls";
import { readBookings } from "./bookings";
import { callHistory } from "./history";
import { hoursOrUsual, openAt } from "./hours";
import { readAvailability, sheetLinkOf, type SheetAvailability } from "./sheet";
import { conversationRoots, legOf, type Leg } from "./legs";

// Leasing in a client's World (docs/plan.md, "Leasing in a client's World"), read live from the voice console and
// never written: the prospects who called, the tours Sarah booked, the visits waiting for a person to schedule, the
// homes listed for rent, what Sarah tells callers, and whether a showing calendar is connected.

const SOMEONE = "Someone looking for a home";
/** list_calls gives at most 100 a page; World reads back three pages, so a busy month of prospects stays in the list. */
const PAGE = 100;
const PAGES = 3;
const SYSTEM: Record<string, string> = { buildium: "Buildium", appfolio: "AppFolio", yardi: "Yardi", rentvine: "Rentvine", knock: "Knock" };
/** Fact sheets about renting, by their title. */
const RENTING = /leas|apply|applic|rent|pet|tour|show|qualif|move|deposit|fee|parking/i;

type Rec = Record<string, unknown>;
const text = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);
const word = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

const PHONE = /(\+?\d[\d\s().-]{7,}\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const HAS_PHONE = new RegExp(PHONE.source);
const HAS_EMAIL = new RegExp(EMAIL.source);
/** Sentences about a caller's number or email, or spelling something out. */
const CONTACT = /\b(e-?mail|phone number|your number|their number|number is|spell)\b|\bmail\.\s?com\b/i;

/**
 * A call's words fit for the Leasing room: no list dashes, no phone number or email (they stay in the console), nothing
 * scrub drops, and whole sentences only, up to about max characters.
 */
export function tidy(raw: unknown, max = 320): string {
  if (typeof raw !== "string") return "";
  const flat = raw
    .replace(/^\s*[-*\u2022]\s*/gm, "")
    .replace(/\s+/g, " ")
    // No dash as punctuation on screen: "2 - 3" is a range, a dash after a sentence just starts the next one, any
    // other one is a pause.
    .replace(/(\d)\s*[\u2013\u2014]\s*(\d)|(\d) - (\d)/g, (_, a, b, c, d) => `${a ?? c} to ${b ?? d}`)
    .replace(/([.!?:])\s+[-\u2013\u2014]+\s+/g, "$1 ")
    .replace(/\s+[-\u2013\u2014]+\s+|\s*[\u2013\u2014]\s*/g, ", ")
    .trim();
  let out = "";
  // A sentence with a phone number, an email, or a caller spelling them out says nothing the office needs here: the
  // number is on the Call back button and the rest is in the call itself.
  for (const s of scrub(flat).split(/(?<=[.!?])\s+/)) {
    if (HAS_PHONE.test(s) || HAS_EMAIL.test(s) || CONTACT.test(s) || /^(com|net|org|edu)\.?$/i.test(s.trim())) continue;
    if (out && out.length + s.length + 1 > max) break;
    out = out ? `${out} ${s}` : s.slice(0, max);
  }
  return out;
}

/** A call is a prospect's when the console says the caller was one, or the call booked a tour or took a lead. */
export function isProspectCall(c: Rec): boolean {
  if (["spam", "no_contact"].includes(word(c.call_type)) || ["spam", "no_contact"].includes(word(c.outcome))) return false;
  return word(c.caller_type) === "prospect" || (c.booking !== null && typeof c.booking === "object") || ["booked", "lead", "tour_booked"].includes(word(c.call_type)) || word(c.filed_as) === "tour_booked";
}

/** The tour a call booked, as the console keeps it: what, then when as the caller said it. */
export function tourOf(booking: unknown): string | null {
  if (!booking || typeof booking !== "object") return null;
  const b = booking as Rec;
  const parts = [text(b.what, 120), text(b.when_text, 80)].filter(Boolean);
  return parts.length ? parts.join(", ") : "A tour, time not given";
}

/** A number as the console writes it ("+18455550100", or "8455550100" in a message) in full international form. */
export function asE164(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (/^\+[1-9]\d{6,14}$/.test(t)) return t;
  // Only a plain US number is filled in: ten digits, or eleven starting with 1. Anything else is not guessed.
  const d = t.replace(/[\s().-]/g, "");
  if (/^[2-9]\d{9}$/.test(d)) return `+1${d}`;
  if (/^1[2-9]\d{9}$/.test(d)) return `+${d}`;
  return null;
}

/** A caller's number from the console, readable and as a tel: link the office taps on its own phone. */
export function callBackOf(v: unknown): { phone: string | null; callBack: string | null } {
  const n = asE164(v);
  return n ? { phone: readableNumber(n), callBack: `tel:${n}` } : { phone: null, callBack: null };
}

/** The client's leasing, from the console's answers. Pure. */
export interface LeasingMore {
  /** Every booked call (bookings.ts). null: they could not be read just now. */
  bookings?: { calls: Rec[]; near?: Rec[]; complete: boolean; first: string | null; oldest?: string | null } | null;
  /** The availability sheet, or why it could not be read. undefined: World has no sheet for this client. */
  sheet?: { ok: true; value: SheetAvailability } | { ok: false; problem: string };
  /** The console's office hours line, for which bookings came after hours. */
  hours?: string | null;
}

export function leasingFrom(
  w: Pick<ConsoleWorld, "name" | "zone" | "town" | "units" | "sheets" | "placeOf"> & Partial<Pick<ConsoleWorld, "agents" | "allAgents" | "lines">>,
  calls: Rec[],
  waiting: Rec[],
  details: Rec | null,
  now: number,
  read: { waiting: boolean; details: boolean } = { waiting: true, details: true },
  more: LeasingMore = {},
): ClientLeasingView {
  const zone = w.zone ?? "UTC";
  const when = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
  const day = dateFormat({ month: "short", day: "numeric", timeZone: zone });

  // Transfers: Joy's call and Sarah's leg of it are one conversation (legs.ts). The caller is the first leg's caller;
  // the client's own lines are never a caller to call back.
  const owners = new Map(w.lines ?? []);
  const byId = new Map<string, Rec>();
  const legs: Leg[] = [];
  for (const c of [...calls, ...(more.bookings?.near ?? []), ...(more.bookings?.calls ?? [])]) {
    const leg = legOf(c);
    if (!leg || byId.has(leg.id)) continue;
    byId.set(leg.id, c);
    legs.push(leg);
  }
  const roots = conversationRoots(legs, owners);
  const rootOf = (c: Rec) => (typeof c.id === "string" ? (roots.get(c.id) ?? c.id) : null);
  /** The person's own number: this call's, else its conversation's first call's; never one of the client's lines. */
  const callerOf = (c: Rec): string | null => {
    for (const x of [c, byId.get(rootOf(c) ?? "")]) {
      const n = typeof x?.caller_number === "string" ? x.caller_number : null;
      if (n && !owners.has(n)) return n;
    }
    return null;
  };
  const nameIn = (c: Rec) => text(nameOf(c.caller_name), 60) ?? text(nameOf(byId.get(rootOf(c) ?? "")?.caller_name), 60);
  // The building's name leads ("The Harbor, 12 Bay Street"): callers and the office know buildings by name.
  const address = new Map(w.town.buildings.map((b) => [b.id, buildingLabel(b)]));

  const visits = waiting.filter((m) => /visit|tour|showing/i.test(String(m.kind ?? "")));
  const visitCalls = new Set(visits.map((m) => text(m.call_id, 100)).filter(Boolean));
  const seen = new Set<string>();
  // One prospect per caller: a caller who rings again is the same person, so their calls are kept together. Calls
  // come newest first, so the first call met is their last one and the last call met is their first.
  const byCaller = new Map<string, ClientProspect>();
  const byRoot = new Map<string, ClientProspect>();
  const prospects: ClientProspect[] = [];
  let oldest = Infinity;
  for (const c of calls) {
    const id = text(c.id, 100);
    const t = typeof c.at === "string" ? Date.parse(c.at) : NaN;
    if (!id || seen.has(id) || !Number.isFinite(t) || t > now + 60_000 || !isProspectCall(c)) continue;
    seen.add(id);
    oldest = Math.min(oldest, t);
    const tour = tourOf(c.booking);
    const back = callBackOf(callerOf(c));
    const number = back.callBack ? back.callBack.slice(4) : null;
    const root = rootOf(c) ?? id;
    const sameTalk = byRoot.get(root);
    const same = sameTalk ?? (number ? byCaller.get(number) : undefined);
    if (same) {
      same.key = `p-${id}`;
      same.aliases.push(same.key);
      // A transferred call's other leg is the same call, not a second one.
      if (!sameTalk) same.calls += 1;
      same.firstAt = Math.min(same.firstAt, t);
      byRoot.set(root, same);
      if (!same.phone && back.phone) Object.assign(same, back);
      if (!same.tour && tour) {
        same.tour = tour;
        same.stage = "Tour booked";
      }
      if (same.name === SOMEONE) same.name = nameIn(c) ?? same.name;
      if (visitCalls.has(id)) same.wantsVisit = !same.tour;
      continue;
    }
    const buildingId = w.placeOf(c.property);
    const p: ClientProspect = {
      key: `p-${id}`,
      callId: id,
      aliases: [`p-${id}`],
      name: nameIn(c) ?? text(c.booking && (c.booking as Rec).who, 60) ?? SOMEONE,
      when: when(t),
      at: t,
      firstAt: t,
      calls: 1,
      ...back,
      asked: tidy(spoken(typeof c.summary === "string" ? c.summary : null)) || "The call has no summary.",
      agent: text(c.agent, 60),
      stage: tour ? "Tour booked" : "Contacted",
      wantsVisit: !tour && visitCalls.has(id),
      tour,
      buildingId,
      address: buildingId ? (address.get(buildingId) ?? null) : null,
      office: NO_OFFICE,
    };
    if (number) byCaller.set(number, p);
    byRoot.set(root, p);
    prospects.push(p);
  }

  const toSchedule = visits
    .map((m) => ({ m, t: typeof m.at === "string" ? Date.parse(m.at) : NaN }))
    .filter((x) => Number.isFinite(x.t))
    .sort((a, b) => a.t - b.t)
    .map(({ m, t }) => ({
      key: `v-${text(m.id, 100) ?? t}`,
      name: text(m.from, 60) ?? "Someone looking for a home",
      when: when(t),
      at: t,
      what: tidy(m.summary ?? m.message) || "Wants to visit a home.",
      where: text(m.where, 120),
      // The number the message gives, unless it is one of the client's own lines; else the caller's, from the call.
      ...callBackOf((asE164(m.phone) && !owners.has(asE164(m.phone)!) ? m.phone : null) ?? (byId.has(String(m.call_id)) ? callerOf(byId.get(String(m.call_id))!) : null)),
      callId: text(m.call_id, 100),
      saveAs: `v-${text(m.id, 100) ?? t}`,
      office: NO_OFFICE,
    }));

  let homes: ClientLeasingView["homes"] = null;
  if (w.units.size) {
    homes = [];
    for (const [buildingId, list] of w.units) {
      for (const u of list) {
        if (u.occupied === false && u.listed) homes.push({ buildingId, address: address.get(buildingId) ?? "Address missing", home: u.number, beds: u.bedrooms, baths: u.bathrooms, sizeSqFt: u.sizeSqFt, rent: u.marketRent });
      }
    }
    homes.sort((a, b) => a.address.localeCompare(b.address, "en", { numeric: true }) || a.home.localeCompare(b.home, "en", { numeric: true }));
  }

  const linked = Array.isArray(details?.connected_accounts) ? (details!.connected_accounts as Rec[]) : [];
  const cal = linked.find((x) => word(x.kind) === "calendar" && word(x.status) === "connected");
  const since = cal && typeof cal.since === "string" && Number.isFinite(Date.parse(cal.since)) ? day(Date.parse(cal.since)) : null;

  // The agent who answers people looking for a home, by name as the console names them: the one whose job is leasing,
  // else the one who took most of these calls.
  const count = new Map<string, number>();
  for (const p of prospects) if (p.agent) count.set(p.agent, (count.get(p.agent) ?? 0) + 1);
  const agent = w.agents?.find((a) => /leas|sales|prospect|rent/i.test(a.role))?.name ?? [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;

  // Every booking, newest first, one per conversation as the console's report counts them (its bookingConversations):
  // a transferred call's legs are one booking, shown when the caller first rang, with the caller's own number.
  const came = dateFormat({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
  const { hours, usual } = hoursOrUsual(more.hours ?? null, w.zone);
  const bookings: ClientLeasingView["bookings"] = [];
  let anyFacts = false;
  // Oldest first, so each conversation keeps its first booked leg, as the console does.
  const talks = new Map<string, Rec>();
  for (const c of [...(more.bookings?.calls ?? [])].reverse()) {
    const r = rootOf(c);
    if (r && !talks.has(r)) talks.set(r, c);
  }
  for (const [r, c] of [...talks].reverse()) {
    const id = text(c.id, 100);
    const first = byId.get(r) ?? c;
    const t = typeof first.at === "string" ? Date.parse(first.at) : NaN;
    if (!id || !Number.isFinite(t) || t > now + 60_000) continue;
    const back = callBackOf(callerOf(c));
    const b = c.booking && typeof c.booking === "object" ? (c.booking as Rec) : {};
    const buildingId = w.placeOf(c.property);
    if (factsSent(b)) anyFacts = true;
    bookings.push({
      key: `b-${id}`,
      callId: id,
      came: came(t),
      at: t,
      afterHours: !openAt(hours, t),
      who: nameIn(c) ?? text(b.who, 60) ?? SOMEONE,
      what: text(b.what, 140) ?? (tidy(spoken(typeof c.summary === "string" ? c.summary : null), 140) || "A visit"),
      when: text(b.when_text, 80),
      agent: text(c.agent, 60),
      buildingId,
      address: buildingId ? (address.get(buildingId) ?? null) : null,
      ...back,
      facts: factsFrom(b, !!buildingId && w.units.get(buildingId)?.length === 1),
      factsAsked: null,
    });
  }

  let forRent: ClientLeasingView["forRent"] = null;
  if (more.sheet?.ok) {
    forRent = {
      twoPrices: more.sheet.value.twoPrices,
      buildings: more.sheet.value.buildings.map((b) => {
        const id = b.name ? w.placeOf(b.name) : w.town.buildings.length === 1 ? w.town.buildings[0]!.id : null;
        // The sheet's own building name leads here, so the address follows alone.
        const at = id ? w.town.buildings.find((x) => x.id === id) : undefined;
        return { name: b.name ?? (at ? buildingName(at) : null), buildingId: id, address: at?.address ?? null, homes: b.homes, onSheet: b.onSheet };
      }),
    };
  }

  return {
    client: w.name,
    agent,
    zone,
    toScheduleRead: read.waiting,
    detailsRead: read.details,
    span: Number.isFinite(oldest) ? `${day(oldest)} to ${day(now)}` : null,
    prospects,
    toSchedule,
    homes,
    facts: (w.sheets ?? []).filter((s) => RENTING.test(s.title)),
    calendar: { connected: !!cal, since },
    system: SYSTEM[word(details?.pms)] ?? null,
    consoleUrl: typeof details?.console_url === "string" && /^https:\/\//.test(details.console_url) ? details.console_url : null,
    saving: { on: false, problem: null },
    bookings,
    factsSent: anyFacts,
    bookingsRead: more.bookings !== null,
    now,
    bookingsComplete: more.bookings?.complete ?? true,
    bookingsSince: more.bookings?.first ? day(Date.parse(more.bookings.first)) : null,
    bookingsReadFrom: more.bookings?.oldest ? Date.parse(more.bookings.oldest) : null,
    forRent,
    forRentProblem: more.sheet && !more.sheet.ok ? more.sheet.problem : null,
    hoursUsual: usual,
    team: w.allAgents ?? (w.agents ?? []).map((a) => ({ ...a, live: true })),
    showing: NO_TEAM,
  };
}

/** The office's asks to find out a tour's missing facts (fact-ask-store.ts), on each booked tour. */
export function withAsks(view: ClientLeasingView, asks: Loaded<FactAsk[]> | null): ClientLeasingView {
  if (!asks?.ok || !asks.value.length) return view;
  const day = dateFormat({ month: "short", day: "numeric", timeZone: view.zone });
  const when = new Map<string, string>();
  // Newest first: the first ask met for a call is its latest.
  for (const a of asks.value) if (!when.has(a.callId)) when.set(a.callId, day(Date.parse(a.at)));
  return { ...view, bookings: view.bookings.map((b) => ({ ...b, factsAsked: when.get(b.callId) ?? null })) };
}

/** The office's updates on each prospect (leasing-moves.ts). null: no database, so saving is not switched on. */
export function withOffice(view: ClientLeasingView, moves: Loaded<LeasingMove[]> | null): ClientLeasingView {
  if (!moves) return { ...view, saving: { on: false, problem: null } };
  if (!moves.ok) return { ...view, saving: { on: true, problem: moves.missing } };
  // A caller's older moves may sit under any of their calls' keys: read them all as this prospect's.
  const keyOf = new Map<string, string>();
  for (const p of view.prospects) for (const a of p.aliases) keyOf.set(a, p.key);
  const office = officeViews(moves.value.map((m) => (keyOf.has(m.prospect) ? { ...m, prospect: keyOf.get(m.prospect)! } : m)));
  // A visit to schedule is the caller's own when World found their call: the office's update on them closes it. A
  // visit asked for after that update stays open, so a second ask is never hidden by the first one's answer.
  const toSchedule = view.toSchedule
    .map((v) => {
      const saveAs = (v.callId && keyOf.get(`p-${v.callId}`)) || v.key;
      return { ...v, saveAs, office: office.get(saveAs) ?? NO_OFFICE };
    })
    .filter((v) => !(v.office.stage && v.office.stageAt && Date.parse(v.office.stageAt) >= v.at));
  return {
    ...view,
    toSchedule,
    prospects: view.prospects.map((p) => ({ ...p, office: office.get(p.key) ?? NO_OFFICE })),
    showing: showingTeam(moves.value),
    saving: { on: true, problem: null },
  };
}

/**
 * Up to `pages` pages of calls, newest first, each page starting before the oldest call of the one before. since: stop
 * once a page reaches calls older than this (milliseconds), so a week is read whole however busy it was.
 */
export async function readCalls(link: ConsoleLink, pages = PAGES, since: number | null = null): Promise<{ ok: true; calls: Rec[] } | { ok: false; problem: string }> {
  const calls: Rec[] = [];
  let until: string | null = null;
  for (let i = 0; i < pages; i++) {
    const r: Awaited<ReturnType<typeof callConsoleTool<unknown>>> = await callConsoleTool<unknown>(link, "list_calls", until ? { limit: PAGE, until } : { limit: PAGE });
    if (!r.ok) return i === 0 ? { ok: false, problem: r.problem } : { ok: true, calls };
    const page: Rec[] = listOf<Rec>(r, "calls");
    calls.push(...page);
    const last: unknown = page.at(-1)?.at;
    if (page.length < PAGE || typeof last !== "string" || last === until) break;
    if (since !== null && Date.parse(last) < since) break;
    until = last;
  }
  return { ok: true, calls };
}

/**
 * `days`: for a report over a period, the people looking come from every call of the last `days` days (today included),
 * or from the first call when null, read from the call history (history.ts). Left out: the newest calls, as Leasing shows.
 */
export async function consoleLeasing(orgId: string, managerId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now(), store: MovesStore | null = movesStore(env), days?: number | null): Promise<Loaded<ClientLeasingView>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const w = await consoleWorld(orgId, env, now);
  if (!w.ok) return w;
  // Callers asking to rent are the whole company's, whichever property manager's town is open.
  if (!w.value.managers.some((m) => m.id === managerId)) return { ok: false, missing: "This property manager is not in this client's World." };
  const link = { ...base, org: slug };
  // The homes for rent sheet: from World's settings now, from the console once it gives the link (console ask 27).
  const sheetLink = sheetLinkOf(slug, env);
  const zone = w.value.zone ?? "America/Los_Angeles";
  const since = days === undefined || days === null ? null : startOfDayIn(zone)(now) - (days - 1) * 86_400_000;
  const [l, m, d, b, s] = await Promise.all([
    days === undefined ? readCalls(link) : callHistory(link, slug, since, now).then((h) => (h.ok ? { ok: true as const, calls: h.value.calls, covered: h.value.covered } : h)),
    callConsoleTool<unknown>(link, "list_messages"),
    callConsoleTool<Rec>(link, "get_client_details"),
    readBookings(link, slug, now),
    sheetLink ? readAvailability(sheetLink, zone, now) : null,
  ]);
  if (!l.ok) return { ok: false, missing: l.problem };
  const fromConsole = d.ok && d.value?.sheets && typeof (d.value.sheets as Rec).availability === "string" ? ((d.value.sheets as Rec).availability as string) : null;
  const sheet = s ?? (fromConsole ? await readAvailability(fromConsole, zone, now) : undefined);
  const view = leasingFrom(w.value, l.calls, m.ok ? listOf<Rec>(m, "waiting") : [], d.ok ? d.value : null, now, { waiting: m.ok, details: d.ok }, {
    bookings: b.ok ? b : null,
    sheet,
    hours: w.value.hours,
  });
  const asks = factAskStore();
  const [moves, asked] = await Promise.all([store ? store.list(orgId) : null, asks ? asks.list(orgId) : null]);
  const out = withAsks(withOffice(view, moves), asked);
  return { ok: true, value: "covered" in l && typeof l.covered === "boolean" ? { ...out, callsCovered: l.covered } : out };
}
