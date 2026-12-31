// DEMO DATA. A building's card details, made up from the building's own seed, so they match its windows.
// Dates count back from today, so the demo always looks current. Amounts are US dollars.
//
// Everything starts as a request, the way it does in the console: a resident calls, texts, emails, writes in the
// resident portal chat, leaves a voice note or sends a photo; a lead writes on the website or calls. An agent answers
// (Joy: front desk and maintenance, Sarah: leasing, Mike: emergencies and after hours), and every step after that is
// logged: the work order, the vendor for the area, the visit, the resident being told, the close. The work order,
// emergency and activity tables are views of the same requests, so they always agree.
import { mediaWords, officeMediaPath } from "../media";
import { fixProblem } from "../model";
import type { Assignee, OwnerJob, BuildingDetail, DetailSection, NeedItem, RequestChannel, RequestKind, RequestLogEntry, RequestStatus, RequestView } from "../model";
import { demoShared, demoTown, demoVersion, managerOf, personName, pick, seeded, type DemoOwnerAnswer, type DemoProperty, type DemoResidentAsk } from "./portfolio";
import { CALENDAR_WORD, RULE_WORDS, type LeasingRules, type ResidentAskKind, type ShowingState, type TourFacts, type VendorStage, type WindowState } from "../model";
import { factsInWords, missingFacts, moveInWords } from "../tour-facts";
import { amount as billAmount, dateFormat, money, daysBackIn, startOfDayIn, ymdIn } from "../dates";
import { billNeed, NET_DAYS, whose, type Bill } from "../bills";
import { areaVendor, buildingStaff, canTakeNewJobs, demoCalendar, demoTeam, townShowingAgents, TRADE_WORD } from "./team";

const DAY = 86_400_000;
/** What a made up visitor says about pets. */
const PET_WORDS = ["No pets", "No pets", "A cat", "A small dog", "Two cats"];
const HOUR = 3_600_000;
const MIN = 60_000;

interface Quiet {
  days: number;
}

/**
 * Whole days since whoever has a job last moved it, when that is longer than its stage allows: 2 days to take or book
 * it, a day past the booked visit, 2 days of work with no word, 5 days waiting for a part. null while it goes as it
 * should, or while it waits on someone else (the landlord, the office).
 */
export function quietOf(status: string, lastMove: number, visit: number | null, now: number): Quiet | null {
  const allow = status === "Waiting on parts" ? 5 : status === "Scheduled" ? 1 : status === "Assigned" || status === "In progress" ? 2 : null;
  if (allow === null) return null;
  const from = status === "Scheduled" && visit !== null ? Math.max(lastMove, visit) : lastMove;
  const days = Math.floor((now - from) / DAY);
  return days >= allow ? { days } : null;
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
// A problem put mid-sentence: "AC not cooling" reads "AC not cooling", "Leaking sink" reads "leaking sink".
export const midSentence = (s: string) => s.replace(/[A-Za-z]+/g, (w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase()));
const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const STATE_WORD = { occupied: "Occupied", forRent: "For rent", movingIn: "Moving in", down: "Down", unknown: null } as const;

/** Problems and the console trade that fixes them. Handyman jobs go to the building's own tech. */
const PROBLEMS: [string, string][] = [
  ["Leaking kitchen faucet", "plumbing"], ["Dishwasher not draining", "appliance"], ["AC not cooling", "hvac"], ["Garbage disposal jammed", "plumbing"],
  ["Bathroom fan noisy", "electrical"], ["Smoke detector chirping", "handyman"], ["Running toilet", "plumbing"], ["Broken blinds", "handyman"],
  ["Door lock sticking", "locks"], ["Oven not heating", "appliance"], ["Washer leaking", "appliance"], ["Clogged bathroom sink", "plumbing"],
  ["Ceiling stain after rain", "roofing"], ["Water heater pilot out", "gas"], ["Window will not latch", "handyman"], ["Ants in the kitchen", "pest"],
];
const EMERGENCIES: [string, string, string][] = [
  ["No heat", "hvac", "keep doors closed and use the oven only for cooking, never for heat"],
  ["Water leak through ceiling", "plumbing", "move things away from the leak and put a bucket under it"],
  ["Burst pipe", "plumbing", "shut the main water valve under the sink"],
  ["Gas smell", "gas", "leave the home now, do not use switches, and call 911 from outside"],
  ["No power to the home", "electrical", "check the breaker panel by the door"],
  ["Sewage backup", "plumbing", "stop using water and keep away from the drain"],
  ["Front door will not lock", "locks", "stay inside with the chain on until the locksmith comes"],
  ["Locked out of the home", "locks", "wait somewhere safe and warm, Mike is sending the locksmith"],
  ["Fire in the kitchen", "electrical", "get everyone out, close the doors behind you, and call 911 from outside"],
  ["Flooding in the hallway", "plumbing", "keep away from outlets, move to higher ground, and shut the main water valve if it is safe"],
];
/** Everyday questions for the front desk, and Joy's answer from the building's facts. */
const DESK_QUESTIONS: [string, string][] = [
  ["Question about a package", "packages wait in the mail room, open every day 8 AM to 8 PM."],
  ["Question about guest parking", "guests park in the marked spots out front for up to 24 hours."],
  ["Question about trash pickup", "trash and recycling go out Tuesday and Friday mornings."],
  ["Question about the pool hours", "the pool is open 9 AM to 9 PM, residents and up to two guests."],
  ["Question about pets", "two pets per home, with the pet form signed at the office."],
  ["Question about a moving truck", "book the loading zone with the office two days ahead."],
  ["Question about a noise complaint", "wrote it down for the office and shared the quiet hours, 10 PM to 7 AM."],
];
// The Operations template's work order statuses (Settings tab), word for word.
const WO_STATUS = ["New", "Assigned", "Scheduled", "In progress", "Waiting on parts", "Waiting on owner approval"] as const;
const DOWN_REASONS = ["make ready after move out", "water damage repair", "renovation"];

const ASKED: Record<RequestChannel, string> = {
  call: "called",
  sms: "texted",
  email: "emailed",
  webChat: "wrote in the website chat",
  portalChat: "wrote in the resident portal chat",
  portalVoiceNote: "left a voice note in the resident portal",
  portalPhoto: "sent photos in the resident portal",
};

function channelFor(r: () => number, kind: RequestKind): RequestChannel {
  const x = r();
  if (kind === "emergency") return x < 0.88 ? "call" : "portalVoiceNote";
  if (kind === "leasing") return x < 0.38 ? "webChat" : x < 0.72 ? "call" : x < 0.9 ? "email" : "sms";
  if (kind === "rent") return x < 0.5 ? "portalChat" : x < 0.8 ? "call" : "email";
  return x < 0.36 ? "call" : x < 0.54 ? "portalPhoto" : x < 0.68 ? "portalChat" : x < 0.78 ? "portalVoiceNote" : x < 0.88 ? "email" : "sms";
}

/** What a visit costs by trade, low and high, in dollars. */
const PRICE: Record<string, [number, number]> = {
  plumbing: [180, 650], appliance: [150, 600], hvac: [250, 1400], electrical: [150, 500], locks: [90, 300],
  roofing: [400, 2200], gas: [150, 700], pest: [95, 250], handyman: [90, 250],
};
const LIMITS = [500, 750, 1000, 1500];

/** A landlord's approval limit: bills above it need the landlord's yes (Owner View, APPROVAL LIMIT, in the template). */
export function approvalLimit(landlord: string): number {
  return pick(seeded(`limit:${landlord}`), LIMITS);
}

const MEDIA: Partial<Record<RequestChannel, string>> = { call: "Call recording", portalVoiceNote: "Voice note", portalPhoto: "2 photos" };

/** zone: the town's time zone, so times read as local time there. */
export function demoDetail(p: DemoProperty, zone: string | null, now = Date.now()): BuildingDetail {
  return build(p, zone, now).detail;
}

/** What at this building needs someone now: the same requests and rent the card shows, as short sentences. */
export function demoNeeds(p: DemoProperty, zone: string | null, now = Date.now()): NeedItem[] {
  return build(p, zone, now).needs;
}

/** What the landlord portal needs from one building: rent this month and every repair with its whole log. */
export interface DemoSummary {
  month: string;
  rentDue: number;
  rentPaid: number;
  homesOwing: number;
  jobs: OwnerJob[];
}

export function demoSummary(p: DemoProperty, zone: string | null, now = Date.now()): DemoSummary {
  return build(p, zone, now).summary;
}

/** A job a vendor has, or was offered, at this building, from the vendor's side. */
export interface DemoVendorJob {
  key: string;
  vendor: string;
  buildingId: string;
  address: string;
  city: string | null;
  home: string | null;
  problem: string;
  stage: VendorStage;
  /** The booked visit, or null. */
  visit: number | null;
  opened: number;
  resident: string | null;
  askFor: string;
  manager: string;
  /** When the office last asked them for an update on it, or null. */
  asked: number | null;
}

/** What the vendor portal needs from one building, read once: vendors' jobs, bills, and every job with its status. */
export function demoVendorSide(p: DemoProperty, zone: string | null, now = Date.now()): { jobs: DemoVendorJob[]; bills: Bill[]; all: OwnerJob[] } {
  const b = build(p, zone, now);
  return { jobs: b.vendorJobs, bills: b.bills, all: b.summary.jobs };
}

/** The building's vendor bills as they stand now, with what the office did in the app. */
export function demoBills(p: DemoProperty, zone: string | null, now = Date.now()): Bill[] {
  return build(p, zone, now).bills;
}

/** What Pesta HQ needs from one building, read once: its needs, late bills, rent and the agents' week. */
export function demoHqSide(p: DemoProperty, zone: string | null, now = Date.now()): { needs: NeedItem[]; billsLate: number; rent: { due: number; paid: number; homesOwing: number }; week: AgentWeek } {
  const b = build(p, zone, now);
  return {
    needs: b.needs,
    billsLate: b.bills.filter((x) => x.status !== "Paid" && x.due < now).length,
    rent: { due: b.summary.rentDue, paid: b.summary.rentPaid, homesOwing: b.summary.homesOwing },
    week: b.week,
  };
}

/** A showing at this building: who is looking, when, who shows it, and its whole log. */
export interface DemoShowing {
  key: string;
  /** When the showing is. */
  at: number;
  /** When they first asked. */
  asked: number;
  home: string | null;
  beds: number;
  rent: number;
  prospect: string;
  reach: string;
  channel: RequestChannel;
  agent: string | null;
  state: ShowingState;
  why: string | null;
  applied: boolean;
  /** Made up for the demo: what Sarah wrote down before the tour. Some showings miss a fact or two, as in real life. */
  facts: TourFacts;
  factsAsked: { by: string; when: string } | null;
  log: RequestLogEntry[];
}

/** Someone who asked Sarah about this building and has no showing yet. */
export interface DemoLead {
  key: string;
  name: string;
  channel: RequestChannel;
  at: number;
  asked: string;
  answer: string;
  next: string;
  log: RequestLogEntry[];
}

export interface DemoLeasing {
  showings: DemoShowing[];
  leads: DemoLead[];
}

/** What Sarah has from one building: its showings and the people who asked about it. */
export function demoLeasingSide(p: DemoProperty, zone: string | null, now = Date.now()): DemoLeasing {
  return build(p, zone, now).leasing;
}

const DEFAULT_RULES: Pick<LeasingRules, "income" | "deposit" | "pets"> = { income: 3, deposit: 1, pets: "yes" };

/** DEMO DATA. What Sarah tells callers it takes to rent in a manager's buildings: the office's own, or the demo's start. */
export function demoRules(managerId: string): LeasingRules {
  const set = demoShared.leasingRules.get(managerId);
  if (!set) return { ...DEFAULT_RULES, changed: null };
  const day = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: demoTown(managerId)?.town.timeZone ?? "UTC" });
  return { income: set.income, deposit: set.deposit, pets: set.pets, changed: `Changed by ${set.by}, ${day(set.at)}` };
}

/**
 * Who can show a home Sarah could not book: the other leasing agent of the city first, then leasing agents from the
 * town's other cities, only ones whose calendar is connected, so Sarah can book them. At most three.
 */
export function showingChoices(managerId: string, city: string, skip: string): Assignee[] {
  const all = townShowingAgents(managerId).filter((a) => a.name !== skip && demoCalendar(a.city, a.name).connected);
  const here = all.filter((a) => a.city === city);
  const there = all.filter((a) => a.city !== city);
  return [...here, ...there].slice(0, 3).map((a) => ({ name: a.name, role: "inHouse" as const, note: a.city === city ? `Shows homes in ${city}` : `Shows homes in ${a.city}, and can drive over` }));
}

/** Requests in the last seven days, and how many each agent worked on. */
export interface AgentWeek {
  requests: number;
  joy: number;
  sarah: number;
  mike: number;
}

/** One home in a building, from its resident's side: their lease, this month's rent and their own requests. */
export interface DemoHome {
  /** The resident's demo ID: the building and the home's place in it. */
  id: string;
  label: string;
  state: WindowState;
  beds: number;
  resident: string | null;
  start: number;
  end: number;
  rent: number;
  month: string;
  /** null before the lease starts. */
  paid: number | null;
  balance: number | null;
  lastPaid: number | null;
  /** Requests this resident made, newest first, with every step. */
  requests: RequestView[];
}

/** Every home in the building with its resident's side of things. */
export function demoHomes(p: DemoProperty, zone: string | null, now = Date.now()): DemoHome[] {
  return build(p, zone, now).homes;
}

const ASK_KIND: Record<ResidentAskKind, RequestKind> = { fix: "maintenance", rent: "rent", other: "question", emergency: "emergency" };

/** The first words of what a resident wrote, short enough for a title. */
export function askTitle(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  const first = t.split(/(?<=[.!?])\s/)[0];
  if (first.length <= 60) return cap(first.replace(/[.!?]+$/, ""));
  const cut = first.slice(0, 60);
  return `${cap(cut.slice(0, cut.lastIndexOf(" ") > 30 ? cut.lastIndexOf(" ") : 60))}...`;
}

type Built = { detail: BuildingDetail; needs: NeedItem[]; bills: Bill[]; summary: DemoSummary; vendorJobs: DemoVendorJob[]; homes: DemoHome[]; week: AgentWeek; leasing: DemoLeasing; facts: DemoFact[]; ems: { at: number; ack: number }[] };

/**
 * Everything about one building, read at most once per half minute and again as soon as anything is saved in the demo
 * (a pick, a vendor's tap, an answer): the office's lists read every building of a town, and the server answers fast
 * even on a small machine. A half minute later, "2 hours ago" and the like are read afresh.
 */
const BUILT_FOR = 30_000;
const BUILT_MAX = 6000;
const builtShared = globalThis as typeof globalThis & { __pestaWorldBuilt?: Map<string, { key: string; value: Built }> };
const builtCache: Map<string, { key: string; value: Built }> = (builtShared.__pestaWorldBuilt ??= new Map());

function build(p: DemoProperty, zone: string | null, now: number): Built {
  const at = Math.floor(now / BUILT_FOR) * BUILT_FOR;
  const key = `${zone}|${at}|${demoVersion()}|${p.added ? p.added.at : 0}|${p.units.length}`;
  const hit = builtCache.get(p.building.id);
  if (hit && hit.key === key) return hit.value;
  // Read with the real time: whatever was saved just before is in it.
  const value = buildAt(p, zone, now);
  builtCache.delete(p.building.id);
  builtCache.set(p.building.id, { key, value });
  if (builtCache.size > BUILT_MAX) builtCache.delete(builtCache.keys().next().value!);
  return value;
}

function buildAt(p: DemoProperty, zone: string | null, now: number): Built {
  const tz = zone ?? "UTC";
  const when = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz });
  const slot = dateFormat({ weekday: "short", month: "short", day: "numeric", hour: "numeric", timeZone: tz });
  const recent = dateFormat({ month: "short", day: "numeric", timeZone: tz });
  const managerId = managerOf(p.building.id);
  const manager = demoTown(managerId)?.town.manager.name ?? "The property manager";
  if (p.added) return { detail: addedDetail(p, when(p.added.at), p.added.by), needs: [], bills: [], vendorJobs: [], homes: [], week: { requests: 0, joy: 0, sarah: 0, mike: 0 }, summary: { month: dateFormat({ month: "long", timeZone: tz })(now), rentDue: 0, rentPaid: 0, homesOwing: 0, jobs: [] }, leasing: { showings: [], leads: [] }, facts: [], ems: [] };

  const r = seeded(`detail:${p.building.id}`);
  // Midnight in the town, so made-up times fall in the town's day.
  const startOfDay = startOfDayIn(tz);
  const today = startOfDay(now);
  const city = p.building.place.city ?? "";
  const crew = buildingStaff(p);
  const homeName = (label: string) => (p.units.length === 1 ? "the home" : `Unit ${label}`);
  const limit = approvalLimit(p.landlord);
  const bills: Bill[] = [];

  const units = p.units.map((u) => {
    const lived = u.state === "occupied" || u.state === "movingIn" || (u.state === "unknown" && r() < 0.5);
    const resident = lived ? personName(r) : null;
    // Leases run 12 months; moving in starts within three weeks.
    const start = u.state === "movingIn" ? today + Math.floor(1 + r() * 20) * DAY : today - Math.floor(20 + r() * 340) * DAY;
    return { ...u, resident, start, end: start + 365 * DAY };
  });
  const lived = units.filter((u) => u.resident && u.state !== "movingIn");

  const requests: (RequestView & { at: number })[] = [];
  const facts: DemoFact[] = [];
  const add = (q: Omit<RequestView, "id" | "opened" | "log" | "media"> & { at: number; log: [number, string, string][] }) => {
    q.log.sort((a, b) => a[0] - b[0]);
    const log: RequestLogEntry[] = q.log.map(([t, who, what]) => ({ when: when(t), who, what }));
    const byAgent = q.log.filter(([t, who]) => t >= q.at && who.endsWith(", agent"));
    // Every step anyone took after it came in, for the agents' A to Z report: who, what and when.
    const after = q.log.filter(([t, who]) => t >= q.at && who !== "Pesta World" && !who.endsWith(", resident") && !who.endsWith(", new lead") && !who.endsWith(", new resident"));
    const doneAt = q.log.find(([, , what]) => what === "Finished the job." || what === "Closed the request.")?.[0] ?? null;
    facts.push({
      at: q.at,
      kind: q.kind,
      channel: q.channel,
      replyAt: byAgent[0]?.[0] ?? null,
      agents: [...new Set(byAgent.map(([, who]) => who.slice(0, -", agent".length)))],
      workOrder: byAgent.some(([, , what]) => /opened (an emergency |a )work order/i.test(what)),
      status: q.status,
      steps: after.map(([t, who, what]) => ({ at: t, who: who.endsWith(", agent") ? who.slice(0, -", agent".length) : who, agent: who.endsWith(", agent"), what })),
      doneAt: q.status === "done" ? doneAt : null,
    });
    requests.push({ ...q, id: `q${requests.length}`, opened: when(q.at), media: q.files?.length ? [cap(mediaWords(q.files.map((f) => f.kind)))] : q.channel && MEDIA[q.channel] ? [MEDIA[q.channel]!] : [], log });
  };

  // Maintenance: open work orders (about one for every twelve homes, more in older buildings) and some finished ones.
  const age = (p.building.yearBuilt ?? 1990) < 1970 ? 1.5 : 1;
  const openCount = Math.floor(units.length * age * (0.04 + r() * 0.06) + (r() < 0.25 ? 1 : 0));
  const doneCount = Math.floor(units.length * 0.05 + (r() < 0.5 ? 1 : 0));
  const wos: { key: string; home: string; problem: string; trade: string; status: string; opened: number; days: number; assigned: string; estimate: number; calledFor: boolean; declined: string[]; quiet: { vendor: string; days: number; asked: number | null; since: number } | null }[] = [];
  const jobs: OwnerJob[] = [];
  const vendorJobs: DemoVendorJob[] = [];
  for (let i = 0; i < openCount + doneCount; i++) {
    const done = i >= openCount;
    const u = lived.length ? pick(r, lived) : pick(r, units);
    const [problem, trade] = pick(r, PROBLEMS);
    const days = done ? 2 + Math.floor(r() * 12) : Math.floor(r() * 14);
    const at = Math.min(now - 20 * MIN, today - days * DAY + Math.floor((8 + r() * 11) * HOUR));
    const drawn = done ? "Completed" : days === 0 ? pick(r, WO_STATUS.slice(0, 2)) : pick(r, WO_STATUS);
    // A job nobody had, that someone in the app has since picked a vendor or tech for.
    const key = `${p.building.id}-w${i}`;
    const picked = drawn === "New" ? demoShared.picks.get(key) : undefined;
    // A repair cost waiting for the landlord: what it costs (its own seed), and what the landlord answered in their portal.
    const asking = drawn === "Waiting on owner approval";
    const estimate = asking ? Math.round((limit * (1.1 + seeded(`est:${key}`)() * 1.4)) / 5) * 5 : 0;
    const answers: DemoOwnerAnswer[] = asking ? (demoShared.ownerAnswers.get(`${key}-o`) ?? []) : [];
    const yes = answers.find((a) => a.answer === "yes");
    let status: string = picked || yes ? "Assigned" : drawn;
    const vendor = areaVendor(city, trade);
    // Who has the job: the office's pick, else the area vendor, else the building's tech.
    let doer: string | null = picked ? picked.name : (vendor ?? crew.tech);
    let pickedName = picked?.name ?? null;
    // Sent to the vendor today or yesterday and not taken yet, or picked in the app for a vendor: offered to them.
    let offered = picked ? picked.role === "vendor" : drawn === "Assigned" && days <= 1 && vendor !== null;
    const channel = u.resident ? channelFor(r, "maintenance") : "sms";
    const from = u.resident ? `${u.resident}, resident` : `${crew.tech}, maintenance tech`;
    // The office works the request the day it comes in; the visit is in working hours, local time.
    const step = (n: number) => Math.min(now - (6 - n) * MIN, at + 8 * MIN + n * 35 * MIN + Math.floor(r() * 10 * MIN));
    const started = status === "In progress" || status === "Waiting on parts" || status === "Completed";
    const visit = started
      ? Math.min(now - 50 * MIN, startOfDay(at) + DAY + Math.floor(9 + r() * 6) * HOUR)
      : today + Math.floor(r() * 4) * DAY + Math.floor(9 + r() * 7) * HOUR;
    const log: [number, string, string][] = [[at, from, `${cap(ASKED[channel])} about ${homeName(u.label)}: ${midSentence(problem)}.`]];
    // The last time whoever has the job moved it: to tell a job going well from one nobody has heard about in days.
    let lastMove = at;
    log.push([at + (channel === "call" ? 4000 : Math.floor(1 + r() * 3) * MIN), "Mike, agent", channel === "call" ? "Answered the call." : "Replied and asked a few questions."]);
    if (channel === "portalPhoto") log.push([at + 5 * MIN, "Mike, agent", "Looked at the photos and added what they show to the work order."]);
    if (channel === "portalVoiceNote") log.push([at + 5 * MIN, "Mike, agent", "Listened to the voice note and wrote it down."]);
    if (u.resident) log.push([at + 6 * MIN, "Mike, agent", `Matched ${u.resident} to ${homeName(u.label)} and an active lease.`]);
    log.push([at + 7 * MIN, "Mike, agent", `Opened a work order: ${problem}. Trade: ${TRADE_WORD[trade].toLowerCase()}.`]);
    if (status === "New") log.push([at + 8 * MIN, "Pesta World", "Waiting for the office to assign it."]);
    else if (picked) {
      log.push([at + 8 * MIN, "Pesta World", "Waiting for the office to assign it."]);
      log.push([picked.at, `${picked.by}, office`, `Picked ${picked.name} to fix it.`]);
      log.push([picked.at + 1000, "Pesta World", `Waiting for the agents to send it to ${picked.name}.`]);
      lastMove = picked.at;
    } else {
      log.push([step(1), "Mike, agent", vendor ? `Sent it to ${vendor}, the ${TRADE_WORD[trade].toLowerCase()} vendor for ${city || "this area"}, by text.` : `Sent it to ${crew.tech}, the building's maintenance tech.`]);
      log.push(offered ? [step(2), "Pesta World", `Waiting for ${doer} to take the job.`] : [step(2), doer!, "Accepted the job."]);
      lastMove = offered ? step(1) : step(2);
      if (asking) {
        log.push([step(3), manager, `Asked ${p.landlord} to approve the cost: ${money(estimate)}. It is over their ${money(limit)} limit.`]);
        for (const a of answers) log.push([a.at, `${a.by}, landlord`, a.answer === "yes" ? "Said yes to the cost." : "Asked for a call before saying yes."]);
        if (yes) log.push([yes.at + 1000, "Pesta World", `Waiting for the agents to tell ${doer} to go ahead.`]);
      }
      if (status !== "Assigned" && status !== "Waiting on owner approval") {
        log.push([step(3), doer!, `Booked the visit for ${slot(visit)}.`]);
        lastMove = step(3);
        log.push([step(4), "Mike, agent", `Told ${u.resident ?? "the office"} by text: the visit is ${slot(visit)}.`]);
      }
      if (started) {
        log.push([visit, doer!, "Arrived and started the job."]);
        lastMove = visit;
      }
      if (status === "Waiting on parts") {
        log.push([Math.min(now - 5 * MIN, visit + 40 * MIN), doer!, `Needs a part. It should arrive by ${recent(visit + 3 * DAY)}.`]);
        lastMove = Math.min(now - 5 * MIN, visit + 40 * MIN);
      }
      if (status === "Waiting on parts") log.push([Math.min(now - 4 * MIN, visit + 50 * MIN), "Mike, agent", `Told ${u.resident ?? "the office"} the part is on order.`]);
      if (status === "Completed") {
        log.push([visit + 90 * MIN, doer!, "Finished the job."]);
        log.push([visit + 2 * HOUR, "Mike, agent", `Told ${u.resident ?? "the office"} it is done and asked if all is well.`]);
        if (u.resident) log.push([visit + 4 * HOUR, from, "Said all is well."]);
        log.push([visit + 4 * HOUR + MIN, "Pesta World", "Closed the request."]);
        // The vendor bills for the job. Its own seed, so the rest of the building stays as it was.
        if (vendor) {
          const b = demoBill(`${key}-b`, vendor, trade, problem, p.units.length === 1 ? null : u.label, visit + 90 * MIN, now, p.landlord, limit, manager, log);
          bills.push(b);
        }
      }
    }

    // What happened in the app since: the vendor's taps in their portal, and the office picking again after a vendor
    // said they can't do it. Only the vendor who has the job can move it. Follow-up lines share the tap's time: the log's
    // sort keeps them in the order written, so a pick a moment later still reads after them.
    let visitAt: number | null = status === "Scheduled" ? visit : null;
    let onTheWay = false;
    let finishedAt: number | null = null;
    let sent: { amount: number; number: string | null; at: number; photo: string | null } | null = null;
    const declined: string[] = [];
    const tell = u.resident ?? "the office";
    for (const s of done ? [] : (demoShared.jobSteps.get(key) ?? [])) {
      if (s.step === "picked") {
        status = "Assigned";
        doer = pickedName = s.name!;
        offered = s.role === "vendor";
        log.push([s.at, `${s.by}, office`, `Picked ${s.name} to fix it.`], [s.at, "Pesta World", `Waiting for the agents to send it to ${s.name}.`]);
        lastMove = s.at;
        continue;
      }
      if (s.by !== doer) continue;
      lastMove = s.at;
      if (s.step === "took") {
        offered = false;
        log.push([s.at, s.by, "Took the job in the vendor portal."]);
      } else if (s.step === "cantDo") {
        offered = false;
        status = "New";
        doer = pickedName = null;
        declined.push(s.by);
        log.push([s.at, s.by, "Can't do this job."], [s.at, "Pesta World", "Waiting for the office to give it to someone else."]);
      } else if (s.step === "booked") {
        status = "Scheduled";
        visitAt = s.visit!;
        log.push([s.at, s.by, `Booked the visit for ${slot(s.visit!)}.`], [s.at, "Pesta World", `Waiting for the agents to tell ${tell} the visit time.`]);
      } else if (s.step === "onTheWay") {
        onTheWay = true;
        log.push([s.at, s.by, "On the way."], [s.at, "Pesta World", `Waiting for the agents to tell ${tell}.`]);
      } else if (s.step === "started") {
        status = "In progress";
        onTheWay = false;
        log.push([s.at, s.by, "Arrived and started the job."]);
      } else if (s.step === "needPart") {
        status = "Waiting on parts";
        log.push([s.at, s.by, "Needs a part."]);
      } else if (s.step === "backOn") {
        status = "In progress";
        log.push([s.at, s.by, "The part is here. Back on the job."]);
      } else if (s.step === "finished") {
        status = "Completed";
        finishedAt = s.at;
        log.push([s.at, s.by, "Finished the job."], [s.at, "Pesta World", `Waiting for the agents to tell ${tell} it is done.`]);
      } else if (s.step === "bill" && finishedAt !== null && !sent) {
        sent = { amount: s.amount!, number: s.invoice ?? null, at: s.at, photo: s.photo ?? null };
      }
    }
    // The office asked whoever has it for an update (Ask for an update): each ask is in the log, and the agents send it.
    let asked: number | null = null;
    if (!done && doer) for (const a of demoShared.nudges.get(key) ?? []) {
      if (a.at < lastMove || a.to !== doer) continue;
      asked = a.at;
      log.push([a.at, `${a.by}, office`, `Asked ${doer} for an update.`], [a.at, "Pesta World", `Waiting for the agents to send the ask to ${doer}.`]);
    }
    const quiet = !done && doer ? quietOf(status, lastMove, visitAt, now) : null;
    if (finishedAt !== null && sent && doer) bills.push(demoBill(`${key}-b`, doer, trade, problem, p.units.length === 1 ? null : u.label, finishedAt, now, p.landlord, limit, manager, log, sent));

    const qs: RequestStatus = status === "Completed" ? "done" : status === "New" ? "open" : "inProgress";
    const nudge = quiet && doer ? { jobKey: key, managerId, vendor: doer, days: quiet.days, asked: asked === null ? null : recent(asked), canAsk: asked === null || now - asked >= DAY } : undefined;
    add({ at, channel, kind: "maintenance", status: qs, title: problem, from: u.resident ? `${u.resident}, resident` : `${crew.tech}, maintenance tech`, home: u.label, log, nudge, ...(sent?.photo ? { billPhoto: officeMediaPath(sent.photo) } : {}) });
    const assigned = status === "New" ? "Nobody yet" : pickedName ?? (vendor ?? `${crew.tech}, in house`);
    const stuck = quiet && doer ? { vendor: doer, days: quiet.days, asked, since: lastMove } : null;
    if (status !== "Completed") wos.push({ key, home: u.label, problem, trade, status, opened: at, days, assigned, estimate, calledFor: answers.some((a) => a.answer === "callMe") && !yes, declined, quiet: stuck });
    // The vendor's side of it.
    if (doer && doer !== crew.tech && status !== "New") {
      const stage: VendorStage | null = offered ? "offered"
        : status === "Waiting on owner approval" ? "waitingOwner"
        : onTheWay && (status === "Assigned" || status === "Scheduled") ? "onTheWay"
        : status === "Assigned" ? "toBook"
        : status === "Scheduled" ? "booked"
        : status === "In progress" ? "working"
        : status === "Waiting on parts" ? "parts"
        : status === "Completed" && finishedAt !== null && !sent ? "toBill"
        : null;
      if (stage) vendorJobs.push({ key, vendor: doer, buildingId: p.building.id, address: p.building.address, city: p.building.place.city, home: p.units.length === 1 ? null : u.label, problem, stage, visit: visitAt, opened: at, resident: u.resident ? u.resident.split(" ")[0] : null, askFor: crew.tech, manager, asked });
    }
    const view = requests[requests.length - 1];
    jobs.push({ key, buildingId: p.building.id, address: p.building.address, home: p.units.length === 1 ? null : u.label, problem, status, opened: recent(at), days, who: assigned, log: view.log, ...(nudge ? { noNews: { vendor: nudge.vendor, days: nudge.days, asked: nudge.asked, canAsk: nudge.canAsk } } : {}) });
  }

  // Emergencies are rare: about one building in forty has one open. Mike answers, day or night.
  const ems: { home: string; what: string; at: number; ack: number }[] = [];
  if (r() < 0.025 + Math.min(0.1, units.length / 2000)) {
    const u = lived.length ? pick(r, lived) : pick(r, units);
    const [what, trade, safety] = pick(r, EMERGENCIES);
    const at = now - Math.floor(10 + r() * 600) * MIN;
    const ack = 1 + Math.floor(r() * 6);
    const tech = areaVendor(city, trade) ?? crew.tech;
    const channel = channelFor(r, "emergency");
    const from = u.resident ? `${u.resident}, resident` : "A caller";
    add({
      at, channel, kind: "emergency", status: "inProgress", title: what, from, home: u.label,
      log: [
        [at, from, `${cap(ASKED[channel])}: ${midSentence(what)} in ${homeName(u.label)}.`],
        [at + 3000, "Mike, agent", channel === "call" ? "Answered the call." : "Listened to the voice note and called back."],
        [at + 90_000, "Mike, agent", `Gave safety steps: ${safety}.`],
        [at + 2 * MIN, "Mike, agent", `Paged the on call ${TRADE_WORD[trade].toLowerCase()} tech at ${tech}.`],
        [at + ack * MIN, tech, `Answered the page in ${ack} min and is on the way.`],
        [at + ack * MIN + MIN, "Mike, agent", `Told ${u.resident ?? "the caller"} help is on the way, and told ${manager}.`],
      ],
    });
    ems.push({ home: u.label, what, at, ack });
  }

  // Leasing: every home for rent gets people asking, from outside: the website chat, calls, email and texts. Sarah
  // answers and books a showing in the calendar of the building's leasing agent. When that agent's calendar is not
  // connected, Sarah cannot book it, and the office picks who shows the home. Its own seed, so the rest of the
  // building's story stays the same.
  const lr = seeded(`lease:${p.building.id}`);
  const rules = demoRules(managerId);
  const slotFull = dateFormat({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz });
  /** "Sat, Dec 20, 11 AM" or "Sat, Dec 20, 11:30 AM". */
  const slotAt = (t: number) => slotFull(t).replace(":00 ", " ");
  const showings: DemoShowing[] = [];
  const leads: DemoLead[] = [];
  const myCal = demoCalendar(city, crew.leasing);
  units.filter((x) => x.state === "forRent").slice(0, 4).forEach((u, k) => {
    const lead = personName(r);
    const at0 = now - Math.floor(2 + r() * 96) * HOUR;
    const channel = channelFor(r, "leasing");
    // The two draws that once made the showing time, kept so the rest of the story stays the same.
    r();
    r();
    const key = `${p.building.id}-s${k}`;
    const first = lead.split(" ")[0];
    const at = today + Math.floor(lr() * 6) * DAY + Math.floor(9 + lr() * 9) * HOUR + (lr() < 0.5 ? 0 : 30 * MIN);
    const asked = Math.min(at0, at - 3 * HOUR, now - 20 * MIN);
    const reach = channel === "email" ? "by email" : channel === "call" ? "by phone" : "by text";
    const home = homeName(u.label);
    const log: [number, string, string][] = [
      [asked, `${lead}, new lead`, `${cap(ASKED[channel])} about ${home}.`],
      [asked + (channel === "call" ? 3000 : 2 * MIN), "Sarah, agent", `Answered: ${u.beds} bed, ${money(u.rent)} a month, ready now. Told ${first} what it takes to qualify.`],
    ];
    // The four facts, from their own made up draws so the rest of the story stays the same.
    const fr = seeded(`facts:${key}`);
    const moveAt = new Date(now + Math.floor(20 + fr() * 60) * DAY);
    const moveDay = moveAt.getUTCDate() <= 15 ? new Date(Date.UTC(moveAt.getUTCFullYear(), moveAt.getUTCMonth(), 15)) : new Date(Date.UTC(moveAt.getUTCFullYear(), moveAt.getUTCMonth() + 1, 1));
    const facts: TourFacts = {
      moveIn: fr() < 0.9 ? moveDay.toISOString().slice(0, 10) : null,
      budget: fr() < 0.85 ? Math.round((u.rent * (0.95 + fr() * 0.2)) / 50) * 50 : null,
      pets: fr() < 0.92 ? pick(fr, PET_WORDS) : null,
      home: p.units.length === 1 ? "The house" : `Unit ${u.label}`,
    };
    let factsAsked: DemoShowing["factsAsked"] = null;
    const known = [facts.moveIn && `moves in ${moveInWords(facts.moveIn)}`, facts.budget !== null && `budget ${money(facts.budget)} a month`, facts.pets && `pets: ${facts.pets.toLowerCase()}`].filter(Boolean);
    if (known.length) log.push([asked + 4 * MIN, "Sarah, agent", `Wrote down: ${known.join(", ")}.`]);
    let agent: string | null = crew.leasing;
    let state: ShowingState = "booked";
    let why: string | null = null;
    if (myCal.connected) {
      log.push(
        [asked + 6 * MIN, "Sarah, agent", `Booked a showing for ${slotAt(at)} with ${crew.leasing}, in their ${CALENDAR_WORD[myCal.kind!]}.`],
        [asked + 7 * MIN, "Sarah, agent", `Sent ${first} a confirmation ${reach === "by phone" ? "by text" : reach}.`],
      );
    } else {
      agent = null;
      state = "needsAgent";
      why = `${whose(crew.leasing)} calendar is not connected, so Sarah could not book it.`;
      log.push(
        [asked + 6 * MIN, "Sarah, agent", `${first} wants to see it ${slotAt(at)}. Could not book it: ${whose(crew.leasing)} calendar is not connected.`],
        [asked + 7 * MIN, "Sarah, agent", "Asked the office to pick who shows it."],
      );
    }
    // What happened after the time, as the showing agent reported it. Some are not reported yet.
    let applied = false;
    const x = lr();
    const late = lr();
    if (state === "booked" && at + HOUR < now) {
      if (x < 0.62) {
        state = "came";
        log.push([at + 40 * MIN, agent!, "Showed the home."]);
        if (late < 0.45 && at + 3 * HOUR < now) {
          applied = true;
          log.push([at + 3 * HOUR, `${lead}, new lead`, "Applied online."]);
        }
      } else if (x < 0.8) {
        state = "noShow";
        log.push([at + 20 * MIN, agent!, `${first} did not come.`], [at + 25 * MIN, "Sarah, agent", `Texted ${first} to offer a new time.`]);
      }
    }
    // What the office did in the app.
    for (const m of demoShared.showingMarks.get(key) ?? []) {
      if (m.action === "give" && m.to) {
        agent = m.to;
        state = "booked";
        why = null;
        log.push([m.at, `${m.by}, office`, `Picked ${m.to} to show it.`], [m.at + 1000, "Pesta World", `Waiting for Sarah to book it in ${whose(m.to)} calendar and tell ${first}.`]);
      } else if (m.action === "came") {
        state = "came";
        log.push([m.at, `${m.by}, office`, `Wrote down that ${first} came.`], [m.at + 1000, "Pesta World", `Waiting for Sarah to send ${first} the application link.`]);
      } else if (m.action === "noShow") {
        state = "noShow";
        log.push([m.at, `${m.by}, office`, `Wrote down that ${first} did not come.`], [m.at + 1000, "Pesta World", `Waiting for Sarah to offer ${first} a new time.`]);
      } else if (m.action === "askFacts") {
        factsAsked = { by: m.by, when: slotAt(m.at) };
        log.push([m.at, `${m.by}, office`, `Asked Sarah to find out ${factsInWords(missingFacts(facts))}.`], [m.at + 1000, "Pesta World", `Waiting for Sarah to ask ${first}.`]);
      }
    }
    add({ at: asked, channel, kind: "leasing", status: applied ? "done" : "open", title: `Showing of ${home}`, from: `${lead}, new lead`, home: u.label, log });
    showings.push({ key, at, asked, home: p.units.length === 1 ? null : u.label, beds: u.beds, rent: u.rent, prospect: lead, reach, channel, agent, state, why, applied, facts, factsAsked, log: requests[requests.length - 1].log });
  });

  // People who asked and have no showing yet: what it takes to qualify, pets, what is open. Sarah answers from the
  // office's rules and the homes for rent.
  const open = units.filter((x) => x.state === "forRent");
  const askCount = open.length === 0 ? 0 : lr() < 0.45 ? 0 : lr() < 0.75 ? 1 : 2;
  for (let k = 0; k < askCount; k++) {
    const name = personName(lr);
    const first = name.split(" ")[0];
    const at = now - Math.floor(1 + lr() * 140) * HOUR;
    const channel = channelFor(lr, "leasing");
    const y = lr();
    const fit = open.slice(0, 2).map((u) => homeName(u.label));
    const [asked, answer] =
      y < 0.4 ? ["Asked what it takes to qualify.", `${RULE_WORDS.income(rules.income)}. ${RULE_WORDS.deposit(rules.deposit)}. ${RULE_WORDS.pets(rules.pets)}.`]
      : y < 0.65 ? ["Asked if a dog is OK.", rules.pets === "yes" ? "Yes: cats and dogs are welcome, with a pet deposit." : rules.pets === "cats" ? "Only cats here, so a dog is not OK." : "No pets here."]
      : [`Asked what is open with ${open[0].beds} ${open[0].beds === 1 ? "bed" : "beds"}.`, `Sent the homes that fit: ${fit.join(" and ")}.`];
    const next = y < 0.65 ? `Sarah checks in with ${first} in two days.` : `Waiting for ${first} to pick a time to see one.`;
    const log: [number, string, string][] = [
      [at, `${name}, new lead`, `${cap(ASKED[channel])}. ${asked}`],
      [at + (channel === "call" ? 3000 : 2 * MIN), "Sarah, agent", `Answered: ${answer}`],
      [at + (channel === "call" ? 4 * MIN : 6 * MIN), "Sarah, agent", y < 0.65 ? `Offered ${first} a showing. ${first} wants to think first.` : `Offered ${first} times to see them.`],
    ];
    add({ at, channel, kind: "leasing", status: "open", title: y < 0.4 ? "Question about what it takes to qualify" : y < 0.65 ? "Question about pets" : "Looking for a home", from: `${name}, new lead`, home: null, log });
    leads.push({ key: `${p.building.id}-q${k}`, name, channel, at, asked, answer, next, log: requests[requests.length - 1].log });
  }
  for (const u of units.filter((x) => x.state === "movingIn").slice(0, 2)) {
    const at = now - Math.floor(30 + r() * 200) * HOUR;
    add({
      at, channel: "webChat", kind: "leasing", status: "done", title: `New lease for ${homeName(u.label)}`, from: `${u.resident}, new resident`, home: u.label,
      log: [
        [at - 4 * DAY, `${u.resident}, new lead`, `Wrote in the website chat about ${homeName(u.label)}.`],
        [at - 4 * DAY + 2 * MIN, "Sarah, agent", "Answered and booked a showing."],
        [at - 2 * DAY, crew.leasing, "Showed the home."],
        [at, crew.leasing, `Lease signed. Move in on ${recent(u.start)}.`],
        [at + 5 * MIN, "Sarah, agent", "Sent the welcome note and the resident portal invite."],
      ],
    });
  }

  // This month's rent: most paid in full, some partly, a few not yet. Past due first.
  const month = dateFormat({ month: "long", timeZone: tz })(today);
  // This month's rent is never paid before the month began.
  const first = daysBackIn(tz)(now, ymdIn(tz)(now).day - 1);
  const ledger = lived
    .map((u) => {
      const s = r();
      const paid = s < 0.88 ? u.rent : s < 0.94 ? Math.round((u.rent * (0.3 + r() * 0.5)) / 25) * 25 : 0;
      return { u, paid, balance: u.rent - paid, on: paid > 0 ? Math.max(first, today - Math.floor(r() * 12) * DAY) : null };
    })
    .sort((a, b) => b.balance - a.balance);
  // Some residents with a balance ask about it.
  for (const l of ledger.filter((x) => x.balance > 0).slice(0, 2)) {
    if (r() < 0.5) continue;
    const at = now - Math.floor(3 + r() * 120) * HOUR;
    const channel = channelFor(r, "rent");
    const from = `${l.u.resident}, resident`;
    add({
      at, channel, kind: "rent", status: "done", title: "Question about the balance", from, home: l.u.label,
      log: [
        [at, from, `${cap(ASKED[channel])} to ask what is still due.`],
        // Joy has the front desk: she answers and passes rent to Sarah.
        [at + (channel === "call" ? 3000 : 2 * MIN), "Joy, agent", channel === "call" ? "Answered the call and passed it to Sarah for rent." : "Replied and passed it to Sarah for rent."],
        [at + 3 * MIN, "Sarah, agent", `Read the Rent Ledger: ${money(l.balance)} still due for ${month}.`],
        [at + 4 * MIN, "Sarah, agent", "Sent the resident portal payment page by text."],
        [at + 5 * MIN, "Pesta World", "Closed the request."],
      ],
    });
  }

  // The front desk: everyday questions Joy answers herself, day or night. Its own seed, so the rest of the building's
  // story stays the same.
  const dr = seeded(`desk:${p.building.id}`);
  const deskCount = lived.length ? Math.floor(lived.length * (0.02 + dr() * 0.03) + (dr() < 0.6 ? 1 : 0)) : 0;
  for (let k = 0; k < deskCount; k++) {
    const u = pick(dr, lived);
    const [title, answer] = pick(dr, DESK_QUESTIONS);
    const at = now - Math.floor(1 + dr() * 160) * HOUR;
    const channel = channelFor(dr, "question");
    const from = `${u.resident}, resident`;
    add({
      at, channel: channel === "portalPhoto" || channel === "portalVoiceNote" ? "portalChat" : channel, kind: "question", status: "done", title, from, home: u.label,
      log: [
        [at, from, `${cap(ASKED[channel === "portalPhoto" || channel === "portalVoiceNote" ? "portalChat" : channel])}: ${midSentence(title)}.`],
        [at + (channel === "call" ? 3000 : 2 * MIN), "Joy, agent", `Answered: ${answer}`],
        [at + 3 * MIN, "Pesta World", "Closed the request."],
      ],
    });
  }

  // What residents asked for in their portal. Rent goes to Sarah and questions to Joy, who answer from the console. A
  // repair or an emergency is a work order from the first moment: Mike opens it, named by what the resident tapped (or
  // their words), reads the photos and sends help. Nobody waits for a call back. On demo data Mike's steps come in on a
  // clock from the moment it was sent; each shows once its time has come.
  const portalEms: { key: string; home: string; what: string; at: number; state: string }[] = [];
  units.forEach((u, i) => {
    if (!u.resident) return;
    const asks: DemoResidentAsk[] = demoShared.residentAsks.get(`${p.building.id}-h${i}`) ?? [];
    for (const a of asks) {
      const from = `${u.resident}, resident`;
      const sos = a.about === "emergency";
      const fix = sos || a.about === "fix";
      const picked = fixProblem(a.problem);
      const first = a.media ?? [];
      const sent = first.length ? mediaWords(first.map((f) => f.kind)) : "";
      // What they added later from My requests: their words and photos join the same request, in order.
      const more = a.more ?? [];
      const files = [...first, ...more.flatMap((m) => m.media ?? [])];
      // The name of the job: what they tapped, else their own first words, else what came.
      const named = picked && picked.key !== "other" ? picked.words : null;
      const said = a.text === `Sent ${sent}.` || (picked && a.text === `${picked.words}.`) ? null : askTitle(a.text);
      const agent = fix ? "Mike" : a.about === "rent" ? "Sarah" : "Joy";
      const title = named ?? said ?? (sent ? (fix ? "Repair, see the photo" : "See the photo") : "Repair");
      const log: [number, string, string][] = [[a.at, from, sos ? `Pressed Emergency in the resident portal: "${a.text}"` : `Wrote in the resident portal chat: "${a.text}"`]];
      if (picked && a.text !== `${picked.words}.`) log.push([a.at, from, `Tapped what it is: ${midSentence(picked.words)}.`]);
      // A message with only a photo already says "Sent a photo.": no second line for it.
      if (sent && a.text !== `Sent ${sent}.`) log.push([a.at, from, `Sent ${sent} for ${agent} to see.`]);
      for (const m of more) {
        const extra = m.media?.length ? mediaWords(m.media.map((f) => f.kind)) : "";
        log.push([m.at, from, m.text === `Sent ${extra}.` ? `Added ${extra} for ${agent} to see.` : `Added: "${m.text}"${extra ? `, with ${extra}` : ""}`]);
        if (fix) log.push([m.at + 30_000, "Mike, agent", `Read what ${u.resident} added and put it on the work order.`]);
      }
      if (!fix) {
        log.push([a.at, "Pesta World", a.about === "rent" ? "Waiting for Sarah to answer." : "Waiting for Joy to answer."]);
        add({ at: a.at, channel: "portalChat", kind: ASK_KIND[a.about], status: "open", title, from, home: u.label, log, ref: a.key, files: files.map((f) => ({ id: f.id, kind: f.kind, url: officeMediaPath(f.id) })) });
        continue;
      }
      const trade = picked?.trade ?? "handyman";
      const vendor = areaVendor(city, trade);
      const doer = vendor ?? crew.tech;
      const tradeWord = TRADE_WORD[trade]!.toLowerCase();
      const looked = sent ? `Looked at the ${files.length === 1 ? files[0]!.kind : "photos"}` : "Read the message";
      const steps: [number, string, string][] = sos
        ? [
            [a.at + 20_000, "Mike, agent", `${looked} and opened an emergency work order: ${midSentence(title)}.`],
            [a.at + 60_000, "Mike, agent", vendor ? `Paged the on call ${tradeWord} tech at ${vendor}.` : `Paged ${crew.tech}, the building's maintenance tech.`],
            [a.at + 60_000, "Pesta World", `Waiting for ${doer} to answer the page.`],
            [a.at + 5 * MIN, doer, "Answered the page and is on the way."],
            [a.at + 6 * MIN, "Mike, agent", `Told ${u.resident} help is on the way, and told ${manager}.`],
            [a.at + 6 * MIN, "Pesta World", `Waiting for ${doer} to arrive.`],
          ]
        : [
            [a.at + 40_000, "Mike, agent", `${looked} and opened a work order: ${midSentence(title)}. Trade: ${tradeWord}.`],
            [a.at + 2 * MIN, "Mike, agent", vendor ? `Sent it to ${vendor}, the ${tradeWord} vendor for ${city || "this area"}, by text.` : `Sent it to ${crew.tech}, the building's maintenance tech.`],
            [a.at + 2 * MIN, "Pesta World", `Waiting for ${doer} to book the visit.`],
          ];
      const shown = steps.filter(([t]) => t <= now);
      log.push([a.at, "Pesta World", "Waiting for Mike to open the work order."], ...shown);
      const opened = shown.length > 0;
      const toVendor = shown.some(([, who, what]) => who === "Mike, agent" && /^(Sent|Paged)/.test(what));
      add({
        at: a.at, channel: "portalChat", kind: ASK_KIND[a.about], status: opened ? "inProgress" : "open", title: sos ? `Emergency: ${title}` : title, from, home: u.label,
        log,
        ref: a.key,
        files: files.map((f) => ({ id: f.id, kind: f.kind, url: officeMediaPath(f.id) })),
      });
      wos.push({ key: a.key, home: u.label, problem: title, trade, status: opened ? (sos ? "In progress" : "Assigned") : "Assigned", opened: a.at, days: 0, assigned: toVendor ? doer : "Mike, agent", estimate: 0, calledFor: false, declined: [], quiet: null });
      // The landlord's portal and the office's Repairs read every job from here.
      jobs.push({ key: a.key, buildingId: p.building.id, address: p.building.address, home: p.units.length === 1 ? null : u.label, problem: title, status: opened ? (sos ? "In progress" : "Assigned") : "Assigned", opened: recent(a.at), days: Math.max(0, Math.floor((now - a.at) / DAY)), who: toVendor ? doer : "Mike, agent", log: requests[requests.length - 1].log });
      const onWay = shown.some(([, who]) => who === doer);
      if (sos) portalEms.push({ key: a.key, home: u.label, what: title, at: a.at, state: onWay ? `${doer} is on the way.` : toVendor ? `Mike paged ${doer}.` : "Mike is opening the work order." });
    }
  });

  requests.sort((a, b) => b.at - a.at);
  const lastWeek = requests.filter((q) => q.at > now - 7 * DAY && q.at <= now);
  const worked = (agent: string) => lastWeek.filter((q) => q.log.some((e) => e.who === agent)).length;
  const week: AgentWeek = { requests: lastWeek.length, joy: worked("Joy, agent"), sarah: worked("Sarah, agent"), mike: worked("Mike, agent") };
  const views: RequestView[] = requests.map(({ at, ...v }) => (void at, v));

  const unitsSection: DetailSection = {
    key: "units",
    title: "Homes and residents",
    columns: [{ label: "Home" }, { label: "Status" }, { label: "Resident" }, { label: "Beds", numeric: true }, { label: "Rent", numeric: true }],
    rows: units.map((u, i) => ({
      id: `u${i}`,
      cells: [u.label, STATE_WORD[u.state], u.resident ?? (u.state === "down" ? `Down for ${pick(r, DOWN_REASONS)}` : u.state === "unknown" ? null : "No resident"), String(u.beds), money(u.rent)],
    })),
    empty: "No homes in this building",
  };
  const leases: DetailSection = {
    key: "leases",
    title: "Leases",
    columns: [{ label: "Home" }, { label: "Resident" }, { label: "Starts", numeric: true }, { label: "Ends", numeric: true }, { label: "Rent", numeric: true }],
    rows: units.filter((u) => u.resident).map((u, i) => ({ id: `l${i}`, cells: [u.label, u.resident, day(u.start), day(u.end), money(u.rent)] })),
    empty: "No leases right now",
  };
  wos.sort((a, b) => b.days - a.days);
  const workOrders: DetailSection = {
    key: "workOrders",
    title: "Open Work Orders",
    columns: [{ label: "Home" }, { label: "Problem" }, { label: "Status" }, { label: "Opened", numeric: true }, { label: "Days open", numeric: true }, { label: "Assigned to" }],
    rows: wos.map((w, i) => ({ id: `w${i}`, cells: [w.home, w.problem, w.status, recent(w.opened), String(w.days), w.assigned] })),
    empty: "No open work orders",
  };
  const unpaid = bills.filter((b) => b.status !== "Paid").sort((a, b) => a.due - b.due);
  const paidBills = bills.filter((b) => b.status === "Paid").sort((a, b) => b.paid! - a.paid!);
  const sum = (l: Bill[]) => l.reduce((a, b) => a + b.amount, 0);
  const next = (b: Bill) =>
    b.status === "Paid" ? `Paid ${recent(b.paid!)}`
    : b.status === "Approved" ? `Pay by ${recent(b.due)}`
    : b.amount > limit && !b.landlordOk ? `${p.landlord} to OK`
    : "Needs your OK";
  const billsSection: DetailSection = {
    key: "bills",
    title: "Vendor Bills",
    summary: bills.length ? [`${billAmount(sum(unpaid))} to pay.`, paidBills.length ? `${billAmount(sum(paidBills))} paid.` : null, `Bills over ${money(limit)} need ${whose(p.landlord)} OK.`].filter(Boolean).join(" ") : undefined,
    columns: [{ label: "Vendor" }, { label: "Job" }, { label: "Amount", numeric: true }, { label: "Status" }, { label: "Received", numeric: true }, { label: "Next" }],
    rows: [...unpaid, ...paidBills].map((b, i) => ({ id: `b${i}`, cells: [b.vendor, `${b.problem}${b.home ? `, Unit ${b.home}` : ""}`, billAmount(b.amount), b.status, recent(b.received), next(b)] })),
    empty: "No vendor bills in the last two weeks",
  };
  const emergencies: DetailSection = {
    key: "emergencies",
    title: "Emergencies",
    columns: [{ label: "Home" }, { label: "What happened" }, { label: "Reported", numeric: true }, { label: "Answered in", numeric: true }, { label: "Handled by" }],
    rows: [
      ...portalEms.map((e, i) => ({ id: `ep${i}`, cells: [e.home, e.what, when(e.at), "Not yet", "Mike, agent"] })),
      ...ems.map((e, i) => ({ id: `e${i}`, cells: [e.home, e.what, when(e.at), `${e.ack} min`, "Mike, agent"] })),
    ],
    empty: "No open emergencies",
  };
  const rent: DetailSection = {
    key: "rent",
    title: `Rent Ledger, ${month}`,
    columns: [{ label: "Home" }, { label: "Resident" }, { label: "Due", numeric: true }, { label: "Paid", numeric: true }, { label: "Balance", numeric: true }, { label: "Last payment", numeric: true }],
    rows: ledger.map((l, i) => ({ id: `r${i}`, cells: [l.u.label, l.u.resident, money(l.u.rent), money(l.paid), money(l.balance), l.on ? recent(l.on) : "None this month"] })),
    empty: "No rent due this month",
  };
  // Recent activity: the newest step of each request, plus rent received.
  const events: { at: number; text: string }[] = requests.map((q) => {
    const last = q.log[q.log.length - 1];
    return { at: q.at, text: `${q.title}: ${last.who}. ${last.what}` };
  });
  for (const l of ledger.filter((x) => x.paid > 0).slice(-4)) events.push({ at: l.on! + 10 * HOUR, text: `Rent received from ${homeName(l.u.label)}: ${money(l.paid)}.` });
  events.sort((a, b) => b.at - a.at);
  const activity: DetailSection = {
    key: "activity",
    title: "Recent activity",
    columns: [{ label: "When", numeric: true }, { label: "What happened" }],
    rows: events.filter((e) => e.at <= now).slice(0, 10).map((e, i) => ({ id: `a${i}`, cells: [when(e.at), e.text] })),
    empty: "Nothing new in the last two weeks",
  };

  const SHOW_WORD: Record<ShowingState, string> = { booked: "Booked", came: "Came", noShow: "Did not come", cancelled: "Cancelled", needsAgent: "Nobody can show it yet" };
  const shown = [...showings].sort((a, b) => a.at - b.at);
  const showingsSection: DetailSection = {
    key: "showings",
    title: "Showings",
    summary: shown.length ? `Sarah books them in the calendar of whoever shows the home.` : undefined,
    columns: [{ label: "When", numeric: true }, { label: "Home" }, { label: "Visitor" }, { label: "Shown by" }, { label: "Status" }],
    rows: shown.map((v, i) => ({ id: `s${i}`, cells: [slotAt(v.at), v.home ? `Unit ${v.home}` : "The home", v.prospect, v.agent ?? "Nobody yet", v.state === "booked" && v.at + HOUR < now ? "Did they come?" : SHOW_WORD[v.state]] })),
    empty: "No showings booked",
  };

  const id = p.building.id;
  const waiting = (days: number) => (days === 0 ? "New today" : `Waiting ${days} ${days === 1 ? "day" : "days"}`);
  const where = (home: string) => (p.units.length === 1 ? "" : ` in Unit ${home}`);
  const needs: NeedItem[] = [
    ...portalEms.map((e): NeedItem => ({ id: e.key, kind: "emergency", buildingId: id, address: p.building.address, what: `${e.what}${where(e.home)}. Sent from the resident portal. ${e.state}`, since: when(e.at), weight: now - e.at })),
    ...ems.map((e, i): NeedItem => ({ id: `${id}-e${i}`, kind: "emergency", buildingId: id, address: p.building.address, what: `${e.what}${where(e.home)}. Mike is on it and help is on the way.`, since: when(e.at), weight: now - e.at })),
    ...wos.filter((w) => w.status === "New").map((w): NeedItem => ({ id: w.key, kind: "nobodyOnIt", buildingId: id, address: p.building.address, what: `${w.problem}${where(w.home)}.${w.declined.length ? ` ${w.declined.join(" and ")} can't do it.` : ""}`, since: waiting(w.days), weight: w.days, choices: jobChoices(p, w.trade, now, w.declined), job: { problem: w.problem, home: p.units.length === 1 ? null : w.home, trade: w.trade } })),
    ...wos.filter((w) => w.quiet && (w.quiet.asked === null || now - w.quiet.asked >= DAY)).map((w): NeedItem => ({ id: w.key, kind: "noNews", buildingId: id, address: p.building.address, what: `${w.problem}${where(w.home)}. No news from ${w.quiet!.vendor} in ${w.quiet!.days} ${w.quiet!.days === 1 ? "day" : "days"}.${w.quiet!.asked !== null ? " Asked once already." : ""}`, since: `Last news ${recent(w.quiet!.since)}`, weight: w.quiet!.days, act: { action: "nudge", label: `Ask ${w.quiet!.vendor} for an update`, note: "The agents send it by text and email" }, job: { problem: w.problem, home: p.units.length === 1 ? null : w.home, trade: w.trade } })),
    ...wos.filter((w) => w.status === "Waiting on owner approval").map((w): NeedItem => ({ id: `${w.key}-o`, kind: "landlordOk", buildingId: id, address: p.building.address, what: `${w.problem}${where(w.home)}. ${p.landlord} has to say yes to ${money(w.estimate)}.${w.calledFor ? ` ${p.landlord} asked for a call first.` : ""}`, since: waiting(w.days), weight: w.days, amount: w.estimate })),
  ];
  // A showing Sarah could not book, still ahead: someone has to pick who shows the home.
  for (const v of shown) {
    if (v.state !== "needsAgent" || v.at < now) continue;
    needs.push({ id: v.key, kind: "showing", buildingId: id, address: p.building.address, what: `Showing of ${v.home ? `Unit ${v.home}` : "the home"} for ${v.prospect}, ${slotAt(v.at)}. ${v.why}`, since: when(v.asked), weight: 1e13 - v.at, choices: showingChoices(managerId, city, crew.leasing) });
  }
  const place = { buildingId: id, address: p.building.address, landlord: p.landlord, limit, where: (h: string | null) => (h ? ` in Unit ${h}` : ""), day: recent };
  for (const b of bills) {
    const n = billNeed(b, place, now);
    if (n) needs.push(n);
  }
  const owing = ledger.filter((l) => l.balance > 0);
  if (owing.length > 0) {
    const total = owing.reduce((a, l) => a + l.balance, 0);
    const n = owing.length;
    // Who owes, by name, the biggest first: the office knows at once who to remind.
    const named = owing.slice(0, 3).map((l) => `${l.u.resident ?? "No resident"}${p.units.length === 1 ? "" : ` (Unit ${l.u.label})`} owes ${money(l.balance)}`);
    const more = n - named.length;
    needs.push({ id: `${id}-r`, kind: "rentOwed", buildingId: id, address: p.building.address, what: `${named.join(", ")}${more > 0 ? `, and ${more} more ${more === 1 ? "home" : "homes"}` : ""}. ${month} rent, ${money(total)} in all.`, since: recent(today), weight: total });
  }
  const homes: DemoHome[] = units.map((u, i) => {
    const l = ledger.find((x) => x.u === u);
    const mine = (q: RequestView & { at: number }) => q.home === u.label && (q.from === `${u.resident}, resident` || q.from === `${u.resident}, new resident`);
    return {
      id: `${id}-h${i}`, label: u.label, state: u.state, beds: u.beds, resident: u.resident, start: u.start, end: u.end, rent: u.rent, month,
      paid: l ? l.paid : null, balance: l ? l.balance : null, lastPaid: l?.on ?? null,
      requests: u.resident ? requests.filter(mine).map(({ at, ...v }) => (void at, v)) : [],
    };
  });
  const summary: DemoSummary = { month, rentDue: ledger.reduce((a, l) => a + l.u.rent, 0), rentPaid: ledger.reduce((a, l) => a + l.paid, 0), homesOwing: owing.length, jobs };
  return { detail: { requests: views, team: demoTeam(p, managerId, manager), sections: [emergencies, workOrders, billsSection, showingsSection, rent, unitsSection, leases, activity] }, needs, bills, summary, vendorJobs, homes, week, leasing: { showings, leads }, facts, ems: ems.map((e) => ({ at: e.at, ack: e.ack })) };
}

/**
 * The vendor's bill for a finished job, with its steps added to the job's log: sent, matched, the landlord asked when it
 * is over their limit, approved, paid. Then whatever the office did in the app (demoShared.billMarks).
 */
function demoBill(key: string, vendor: string, trade: string, problem: string, home: string | null, finished: number, now: number, landlord: string, limit: number, manager: string, log: [number, string, string][], sent?: { amount: number; number: string | null; at: number; photo: string | null }): Bill {
  const r = seeded(`bill:${key}`);
  const [lo, hi] = PRICE[trade] ?? [120, 500];
  // A bill the vendor sent in their portal is what they typed, and starts at Received.
  const amount = sent ? sent.amount : Math.round((lo + r() * (hi - lo)) / 5) * 5;
  const number = sent ? sent.number : String(1000 + Math.floor(r() * 9000));
  const received = sent ? sent.at : Math.min(now - 30 * MIN, finished + Math.floor(2 + r() * 30) * HOUR);
  const age = now - received;
  // Newer bills are still waiting; older ones are mostly approved or paid.
  const x = r();
  let status: Bill["status"] = sent || age < DAY || x < 0.35 ? "Received" : age < 3 * DAY || x < 0.6 ? "Approved" : "Paid";
  const over = amount > limit;
  let landlordOk = false;
  let paid: number | undefined;
  if (sent) {
    log.push([received, vendor, `Sent the bill in the vendor portal: ${billAmount(amount)}${number ? `, invoice ${number}` : ""}${sent.photo ? ", with a photo of it" : ""}.`]);
    log.push([received + 1000, "Pesta World", over ? `Added it to Vendor Bills. It is over ${whose(landlord)} ${money(limit)} limit, so it waits for their OK.` : "Added it to Vendor Bills."]);
  } else {
    log.push([received, vendor, `Sent the bill: ${money(amount)}, invoice ${number}.`]);
    log.push([received + 3 * MIN, "Mike, agent", "Matched the bill to the work order and added it to Vendor Bills."]);
    if (over) log.push([received + 4 * MIN, "Mike, agent", `Asked ${landlord} to OK the bill: it is over their ${money(limit)} limit.`]);
  }
  const okAt = Math.min(now - 20 * MIN, received + Math.floor(3 + r() * 40) * HOUR);
  if (status !== "Received") {
    if (over) {
      landlordOk = true;
      log.push([Math.max(received + 10 * MIN, okAt - HOUR), landlord, "Said yes to the bill."]);
    }
    log.push([okAt, manager, "Approved the bill."]);
  }
  if (status === "Paid") {
    paid = Math.min(now - 10 * MIN, okAt + Math.floor(1 + r() * 6) * DAY);
    log.push([paid, manager, "Marked the bill paid."]);
    log.push([Math.min(now - 5 * MIN, paid + 20 * MIN), "Mike, agent", `Told ${vendor} by email: the bill is paid.`]);
  }
  for (const m of demoShared.billMarks.get(key) ?? []) {
    if (m.action === "landlordApproved") {
      landlordOk = true;
      log.push(m.role === "landlord" ? [m.at, `${m.by}, landlord`, "Said yes to the bill."] : [m.at, `${m.by}, office`, `Wrote down that ${landlord} said yes to the bill.`]);
    } else if (m.action === "approve") {
      status = "Approved";
      log.push([m.at, `${m.by}, office`, "Approved the bill."]);
    } else {
      status = "Paid";
      paid = m.at;
      log.push([m.at, `${m.by}, office`, "Marked the bill paid."]);
      log.push([m.at + 1000, "Pesta World", `Waiting for the agents to tell ${vendor} it is paid.`]);
    }
  }
  // The landlord asked for a call before saying yes, in their portal.
  for (const a of demoShared.ownerAnswers.get(key) ?? []) if (a.answer === "callMe") log.push([a.at, `${a.by}, landlord`, "Asked for a call before saying yes."]);
  return { key, vendor, amount, number, problem, home, status, landlordOk, received, due: received + NET_DAYS * DAY, paid };
}

/**
 * Who can take a job at this building: the area vendor for its trade first, then the building's own tech. Never a
 * vendor whose insurance has run out, nor one who said they can't do this job.
 */
export function jobChoices(p: DemoProperty, trade: string | null, now = Date.now(), skip: string[] = []): Assignee[] {
  const city = p.building.place.city ?? "";
  const tech = buildingStaff(p).tech;
  const inHouse: Assignee = { name: tech, role: "inHouse", note: "This building's maintenance tech" };
  const area = trade && canTakeNewJobs(city, trade, now) ? areaVendor(city, trade) : null;
  const vendor = area && !skip.includes(area) ? area : null;
  return vendor ? [{ name: vendor, role: "vendor", note: `${TRADE_WORD[trade!]} vendor for ${city || "this area"}` }, inHouse] : [inHouse];
}

/** A building someone added in the app: only what they entered. Residents, leases and rent come in later. */
function addedDetail(p: DemoProperty, at: string, by: string): BuildingDetail {
  const none = (key: DetailSection["key"], title: string, empty: string): DetailSection => ({ key, title, columns: [], rows: [], empty });
  return {
    requests: [],
    sections: [
      none("emergencies", "Emergencies", "No open emergencies"),
      none("workOrders", "Open Work Orders", "No open work orders"),
      none("bills", "Vendor Bills", "No vendor bills yet"),
      none("rent", "Rent Ledger", "No rent entered yet"),
      {
        key: "units",
        title: "Homes and residents",
        columns: [{ label: "Home" }, { label: "Status" }, { label: "Resident" }],
        rows: p.units.map((u, i) => ({ id: `u${i}`, cells: [u.label, STATE_WORD[u.state], u.state === "occupied" ? "Not entered yet" : "No resident"] })),
        empty: "No homes in this building",
      },
      none("leases", "Leases", "No leases entered yet"),
      { key: "activity", title: "Recent activity", columns: [{ label: "When", numeric: true }, { label: "What happened" }], rows: [{ id: "a0", cells: [at, `Added to the town by ${by}.`] }], empty: "" },
    ],
  };
}

/** What the office lists need from one building, read once: every home, every repair, its needs, bills and vendor jobs. */
export function demoOfficeSide(p: DemoProperty, zone: string | null, now = Date.now()): { homes: DemoHome[]; summary: DemoSummary; needs: NeedItem[]; bills: Bill[]; vendorJobs: DemoVendorJob[] } {
  const b = build(p, zone, now);
  return { homes: b.homes, summary: b.summary, needs: b.needs, bills: b.bills, vendorJobs: b.vendorJobs };
}

/** One request as the agents met it, with raw times, so their results can be measured instead of described. */
export interface DemoFact {
  at: number;
  kind: RequestKind;
  channel: RequestChannel | null;
  /** When an agent first answered. null: no agent has answered yet. */
  replyAt: number | null;
  /** "Joy", "Sarah", "Mike": every agent who worked on it. */
  agents: string[];
  /** An agent opened a work order for it. */
  workOrder: boolean;
  status: RequestStatus;
  /** Every step after it came in: an agent's ("Mike"), a vendor's, the office's. */
  steps: { at: number; who: string; agent: boolean; what: string }[];
  /** When the job was finished or the request closed. null while open. */
  doneAt: number | null;
}

/** What the agents' results need from one building, read once: every request, emergency and showing with raw times. */
export function demoResultsSide(p: DemoProperty, zone: string | null, now = Date.now()): { facts: DemoFact[]; ems: { at: number; ack: number }[]; showings: DemoShowing[] } {
  const b = build(p, zone, now);
  return { facts: b.facts, ems: b.ems, showings: b.leasing.showings };
}
