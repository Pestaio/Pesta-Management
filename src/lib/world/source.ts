import type { MediaKind, MediaOwner } from "./media";
import "server-only";
import type { AgentResults, CallWords, ClientLeasingView, ConsoleClientPage, ConsoleClientProfile, HqClientCompany, HqHub, HqHubFilter, HqHubSort, HqReason, ConsoleClientCard, ConsolePull, ConsoleStatus, ListQuery, RemindWho, RentRoll, RentView, RepairList, ResidentList, VendorList, AccessChange, AccessState, Assignee, LeasingRules, LeasingView, ShowingAction, BillAction, HqCompany, PeopleAccess, OwnerPortal, PortalKind, ResidentAskKind, FixProblem, ResidentPortal, VendorAlerts, VendorPortal, VendorStep, BuildingDetail, NeedItem, PropertyKind, WorldManager, WorldTown } from "./model";
import type { SheetFile } from "./import/sheet-link";
import type { ReportData, ReportPeriod } from "./reports";
import type { OnCallList, OnCallView } from "./on-call";
import type { ConversationsView, HandoffMove } from "./handoff";
import type { FactFix } from "./fact-fix";
import type { OutboxItem } from "./requests/outbox";
import type { ConsoleEvent } from "./requests/intake";

// The one door to data. The UI never calls Google or any API directly.
//   DemoSource:    made-up data for Pesta Property Management, until the contract files arrive (now)
//   FixtureSource: the template and the 25K demo JSON, writes in memory (now)
//   SheetSource:   a real Operations sheet over Sheets API v4, server only (next)
//   ConsoleSource: the console's own API and database (at merge)
// Every call takes orgId, so nothing has to be re-plumbed when real logins arrive.
//
// Reads for property, unit and feed, and every write, are added with the generated contract types
// (src/contracts/ops.ts), because their shapes are the sheet's own records.

/** A read either has the data or says plainly why not. Never a made-up stand-in. */
export type Loaded<T> = { ok: true; value: T } | { ok: false; missing: string };

/** A write either saved or says in plain words what to fix. */
export type Saved<T> = { ok: true; value: T } | { ok: false; problem: string };

export type IdTab = "owners" | "properties" | "units";

export interface NewOwner {
  managerId: string;
  name: string;
}

export interface NewProperty {
  managerId: string;
  ownerId: string;
  /** A landlord to add together with the building, in place of ownerId: both are saved, or neither. */
  newOwner?: string;
  address: string;
  city: string;
  /** Two letter state code. */
  state: string;
  zip: string;
  kind: PropertyKind;
  homes: number;
  /** How many of the homes have a resident now. The rest are for rent. */
  rented: number;
  yearBuilt: number | null;
}

export interface OpsSource {
  readonly name: "demo" | "fixture" | "sheet" | "console";
  /** Said on every screen when set, for example that the data is made up. */
  readonly notice?: string;
  managers(orgId: string): Promise<Loaded<WorldManager[]>>;
  town(orgId: string, managerId: string): Promise<Loaded<WorldTown>>;
  /** One building's card details. */
  property(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>>;
  /** What in this manager's town needs someone now, most urgent first within each kind. */
  needs(orgId: string, managerId: string): Promise<Loaded<NeedItem[]>>;

  /** Writes. A source that cannot write yet says so (SheetSource until the console offers an ID endpoint). */
  readonly canWrite: boolean;
  /** The next free ID for a tab. Never "last row + 1" on the client. */
  nextId(orgId: string, tab: IdTab): Promise<string>;
  addOwner(orgId: string, input: NewOwner): Promise<Saved<{ id: string }>>;
  /** Adds the property and its homes. */
  addProperty(orgId: string, input: NewProperty): Promise<Saved<{ id: string }>>;

  /**
   * One step from the Pesta voice console (see src/lib/world/requests/intake.ts). Kept in the request's log.
   * matched: the request was matched to a building by address and ZIP. duplicate: the same event came before.
   */
  recordConsoleEvent(orgId: string, event: ConsoleEvent): Promise<Saved<{ matched: boolean; duplicate: boolean }>>;

  /**
   * The office picks who fixes a job nobody has. Logged on the request, and put in the outbox for the console,
   * whose agents send the job. World itself never contacts the vendor or tech.
   */
  assignJob(orgId: string, input: { managerId: string; jobKey: string; to: Pick<Assignee, "name" | "role">; by: string }): Promise<Saved<{ name: string }>>;
  /**
   * One tap on a vendor bill: the office OKs it (within the landlord's limit), writes down that the landlord said yes
   * (over it), or marks it paid. Paying happens in the bank or the PMS, never here. Logged on the request; a paid bill
   * goes in the outbox so the agents tell the vendor.
   */
  billAction(orgId: string, input: { managerId: string; billKey: string; action: BillAction; by: string; role?: "office" | "landlord" }): Promise<Saved<{ done: string }>>;
  /**
   * OK many bills in one go: each one still has to be waiting for the office's OK and within its landlord's limit,
   * exactly as one tap would check. Bills that moved on since the list was read are skipped and counted.
   */
  approveBills(orgId: string, input: { managerId: string; billKeys: string[]; by: string }): Promise<Saved<{ approved: number; amount: number; skipped: number }>>;
  /**
   * The landlord portal: one landlord's own buildings, money and decisions. ownerId comes from the viewer on the server
   * (src/lib/world/viewer.ts), never from the browser alone.
   */
  ownerPortal(orgId: string, ownerId: string): Promise<Loaded<OwnerPortal>>;
  /** The landlord answers something only they can decide: yes, or call me first. Logged and put in the outbox. */
  ownerAnswer(orgId: string, input: { ownerId: string; askId: string; answer: "yes" | "callMe" }): Promise<Saved<{ done: string }>>;
  /**
   * The vendor portal: one vendor's jobs, bills and papers. vendorId comes from the viewer on the server
   * (src/lib/world/viewer.ts), never from the browser alone.
   */
  vendorPortal(orgId: string, vendorId: string): Promise<Loaded<VendorPortal>>;
  /** Every vendor the company works with, for the office (and, on demo data, the portal's "View as"). */
  vendors(orgId: string): Promise<Loaded<{ id: string; name: string; trade: string; city: string; managerId: string }[]>>;
  /**
   * The vendor taps the next step on one of their jobs. Only a step the job offers right now is taken; it is logged on
   * the job and put in the outbox. bill: amount in dollars, the invoice number if they have one, and a photo of the
   * bill if they took one (saveVendorMedia's id).
   */
  vendorStep(orgId: string, input: { vendorId: string; jobKey: string; step: VendorStep; visit?: number; amount?: number; invoice?: string | null; photo?: string | null }): Promise<Saved<{ done: string }>>;
  /**
   * The resident portal: one resident's own home, lease, rent and requests. residentId comes from the viewer on the
   * server (src/lib/world/viewer.ts), never from the browser alone.
   */
  residentPortal(orgId: string, residentId: string): Promise<Loaded<ResidentPortal>>;
  /** A few residents to look at the portal as. Demo data only: real residents sign in with their own link. */
  residents(orgId: string): Promise<Loaded<{ id: string; name: string; home: string; city: string | null; note: string; managerId: string }[]>>;
  /**
   * The resident asks for something: a repair, rent, a question, or an emergency. Logged as a new request on their home
   * and put in the outbox, where the agents pick it up. World answers nobody itself.
   */
  residentAsk(orgId: string, input: { residentId: string; about: ResidentAskKind; text: string; media?: string[]; problem?: FixProblem }): Promise<Saved<{ done: string }>>;
  /**
   * The resident adds words or photos to a request they already sent, like writing back to a person. It joins the same
   * request (its ref), goes to the same agent through the outbox, and shows in the request's story at once.
   */
  residentAddMore(orgId: string, input: { residentId: string; ref: string; text: string; media?: string[] }): Promise<Saved<{ done: string }>>;
  /**
   * A photo or short video a resident took for Mike, kept until they send their message (residentAsk's media). Its kind
   * comes from its bytes (media.ts). Only for a repair or an emergency: the message checks that.
   */
  saveResidentMedia(orgId: string, input: { residentId: string; bytes: Uint8Array }): Promise<Saved<{ id: string; kind: MediaKind }>>;
  /**
   * A photo of a vendor's bill, kept until they send the bill (vendorStep's photo). Photos only. The vendor covers any
   * bank or card number on it on their phone first (VendorJobs), and is told to.
   */
  saveVendorMedia(orgId: string, input: { vendorId: string; bytes: Uint8Array }): Promise<Saved<{ id: string }>>;
  /** One file, with whose it is: the office, the person who sent it and the console may open it, nobody else. */
  media(orgId: string, id: string): Promise<Loaded<{ type: string; bytes: Uint8Array; owner: MediaOwner }>>;
  /**
   * Every property management company on the platform. The one call without an orgId: it is for Pesta HQ only, and
   * only a platform admin's viewer reaches it (src/lib/world/viewer.ts).
   */
  companies(): Promise<Loaded<{ orgId: string; name: string }[]>>;
  /** One company as Pesta HQ sees it: each manager's town, what needs someone, money, the agents' week, portals. */
  hqCompany(orgId: string): Promise<Loaded<HqCompany>>;
  /** Which portals the company may hand out. Each starts on; Pesta HQ can turn one off. */
  portalsOn(orgId: string): Promise<Loaded<Record<PortalKind, boolean>>>;
  /** Pesta HQ turns a portal on or off for a company. Logged, with who did it. Off takes effect at once. */
  setPortal(orgId: string, input: { portal: PortalKind; on: boolean; by: string }): Promise<Saved<{ done: string }>>;
  /**
   * People with access, for one manager's town: every landlord and area vendor with where they stand, the residents who
   * were given access, and when `find` is set, residents whose name or street matches it (at most 12).
   */
  people(orgId: string, managerId: string, find: string | null): Promise<Loaded<PeopleAccess>>;
  /**
   * The PM gives access, takes back an invite not used yet, or turns access off, for one person in their town. Logged,
   * and put in the outbox. With the sign-in on, World then makes or stops the person's one-time sign-in link
   * (portal-access.ts), which the PM sends from their own phone. Gives back the person's name for that link.
   */
  setAccess(orgId: string, input: { managerId: string; portal: PortalKind; id: string; change: AccessChange; by: string }): Promise<Saved<{ done: string; name: string }>>;
  /** Where one person stands with their portal. Every portal page and tap checks it: when it is off, nothing goes through. */
  accessOf(orgId: string, portal: PortalKind, id: string): Promise<Loaded<AccessState>>;
  /**
   * Leasing for one manager's town: showings today and this week, showings Sarah could not book, people who asked and
   * have no showing yet, the showing agents and their calendars, the homes Sarah offers and the rules she tells callers.
   */
  leasing(orgId: string, managerId: string): Promise<Loaded<LeasingView>>;
  /** Leasing in a client's World, read live from the voice console. Only for a client's World (orgId console-...). */
  clientLeasing(orgId: string, managerId: string, period?: ReportPeriod): Promise<Loaded<ClientLeasingView>>;
  /** One call of a client in full (what was said and the recording), read from the voice console. */
  clientCall(orgId: string, callId: string): Promise<Loaded<CallWords>>;
  /**
   * The office acts on a showing: picks who shows a home Sarah could not book (one of its choices), or writes down
   * whether the visitor came. Logged on the request and put in the outbox; the console books and Sarah tells the visitor.
   */
  showingAction(orgId: string, input: { managerId: string; key: string; action: ShowingAction; to?: string; by: string }): Promise<Saved<{ done: string }>>;
  /** Ask a showing agent to connect their calendar. The console sends them its own sign-in link; World never sees it. */
  calendarLink(orgId: string, input: { managerId: string; agentId: string; by: string }): Promise<Saved<{ done: string }>>;
  /** Change what Sarah tells callers it takes to rent in this manager's buildings. Put in the outbox for the console. */
  setLeasingRules(orgId: string, input: { managerId: string; rules: Pick<LeasingRules, "income" | "deposit" | "pets">; by: string }): Promise<Saved<{ done: string }>>;
  /** Picks and paid bills the console has not collected yet, oldest first: everything after `since` (milliseconds, UTC). */
  /** The office's lists for one manager's town: searched, filtered by one chip and paged on the server. */
  residentList(orgId: string, managerId: string, q: ListQuery): Promise<Loaded<ResidentList>>;
  repairList(orgId: string, managerId: string, q: ListQuery): Promise<Loaded<RepairList>>;
  /** A real client's World answers with its rent roll (RentRoll): its copy keeps no payments. */
  rent(orgId: string, managerId: string, q: ListQuery): Promise<Loaded<RentView | RentRoll>>;
  /** Ask the rent collection agent to remind one resident who owes, or everyone who owes under one landlord. Waits in the
   *  outbox for the console. Someone asked in the last 3 days is not asked again. */
  /** Ask whoever has a job for an update. Only a job with no news, and not twice in a day. Waits in the outbox. */
  nudgeVendor(orgId: string, input: { managerId: string; jobKey: string; by: string }): Promise<Saved<{ done: string }>>;
  /** How a vendor wants the agents to reach them. Waits in the outbox for the console. */
  vendorAlerts(orgId: string, input: { vendorId: string; alerts: VendorAlerts }): Promise<Saved<{ done: string }>>;
  remindRent(orgId: string, input: { managerId: string; who: RemindWho; by: string }): Promise<Saved<{ done: string; asked: number }>>;
  vendorList(orgId: string, managerId: string, q: ListQuery): Promise<Loaded<VendorList>>;
  /** Everyone who talked with the agents lately, with who holds each conversation (handoff.ts). With a period (the
   *  reports), everyone in it, not only the newest. */
  conversations(orgId: string, managerId: string, period?: ReportPeriod): Promise<Loaded<ConversationsView>>;
  /** A person takes a caller from the agent (take), or gives them back. Kept, and put out for the console. */
  setHandoff(orgId: string, input: { managerId: string; caller: string; take: boolean; by: string }): Promise<Saved<{ done: string; move: HandoffMove }>>;
  /** The newest step of every caller of one company, for the voice console to collect. */
  handoffs(orgId: string): Promise<Loaded<HandoffMove[]>>;
  /** The office writes what is right after an agent got something wrong in one talk (fact-fix.ts). Kept, and put out
   *  for the console. */
  fixFact(orgId: string, input: { managerId: string; caller: string; right: string; by: string }): Promise<Saved<{ done: string; fix: FactFix }>>;
  /** One company's fixes, newest first, for the voice console to collect. */
  factFixes(orgId: string): Promise<Loaded<FactFix[]>>;
  /** Who gets the emergency call in one manager's town, in order (on-call.ts). null list: none saved yet. */
  onCall(orgId: string, managerId: string): Promise<Loaded<OnCallView>>;
  /** The newest emergency call list of every town of one company, for the voice console to collect. */
  onCallLists(orgId: string): Promise<Loaded<{ managerId: string; list: OnCallList; by: string; at: string }[]>>;
  /** Save the town's emergency call list. Kept, and put in the outbox for the console, which does the calling. */
  setOnCall(orgId: string, input: { managerId: string; list: OnCallList; by: string }): Promise<Saved<{ done: string; view: OnCallView }>>;
  /** Every home and every repair of one manager's town, for the office's reports (reports.ts). All of them, not a page. */
  reportData(orgId: string, managerId: string): Promise<Loaded<ReportData>>;
  /** What the agents did for one manager's town in the last seven days, counted from each request's own times. With a
   *  period (the reports), over that period. */
  agentResults(orgId: string, managerId: string, period?: ReportPeriod): Promise<Loaded<AgentResults>>;
  outbox(orgId: string, since: number): Promise<Loaded<OutboxItem[]>>;
  /** The link to the voice console's MCP server: connected or not, and the console's own week. Times in the manager's town. */
  consoleStatus(orgId: string, managerId: string): Promise<Loaded<ConsoleStatus>>;
  /** Brings the console's new calls into World's log, read only on the console's side. */
  pullConsole(orgId: string): Promise<Saved<ConsolePull>>;
  /** Pesta HQ only: the real client companies, read live from the voice console. Empty until set up and signed in. */
  /** One page of the real clients, searched by name. Only that page is read from the console. */
  consoleClients(q?: { query?: string; page?: number }): Promise<Loaded<ConsoleClientPage>>;
  /** Pesta HQ only: one client company in full, read live from the voice console. */
  consoleClient(slug: string): Promise<Loaded<ConsoleClientProfile>>;
  /** Pesta HQ only: one client company's section in the company list: who manages it, its World and its week. */
  consoleCompany(slug: string): Promise<HqClientCompany>;
  /** Pesta HQ's control center: totals over every client and one page of the list (console/hub.ts). */
  consoleHub(q: { query?: string; filter?: HqHubFilter; sort?: HqHubSort; page?: number }): Promise<HqHub>;
  /** One client's row in that list: its card and why it needs someone. */
  consoleCard(slug: string): Promise<{ card: ConsoleClientCard; reasons: HqReason[] }>;
  /** Pesta HQ's importer: a Google Sheet a client shared by link, as a file the browser reads (import/sheet-link.ts). */
  importSheet(link: string): Promise<Loaded<SheetFile>>;
}

export async function getSource(): Promise<OpsSource> {
  const { FixtureSource } = await import("./fixture-source");
  const fixture = new FixtureSource();
  if (fixture.ready()) return fixture;
  const { DemoSource } = await import("./demo-source");
  return new DemoSource();
}
