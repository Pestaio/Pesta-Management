"use server";

import { addToLiveRequest } from "./requests/live-requests";
import { factAskStore } from "./fact-ask-store";
import { askedFacts } from "./tour-facts";
import { MEDIA_ID } from "./media";
import { checkMove, checkTeam, officeViews, prospectKeyOk, showingTeam, TEAM_CALENDAR, TEAM_PEOPLE, type MoveKind, type OfficeView, type ShowingTeam } from "./leasing-moves";
import { movesStore } from "./moves-store";
import { headers } from "next/headers";
import { getCurrentUser } from "./current-user";
import { worldOrigin } from "./pesta-login";
import { LINK_DAYS, linkKey, linkState, linkStore, mayKeepLinks, type PortalLink } from "./portal-access";
import { portalLinksOn } from "./sign-in";
import { consoleSlugOf, isConsoleOrg } from "./console/world";
import { residentTalkAgents } from "./console/agents";
import { noteFragment, signResidentNote } from "./resident-note";
import { clientViewer, hqViewer, landlordViewer, mayLookAt, portalClosed, residentViewer, teamSession, vendorViewer } from "./viewer";
import { checkManagers, managersOf, MANAGERS_KEY, type CompanyManager } from "./company-managers";
import { consoleClientSlugs } from "./console/clients";
import { PORTAL_KINDS, fixProblem, whose, type CallWords, type ConsolePull, type LeasingRules, type ShowingAction, type AccessChange, type Assignee, type BillAction, type BuildingDetail, type NeedItem, type PortalKind, type RemindWho, type ResidentAskKind, type VendorAlerts, type VendorStep, VENDOR_ALERTS } from "./model";
import { getSource, type Loaded, type Saved } from "./source";
import type { OnCallList, OnCallView } from "./on-call";
import type { HandoffMove } from "./handoff";
import type { FactFix } from "./fact-fix";
import type { SheetFile } from "./import/sheet-link";
import { checkBuilding, checkLandlordName, type BuildingForm } from "./validate";
import { keepFloors, keepPicked, keepRoof, realPositions, type PickedPart } from "./geo/positions";
import type { RoofForm } from "./geo/find-building";
import type { Poly } from "./geo/find-building";

// Server functions the screens call. Each one finds the person's organization itself: the browser never says which
// organization it is, so it cannot ask for or change another one's data.

/** The organization these reads are for: a client signed in with their Pesta login reads only their own company, never
 *  the team's. */
async function readerOrg(): Promise<string | null> {
  const client = await clientViewer();
  if (client) return client.orgId;
  const user = await getCurrentUser();
  // A phone signed in to a landlord, vendor or resident portal never reads the office's World.
  return user.portal ? null : user.orgId;
}

const OFFICE_ONLY = "This is for the office only.";

/** A client company, signed in with their Pesta login, never reaches the portals of the team's own data. */
const NOT_FOR_CLIENTS = "This is not part of your company's World.";

export async function loadBuilding(propertyId: string): Promise<Loaded<BuildingDetail>> {
  if (typeof propertyId !== "string" || propertyId.length === 0 || propertyId.length > 200) return { ok: false, missing: "That building is not in the data." };
  const orgId = await readerOrg();
  if (!orgId) return { ok: false, missing: OFFICE_ONLY };
  const source = await getSource();
  return source.property(orgId, propertyId);
}

/** What in this manager's town needs someone now. */
export async function loadNeeds(managerId: string): Promise<Loaded<NeedItem[]>> {
  if (typeof managerId !== "string" || managerId.length === 0 || managerId.length > 200) return { ok: false, missing: "Pick a property manager first." };
  const orgId = await readerOrg();
  if (!orgId) return { ok: false, missing: OFFICE_ONLY };
  const source = await getSource();
  return source.needs(orgId, managerId);
}

type Problem = { ok: false; problem: string; field?: string };

/** The manager must be one of this organization's. */
async function ready(managerId: unknown) {
  // A client signed in with their Pesta login reads their own World; changes from World come later (docs/plan.md).
  if (await clientViewer()) return { problem: "Changes are not open yet in your World. Make them in the voice console for now." } as const;
  const user = await getCurrentUser();
  // Every office change comes through here: a phone signed in to a portal never gets past it.
  if (user.portal) return { problem: OFFICE_ONLY } as const;
  // The Pesta team visiting a real client's World from Pesta HQ reads it; changes there come later, as for the client.
  if (isConsoleOrg(user.orgId)) return { problem: "Changes are not open yet in this company's World. Make them in the voice console for now." } as const;
  const source = await getSource();
  if (!source.canWrite) return { problem: "Adding is not open yet for this data." } as const;
  const managers = await source.managers(user.orgId);
  if (!managers.ok || typeof managerId !== "string" || !managers.value.some((m) => m.id === managerId)) return { problem: "Pick a property manager first." } as const;
  return { user, source, managerId } as const;
}

export async function addLandlord(managerId: string, name: string): Promise<Saved<{ id: string; name: string }> | Problem> {
  const r = await ready(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  const n = checkLandlordName(name);
  if (!n.ok) return n;
  const saved = await r.source.addOwner(r.user.orgId, { managerId: r.managerId, name: n.value });
  return saved.ok ? { ok: true, value: { id: saved.value.id, name: n.value } } : saved;
}

export type LandlordChoice = { id: string } | { newName: string };

export async function addBuilding(managerId: string, landlord: LandlordChoice, form: BuildingForm): Promise<Saved<{ id: string }> | Problem> {
  const r = await ready(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  const b = checkBuilding(form);
  if (!b.ok) return b;
  let ownerId: string;
  if (landlord && "newName" in landlord) {
    const added = await addLandlord(managerId, landlord.newName);
    if (!added.ok) return { ...added, field: "landlord" };
    ownerId = added.value.id;
  } else if (landlord && typeof landlord.id === "string") {
    ownerId = landlord.id;
  } else return { ok: false, problem: "Pick a landlord.", field: "landlord" };
  return r.source.addProperty(r.user.orgId, { managerId: r.managerId, ownerId, ...b.value });
}

/** Give a job nobody has to one of its choices: the area vendor or the building's tech. The agents send it. */
export async function assignJob(managerId: string, jobKey: string, to: Pick<Assignee, "name" | "role">): Promise<Saved<{ name: string }>> {
  const r = await ready(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (typeof jobKey !== "string" || jobKey.length === 0 || jobKey.length > 200) return { ok: false, problem: "That job is not in the data." };
  if (!to || typeof to.name !== "string" || (to.role !== "vendor" && to.role !== "inHouse")) return { ok: false, problem: "Pick one of the choices shown." };
  return r.source.assignJob(r.user.orgId, { managerId: r.managerId, jobKey, to: { name: to.name, role: to.role }, by: r.user.name });
}

/** Ask the rent collection agent to remind one resident who owes, or everyone who owes under one landlord. */
export async function remindRent(managerId: string, who: RemindWho): Promise<Saved<{ done: string; asked: number }>> {
  const r = await ready(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (!who || (who.kind !== "resident" && who.kind !== "landlord") || typeof who.id !== "string" || !who.id || who.id.length > 200) return { ok: false, problem: "Pick someone who owes rent." };
  return r.source.remindRent(r.user.orgId, { managerId: r.managerId, who: { kind: who.kind, id: who.id }, by: r.user.name });
}

/** Ask whoever has a job for an update, when nobody has heard from them in days. The agents send it. */
export async function nudgeVendor(managerId: string, jobKey: string): Promise<Saved<{ done: string }>> {
  const r = await ready(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (typeof jobKey !== "string" || jobKey.length === 0 || jobKey.length > 200) return { ok: false, problem: "That job is not in the data." };
  return r.source.nudgeVendor(r.user.orgId, { managerId: r.managerId, jobKey, by: r.user.name });
}

const BILL_ACTIONS: BillAction[] = ["approve", "landlordApproved", "paid"];

/** One tap on a vendor bill: OK it, write down the landlord's yes, or mark it paid (paid in the bank or the PMS). */
export async function actOnBill(managerId: string, billKey: string, action: BillAction): Promise<Saved<{ done: string }>> {
  const r = await ready(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (typeof billKey !== "string" || billKey.length === 0 || billKey.length > 200) return { ok: false, problem: "That bill is not in the data." };
  if (!BILL_ACTIONS.includes(action)) return { ok: false, problem: "That is not something a bill can do." };
  return r.source.billAction(r.user.orgId, { managerId: r.managerId, billKey, action, by: r.user.name });
}

/** The most bills one "OK all" can cover. A town lists far fewer at a time. */
const MAX_BULK = 2000;

/** OK every bill in the list that is still waiting for the office's OK and within its landlord's limit. */
export async function approveBills(managerId: string, billKeys: string[]): Promise<Saved<{ approved: number; amount: number; skipped: number }>> {
  const r = await ready(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (!Array.isArray(billKeys) || billKeys.length === 0) return { ok: false, problem: "There are no bills to OK." };
  if (billKeys.length > MAX_BULK) return { ok: false, problem: `That is more than ${MAX_BULK.toLocaleString("en-US")} bills. OK them in smaller groups.` };
  if (!billKeys.every((k) => typeof k === "string" && k.length > 0 && k.length <= 200)) return { ok: false, problem: "Some of those bills are not in the data." };
  return r.source.approveBills(r.user.orgId, { managerId: r.managerId, billKeys, by: r.user.name });
}

/**
 * A landlord answers in their portal: yes, or call me first. Who they are comes from the server (landlordViewer); on demo
 * data it is the landlord picked with "View as".
 */
export async function answerAsLandlord(asOwner: string, askId: string, answer: "yes" | "callMe"): Promise<Saved<{ done: string }>> {
  if (await clientViewer()) return { ok: false, problem: NOT_FOR_CLIENTS };
  const v = await landlordViewer(asOwner);
  if (!v) return { ok: false, problem: "Sign in with the link your property manager sent you." };
  const off = await portalClosed(v.orgId, "landlord", v.ownerId);
  if (off) return { ok: false, problem: off };
  if (typeof askId !== "string" || askId.length === 0 || askId.length > 200) return { ok: false, problem: "This was already taken care of." };
  if (answer !== "yes" && answer !== "callMe") return { ok: false, problem: "Tap Yes, go ahead or Call me first." };
  const source = await getSource();
  return source.ownerAnswer(v.orgId, { ownerId: v.ownerId, askId, answer });
}

const VENDOR_STEPS: VendorStep[] = ["took", "cantDo", "booked", "onTheWay", "started", "needPart", "backOn", "finished", "bill"];

/** A vendor taps the next step on one of their jobs. Whose jobs they are is decided here, on the server. */
export async function stepAsVendor(asVendor: string, jobKey: string, step: VendorStep, more: { visit?: number; amount?: number; invoice?: string; photo?: string } = {}): Promise<Saved<{ done: string }>> {
  if (await clientViewer()) return { ok: false, problem: NOT_FOR_CLIENTS };
  const v = await vendorViewer(asVendor);
  if (!v) return { ok: false, problem: "Sign in with the link your property manager sent you." };
  const off = await portalClosed(v.orgId, "vendor", v.vendorId);
  if (off) return { ok: false, problem: off };
  if (typeof jobKey !== "string" || jobKey.length === 0 || jobKey.length > 200) return { ok: false, problem: "This job changed. Here are your jobs as they are now." };
  if (!VENDOR_STEPS.includes(step)) return { ok: false, problem: "Tap one of the buttons on the job." };
  const visit = typeof more?.visit === "number" ? more.visit : undefined;
  const amount = typeof more?.amount === "number" ? more.amount : undefined;
  const invoice = typeof more?.invoice === "string" ? more.invoice.slice(0, 200) : undefined;
  const photo = typeof more?.photo === "string" && MEDIA_ID.test(more.photo) ? more.photo : undefined;
  if (more?.photo !== undefined && !photo) return { ok: false, problem: "The photo of the bill did not come through. Take it again." };
  const source = await getSource();
  return source.vendorStep(v.orgId, { vendorId: v.vendorId, jobKey, step, visit, amount, invoice, photo });
}

/** A vendor picks how the agents reach them: text, email or both. */
export async function setAlertsAsVendor(asVendor: string, alerts: VendorAlerts): Promise<Saved<{ done: string }>> {
  if (await clientViewer()) return { ok: false, problem: NOT_FOR_CLIENTS };
  const v = await vendorViewer(asVendor);
  if (!v) return { ok: false, problem: "Sign in with the link your property manager sent you." };
  const off = await portalClosed(v.orgId, "vendor", v.vendorId);
  if (off) return { ok: false, problem: off };
  if (!VENDOR_ALERTS.includes(alerts)) return { ok: false, problem: "Pick text, email or both." };
  const source = await getSource();
  return source.vendorAlerts(v.orgId, { vendorId: v.vendorId, alerts });
}

const ASK_KINDS: ResidentAskKind[] = ["fix", "rent", "other", "emergency"];

/** A resident asks for something in their portal. Whose home it is is decided here, on the server. */
export async function askAsResident(asResident: string, about: ResidentAskKind, text: string, media: string[] = [], problem: string | null = null): Promise<Saved<{ done: string }>> {
  if (await clientViewer()) return { ok: false, problem: NOT_FOR_CLIENTS };
  const v = await residentViewer(asResident);
  if (!v) return { ok: false, problem: "Sign in with the link your property manager sent you." };
  const off = await portalClosed(v.orgId, "resident", v.residentId);
  if (off) return { ok: false, problem: off };
  if (!ASK_KINDS.includes(about)) return { ok: false, problem: "Pick what it is about." };
  if (typeof text !== "string") return { ok: false, problem: "Tell us what is going on, in a few words." };
  if (!Array.isArray(media) || media.length > 8 || !media.every((m) => typeof m === "string" && MEDIA_ID.test(m))) return { ok: false, problem: "A photo or video did not come through. Take it again." };
  // What it is, from the list only: a repair or an emergency. Anything else is left out, never guessed.
  const what = problem === null ? null : fixProblem(problem);
  if (problem !== null && (!what || (about !== "fix" && about !== "emergency"))) return { ok: false, problem: "Pick what needs fixing from the list." };
  const source = await getSource();
  return source.residentAsk(v.orgId, { residentId: v.residentId, about, text: text.slice(0, 2000), media, ...(what ? { problem: what.key } : {}) });
}

/**
 * The signed note for a live chat or call the resident is opening with one of their agents: who they are and their home, so the
 * agent need not ask (resident-note.ts). Made here on the server from the signed-in portal, never in the browser. null
 * when there is no shared secret yet, the agent is not theirs, or anything is missing: the chat then opens as before.
 */
export async function residentChatNote(asResident: string, agent: string): Promise<string | null> {
  if (await clientViewer()) return null;
  const v = await residentViewer(asResident);
  if (!v || typeof agent !== "string") return null;
  if (await portalClosed(v.orgId, "resident", v.residentId)) return null;
  const org = (await consoleSlugOf(v.orgId)) ?? ((process.env.PESTA_WORLD_DEMO_AGENTS_ORG ?? "").trim() || null);
  if (!org) return null;
  const mine = await residentTalkAgents(v.orgId);
  if (!mine.some((a) => (a.chatUrl || a.talkUrl) && a.name === agent)) return null;
  const source = await getSource();
  const portal = await source.residentPortal(v.orgId, v.residentId);
  if (!portal.ok) return null;
  const p = portal.value;
  const note = signResidentNote({ org, resident: { id: v.residentId, name: p.resident.name }, home: { address: p.home.address, unit: p.home.unit, city: p.home.city, state: p.home.state } });
  return note && noteFragment(note);
}

/** A resident adds words or photos to a request they already sent. Whose request it is is checked on the server. */
export async function addToResidentRequest(asResident: string, ref: string, text: string, media: string[] = []): Promise<Saved<{ done: string }>> {
  if (await clientViewer()) return { ok: false, problem: NOT_FOR_CLIENTS };
  const v = await residentViewer(asResident);
  if (!v) return { ok: false, problem: "Sign in with the link your property manager sent you." };
  const off = await portalClosed(v.orgId, "resident", v.residentId);
  if (off) return { ok: false, problem: off };
  if (typeof ref !== "string" || ref.length === 0 || ref.length > 200) return { ok: false, problem: "That request is not here any more. Send a new message instead." };
  if (typeof text !== "string") return { ok: false, problem: "Write what you want to add, or add a photo." };
  if (!Array.isArray(media) || media.length > 8 || !media.every((m) => typeof m === "string" && MEDIA_ID.test(m))) return { ok: false, problem: "A photo or video did not come through. Take it again." };
  // A request from a live chat is kept by the console: the words go there, onto the same work order.
  if (ref.startsWith("c:")) {
    if (media.length > 0) return { ok: false, problem: "Photos for this request go in the chat. Tap Chat and send them to the agent." };
    return addToLiveRequest(v.orgId, v.residentId, ref.slice(2), text);
  }
  const source = await getSource();
  return source.residentAddMore(v.orgId, { residentId: v.residentId, ref, text: text.slice(0, 2000), media });
}

// Pesta HQ. Only Pesta's own team (a platform admin) gets past hqViewer; on demo data anyone may look, labelled demo.
// A client signed in with their Pesta login may read only their own company's World with these (mayLookAt).
// Looking at a company's World from HQ only reads: there is no HQ way to assign, OK or add anything.

const HQ_ONLY = "Pesta HQ is for the Pesta team only.";
const plainId = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 200;

export async function loadNeedsAsHq(orgId: string, managerId: string): Promise<Loaded<NeedItem[]>> {
  if (!(await mayLookAt(orgId))) return { ok: false, missing: HQ_ONLY };
  if (!plainId(orgId) || !plainId(managerId)) return { ok: false, missing: "Pick a company and a property manager first." };
  const source = await getSource();
  return source.needs(orgId, managerId);
}

export async function loadBuildingAsHq(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>> {
  if (!(await mayLookAt(orgId))) return { ok: false, missing: HQ_ONLY };
  if (!plainId(orgId) || !plainId(propertyId)) return { ok: false, missing: "That building is not in the data." };
  const source = await getSource();
  return source.property(orgId, propertyId);
}

/** Turn a portal on or off for one company. Off takes effect at once: its pages show a note and its taps are refused. */
export async function switchPortal(orgId: string, portal: PortalKind, on: boolean): Promise<Saved<{ done: string }>> {
  const v = await hqViewer();
  if (!v) return { ok: false, problem: HQ_ONLY };
  if (!plainId(orgId)) return { ok: false, problem: "Pick a company first." };
  if (!PORTAL_KINDS.includes(portal) || typeof on !== "boolean") return { ok: false, problem: "Pick a portal and on or off." };
  const source = await getSource();
  return source.setPortal(orgId, { portal, on, by: v.name });
}

// People with access: the office gives a landlord, vendor or resident their portal, takes back an invite, or turns it
// off. Only the office: a landlord, vendor or resident signed in to their own portal never gets here.

const ACCESS_CHANGES: AccessChange[] = ["invite", "cancel", "off"];

/**
 * The office, for People with access. As ready(), but a real client's World may give its vendors access already: the
 * client signed in with their Pesta login, or the Pesta team setting it up from Pesta HQ. Nothing goes to the client's
 * property system; only World's own sign-in links change.
 */
async function accessReady(managerId: unknown) {
  const user = await getCurrentUser();
  if (user.portal) return { problem: OFFICE_ONLY } as const;
  if (!isConsoleOrg(user.orgId)) return ready(managerId);
  const client = await clientViewer();
  if (client && client.orgId !== user.orgId) return { problem: OFFICE_ONLY } as const;
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok || typeof managerId !== "string" || !managers.value.some((m) => m.id === managerId)) return { problem: "Pick a property manager first." } as const;
  return { user: { ...user, name: client ? "The office" : "The Pesta team" }, source, managerId } as const;
}

/** A sign-in link to show the office once, to send from their own phone. */
export interface LinkToSend {
  url: string;
  name: string;
  portal: PortalKind;
  days: number;
}

/** The office gives, takes back or turns off one person's access, for someone in this manager's town. With the sign-in
 *  on, giving access makes their one-time sign-in link, shown here once; taking back or turning off stops their links. */
export async function changeAccess(managerId: string, portal: PortalKind, personId: string, change: AccessChange): Promise<Saved<{ done: string; link: LinkToSend | null }>> {
  if ((await getCurrentUser()).portal) return { ok: false, problem: "Only the office can give access." };
  const r = await accessReady(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (!PORTAL_KINDS.includes(portal) || !ACCESS_CHANGES.includes(change) || !plainId(personId)) return { ok: false, problem: "Pick a person and what to do." };
  const links = portalLinksOn() && mayKeepLinks(r.user.orgId);
  const origin = links ? await ourOrigin() : null;
  if (links && change === "invite" && !origin) return { ok: false, problem: "World does not know its own web address yet, so it cannot make the link. Ask the Pesta team." };
  const saved = await r.source.setAccess(r.user.orgId, { managerId: r.managerId, portal, id: personId, change, by: r.user.name });
  if (!saved.ok || !links) return saved.ok ? { ok: true, value: { done: saved.value.done, link: null } } : saved;

  const store = linkStore();
  const now = Date.now();
  if (change !== "invite") {
    const stopped = await store.takeBack(r.user.orgId, portal, personId, change, now);
    return stopped.ok ? { ok: true, value: { done: saved.value.done, link: null } } : { ok: false, problem: stopped.problem };
  }
  const made = await store.create({ orgId: r.user.orgId, portal, personId, personName: saved.value.name, createdBy: r.user.name }, now);
  if (!made.ok) return made;
  return { ok: true, value: { done: `Here is ${whose(saved.value.name)} sign-in link. Send it to them from your phone.`, link: linkToSend(origin!, made.value) } };
}

/** A fresh sign-in link for someone whose invite is still waiting, when the first one got lost. The old one stops. */
export async function newPortalLink(managerId: string, portal: PortalKind, personId: string): Promise<Saved<{ done: string; link: LinkToSend | null }>> {
  const r = await accessReady(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (!PORTAL_KINDS.includes(portal) || !plainId(personId)) return { ok: false, problem: "Pick a person first." };
  if (!portalLinksOn() || !mayKeepLinks(r.user.orgId)) return { ok: false, problem: "Sign-in links are not switched on here yet." };
  const origin = await ourOrigin();
  if (!origin) return { ok: false, problem: "World does not know its own web address yet, so it cannot make the link. Ask the Pesta team." };
  const now = Date.now();
  const store = linkStore();
  const newest = await store.newest(r.user.orgId);
  if (!newest.ok) return { ok: false, problem: newest.missing };
  const last = newest.value.get(linkKey(portal, personId));
  if (!last || linkState(last, now).state !== "invited") return { ok: false, problem: "There is no invite waiting for this person. Give access first." };
  const made = await store.create({ orgId: r.user.orgId, portal, personId, personName: last.personName, createdBy: r.user.name }, now);
  if (!made.ok) return made;
  return { ok: true, value: { done: `Here is a new sign-in link for ${last.personName}. The old one does not work any more.`, link: linkToSend(origin, made.value) } };
}

function linkToSend(origin: string, made: { link: PortalLink; token: string }): LinkToSend {
  return { url: `${origin}/world/join/${made.token}`, name: made.link.personName, portal: made.link.portal, days: LINK_DAYS };
}

/** World's own web address, for the links: set (PESTA_WORLD_URL, or Render's), or on this computer the one asked. */
async function ourOrigin(): Promise<string | null> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return worldOrigin(`${h.get("x-forwarded-proto") ?? "http"}://${host}`);
}

// Leasing: Sarah answers people looking for a home and books showings; the office picks who shows a home Sarah could not
// book, writes down whether the visitor came, asks a showing agent to connect their calendar, and sets what Sarah tells
// callers it takes to rent. Only the office.

const SHOWING_ACTIONS: ShowingAction[] = ["give", "came", "noShow", "askFacts"];

/** The office, and only the office, for this manager's town. */
async function office(managerId: string) {
  return ready(managerId);
}

/** Pick who shows a home Sarah could not book, or write down whether the visitor came. */
export async function actOnShowing(managerId: string, key: string, action: ShowingAction, to?: string): Promise<Saved<{ done: string }>> {
  const r = await office(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (!plainId(key) || !SHOWING_ACTIONS.includes(action)) return { ok: false, problem: "This showing is not in the data." };
  if (action === "give" && (typeof to !== "string" || to.length === 0 || to.length > 120)) return { ok: false, problem: "Pick one of the choices shown." };
  return r.source.showingAction(r.user.orgId, { managerId: r.managerId, key, action, to: action === "give" ? to : undefined, by: r.user.name });
}

/** Ask a showing agent to connect their calendar. The console sends them the link. */
export async function askForCalendar(managerId: string, agentId: string): Promise<Saved<{ done: string }>> {
  const r = await office(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (!plainId(agentId)) return { ok: false, problem: "This showing agent is not in this town." };
  return r.source.calendarLink(r.user.orgId, { managerId: r.managerId, agentId, by: r.user.name });
}

/** Change what Sarah tells callers it takes to rent here. */
export async function saveLeasingRules(managerId: string, rules: Pick<LeasingRules, "income" | "deposit" | "pets">): Promise<Saved<{ done: string }>> {
  const r = await office(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  if (!rules || typeof rules !== "object") return { ok: false, problem: "Pick one of the choices for each rule." };
  return r.source.setLeasingRules(r.user.orgId, { managerId: r.managerId, rules: { income: rules.income, deposit: rules.deposit, pets: rules.pets }, by: r.user.name });
}

/** Take a caller from the agent ("I'll take it"), or give them back. The demo's office, or a real client's own office
 *  signed in with their Pesta login. The Pesta team looking at a client's World from Pesta HQ only reads it. */
export async function saveHandoff(managerId: string, caller: string, take: boolean): Promise<Saved<{ done: string; move: HandoffMove }>> {
  if (typeof managerId !== "string" || managerId.length > 200) return { ok: false, problem: "Pick a property manager first." };
  const client = await clientViewer();
  if (client) return (await getSource()).setHandoff(client.orgId, { managerId, caller, take, by: "Your office" });
  const r = await office(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  return r.source.setHandoff(r.user.orgId, { managerId: r.managerId, caller, take, by: r.user.name });
}

/** The office writes what is right after an agent got something wrong in one talk (fact-fix.ts). Same rule as
 *  saveHandoff: the demo's office, or a real client's own office; the Pesta team from Pesta HQ only reads. */
export async function saveFactFix(managerId: string, caller: string, right: string): Promise<Saved<{ done: string; fix: FactFix }>> {
  if (typeof managerId !== "string" || managerId.length > 200) return { ok: false, problem: "Pick a property manager first." };
  if (typeof caller !== "string" || typeof right !== "string" || right.length > 2000) return { ok: false, problem: "That did not go through. Reload the page." };
  const client = await clientViewer();
  if (client) return (await getSource()).fixFact(client.orgId, { managerId, caller, right, by: "Your office" });
  const r = await office(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  return r.source.fixFact(r.user.orgId, { managerId: r.managerId, caller, right, by: r.user.name });
}

/**
 * Save who gets the emergency call in one manager's town (on-call.ts). The demo's office, or a real client's own office
 * signed in with their Pesta login. The Pesta team looking at a client's World from Pesta HQ only reads it.
 */
export async function saveOnCall(managerId: string, list: OnCallList): Promise<Saved<{ done: string; view: OnCallView }>> {
  if (typeof managerId !== "string" || managerId.length > 200) return { ok: false, problem: "Pick a property manager first." };
  const client = await clientViewer();
  if (client) return (await getSource()).setOnCall(client.orgId, { managerId, list, by: "Your office" });
  const r = await office(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  return r.source.setOnCall(r.user.orgId, { managerId: r.managerId, list, by: r.user.name });
}

/** Bring the voice console's new calls into World's log. Office only; World only reads from the console. */
export async function pullConsoleCalls(managerId: string): Promise<Saved<ConsolePull>> {
  const r = await office(managerId);
  if ("problem" in r) return { ok: false, problem: r.problem ?? "" };
  return r.source.pullConsole(r.user.orgId);
}

// Leasing moves in a client's World (leasing-moves.ts): the client company, signed in with their Pesta login, writes
// down what happened with a prospect. Only their own company, only with a database to keep it (moves-store.ts). Pesta
// HQ only looks.

/** Add one update to a prospect, and get back everything the office has said about them now. */
/** `seenStageAt` is when the stage on the office's screen was set. If someone else has moved the prospect since, the
 *  stage is not changed, so an old screen never undoes newer work. */
/** One call of the client in full: what was said and the recording. The office of a client's World only. */
export async function callWords(callId: string): Promise<Loaded<CallWords>> {
  const user = await getCurrentUser();
  if (user.portal || !isConsoleOrg(user.orgId)) return { ok: false, missing: "This is for the office only." };
  if (typeof callId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(callId)) return { ok: false, missing: "That call is not in the list any more. Reload the page." };
  return (await getSource()).clientCall(user.orgId, callId);
}

/** The company's showing team: who shows homes, and whose calendar the leasing agent books into. Two moves, kept forever. */
export async function saveShowingTeam(people: string[], calendarOwner: string | null): Promise<Saved<ShowingTeam>> {
  // The company's own office, or the Pesta team setting up the client World it has open.
  const client = await clientViewer();
  const user = client ? null : await getCurrentUser();
  // Only a Pesta team session opens a client's World from HQ (current-user.ts): a client's own session is read above.
  const hq = !!user && !user.portal && isConsoleOrg(user.orgId);
  const me = client ?? (hq ? { orgId: user!.orgId } : null);
  if (!me) return { ok: false, problem: "Only the company's own office can change this." };
  const store = movesStore();
  if (!store) return { ok: false, problem: "Saving updates is not switched on yet. Ask the Pesta team." };
  const team = checkTeam(people, calendarOwner);
  if (!team.ok) return team;
  const before = await store.list(me.orgId);
  if (!before.ok) return { ok: false, problem: "World could not read your team just now. Try again in a minute." };
  const now = showingTeam(before.value);
  if (now.people.join(",") !== team.value.people.join(",")) {
    const r = await store.add(me.orgId, { prospect: TEAM_PEOPLE, kind: "shownBy", value: team.value.people.join(", ") });
    if (!r.ok) return r;
  }
  if (now.calendarOwner !== team.value.calendarOwner) {
    const r = await store.add(me.orgId, { prospect: TEAM_CALENDAR, kind: "shownBy", value: team.value.calendarOwner ?? "" });
    if (!r.ok) return r;
  }
  return { ok: true, value: team.value };
}

/** Pesta HQ: who manages a client company, a name and a title each. The Pesta team only, for a client HQ shows. Kept
 *  with the company's saved moves; a list equal to the one saved is not saved again. */
export async function saveCompanyManagers(slug: string, managers: CompanyManager[]): Promise<Saved<CompanyManager[]>> {
  if (!(await teamSession())) return { ok: false, problem: "Only the Pesta team can change this." };
  if (typeof slug !== "string" || !(await consoleClientSlugs()).includes(slug)) return { ok: false, problem: "This client is not one Pesta HQ shows." };
  const store = movesStore();
  if (!store) return { ok: false, problem: "Saving is not switched on yet." };
  const list = checkManagers(managers);
  if (!list.ok) return list;
  const orgId = `console-${slug}`;
  const before = await store.list(orgId);
  if (!before.ok) return { ok: false, problem: "World could not read who manages this company just now. Try again in a minute." };
  const value = JSON.stringify(list.value);
  if (JSON.stringify(managersOf(before.value)) === value) return { ok: true, value: list.value };
  const r = await store.add(orgId, { prospect: MANAGERS_KEY, kind: "shownBy", value });
  return r.ok ? { ok: true, value: list.value } : r;
}

export async function saveLeasingMove(prospect: string, kind: MoveKind, value: string, seenStageAt: string | null = null): Promise<Saved<OfficeView>> {
  const me = await clientViewer();
  if (!me) return { ok: false, problem: "Only the company's own office can change this." };
  const store = movesStore();
  if (!store) return { ok: false, problem: "Saving updates is not switched on yet. Ask the Pesta team." };
  if (!prospectKeyOk(prospect)) return { ok: false, problem: "That prospect is not in the list any more. Reload the page." };
  const move = checkMove(kind, value);
  if (!move.ok) return move;
  if (move.kind === "stage") {
    const before = await store.list(me.orgId);
    if (!before.ok) return { ok: false, problem: "World could not check this prospect just now. Try again in a minute." };
    const now = officeViews(before.value).get(prospect)?.stageAt ?? null;
    if (now && (!seenStageAt || now > seenStageAt)) return { ok: false, problem: "Someone in your office just changed this prospect. Reload the page to see it." };
  }
  const saved = await store.add(me.orgId, { prospect, kind: move.kind, value: move.value });
  if (!saved.ok) return saved;
  const all = await store.list(me.orgId);
  return { ok: true, value: (all.ok ? officeViews(all.value).get(prospect) : null) ?? officeViews([saved.value]).get(prospect)! };
}

/** A client's office asks the leasing agent to find out the facts still missing before a booked tour (console ask 37).
 *  Kept until the console collects it; the agent gets in touch with the person before the tour. */
export async function askForTourFacts(callId: string, missing: string[]): Promise<Saved<{ at: string }>> {
  const me = await clientViewer();
  if (!me) return { ok: false, problem: "Only the company's own office can ask for this." };
  const store = factAskStore();
  if (!store) return { ok: false, problem: "Saving updates is not switched on yet. Ask the Pesta team." };
  if (!prospectKeyOk(callId)) return { ok: false, problem: "That tour is not in the list any more. Reload the page." };
  const keys = askedFacts(missing);
  if (!keys) return { ok: false, problem: "Nothing is missing on this tour." };
  const before = await store.list(me.orgId);
  if (!before.ok) return { ok: false, problem: "World could not check this tour just now. Try again in a minute." };
  const already = before.value.find((a) => a.callId === callId);
  if (already) return { ok: true, value: { at: already.at } };
  const saved = await store.add(me.orgId, { callId, missing: keys });
  return saved.ok ? { ok: true, value: { at: saved.value.at } } : saved;
}

/** Pesta HQ's importer: a Google Sheet a client shared by link. Team only; the sheet is read, never kept. */
export async function readImportSheet(link: string): Promise<Loaded<SheetFile>> {
  if (typeof link !== "string" || link.length > 2000) return { ok: false, missing: "That is not a Google Sheets link." };
  if (!(await hqViewer()) || !(await teamSession())) return { ok: false, missing: "The importer is for the Pesta team only." };
  return (await getSource()).importSheet(link);
}

/**
 * The real map: the office taps its building, and World keeps that outline and height for the real map and the board.
 * The company's own office, or the Pesta team setting up the client World it has open. Only World's map changes: the
 * company's data in the voice console is never touched.
 */
/** The office sets how many floors one of its buildings has, for its shape on the map and the board. */
export async function setRealFloors(buildingId: string, floors: number): Promise<Saved<{ done: string }>> {
  const client = await clientViewer();
  const user = client ? null : await getCurrentUser();
  const hq = !!user && !user.portal && isConsoleOrg(user.orgId);
  const me = client ?? (hq ? { orgId: user!.orgId } : null);
  if (!me) return { ok: false, problem: "Only the company's own office can change this." };
  if (typeof buildingId !== "string" || buildingId.length === 0 || buildingId.length > 200 || typeof floors !== "number") return { ok: false, problem: "Pick a number of floors." };
  const source = await getSource();
  const managers = await source.managers(me.orgId);
  if (!managers.ok) return { ok: false, problem: managers.missing };
  for (const m of managers.value) {
    const town = await source.town(me.orgId, m.id);
    const b = town.ok ? town.value.buildings.find((x) => x.id === buildingId) : undefined;
    if (!b) continue;
    const kept = await keepFloors(b, floors);
    return kept.ok ? { ok: true, value: { done: `Kept: ${floors} ${floors === 1 ? "floor" : "floors"}.` } } : kept;
  }
  return { ok: false, problem: "That building is not in this company's data." };
}

/** The office sets the form of one of its building's roofs, for its shape on the board. */
export async function setRealRoof(buildingId: string, form: RoofForm): Promise<Saved<{ done: string }>> {
  const client = await clientViewer();
  const user = client ? null : await getCurrentUser();
  const hq = !!user && !user.portal && isConsoleOrg(user.orgId);
  const me = client ?? (hq ? { orgId: user!.orgId } : null);
  if (!me) return { ok: false, problem: "Only the company's own office can change this." };
  if (typeof buildingId !== "string" || buildingId.length === 0 || buildingId.length > 200 || typeof form !== "string") return { ok: false, problem: "Pick a roof." };
  const source = await getSource();
  const managers = await source.managers(me.orgId);
  if (!managers.ok) return { ok: false, problem: managers.missing };
  for (const m of managers.value) {
    const town = await source.town(me.orgId, m.id);
    const b = town.ok ? town.value.buildings.find((x) => x.id === buildingId) : undefined;
    if (!b) continue;
    const kept = await keepRoof(b, form);
    return kept.ok ? { ok: true, value: { done: `Kept: ${ROOF_WORD[form]} roof.` } } : kept;
  }
  return { ok: false, problem: "That building is not in this company's data." };
}

const ROOF_WORD: Record<RoofForm, string> = { flat: "flat", pitched: "sloped", sawtooth: "sawtooth" };

export async function pickRealBuilding(buildingId: string, outline: Poly, height: number, parts: PickedPart[] = []): Promise<Saved<{ done: string }>> {
  const client = await clientViewer();
  const user = client ? null : await getCurrentUser();
  const hq = !!user && !user.portal && isConsoleOrg(user.orgId);
  const me = client ?? (hq ? { orgId: user!.orgId } : null);
  if (!me) return { ok: false, problem: "Only the company's own office can change this." };
  if (typeof buildingId !== "string" || buildingId.length === 0 || buildingId.length > 200 || !Array.isArray(outline) || typeof height !== "number" || !Array.isArray(parts)) return { ok: false, problem: "Tap a building on the map." };
  const source = await getSource();
  const managers = await source.managers(me.orgId);
  if (!managers.ok) return { ok: false, problem: managers.missing };
  for (const m of managers.value) {
    const town = await source.town(me.orgId, m.id);
    const b = town.ok ? town.value.buildings.find((x) => x.id === buildingId) : undefined;
    if (!b) continue;
    const where = (await realPositions(me.orgId, [b], { waitMs: 3000 }))[b.id];
    const kept = await keepPicked(b, outline, height, parts, { near: where?.at ?? null });
    return kept.ok ? { ok: true, value: { done: "Kept. This building now shows in its real shape on the map and the board." } } : kept;
  }
  return { ok: false, problem: "That building is not in this company's data." };
}
