import "server-only";
import { CLIENT_PORTALS, consoleAccessOf, consolePeople, consoleSetAccess, consoleVendorPortal } from "./console/vendor-access";
import { factsInWords, missingFacts } from "./tour-facts";
import { consoleLeasing } from "./console/leasing";
import type { IdTab, Loaded, NewOwner, NewProperty, OpsSource, Saved } from "./source";
import { NEED_ORDER, type BuildingDetail, type NeedItem, type WorldManager, type WorldTown } from "./model";
import { approvalLimit, demoBills, demoDetail, demoHqSide, demoNeeds, demoOfficeSide, demoSummary, jobChoices } from "./demo/detail";
import { ownerPortal, type OwnerHere } from "./demo/owner";
import { billSentWords, vendorJobsAt, vendorJobView, vendorPortal, visitWords, type VendorHere } from "./demo/vendor";
import { actDone, billNeed, canAct, type BillPlace } from "./bills";
import { ago, dateFormat } from "./dates";
import { areaVendor, citySlug, TRADE_WORD, VENDOR_TRADES, vendorId, vendorIdParts } from "./demo/team";
import { DEMO_COMPANY, DEMO_MANAGERS, DEMO_ORG, demoProperty, demoShared, demoTown, findDemoProperty, managerOf, type DemoProperty } from "./demo/portfolio";
import { billOf, Journal, needOf, showingOf, toRequestView, tradeOf, type ConsoleEvent, type LiveShowing, type RequestRecord } from "./requests/intake";
import { demoLeasing } from "./demo/leasing";
import { demoLeasingSide, showingChoices } from "./demo/detail";
import { buildingStaff, demoCalendar, townShowingAgents } from "./demo/team";
import { startOfDayIn } from "./dates";
import type { LeasingRules, LeasingView, RequestView, ShowingAction, ShowingView, WorldBuilding } from "./model";
import type { OutboxItem } from "./requests/outbox";
import { NEED_ORDER as KINDS, PORTAL_KINDS, addCounts, countWindows, EMPTY_COUNTS, whose, type AccessChange, type AccessState, type PeopleAccess, type Assignee, type BillAction, type HqCompany, type HqTown, type NeedKind, type OwnerPortal, type PortalKind, type ResidentAskKind, type FixProblem, type RemindStage, type RentReminded, REMIND_STAGES, fixProblem, type ResidentPortal, type VendorAlerts, type VendorPortal, type VendorStep } from "./model";
import { demoResidents, residentHere, residentHome, residentPortal } from "./demo/resident";
import { checkAskText } from "./validate";
import { MEDIA_ID, MEDIA_LIMITS, mediaWords, sniffMedia, type MediaKind, type MediaOwner } from "./media";
import { demoAccess, demoAccessPerson, demoPeople, type StoredAccess } from "./demo/access";
import { linkState, linkStore } from "./portal-access";
import { addOwner, addProperty, nextId } from "./demo/store";
import { demoOwing, demoRent, demoRepairList, demoReportData, demoResidentList, demoVendorList } from "./demo/office";
import { PERIOD_DAYS, type ReportData, type ReportPeriod } from "./reports";
import { callerOk, heldNow, withHolders, type ConversationsView, type HandoffMove } from "./handoff";
import { demoHandoffStore, handoffStore, type HandoffStore } from "./handoff-store";
import { demoFixStore, fixStore, type FixStore } from "./fix-store";
import { fixProblem as factFixProblem, type FactFix } from "./fact-fix";
import { consoleConversations, consolePeriodConversations } from "./console/conversations";
import { demoConversations } from "./demo/conversations";
import { checkOnCall, type OnCallList, type OnCallView } from "./on-call";
import { demoOnCallStore, onCallStore, type OnCallStore, type SavedOnCall } from "./on-call-store";
import { demoAgentResults } from "./demo/results";
import type { AgentResults, CallWords, ClientLeasingView, ConsolePull, ConsoleStatus, ListQuery, RemindWho, RentRoll, RentView, RepairList, ResidentList, VendorList } from "./model";
import { consoleStatus, pullConsoleCalls } from "./console/bridge";
import { rentAgentOf } from "./console/agents";
import { consoleClientPage, consoleClientProfile } from "./console/clients";
import { consolePeriodResults, consoleResults } from "./console/results";
import { consoleCallWords } from "./console/call";
import { consoleRepairList, consoleVendorList } from "./console/repairs";
import { consoleTickets } from "./console/tickets";
import { consoleBuilding, consoleRentRoll, consoleResidentList } from "./console/residents";
import { consoleManagers, consoleNeeds, consoleTown, consoleWorld, consoleWorldStatus, isConsoleOrg } from "./console/world";
import type { ConsoleClientPage, ConsoleClientProfile, HqClientCompany, HqHub, HqHubFilter, HqHubSort, HqReason, ConsoleClientCard } from "./model";
import { consoleCompany } from "./console/company";
import { consoleCard, consoleHub } from "./console/hub";
import { readSheetLink, type SheetFile } from "./import/sheet-link";

// Made-up data for the made-up company Pesta Property Management, until the Operations contract and the 25K demo
// workbook arrive. Same shapes as the real sources, so every screen works now and nothing changes when the data does.
const WRONG_ORG = "This company has no demo data.";
const NO_MANAGER = "This property manager is not in the demo data.";
/** A client's World has its buildings, but not yet its residents, leases, rent or repairs (docs/console-asks.md, items 16 and 31). */
const NO_MANAGER_HERE = "This property manager is not in this company.";
const CLIENT_REPORTS = "They fill in once your residents, leases, rent and repairs come over from your voice console.";

/**
 * What the voice console sent while the app runs. Kept in memory, like everything added on demo data.
 * One per server process: Next bundles the intake route and the card's server function apart, so it lives on globalThis.
 */
const shared = globalThis as typeof globalThis & { __pestaWorldJournal?: Journal; __pestaWorldOutbox?: OutboxItem[] };
const journal = (shared.__pestaWorldJournal ??= new Journal());
/** Picks and paid bills waiting for the console. */
const outbox = (shared.__pestaWorldOutbox ??= []);

/** A photo or video a resident sent Mike, or a photo of a vendor's bill. Kept in memory with the rest of the demo, until the app restarts. */
interface DemoMedia {
  owner: MediaOwner;
  kind: MediaKind;
  type: string;
  bytes: Uint8Array;
  at: number;
  /** On a sent message. One not sent within a day is dropped. */
  sent: boolean;
}
const mediaShared = globalThis as typeof globalThis & { __pestaWorldMedia?: Map<string, DemoMedia> };
const mediaStore: Map<string, DemoMedia> = (mediaShared.__pestaWorldMedia ??= new Map());
/** All files together, so a small server keeps room: the oldest go first. */
const MEDIA_TOTAL = 160_000_000;

function keepMedia(id: string, m: DemoMedia, now: number) {
  for (const [k, x] of mediaStore) if (!x.sent && now - x.at > 86_400_000) mediaStore.delete(k);
  mediaStore.set(id, m);
  let total = 0;
  for (const x of mediaStore.values()) total += x.bytes.length;
  for (const [k, x] of mediaStore) {
    if (total <= MEDIA_TOTAL || k === id) break;
    total -= x.bytes.length;
    mediaStore.delete(k);
  }
}

/** A console request's need, with who can take it when it is a job nobody has. */
function liveNeed(r: RequestRecord, p: DemoProperty | null, zone: string | null, now: number) {
  const n = needOf(r, p ? { id: p.building.id, address: p.building.address } : null, zone, now);
  if (n && p && n.kind === "showing") return { ...n, choices: showingChoices(managerOf(p.building.id), p.building.place.city ?? "", "") };
  if (n && p && n.kind === "nobodyOnIt") {
    const trade = tradeOf(r, TRADE_WORD);
    const problem = [...r.events].reverse().find((e) => e.step === "work_order")?.problem ?? r.events.find((e) => e.step === "received")?.about ?? "Repair";
    return { ...n, choices: jobChoices(p, trade), job: { problem, home: r.unit, trade } };
  }
  return n;
}

/** Where a bill's building is, for its Needs you now sentence. */
function billPlace(p: DemoProperty, zone: string | null): BillPlace {
  return {
    buildingId: p.building.id,
    address: p.building.address,
    landlord: p.landlord,
    limit: approvalLimit(p.landlord),
    where: (h) => (h && p.units.length > 1 ? ` in Unit ${h}` : ""),
    day: dateFormat({ month: "short", day: "numeric", timeZone: zone ?? "UTC" }),
  };
}

/** The bill on a console request, when it needs someone. */
function liveBillNeed(r: RequestRecord, p: DemoProperty, zone: string | null, now: number) {
  const b = billOf(r);
  return b ? billNeed(b, billPlace(p, zone), now) : null;
}

/** The demo portfolio's own numbers for Pesta HQ, worked out again after a minute or as soon as anything is saved:
 *  they come from every demo building, which is slow on a small server. */
const HQ_TOWNS_MS = 60_000;
/** Someone reminded about rent is not reminded again for 3 days; the list shows the reminder for 2 weeks. */
const REMIND_AGAIN = 3 * 86_400_000;
const REMIND_SHOWN = 14 * 86_400_000;
/** On demo data, the rent collection agent sends a reminder this long after the office taps Remind. */
const REMIND_SENDS = 2 * 60_000;

const hqKept = globalThis as unknown as { __pestaWorldDemoHqTowns?: { at: number; changes: string; towns: HqTown[] } };

/** A short fingerprint of everything saved in the demo (a resident's request, a bill, a pick, a new building): when
 *  anything is saved it changes, so HQ counts it at once. */
function demoChanges(): string {
  const parts: number[] = [];
  for (const [key, v] of Object.entries(demoShared)) {
    if (key === "towns") continue;
    if (v instanceof Map) {
      let n = v.size;
      for (const x of v.values()) if (Array.isArray(x)) n += x.length;
      parts.push(n);
    } else if (v && typeof v === "object") parts.push(...Object.values(v as Record<string, unknown>).map((x) => (typeof x === "number" ? x : 0)));
  }
  return parts.join(".");
}

function demoHqTowns(now: number): HqTown[] {
  const hit = hqKept.__pestaWorldDemoHqTowns;
  const changes = demoChanges();
  if (hit && hit.changes === changes && now - hit.at < HQ_TOWNS_MS && now >= hit.at) return hit.towns;
  const towns: HqTown[] = [];
  for (const m of DEMO_MANAGERS) {
    const t = demoTown(m.id);
    if (!t) continue;
    const zone = t.town.timeZone ?? null;
    const needs = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<NeedKind, number>;
    const town: HqTown = {
      managerId: m.id,
      manager: m.name,
      landlords: t.town.districts.length,
      buildings: t.town.buildings.length,
      homes: t.town.buildings.reduce((a, b) => addCounts(a, countWindows(b.windows)), EMPTY_COUNTS),
      needs,
      billsLate: 0,
      rent: { due: 0, paid: 0, homesOwing: 0 },
      week: { requests: 0, joy: 0, sarah: 0, mike: 0 },
    };
    for (const b of t.town.buildings) {
      const p = demoProperty(b.id);
      if (!p) continue;
      const side = demoHqSide(p, zone, now);
      for (const n of side.needs) needs[n.kind] += 1;
      town.billsLate += side.billsLate;
      town.rent.due += side.rent.due;
      town.rent.paid += side.rent.paid;
      town.rent.homesOwing += side.rent.homesOwing;
      for (const k of ["requests", "joy", "sarah", "mike"] as const) town.week[k] += side.week[k];
    }
    towns.push(town);
  }
  hqKept.__pestaWorldDemoHqTowns = { at: now, changes, towns };
  return towns;
}

export class DemoSource implements OpsSource {
  readonly name = "demo" as const;
  readonly notice = "Demo data. Everything here is made up to show how Pesta World works. What you add is kept until the app restarts.";
  readonly canWrite = true;

  async managers(orgId: string): Promise<Loaded<WorldManager[]>> {
    if (isConsoleOrg(orgId)) return consoleManagers(orgId);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    return { ok: true, value: DEMO_MANAGERS };
  }

  async town(orgId: string, managerId: string): Promise<Loaded<WorldTown>> {
    if (isConsoleOrg(orgId)) return consoleTown(orgId, managerId);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const t = demoTown(managerId);
    if (!t) return { ok: false, missing: "This property manager is not in the demo data." };
    // A fresh copy, so screens see what was added since the last read.
    const town = t.town;
    return { ok: true, value: { ...town, districts: town.districts.map((d) => ({ ...d, buildingIds: [...d.buildingIds] })), buildings: [...town.buildings] } };
  }

  async property(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>> {
    if (isConsoleOrg(orgId)) return consoleBuilding(orgId, propertyId);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const p = demoProperty(propertyId);
    if (!p) return { ok: false, missing: "This building is not in the demo data." };
    const zone = demoTown(managerOf(propertyId))?.town.timeZone ?? null;
    const d = demoDetail(p, zone);
    // What the console sent comes first: it is the newest.
    const live = journal.forProperty(propertyId).map((r) => toRequestView(r, zone)).reverse();
    return { ok: true, value: { ...d, requests: [...live, ...(d.requests ?? [])] } };
  }

  async needs(orgId: string, managerId: string): Promise<Loaded<NeedItem[]>> {
    if (isConsoleOrg(orgId)) return consoleNeeds(orgId, managerId);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const t = demoTown(managerId);
    if (!t) return { ok: false, missing: "This property manager is not in the demo data." };
    const zone = t.town.timeZone ?? null;
    const now = Date.now();
    const items: NeedItem[] = [];
    for (const b of t.town.buildings) {
      const p = demoProperty(b.id);
      if (p) items.push(...demoNeeds(p, zone, now));
      for (const r of journal.forProperty(b.id)) {
        const n = liveNeed(r, p, zone, now);
        if (n) items.push(n);
        const bill = p && liveBillNeed(r, p, zone, now);
        if (bill) items.push(bill);
      }
    }
    // Requests the console sent that match no building: every town shows them, so nobody misses one.
    for (const r of journal.unmatched()) {
      const n = liveNeed(r, null, zone, now);
      if (n) items.push(n);
    }
    items.sort((a, b) => NEED_ORDER.indexOf(a.kind) - NEED_ORDER.indexOf(b.kind) || b.weight - a.weight);
    return { ok: true, value: items };
  }

  async nextId(orgId: string, tab: IdTab): Promise<string> {
    if (orgId !== DEMO_ORG) throw new Error(WRONG_ORG);
    return nextId(tab);
  }

  async addOwner(orgId: string, input: NewOwner): Promise<Saved<{ id: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    return addOwner(input);
  }

  async addProperty(orgId: string, input: NewProperty): Promise<Saved<{ id: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    return addProperty(input, "Demo user");
  }

  async recordConsoleEvent(orgId: string, event: ConsoleEvent): Promise<Saved<{ matched: boolean; duplicate: boolean }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const p = event.property ? findDemoProperty(event.property.address, event.property.zip) : null;
    const { duplicate, record } = journal.add(event, p?.building.id ?? null);
    return { ok: true, value: { matched: record.propertyId !== null, duplicate } };
  }

  async assignJob(orgId: string, input: { managerId: string; jobKey: string; to: Pick<Assignee, "name" | "role">; by: string }): Promise<Saved<{ name: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const gone = { ok: false as const, problem: "Someone already took care of this job." };
    const now = Date.now();
    const live = input.jobKey.startsWith("live-") ? journal.get(input.jobKey.slice(5)) : null;
    const buildingId = live ? live.propertyId : input.jobKey.slice(0, input.jobKey.lastIndexOf("-w"));
    if (!buildingId || managerOf(buildingId) !== input.managerId) return { ok: false, problem: "This job is not in this town." };
    const p = demoProperty(buildingId);
    const t = demoTown(input.managerId);
    if (!p || !t) return { ok: false, problem: "This job is not in this town." };
    const zone = t.town.timeZone ?? null;

    // Only a job that still has nobody, and only one of its own choices.
    const need = live ? liveNeed(live, p, zone, now) : demoNeeds(p, zone, now).find((n) => n.id === input.jobKey);
    if (!need || need.kind !== "nobodyOnIt" || !need.job) return gone;
    const to = need.choices?.find((c) => c.name === input.to.name && c.role === input.to.role);
    if (!to) return { ok: false, problem: "Pick one of the choices shown." };

    if (live) journal.add({ eventId: `picked-${now}`, requestId: live.id, at: now, step: "picked", by: input.by, vendor: to.name, pickedRole: to.role }, buildingId);
    // A job picked before, or one that has moved on in a portal since (a vendor said they can't do it): the new pick is
    // the next step on the job, after what happened, so its log stays in order.
    else if (demoShared.picks.has(input.jobKey) || demoShared.jobSteps.has(input.jobKey)) demoShared.jobSteps.set(input.jobKey, [...(demoShared.jobSteps.get(input.jobKey) ?? []), { step: "picked", by: input.by, at: now, name: to.name, role: to.role }]);
    else demoShared.picks.set(input.jobKey, { name: to.name, role: to.role, by: input.by, at: now });
    const pl = p.building.place;
    outbox.push({
      kind: "assign",
      id: crypto.randomUUID(),
      requestId: live?.id ?? null,
      jobKey: input.jobKey,
      property: { address: p.building.address, city: pl.city, state: pl.state, zip: pl.zip, unit: need.job.home },
      problem: need.job.problem,
      trade: need.job.trade,
      to: { name: to.name, role: to.role },
      by: input.by,
      at: now,
    });
    return { ok: true, value: { name: to.name } };
  }

  async billAction(orgId: string, input: { managerId: string; billKey: string; action: BillAction; by: string; role?: "office" | "landlord" }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const gone = { ok: false as const, problem: "Someone already took care of this bill." };
    const now = Date.now();
    const key = input.billKey;
    const live = key.startsWith("live-") && key.endsWith("-bill") ? journal.get(key.slice(5, -5)) : null;
    const buildingId = live ? live.propertyId : key.slice(0, key.lastIndexOf("-w"));
    if (!buildingId || managerOf(buildingId) !== input.managerId) return { ok: false, problem: "This bill is not in this town." };
    const p = demoProperty(buildingId);
    const t = demoTown(input.managerId);
    if (!p || !t) return { ok: false, problem: "This bill is not in this town." };
    const zone = t.town.timeZone ?? null;

    // Only a tap that fits the bill as it stands now, so two people tapping at once cannot pay it twice.
    const need = live ? liveBillNeed(live, p, zone, now) : demoNeeds(p, zone, now).find((n) => n.id === key);
    if (!need || need.act?.action !== input.action) return gone;
    const bill = live ? billOf(live) : null;
    const limit = approvalLimit(p.landlord);
    if (bill && !canAct(bill, input.action, limit)) return gone;

    const step = input.action === "approve" ? "billApproved" : input.action === "landlordApproved" ? "billLandlordYes" : "billPaid";
    if (live) journal.add({ eventId: `${step}-${now}`, requestId: live.id, at: now, step, by: input.by, byRole: input.role ?? "office" }, buildingId);
    else demoShared.billMarks.set(key, [...(demoShared.billMarks.get(key) ?? []), { action: input.action, by: input.by, at: now, role: input.role ?? "office" }]);

    // Read it back as it stands now, for the outbox and the words.
    const after = live ? billOf(live) : demoBillNow(p, zone, key);
    if (!after) return gone;
    if (input.action === "paid") {
      const pl = p.building.place;
      outbox.push({
        kind: "billPaid",
        id: crypto.randomUUID(),
        requestId: live?.id ?? null,
        billKey: key,
        property: { address: p.building.address, city: pl.city, state: pl.state, zip: pl.zip, unit: after.home },
        problem: after.problem,
        vendor: after.vendor,
        amount: after.amount,
        invoice: after.number,
        by: input.by,
        at: now,
      });
    }
    return { ok: true, value: { done: actDone(after, input.action, p.landlord) } };
  }

  async approveBills(orgId: string, input: { managerId: string; billKeys: string[]; by: string }): Promise<Saved<{ approved: number; amount: number; skipped: number }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const t = demoTown(input.managerId);
    if (!t) return { ok: false, problem: "This property manager is not in the demo data." };
    const zone = t.town.timeZone ?? null;
    let approved = 0;
    let amount = 0;
    let skipped = 0;
    for (const key of new Set(input.billKeys)) {
      const r = await this.billAction(orgId, { managerId: input.managerId, billKey: key, action: "approve", by: input.by });
      if (!r.ok) {
        skipped++;
        continue;
      }
      approved++;
      const live = key.startsWith("live-") ? journal.get(key.slice(5, -5)) : null;
      const p = demoProperty(live ? live.propertyId! : key.slice(0, key.lastIndexOf("-w")));
      const bill = live ? billOf(live) : p ? demoBillNow(p, zone, key) : null;
      amount += bill?.amount ?? 0;
    }
    return { ok: true, value: { approved, amount, skipped } };
  }

  async ownerPortal(orgId: string, ownerId: string): Promise<Loaded<OwnerPortal>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const here = ownerHere(ownerId);
    if (!here) return { ok: false, missing: "This landlord is not in the demo data." };
    return { ok: true, value: ownerPortal(here, Date.now()) };
  }

  async ownerAnswer(orgId: string, input: { ownerId: string; askId: string; answer: "yes" | "callMe" }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const here = ownerHere(input.ownerId);
    if (!here) return { ok: false, problem: "This landlord is not in the demo data." };
    const now = Date.now();
    // Only an ask that is this landlord's, and still waiting for them.
    const ask = ownerPortal(here, now).asks.find((a) => a.id === input.askId);
    if (!ask) return { ok: false, problem: "This was already taken care of." };
    if (input.answer === "callMe" && ask.calledFor) return { ok: false, problem: "You already asked for a call. Your property manager will call you." };
    const name = here.district.name;
    const p = demoProperty(ask.buildingId)!;
    const live = ask.id.startsWith("live-") ? journal.get(ask.id.slice(5, -5)) : null;
    let vendor: string | null = null;
    let problem = ask.what;

    if (ask.kind === "bill") {
      const bill = live ? billOf(live) : demoBillNow(p, here.zone, ask.id);
      vendor = bill?.vendor ?? null;
      problem = bill?.problem ?? problem;
      if (input.answer === "yes") {
        const r = await this.billAction(orgId, { managerId: here.managerId, billKey: ask.id, action: "landlordApproved", by: name, role: "landlord" });
        if (!r.ok) return r;
      } else if (live) journal.add({ eventId: `callme-${now}`, requestId: live.id, at: now, step: "note", by: `${name}, landlord`, text: "Asked for a call before saying yes." }, ask.buildingId);
      else demoShared.ownerAnswers.set(ask.id, [...(demoShared.ownerAnswers.get(ask.id) ?? []), { answer: "callMe", by: name, at: now }]);
    } else {
      const job = demoSummary(p, here.zone, now).jobs.find((j) => `${j.key}-o` === ask.id);
      vendor = job?.who ?? null;
      problem = job?.problem ?? problem;
      demoShared.ownerAnswers.set(ask.id, [...(demoShared.ownerAnswers.get(ask.id) ?? []), { answer: input.answer, by: name, at: now }]);
    }

    const pl = p.building.place;
    outbox.push({
      kind: "ownerAnswer",
      id: crypto.randomUUID(),
      requestId: live?.id ?? null,
      askKey: ask.id,
      about: ask.kind,
      answer: input.answer,
      owner: { id: here.district.id, name },
      property: { address: p.building.address, city: pl.city, state: pl.state, zip: pl.zip, unit: null },
      problem,
      amount: ask.amount,
      vendor,
      at: now,
    });
    const manager = here.town.manager.name;
    if (input.answer === "callMe") return { ok: true, value: { done: `${manager} will call you about it.` } };
    return { ok: true, value: { done: ask.kind === "bill" ? `Thank you. ${manager} can pay ${vendor ?? "the vendor"} now.` : `Thank you. ${vendor ?? "The vendor"} can go ahead with the repair.` } };
  }

  async vendors(orgId: string): Promise<Loaded<{ id: string; name: string; trade: string; city: string; managerId: string }[]>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const list: { id: string; name: string; trade: string; city: string; managerId: string }[] = [];
    for (const m of DEMO_MANAGERS) {
      const cities = [...new Set((demoTown(m.id)?.town.buildings ?? []).map((b) => b.place.city).filter((c): c is string => !!c))].sort();
      for (const city of cities) for (const trade of VENDOR_TRADES) list.push({ id: vendorId(city, trade), name: areaVendor(city, trade)!, trade: TRADE_WORD[trade], city, managerId: m.id });
    }
    return { ok: true, value: list };
  }

  async vendorPortal(orgId: string, vendorId: string): Promise<Loaded<VendorPortal>> {
    if (isConsoleOrg(orgId)) return consoleVendorPortal(orgId, vendorId);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const here = vendorHere(vendorId);
    if (!here) return { ok: false, missing: "This vendor is not in the demo data." };
    return { ok: true, value: vendorPortal(here, Date.now()) };
  }

  async vendorStep(orgId: string, input: { vendorId: string; jobKey: string; step: VendorStep; visit?: number; amount?: number; invoice?: string | null; photo?: string | null }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const here = vendorHere(input.vendorId);
    if (!here) return { ok: false, problem: "This vendor is not in the demo data." };
    const moved = { ok: false as const, problem: "This job changed. Here are your jobs as they are now." };
    const buildingId = input.jobKey.slice(0, input.jobKey.lastIndexOf("-w"));
    const p = here.buildingIds.includes(buildingId) ? demoProperty(buildingId) : null;
    if (!p) return moved;
    const now = Date.now();

    // Only a job that is this vendor's now, and only a step it offers now: two taps can never move it twice.
    const job = vendorJobsAt(p, here, now).find((j) => j.key === input.jobKey);
    if (!job) return moved;
    const view = vendorJobView(job, now, here.zone);
    const action = view.actions.find((a) => a.step === input.step && (a.step !== "booked" || a.visit === input.visit));
    if (!action) return input.step === "booked" ? { ok: false, problem: "Pick one of the times shown." } : moved;

    let amount: number | null = null;
    let invoice: string | null = null;
    let photo: { id: string; type: string; size: number } | null = null;
    if (input.step === "bill") {
      const a = Number(input.amount);
      if (!Number.isFinite(a) || a <= 0 || a > 1_000_000) return { ok: false, problem: "Type how much the job cost, in dollars, like 420.50." };
      amount = Math.round(a * 100) / 100;
      invoice = typeof input.invoice === "string" ? input.invoice.trim() || null : null;
      // World never keeps bank or card numbers: a long run of digits is refused before anything is stored.
      if (invoice && /\d{12,}/.test(invoice.replace(/[\s-]/g, ""))) return { ok: false, problem: "That looks like a bank or card number. Type only the invoice number, or leave it empty." };
      if (invoice && invoice.length > 24) return { ok: false, problem: "Keep the invoice number short, up to 24 letters and numbers." };
      if (invoice && !/^[A-Za-z0-9 #/.-]+$/.test(invoice)) return { ok: false, problem: "Use only letters, numbers and dashes for the invoice number." };
      // The photo of the bill: this vendor's own, a photo, not sent with another bill.
      if (input.photo) {
        const m = MEDIA_ID.test(input.photo) ? mediaStore.get(input.photo) : undefined;
        if (!m || m.owner.kind !== "vendor" || m.owner.id !== here.id || m.kind !== "photo" || m.sent) return { ok: false, problem: "The photo of the bill did not come through. Take it again." };
        photo = { id: input.photo, type: m.type, size: m.bytes.length };
      }
    }
    if (photo) mediaStore.get(photo.id)!.sent = true;
    demoShared.jobSteps.set(job.key, [...(demoShared.jobSteps.get(job.key) ?? []), { step: input.step, by: here.name, at: now, visit: input.visit, amount: amount ?? undefined, invoice, photo: photo?.id }]);

    const pl = p.building.place;
    outbox.push({
      kind: "vendorUpdate",
      id: crypto.randomUUID(),
      requestId: null,
      jobKey: job.key,
      vendor: { id: here.id, name: here.name },
      step: input.step,
      property: { address: p.building.address, city: pl.city, state: pl.state, zip: pl.zip, unit: job.home },
      problem: job.problem,
      visit: input.step === "booked" ? input.visit! : null,
      amount,
      invoice,
      photo,
      at: now,
    });
    const who = job.resident ?? "the office";
    const done: Record<VendorStep, string> = {
      took: "It's yours. It is in your jobs now.",
      cantDo: "OK. The office will give it to someone else.",
      booked: `Booked for ${visitWords(input.visit ?? now, now, here.zone).replace(/^To/, "to")}. The agents will tell ${who}.`,
      onTheWay: `Safe trip. The agents will tell ${who} you are on the way.`,
      started: "Started. Tap Finished when you are done.",
      needPart: "Got it. Tap The part is here when you are back.",
      backOn: "Back on the job. Tap Finished when you are done.",
      finished: "Great work. Now send your bill.",
      bill: billSentWords(amount ?? 0),
    };
    return { ok: true, value: { done: done[input.step] } };
  }

  async residentPortal(orgId: string, residentId: string): Promise<Loaded<ResidentPortal>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const here = residentHere(residentId);
    const portal = here ? residentPortal(here, Date.now()) : null;
    return portal ? { ok: true, value: portal } : { ok: false, missing: "This resident is not in the demo data." };
  }

  async residents(orgId: string): Promise<Loaded<{ id: string; name: string; home: string; city: string | null; note: string; managerId: string }[]>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const now = Date.now();
    return { ok: true, value: DEMO_MANAGERS.flatMap((m) => demoResidents(m.id, now).map((r) => ({ ...r, managerId: m.id }))) };
  }

  async saveResidentMedia(orgId: string, input: { residentId: string; bytes: Uint8Array }): Promise<Saved<{ id: string; kind: MediaKind }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const here = residentHere(input.residentId);
    const now = Date.now();
    if (!here || !residentHome(here, now)) return { ok: false, problem: "This resident is not in the demo data." };
    const what = sniffMedia(input.bytes);
    if (!what) return { ok: false, problem: "That file does not open here. Send a photo or a video from your phone's camera." };
    const max = what.kind === "photo" ? MEDIA_LIMITS.photoBytes : MEDIA_LIMITS.videoBytes;
    if (input.bytes.length > max) return { ok: false, problem: what.kind === "photo" ? "That photo is too big. Take a new one." : `That video is too long. Keep it under ${MEDIA_LIMITS.videoSeconds} seconds.` };
    let lastHour = 0;
    for (const m of mediaStore.values()) if (m.owner.kind === "resident" && m.owner.id === here.id && now - m.at < 3_600_000) lastHour++;
    if (lastHour >= MEDIA_LIMITS.perHour) return { ok: false, problem: "That is a lot of photos in one hour. Send what you have, and Mike will ask if he needs more." };
    const id = `m-${crypto.randomUUID()}`;
    keepMedia(id, { owner: { kind: "resident", id: here.id }, kind: what.kind, type: what.type, bytes: input.bytes, at: now, sent: false }, now);
    return { ok: true, value: { id, kind: what.kind } };
  }

  async saveVendorMedia(orgId: string, input: { vendorId: string; bytes: Uint8Array }): Promise<Saved<{ id: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const here = vendorHere(input.vendorId);
    if (!here) return { ok: false, problem: "This vendor is not in the demo data." };
    const what = sniffMedia(input.bytes);
    if (!what || what.kind !== "photo") return { ok: false, problem: "That file does not open here. Take a photo of the bill with your phone's camera." };
    if (input.bytes.length > MEDIA_LIMITS.photoBytes) return { ok: false, problem: "That photo is too big. Take a new one." };
    const now = Date.now();
    let lastHour = 0;
    for (const m of mediaStore.values()) if (m.owner.kind === "vendor" && m.owner.id === here.id && now - m.at < 3_600_000) lastHour++;
    if (lastHour >= MEDIA_LIMITS.perHour) return { ok: false, problem: "That is a lot of photos in one hour. Send the bills you have, and try again later." };
    const id = `m-${crypto.randomUUID()}`;
    keepMedia(id, { owner: { kind: "vendor", id: here.id }, kind: "photo", type: what.type, bytes: input.bytes, at: now, sent: false }, now);
    return { ok: true, value: { id } };
  }

  async media(orgId: string, id: string): Promise<Loaded<{ type: string; bytes: Uint8Array; owner: MediaOwner }>> {
    const m = orgId === DEMO_ORG && MEDIA_ID.test(id) ? mediaStore.get(id) : undefined;
    return m ? { ok: true, value: { type: m.type, bytes: m.bytes, owner: m.owner } } : { ok: false, missing: "This file is not here. Files sent on demo data are kept until the app restarts." };
  }

  async residentAsk(orgId: string, input: { residentId: string; about: ResidentAskKind; text: string; media?: string[]; problem?: FixProblem }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const here = residentHere(input.residentId);
    const now = Date.now();
    const home = here ? residentHome(here, now) : null;
    if (!here || !home) return { ok: false, problem: "This resident is not in the demo data." };
    if (!ASK_KINDS.includes(input.about)) return { ok: false, problem: "Pick what it is about." };
    // Photos and videos go to whichever agent the resident picked: each file this resident's own and not sent yet.
    const ids = [...new Set(input.media ?? [])];
    const files = ids.map((id) => ({ id, m: mediaStore.get(id) }));
    if (files.some((f) => !f.m || f.m.owner.kind !== "resident" || f.m.owner.id !== here.id || f.m.sent)) return { ok: false, problem: "A photo or video did not come through. Take it again." };
    const kinds = files.map((f) => f.m!.kind);
    if (kinds.filter((k) => k === "photo").length > MEDIA_LIMITS.photos || kinds.filter((k) => k === "video").length > MEDIA_LIMITS.videos)
      return { ok: false, problem: `Send up to ${MEDIA_LIMITS.photos} photos and one video at a time.` };
    const what = input.problem === undefined ? null : fixProblem(input.problem);
    if (input.problem !== undefined && (!what || (input.about !== "fix" && input.about !== "emergency"))) return { ok: false, problem: "Pick what needs fixing from the list." };
    // A photo, or a tap on what it is, can say it all: with no words, the message says what came.
    const blank = typeof input.text === "string" && input.text.trim() === "";
    const words = blank && kinds.length ? `Sent ${mediaWords(kinds)}.` : blank && what ? `${what.words}.` : input.text;
    const t = checkAskText(words);
    if (!t.ok) return t;
    const asks = demoShared.residentAsks.get(here.id) ?? [];
    // Two taps on Send, or a flood: the same words within a few minutes are already sent, and an hour holds ten.
    if (!kinds.length && asks.some((a) => a.text === t.value && now - a.at < 5 * 60_000)) return { ok: false, problem: "That is already sent. You can see it under My requests." };
    if (asks.filter((a) => now - a.at < 3_600_000).length >= 10) return { ok: false, problem: "That is a lot of messages in one hour. The agents will answer the ones you sent. For an emergency, call 911." };
    const key = `${here.id}-a${asks.length + 1}`;
    for (const f of files) f.m!.sent = true;
    const sentFiles = files.map((f) => ({ id: f.id, kind: f.m!.kind, type: f.m!.type, size: f.m!.bytes.length }));
    demoShared.residentAsks.set(here.id, [...asks, { key, about: input.about, text: t.value, at: now, media: sentFiles.map((f) => ({ id: f.id, kind: f.kind })), ...(what ? { problem: what.key } : {}) }]);

    const b = here.p.building;
    outbox.push({
      kind: "residentAsk",
      id: crypto.randomUUID(),
      requestKey: key,
      resident: { id: here.id, name: home.resident! },
      property: { address: b.address, city: b.place.city, state: b.place.state, zip: b.place.zip, unit: here.p.units.length === 1 ? null : home.label },
      about: input.about,
      text: t.value,
      media: sentFiles,
      ...(what ? { problem: what.words, trade: what.trade } : {}),
      at: now,
    });
    // A repair or an emergency is a work order from the first moment: Mike opens it and sends help, nobody waits for a call.
    if (input.about === "fix" || input.about === "emergency") {
      const with_ = kinds.length ? ` with your ${mediaWords(kinds).replace(/^an? /, "")}` : "";
      const named = what && what.key !== "other" ? ` for ${what.words.toLowerCase()}` : "";
      return {
        ok: true,
        value: {
          done: input.about === "emergency"
            ? `Sent to Mike${with_}. He opens an emergency work order${named} and sends help now. If anyone is in danger, call 911 now.`
            : `Sent to Mike${with_}. He opens a work order${named} and sends someone to fix it. Every step shows here, under My requests.`,
        },
      };
    }
    const sent = kinds.length ? ` with your ${mediaWords(kinds).replace(/^an? /, "")}` : "";
    const done: Record<ResidentAskKind, string> = {
      fix: "Sent to Mike. Every step shows here, under My requests.",
      rent: `Sent to Sarah${sent}. The answer shows here, under My requests.`,
      other: `Sent to Joy${sent}. The answer shows here, under My requests.`,
      emergency: "Sent to Mike, who answers emergencies day or night. If anyone is in danger, call 911 now.",
    };
    return { ok: true, value: { done: done[input.about] } };
  }

  async residentAddMore(orgId: string, input: { residentId: string; ref: string; text: string; media?: string[] }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const here = residentHere(input.residentId);
    const now = Date.now();
    const home = here ? residentHome(here, now) : null;
    if (!here || !home) return { ok: false, problem: "This resident is not in the demo data." };
    const asks = demoShared.residentAsks.get(here.id) ?? [];
    // Only their own request: the key is checked against this resident's own list, never taken on trust.
    const ask = asks.find((a) => a.key === input.ref);
    if (!ask) return { ok: false, problem: "That request is not here any more. Send a new message instead." };
    const ids = [...new Set(input.media ?? [])];
    const files = ids.map((id) => ({ id, m: mediaStore.get(id) }));
    if (files.some((f) => !f.m || f.m.owner.kind !== "resident" || f.m.owner.id !== here.id || f.m.sent)) return { ok: false, problem: "A photo or video did not come through. Take it again." };
    const kinds = files.map((f) => f.m!.kind);
    const had = [...(ask.media ?? []), ...(ask.more ?? []).flatMap((m) => m.media ?? [])].map((f) => f.kind);
    const all = [...had, ...kinds];
    if (all.filter((k) => k === "photo").length > MEDIA_LIMITS.photos * 3 || all.filter((k) => k === "video").length > MEDIA_LIMITS.videos * 3)
      return { ok: false, problem: "That is all the photos this request can hold. Write instead, or send a new message." };
    const blank = typeof input.text === "string" && input.text.trim() === "";
    if (blank && !kinds.length) return { ok: false, problem: "Write what you want to add, or add a photo." };
    const t = checkAskText(blank ? `Sent ${mediaWords(kinds)}.` : input.text);
    if (!t.ok) return t;
    const more = ask.more ?? [];
    // Two taps on Send: the same words a moment ago are already on it.
    if (!kinds.length && more.some((m) => m.text === t.value && now - m.at < 5 * 60_000)) return { ok: false, problem: "That is already added. You can see it in the request." };
    const hour = asks.filter((a) => now - a.at < 3_600_000).length + asks.flatMap((a) => a.more ?? []).filter((m) => now - m.at < 3_600_000).length;
    if (hour >= 20) return { ok: false, problem: "That is a lot of messages in one hour. The agents will answer the ones you sent. For an emergency, call 911." };
    for (const f of files) f.m!.sent = true;
    const sentFiles = files.map((f) => ({ id: f.id, kind: f.m!.kind, type: f.m!.type, size: f.m!.bytes.length }));
    // Saved with set, the list replaced whole (portfolio.ts): pages built from the old list are rebuilt at once.
    const added = { text: t.value, at: now, ...(sentFiles.length ? { media: sentFiles.map((f) => ({ id: f.id, kind: f.kind })) } : {}) };
    demoShared.residentAsks.set(here.id, asks.map((a) => (a === ask ? { ...a, more: [...more, added] } : a)));
    const b = here.p.building;
    outbox.push({
      kind: "residentAsk",
      id: crypto.randomUUID(),
      requestKey: ask.key,
      resident: { id: here.id, name: home.resident! },
      property: { address: b.address, city: b.place.city, state: b.place.state, zip: b.place.zip, unit: here.p.units.length === 1 ? null : home.label },
      about: ask.about,
      text: t.value,
      media: sentFiles,
      adds: true,
      at: now,
    });
    const who = ask.about === "rent" ? "Sarah" : ask.about === "other" ? "Joy" : "Mike";
    return { ok: true, value: { done: `Added. ${who} sees it on this request now.` } };
  }

  async companies(): Promise<Loaded<{ orgId: string; name: string }[]>> {
    return { ok: true, value: [{ orgId: DEMO_ORG, name: DEMO_COMPANY }] };
  }

  async hqCompany(orgId: string): Promise<Loaded<HqCompany>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const now = Date.now();
    const towns: HqTown[] = demoHqTowns(now).map((t) => ({ ...t, needs: { ...t.needs }, week: { ...t.week } }));
    // What the console sent live counts too, the same way Needs you now counts it. Read fresh on every visit.
    for (const town of towns) {
      const t = demoTown(town.managerId);
      if (!t) continue;
      const zone = t.town.timeZone ?? null;
      for (const b of t.town.buildings) {
        const live = journal.forProperty(b.id);
        if (!live.length) continue;
        const p = demoProperty(b.id);
        if (!p) continue;
        for (const r of live) {
          const n = liveNeed(r, p, zone, now);
          if (n) town.needs[n.kind] += 1;
          const bill = liveBillNeed(r, p, zone, now);
          if (bill) town.needs[bill.kind] += 1;
          if (r.events[0] && r.events[0].at > now - 7 * DAY) town.week.requests += 1;
        }
      }
    }
    const day = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
    const switches = demoShared.portalSwitches.get(orgId) ?? [];
    return {
      ok: true,
      value: {
        orgId,
        name: DEMO_COMPANY,
        towns,
        unmatched: journal.unmatched().length,
        lastHeard: journal.lastHeard === null ? null : ago(now - journal.lastHeard),
        portals: portalsOf(orgId),
        people: peopleCount(orgId, now),
        log: [...switches].reverse().map((s) => ({ when: `${day(s.at)} UTC`, who: s.by, what: `Turned the ${s.portal} portal ${s.on ? "on" : "off"}.` })),
      },
    };
  }

  async portalsOn(orgId: string): Promise<Loaded<Record<PortalKind, boolean>>> {
    if (isConsoleOrg(orgId)) return { ok: true, value: { ...CLIENT_PORTALS } };
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    return { ok: true, value: portalsOf(orgId) };
  }

  async setPortal(orgId: string, input: { portal: PortalKind; on: boolean; by: string }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    if (!PORTAL_KINDS.includes(input.portal) || typeof input.on !== "boolean") return { ok: false, problem: "Pick a portal and on or off." };
    if (portalsOf(orgId)[input.portal] === input.on) return { ok: false, problem: `The ${input.portal} portal is already ${input.on ? "on" : "off"}.` };
    demoShared.portalSwitches.set(orgId, [...(demoShared.portalSwitches.get(orgId) ?? []), { portal: input.portal, on: input.on, by: input.by, at: Date.now() }]);
    const who = { landlord: "landlords", vendor: "vendors", resident: "residents" }[input.portal];
    return {
      ok: true,
      value: { done: input.on ? `The ${input.portal} portal is on again for ${DEMO_COMPANY}.` : `The ${input.portal} portal is off for ${DEMO_COMPANY}. Its ${who} see a note that it is turned off, and nothing they tap goes through.` },
    };
  }

  async people(orgId: string, managerId: string, find: string | null): Promise<Loaded<PeopleAccess>> {
    if (isConsoleOrg(orgId)) return consolePeople(orgId, managerId);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const q = typeof find === "string" ? find.replace(/\s+/g, " ").trim() : "";
    const now = Date.now();
    const stored = await storedAccess(orgId, now);
    if (!stored.ok) return stored;
    const people = demoPeople(managerId, q.length >= 2 && q.length <= 60 ? q : null, portalsOf(orgId), now, stored.value);
    return people ? { ok: true, value: people } : { ok: false, missing: "Pick a property manager first." };
  }

  async setAccess(orgId: string, input: { managerId: string; portal: PortalKind; id: string; change: AccessChange; by: string }): Promise<Saved<{ done: string; name: string }>> {
    if (isConsoleOrg(orgId)) return consoleSetAccess(orgId, input);
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    if (!PORTAL_KINDS.includes(input.portal) || !ACCESS_CHANGES.includes(input.change)) return { ok: false, problem: "Pick a person and what to do." };
    const now = Date.now();
    const stored = await storedAccess(orgId, now);
    if (!stored.ok) return { ok: false, problem: stored.missing };
    const person = demoAccessPerson(input.portal, input.id, input.managerId, now, stored.value);
    if (!person) return { ok: false, problem: "That person is not in this town." };
    const name = person.name;
    if (input.change === "invite" && !portalsOf(orgId)[input.portal]) return { ok: false, problem: `Pesta HQ has turned the ${input.portal} portal off for ${DEMO_COMPANY}, so nobody can be given it now.` };
    const was = person.state;
    const refused: Record<AccessChange, [AccessState[], string]> = {
      invite: [["none", "off"], was === "invited" ? `An invite for ${name} is already on its way.` : `${name} already has access.`],
      cancel: [["invited"], `There is no invite for ${name} to take back.`],
      off: [["active"], was === "invited" ? `${name} has not signed in yet. Take back the invite instead.` : `${name} does not have access to turn off.`],
    };
    const [from, problem] = refused[input.change];
    if (!from.includes(was)) return { ok: false, problem };

    const key = `${input.portal}:${input.id}`;
    demoShared.access.set(key, [...(demoShared.access.get(key) ?? []), { manager: input.managerId, name, change: input.change, by: input.by, at: now }]);
    outbox.push({ kind: "portalAccess", id: crypto.randomUUID(), change: input.change, portal: input.portal, person: { id: input.id, name }, property: person.property, by: input.by, at: now });
    const theirs = { landlord: "their own buildings", vendor: "their own jobs and bills", resident: "their own home" }[input.portal];
    const done: Record<AccessChange, string> = {
      invite: `Done. The agents send ${name} an invite by text or email. It works once, and shows only ${theirs}.`,
      cancel: `The invite for ${name} is taken back. It will not work.`,
      off: `${whose(name)} access is off. Nothing they tap in the portal goes through now.`,
    };
    return { ok: true, value: { done: done[input.change], name } };
  }

  async accessOf(orgId: string, portal: PortalKind, id: string): Promise<Loaded<AccessState>> {
    if (isConsoleOrg(orgId)) return consoleAccessOf(orgId, portal, id);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    if (!PORTAL_KINDS.includes(portal) || typeof id !== "string") return { ok: false, missing: "Pick a portal." };
    const managerId = portal === "resident" ? (residentHere(id)?.managerId ?? "") : "";
    const now = Date.now();
    const stored = await storedAccess(orgId, now);
    if (!stored.ok) return stored;
    return { ok: true, value: demoAccess(portal, id, managerId, now, stored.value).state };
  }

  async residentList(orgId: string, managerId: string, q: ListQuery): Promise<Loaded<ResidentList>> {
    if (isConsoleOrg(orgId)) return consoleResidentList(orgId, managerId, q);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const v = demoResidentList(managerId, q);
    return v ? { ok: true, value: v } : { ok: false, missing: NO_MANAGER };
  }

  async repairList(orgId: string, managerId: string, q: ListQuery): Promise<Loaded<RepairList>> {
    if (isConsoleOrg(orgId)) return consoleRepairList(orgId, managerId, q);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const v = demoRepairList(managerId, q);
    return v ? { ok: true, value: v } : { ok: false, missing: NO_MANAGER };
  }

  async rent(orgId: string, managerId: string, q: ListQuery): Promise<Loaded<RentView | RentRoll>> {
    if (isConsoleOrg(orgId)) return consoleRentRoll(orgId, managerId, q);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const now = Date.now();
    const zone = demoTown(managerId)?.town.timeZone ?? undefined;
    const said = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
    const agent = await rentAgentOf(orgId);
    // Where each reminder stands. World only asks: the agent sends it. On demo data, once the rent collection agent is
    // set up, it sends each one two minutes after the tap. With no agent, every reminder honestly waits.
    const stateOf = (id: string): RentReminded | null => {
      const asked = demoShared.rentReminders.get(id);
      if (!asked || now - asked.at >= REMIND_SHOWN) return null;
      const out = agent.name ? asked.at + REMIND_SENDS : null;
      const sent = out !== null && out <= now;
      return { stage: sent ? "sent" : "waiting", asked: said(asked.at), by: asked.by, sent: sent ? said(out!) : null, how: sent ? "by text and call" : null };
    };
    const stageOf = (id: string): RemindStage => stateOf(id)?.stage ?? "notYet";
    const remindCounts: Record<RemindStage, number> = { notYet: 0, waiting: 0, sent: 0 };
    for (const r of demoOwing(managerId, now) ?? []) remindCounts[stageOf(r.id)]++;
    const stage = REMIND_STAGES.find((x) => x === q.show) ?? null;
    const v = demoRent(managerId, q, now, stage ? (id) => stageOf(id) === stage : undefined);
    if (!v) return { ok: false, missing: NO_MANAGER };
    const reminded: Record<string, RentReminded> = {};
    for (const r of v.rows) {
      const st = stateOf(r.id);
      if (st) reminded[r.id] = st;
    }
    return { ok: true, value: { ...v, reminded, remindCounts, agent } };
  }

  async nudgeVendor(orgId: string, input: { managerId: string; jobKey: string; by: string }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const buildingId = input.jobKey.slice(0, input.jobKey.lastIndexOf("-w"));
    if (!buildingId || managerOf(buildingId) !== input.managerId) return { ok: false, problem: "This job is not in this town." };
    const p = demoProperty(buildingId);
    const t = demoTown(input.managerId);
    if (!p || !t) return { ok: false, problem: "This job is not in this town." };
    const now = Date.now();
    const job = demoOfficeSide(p, t.town.timeZone ?? null, now).summary.jobs.find((j) => j.key === input.jobKey);
    if (!job?.noNews) return { ok: false, problem: "This job is moving again. Nothing to ask." };
    const v = job.noNews;
    if (!v.canAsk) return { ok: false, problem: `You already asked ${v.vendor} today. Give them a little time.` };
    demoShared.nudges.set(input.jobKey, [...(demoShared.nudges.get(input.jobKey) ?? []), { by: input.by, at: now, to: v.vendor }]);
    const pl = p.building.place;
    const city = pl.city ?? "";
    const trade = VENDOR_TRADES.find((x) => areaVendor(city, x) === v.vendor);
    outbox.push({
      kind: "vendorNudge",
      id: crypto.randomUUID(),
      requestId: null,
      jobKey: input.jobKey,
      vendor: { id: trade ? vendorId(city, trade) : null, name: v.vendor },
      property: { address: p.building.address, city: pl.city, state: pl.state, zip: pl.zip, unit: job.home },
      problem: job.problem,
      quietDays: v.days,
      by: input.by,
      at: now,
    });
    const how = trade ? (demoShared.vendorAlerts.get(vendorId(city, trade))?.by ?? "both") : "both";
    const by = { text: "by text", email: "by email", both: "by text and email" }[how];
    return { ok: true, value: { done: `Asked. The agents send ${v.vendor} the ask ${by}, with a link to tap where the job stands.` } };
  }

  async vendorAlerts(orgId: string, input: { vendorId: string; alerts: VendorAlerts }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const here = vendorHere(input.vendorId);
    if (!here) return { ok: false, problem: "This vendor is not in the demo data." };
    const now = Date.now();
    demoShared.vendorAlerts.set(here.id, { by: input.alerts, at: now });
    outbox.push({ kind: "vendorAlerts", id: crypto.randomUUID(), vendor: { id: here.id, name: here.name }, alerts: input.alerts, at: now });
    const words = { text: "by text", email: "by email", both: "by text and email" }[input.alerts];
    return { ok: true, value: { done: `Saved. New jobs, asks for an update and paid bills come to you ${words}.` } };
  }

  async remindRent(orgId: string, input: { managerId: string; who: RemindWho; by: string }): Promise<Saved<{ done: string; asked: number }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const now = Date.now();
    const owing = demoOwing(input.managerId, now);
    if (!owing) return { ok: false, problem: NO_MANAGER };
    const who = input.who;
    const picked = owing.filter((r) => (who.kind === "resident" ? r.id === who.id : r.landlordId === who.id));
    if (!picked.length) return { ok: false, problem: who.kind === "resident" ? "They do not owe rent now." : "Nobody under this landlord owes rent now." };
    const fresh = picked.filter((r) => now - (demoShared.rentReminders.get(r.id)?.at ?? 0) >= REMIND_AGAIN);
    const month = demoRent(input.managerId, { find: null, show: "all", page: 1 }, now)?.month ?? "";
    for (const r of fresh) {
      demoShared.rentReminders.set(r.id, { by: input.by, at: now });
      const pl = demoProperty(r.buildingId)?.building.place;
      outbox.push({ kind: "rentReminder", id: crypto.randomUUID(), resident: { id: r.id, name: r.name }, property: { address: r.address, city: pl?.city ?? null, state: pl?.state ?? null, zip: pl?.zip ?? null, unit: r.home }, landlord: r.landlord, owes: r.balance ?? 0, month, by: input.by, at: now });
    }
    if (!fresh.length) return { ok: true, value: { asked: 0, done: picked.length === 1 ? `${picked[0]!.name} was already reminded in the last 3 days.` : "Everyone here was already reminded in the last 3 days." } };
    const agent = await rentAgentOf(orgId);
    const people = fresh.length === 1 ? fresh[0]!.name : `${fresh.length.toLocaleString("en-US")} residents`;
    const skipped = picked.length - fresh.length;
    const also = skipped ? ` ${skipped.toLocaleString("en-US")} reminded in the last 3 days ${skipped === 1 ? "was" : "were"} left out.` : "";
    const done = agent.name ? `Done. ${agent.name} reminds ${people} by text and call.${also}` : `Saved. The reminder for ${people} waits for the rent collection agent, who starts once it is set up in the Pesta console.${also}`;
    return { ok: true, value: { asked: fresh.length, done } };
  }

  async vendorList(orgId: string, managerId: string, q: ListQuery): Promise<Loaded<VendorList>> {
    if (isConsoleOrg(orgId)) return consoleVendorList(orgId, managerId, q);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const v = demoVendorList(managerId, q);
    return v ? { ok: true, value: v } : { ok: false, missing: NO_MANAGER };
  }

  async onCall(orgId: string, managerId: string): Promise<Loaded<OnCallView>> {
    const town = await this.onCallTown(orgId, managerId);
    if ("missing" in town) return { ok: false, missing: town.missing };
    // A real client's voice console rings who its own settings name, not a list kept in World: show that one.
    if (isConsoleOrg(orgId)) {
      const w = await consoleWorld(orgId);
      if (!w.ok) return w;
      return { ok: true, value: { list: null, saved: null, agent: town.agent, inConsole: { people: w.value.emergency ? [w.value.emergency] : [], backups: false } } };
    }
    if (!town.store) return { ok: true, value: onCallView(null, town.agent) };
    const got = await town.store.get(orgId, managerId);
    return got.ok ? { ok: true, value: onCallView(got.value, town.agent) } : got;
  }

  async setOnCall(orgId: string, input: { managerId: string; list: OnCallList; by: string }): Promise<Saved<{ done: string; view: OnCallView }>> {
    const town = await this.onCallTown(orgId, input.managerId);
    if ("missing" in town) return { ok: false, problem: town.missing };
    if (isConsoleOrg(orgId)) return { ok: false, problem: "Your voice console keeps this list. Change it there." };
    if (!town.store) return { ok: false, problem: "Saving is not switched on yet. Ask the Pesta team." };
    const list = checkOnCall(input.list);
    if (!list.ok) return list;
    const saved = await town.store.set(orgId, input.managerId, list.value, input.by);
    if (!saved.ok) return saved;
    if (orgId === DEMO_ORG) outbox.push({ kind: "onCall", id: crypto.randomUUID(), managerId: input.managerId, list: list.value, by: input.by, at: Date.parse(saved.value.at) });
    return { ok: true, value: { done: `Saved. ${town.agent} uses this list once the voice console picks it up.`, view: onCallView(saved.value, town.agent) } };
  }

  async conversations(orgId: string, managerId: string, period?: ReportPeriod): Promise<Loaded<ConversationsView>> {
    const town = await this.handoffTown(orgId, managerId);
    if ("missing" in town) return { ok: false, missing: town.missing };
    // A report's period reads every call in it; the demo has only its one made-up day or so.
    const over = isConsoleOrg(orgId) && period ? await consolePeriodConversations(orgId, PERIOD_DAYS[period]) : null;
    if (over && !over.ok) return over;
    const list = over?.ok ? { ok: true as const, value: over.value.list } : isConsoleOrg(orgId) ? await consoleConversations(orgId) : { ok: true as const, value: demoConversations(managerId) ?? [] };
    if (!list.ok) return list;
    const steps = town.store ? await town.store.latest(orgId) : { ok: true as const, value: [] };
    if (!steps.ok) return steps;
    const fixes = town.fixes ? await town.fixes.list(orgId) : { ok: true as const, value: [] };
    if (!fixes.ok) return fixes;
    // A real client's residents file requests in its property system: they show beside the agents' talks.
    const tickets = isConsoleOrg(orgId) && !period ? await consoleTickets(orgId, managerId) : null;
    return {
      ok: true,
      value: {
        ...(tickets ? { tickets } : {}),
        list: withHolders(list.value, heldNow(steps.value)),
        reach: over?.ok ? over.value.reach : isConsoleOrg(orgId) ? "the latest calls in your voice console" : "the last day or so",
        canSave: town.store !== null,
        fixes: fixes.value,
        ...(over?.ok ? { covered: over.value.covered } : {}),
      },
    };
  }

  async fixFact(orgId: string, input: { managerId: string; caller: string; right: string; by: string }): Promise<Saved<{ done: string; fix: FactFix }>> {
    const town = await this.handoffTown(orgId, input.managerId);
    if ("missing" in town) return { ok: false, problem: town.missing };
    if (!town.fixes) return { ok: false, problem: "Saving is not switched on yet. Ask the Pesta team." };
    const problem = factFixProblem(input.right);
    if (problem) return { ok: false, problem };
    const gone = "That conversation is not in the list any more. Reload the page.";
    if (!callerOk(input.caller)) return { ok: false, problem: gone };
    const list = isConsoleOrg(orgId) ? await consoleConversations(orgId) : { ok: true as const, value: demoConversations(input.managerId) ?? [] };
    if (!list.ok) return { ok: false, problem: list.missing };
    const talk = list.value.find((c) => c.caller === input.caller);
    if (!talk) return { ok: false, problem: gone };
    const saved = await town.fixes.add(orgId, { caller: talk.caller, agent: talk.agent, about: talk.asked.slice(0, 300), fact: talk.fact, right: input.right.replace(/\s+/g, " ").trim(), by: input.by });
    if (!saved.ok) return saved;
    if (orgId === DEMO_ORG) outbox.push({ kind: "factFix", id: crypto.randomUUID(), fix: saved.value, at: Date.parse(saved.value.at) });
    return { ok: true, value: { done: `Fixed. ${talk.agent ?? "The agents"} ${talk.agent ? "answers" : "answer"} with this from the next call, once the voice console picks it up.`, fix: saved.value } };
  }

  async factFixes(orgId: string): Promise<Loaded<FactFix[]>> {
    if (isConsoleOrg(orgId)) {
      const store = fixStore();
      return store ? store.list(orgId) : { ok: false, missing: "Saving is not switched on yet." };
    }
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    return demoFixStore().list(orgId);
  }

  async setHandoff(orgId: string, input: { managerId: string; caller: string; take: boolean; by: string }): Promise<Saved<{ done: string; move: HandoffMove }>> {
    const town = await this.handoffTown(orgId, input.managerId);
    if ("missing" in town) return { ok: false, problem: town.missing };
    if (!town.store) return { ok: false, problem: "Saving is not switched on yet. Ask the Pesta team." };
    if (!callerOk(input.caller) || typeof input.take !== "boolean") return { ok: false, problem: "That conversation is not in the list any more. Reload the page." };
    if (!isConsoleOrg(orgId) && !demoConversations(input.managerId)?.some((c) => c.caller === input.caller)) return { ok: false, problem: "That conversation is not in the list any more. Reload the page." };
    const saved = await town.store.add(orgId, { caller: input.caller, take: input.take, by: input.by });
    if (!saved.ok) return saved;
    if (orgId === DEMO_ORG) outbox.push({ kind: "handoff", id: crypto.randomUUID(), move: saved.value, at: Date.parse(saved.value.at) });
    return {
      ok: true,
      value: { done: input.take ? "You have it now. The agent stops answering them once the voice console picks this up. Call them from your phone." : "Given back. The agent answers them again.", move: saved.value },
    };
  }

  async handoffs(orgId: string): Promise<Loaded<HandoffMove[]>> {
    if (isConsoleOrg(orgId)) {
      const store = handoffStore();
      return store ? store.latest(orgId) : { ok: false, missing: "Saving is not switched on yet." };
    }
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    return demoHandoffStore().latest(orgId);
  }

  /** The store that keeps who holds each caller: the demo's memory, or a real client's database (null when none is set). */
  private async handoffTown(orgId: string, managerId: string): Promise<{ store: HandoffStore | null; fixes: FixStore | null } | { missing: string }> {
    if (isConsoleOrg(orgId)) {
      const m = await consoleManagers(orgId);
      if (!m.ok) return { missing: m.missing };
      if (!m.value.some((x) => x.id === managerId)) return { missing: NO_MANAGER_HERE };
      return { store: handoffStore(), fixes: fixStore() };
    }
    if (orgId !== DEMO_ORG) return { missing: WRONG_ORG };
    if (!demoTown(managerId)) return { missing: NO_MANAGER };
    return { store: demoHandoffStore(), fixes: demoFixStore() };
  }

  async onCallLists(orgId: string): Promise<Loaded<{ managerId: string; list: OnCallList; by: string; at: string }[]>> {
    if (isConsoleOrg(orgId)) {
      const store = onCallStore();
      return store ? store.all(orgId) : { ok: false, missing: "Saving is not switched on yet." };
    }
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    return demoOnCallStore().all(orgId);
  }

  /** The town's emergency call store and agent: the demo's memory, or a real client's database (null when none is set). */
  private async onCallTown(orgId: string, managerId: string): Promise<{ store: OnCallStore | null; agent: string } | { missing: string }> {
    if (isConsoleOrg(orgId)) {
      const m = await consoleManagers(orgId);
      if (!m.ok) return { missing: m.missing };
      if (!m.value.some((x) => x.id === managerId)) return { missing: NO_MANAGER_HERE };
      return { store: onCallStore(), agent: "The maintenance agent" };
    }
    if (orgId !== DEMO_ORG) return { missing: WRONG_ORG };
    if (!demoTown(managerId)) return { missing: NO_MANAGER };
    return { store: demoOnCallStore(), agent: "Mike" };
  }

  async reportData(orgId: string, managerId: string): Promise<Loaded<ReportData>> {
    if (isConsoleOrg(orgId)) return { ok: false, missing: CLIENT_REPORTS };
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const v = demoReportData(managerId);
    return v ? { ok: true, value: v } : { ok: false, missing: NO_MANAGER };
  }

  async agentResults(orgId: string, managerId: string, period?: ReportPeriod): Promise<Loaded<AgentResults>> {
    if (isConsoleOrg(orgId)) return period ? consolePeriodResults(orgId, managerId, PERIOD_DAYS[period]) : consoleResults(orgId, managerId);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const v = demoAgentResults(managerId);
    return v ? { ok: true, value: v } : { ok: false, missing: NO_MANAGER };
  }

  async consoleStatus(orgId: string, managerId: string): Promise<Loaded<ConsoleStatus>> {
    if (isConsoleOrg(orgId)) return consoleWorldStatus(orgId, managerId);
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const t = demoTown(managerId);
    if (!t) return { ok: false, missing: NO_MANAGER };
    return { ok: true, value: await consoleStatus(orgId, t.town.timeZone ?? null) };
  }

  async pullConsole(orgId: string): Promise<Saved<ConsolePull>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    // The calls land exactly where the console's own posts land: on the building whose address and ZIP match.
    return pullConsoleCalls(orgId, (e) => this.recordConsoleEvent(orgId, e));
  }

  // Real clients, read live from the console: the same whichever data World runs on (console/clients.ts).
  async consoleClients(q: { query?: string; page?: number } = {}): Promise<Loaded<ConsoleClientPage>> {
    return { ok: true, value: await consoleClientPage(q) };
  }

  async consoleClient(slug: string): Promise<Loaded<ConsoleClientProfile>> {
    return consoleClientProfile(slug);
  }

  async consoleCompany(slug: string): Promise<HqClientCompany> {
    return consoleCompany(slug);
  }

  async consoleHub(q: { query?: string; filter?: HqHubFilter; sort?: HqHubSort; page?: number }): Promise<HqHub> {
    return consoleHub(q);
  }

  async consoleCard(slug: string): Promise<{ card: ConsoleClientCard; reasons: HqReason[] }> {
    return consoleCard(slug);
  }

  async importSheet(link: string): Promise<Loaded<SheetFile>> {
    const r = await readSheetLink(link);
    return r.ok ? r : { ok: false, missing: r.problem };
  }

  async clientCall(orgId: string, callId: string): Promise<Loaded<CallWords>> {
    if (isConsoleOrg(orgId)) return consoleCallWords(orgId, callId);
    return { ok: false, missing: WRONG_ORG };
  }

  async clientLeasing(orgId: string, managerId: string, period?: ReportPeriod): Promise<Loaded<ClientLeasingView>> {
    if (isConsoleOrg(orgId)) return consoleLeasing(orgId, managerId, undefined, undefined, undefined, period ? PERIOD_DAYS[period] : undefined);
    return { ok: false, missing: WRONG_ORG };
  }

  async leasing(orgId: string, managerId: string): Promise<Loaded<LeasingView>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const now = Date.now();
    const v = demoLeasing(managerId, now);
    const t = demoTown(managerId);
    if (!v || !t) return { ok: false, missing: "This property manager is not in the demo data." };
    // What the console sent: showings Sarah booked or could not book, and people who asked.
    const zone = t.town.timeZone ?? null;
    const live: ShowingView[] = [];
    for (const b of t.town.buildings) {
      const p = demoProperty(b.id);
      for (const r of journal.forProperty(b.id)) {
        const q = toRequestView(r, zone);
        if (q.kind !== "leasing") continue;
        const s = showingOf(r);
        const who = q.from?.split(",")[0] ?? "A visitor";
        if (!s) {
          v.leads.unshift({ key: q.id, name: who, channel: q.channel, when: q.opened, asked: q.title, answer: q.log.find((e) => e.who.endsWith(", agent"))?.what ?? "Not answered yet.", next: "Sarah follows up.", buildingId: b.id, address: b.address, log: q.log });
          continue;
        }
        live.push(liveShowingView(r, q, s, b, p ? showingChoices(managerId, b.place.city ?? "", "") : [], zone, now));
      }
    }
    const ahead = live.filter((x) => x.day >= 0 && x.day <= 6);
    const merge = (a: ShowingView[], b: ShowingView[]) => [...a, ...b].sort((x, y) => x.day - y.day || x.at - y.at);
    return {
      ok: true,
      value: {
        ...v,
        needs: merge(v.needs, ahead.filter((x) => x.state === "needsAgent" && !x.past)),
        today: merge(v.today, ahead.filter((x) => x.day === 0 && x.state !== "needsAgent")),
        later: merge(v.later, ahead.filter((x) => x.day > 0 && x.state !== "needsAgent")),
      },
    };
  }

  async showingAction(orgId: string, input: { managerId: string; key: string; action: ShowingAction; to?: string; by: string }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    if (!SHOWING_ACTIONS.includes(input.action)) return { ok: false, problem: "Pick one of the buttons shown." };
    const gone = { ok: false as const, problem: "Someone already took care of this showing." };
    const now = Date.now();
    const live = input.key.startsWith("live-") ? journal.get(input.key.slice(5)) : null;
    const buildingId = live ? live.propertyId : input.key.slice(0, input.key.lastIndexOf("-s"));
    if (!buildingId || managerOf(buildingId) !== input.managerId) return { ok: false, problem: "This showing is not in this town." };
    const p = demoProperty(buildingId);
    const t = demoTown(input.managerId);
    if (!p || !t) return { ok: false, problem: "This showing is not in this town." };
    const zone = t.town.timeZone ?? null;

    // The showing as it stands now, so two people tapping at once cannot both act on it.
    const seed = live ? null : demoLeasingSide(p, zone, now).showings.find((x) => x.key === input.key);
    const ls = live ? showingOf(live) : null;
    const s = seed
      ? { at: seed.at, state: seed.state, agent: seed.agent, visitor: seed.prospect, home: seed.home, facts: seed.facts, factsAsked: seed.factsAsked !== null }
      : ls && live
        ? { at: ls.at, state: ls.state, agent: ls.agent, visitor: toRequestView(live, zone).from?.split(",")[0] ?? "the visitor", home: live.unit, facts: { ...ls.facts, home: p.units.length === 1 ? "The house" : live.unit ? `Unit ${live.unit}` : null }, factsAsked: ls.factsAsked !== null }
        : null;
    if (!s) return { ok: false, problem: "This showing is not in the data." };
    const first = s.visitor.split(" ")[0];
    let to: { id: string; name: string } | null = null;
    const missing = missingFacts(s.facts);
    if (input.action === "askFacts") {
      if (s.at < now || (s.state !== "booked" && s.state !== "needsAgent")) return gone;
      if (missing.length === 0) return { ok: false, problem: `Sarah already has all four facts from ${first}.` };
      if (s.factsAsked) return { ok: false, problem: `Sarah was already asked to get them from ${first}.` };
    } else if (input.action === "give") {
      if (s.state !== "needsAgent" || s.at < now) return gone;
      const choices = seed ? showingChoices(input.managerId, p.building.place.city ?? "", buildingStaff(p).leasing) : showingChoices(input.managerId, p.building.place.city ?? "", "");
      const c = choices.find((x) => x.name === input.to);
      if (!c) return { ok: false, problem: "Pick one of the choices shown." };
      const a = townShowingAgents(input.managerId).find((x) => x.name === c.name);
      to = { id: a?.id ?? c.name, name: c.name };
    } else if (s.state !== "booked" || s.at > now) return gone;

    const step = input.action === "give" ? "showingPicked" : input.action === "came" ? "showingCame" : input.action === "askFacts" ? "showingAskFacts" : "showingNoShow";
    if (live) journal.add({ eventId: `${step}-${now}`, requestId: live.id, at: now, step, by: input.by, to: to?.name, ...(input.action === "askFacts" ? { text: factsInWords(missing) } : {}) }, buildingId);
    else demoShared.showingMarks.set(input.key, [...(demoShared.showingMarks.get(input.key) ?? []), { action: input.action, by: input.by, at: now, to: to?.name }]);
    const pl = p.building.place;
    outbox.push({
      kind: "showing",
      id: crypto.randomUUID(),
      requestId: live?.id ?? null,
      showingKey: input.key,
      change: input.action,
      agent: to,
      visitor: s.visitor,
      property: { address: p.building.address, city: pl.city, state: pl.state, zip: pl.zip, unit: p.units.length === 1 ? null : s.home },
      showingAt: s.at,
      ...(input.action === "askFacts" ? { missing } : {}),
      by: input.by,
      at: now,
    });
    if (input.action === "askFacts") return { ok: true, value: { done: `Asked. Sarah gets in touch with ${first} to find out ${factsInWords(missing)}, before the tour.` } };
    const done = input.action === "give" ? `${to!.name} will show it. Sarah books it in their calendar and tells ${first}.` : input.action === "came" ? `Noted. Sarah sends ${first} the link to apply.` : `Noted. Sarah offers ${first} a new time.`;
    return { ok: true, value: { done } };
  }

  async calendarLink(orgId: string, input: { managerId: string; agentId: string; by: string }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const a = townShowingAgents(input.managerId).find((x) => x.id === input.agentId);
    if (!a) return { ok: false, problem: "This showing agent is not in this town." };
    if (demoCalendar(a.city, a.name).connected) return { ok: false, problem: `${whose(a.name)} calendar is already connected.` };
    const now = Date.now();
    demoShared.calendarLinks.set(a.id, { by: input.by, at: now });
    outbox.push({ kind: "calendarLink", id: crypto.randomUUID(), agent: { id: a.id, name: a.name, city: a.city }, by: input.by, at: now });
    return { ok: true, value: { done: `Asked. The console sends ${a.name} a link to connect their calendar. Once they do, Sarah can book them.` } };
  }

  async setLeasingRules(orgId: string, input: { managerId: string; rules: Pick<LeasingRules, "income" | "deposit" | "pets">; by: string }): Promise<Saved<{ done: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    if (!demoTown(input.managerId)) return { ok: false, problem: "This property manager is not in the demo data." };
    const r = input.rules;
    if (![2, 2.5, 3].includes(r?.income) || ![0.5, 1, 2].includes(r?.deposit) || !["yes", "cats", "no"].includes(r?.pets)) return { ok: false, problem: "Pick one of the choices for each rule." };
    const now = Date.now();
    demoShared.leasingRules.set(input.managerId, { income: r.income, deposit: r.deposit, pets: r.pets, by: input.by, at: now });
    outbox.push({ kind: "leasingRules", id: crypto.randomUUID(), managerId: input.managerId, income: r.income, deposit: r.deposit, pets: r.pets, by: input.by, at: now });
    return { ok: true, value: { done: "Saved. Sarah tells callers the new rules from now on." } };
  }

  async outbox(orgId: string, since: number): Promise<Loaded<OutboxItem[]>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    return { ok: true, value: outbox.filter((a) => a.at > since) };
  }
}

const SHOWING_ACTIONS: ShowingAction[] = ["give", "came", "noShow", "askFacts"];

/** A console request's showing, the way the Leasing screen shows it. */
function liveShowingView(r: RequestRecord, q: RequestView, s: LiveShowing, b: WorldBuilding, choices: Assignee[], zone: string | null, now: number): ShowingView {
  const tz = zone ?? "UTC";
  const startOfDay = startOfDayIn(tz);
  const day = Math.floor((startOfDay(s.at) - startOfDay(now) + 3_600_000) / DAY);
  const p = demoProperty(b.id);
  const u = p?.units.find((x) => x.label === r.unit);
  return {
    key: q.id, at: s.at, day, dayWord: day === 0 ? "Today" : day === 1 ? "Tomorrow" : dateFormat({ weekday: "short", month: "short", day: "numeric", timeZone: tz })(s.at),
    time: dateFormat({ hour: "numeric", minute: "2-digit", timeZone: tz })(s.at), past: s.at < now,
    buildingId: b.id, address: b.address, city: b.place.city, home: r.unit && (p?.units.length ?? 2) > 1 ? `Unit ${r.unit}` : null, beds: u?.beds ?? null, rent: u?.rent ?? null,
    prospect: q.from?.split(",")[0] ?? "A visitor", reach: q.channel === "email" ? "by email" : q.channel === "call" ? "by phone" : "by text", channel: q.channel,
    agent: s.agent ? { id: s.agent, name: s.agent } : null, state: s.state, why: s.state === "needsAgent" ? "Nobody could be booked to show it." : null,
    ...(s.state === "needsAgent" ? { choices } : {}), applied: s.applied, log: q.log,
    facts: { ...s.facts, home: p?.units.length === 1 ? "The house" : r.unit ? `Unit ${r.unit}` : null },
    factsAsked: s.factsAsked ? { by: s.factsAsked.by, when: dateFormat({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz })(s.factsAsked.at).replace(":00 ", " ") } : null,
  };
}

const ASK_KINDS: ResidentAskKind[] = ["fix", "rent", "other", "emergency"];
const ACCESS_CHANGES: AccessChange[] = ["invite", "cancel", "off"];
const DAY = 86_400_000;

/** How many people have each portal in the whole company. A vendor serving two towns counts once. */
function peopleCount(orgId: string, now: number): HqCompany["people"] {
  const seen = { landlord: new Map<string, string>(), vendor: new Map<string, string>(), resident: new Map<string, string>() };
  for (const m of DEMO_MANAGERS) {
    const p = demoPeople(m.id, null, portalsOf(orgId), now);
    for (const x of [...(p?.landlords ?? []), ...(p?.vendors ?? []), ...(p?.residents ?? [])]) seen[x.kind].set(x.id, x.state);
  }
  const count = (m: Map<string, string>) => ({ active: [...m.values()].filter((s) => s === "active").length, invited: [...m.values()].filter((s) => s === "invited").length });
  return { landlord: count(seen.landlord), vendor: count(seen.vendor), resident: count(seen.resident) };
}

/** Which portals a company has on: each starts on, and the last switch from Pesta HQ wins. */
function portalsOf(orgId: string): Record<PortalKind, boolean> {
  const on: Record<PortalKind, boolean> = { landlord: true, vendor: true, resident: true };
  for (const s of demoShared.portalSwitches.get(orgId) ?? []) on[s.portal] = s.on;
  return on;
}

/** A demo bill as it stands now. */
function demoBillNow(p: DemoProperty, zone: string | null, key: string) {
  return demoBills(p, zone).find((b) => b.key === key) ?? null;
}

/** A vendor in the demo towns: their trade in one city, and every building there, whoever the landlord is. */
function vendorHere(id: string): VendorHere | null {
  if (typeof id !== "string") return null;
  const parts = vendorIdParts(id);
  if (!parts) return null;
  for (const m of DEMO_MANAGERS) {
    const t = demoTown(m.id);
    const buildings = (t?.town.buildings ?? []).filter((b) => b.place.city && citySlug(b.place.city) === parts.citySlug);
    if (!t || buildings.length === 0) continue;
    const city = buildings[0].place.city!;
    return { id, name: areaVendor(city, parts.trade)!, trade: parts.trade, city, zone: t.town.timeZone ?? null, buildingIds: buildings.map((b) => b.id) };
  }
  return null;
}

/** A landlord in the demo towns, with their town. */
function ownerHere(ownerId: string): OwnerHere | null {
  if (typeof ownerId !== "string") return null;
  for (const m of DEMO_MANAGERS) {
    const t = demoTown(m.id);
    const district = t?.town.districts.find((d) => d.id === ownerId);
    if (t && district) return { managerId: m.id, town: t.town, district, zone: t.town.timeZone ?? null, live: (id) => journal.forProperty(id) };
  }
  return null;
}

/** Where people stand by their sign-in links (portal-access.ts), which outlast a restart of the demo. */
async function storedAccess(orgId: string, now: number): Promise<Loaded<StoredAccess>> {
  const newest = await linkStore().newest(orgId);
  if (!newest.ok) return newest;
  return { ok: true, value: new Map([...newest.value].map(([k, link]) => [k, linkState(link, now)])) };
}

function onCallView(saved: SavedOnCall | null, agent: string): OnCallView {
  return { list: saved?.list ?? null, saved: saved ? { at: saved.at, by: saved.by } : null, agent };
}
