import type { RealShape } from "./geo/find-building";
// The town as the board sees it. This is a view model: it holds no sheet column names and no status words.
// Sources (FixtureSource now, SheetSource and ConsoleSource later) map their rows into it in src/lib/world/map/.

import type { MediaView } from "./media";
import type { LeadStatus } from "@/contracts/ops";
import type { OfficeView } from "./leasing-moves";

/** How a unit shows as a window. "unknown" means the data has no usable status: shown as missing, never guessed. */
export type WindowState = "occupied" | "forRent" | "movingIn" | "down" | "unknown";

export const WINDOW_STATES: readonly WindowState[] = ["occupied", "forRent", "movingIn", "down", "unknown"];

/** One character per window state, so a building's windows travel to the browser as one short string. */
export const WINDOW_CODE: Record<WindowState, string> = { occupied: "o", forRent: "r", movingIn: "m", down: "d", unknown: "u" };
export const CODE_WINDOW: Record<string, WindowState> = { o: "occupied", r: "forRent", m: "movingIn", d: "down", u: "unknown" };
/**
 * The windows of a building whose number of homes the data does not give (a client's World read from the voice
 * console). The board draws the smallest building; every count that takes it in says how many buildings it leaves out.
 */
export const HOMES_NOT_KNOWN = "?";

/**
 * The group a client's World puts buildings in while their landlords are not in the voice console. It is shown as a
 * group, but it is no landlord: counts of landlords leave it out.
 */
export const NO_LANDLORD = "no-landlord";

/** How many real landlords a town has: the group of buildings with no landlord yet is not one. */
export const landlordCount = (districts: { id: string }[]) => districts.filter((d) => d.id !== NO_LANDLORD).length;

/**
 * What kind of property it is, as the data says. null when the data does not say: the board then draws it by door count
 * alone and the card says the type is missing, never a guess. The sheet's own words map to these in src/lib/world/map/.
 */
export type PropertyKind = "singleFamily" | "smallMultifamily" | "townhomes" | "multifamily";

export const KIND_LABEL: Record<PropertyKind, string> = {
  singleFamily: "Single family",
  smallMultifamily: "Duplex to fourplex",
  townhomes: "Townhomes",
  multifamily: "Multifamily",
};

/**
 * How a building is drawn. Picked from the kind and the door count, so the size on the board always matches the doors:
 * house (1 door), plex (2 to 4), row (townhomes), walkup (up to 4 floors), midrise (5 to 12), highrise (13 and up).
 */
export type Archetype = "house" | "plex" | "row" | "walkup" | "midrise" | "highrise";

export interface WorldBuilding {
  id: string;
  districtId: string;
  kind: PropertyKind | null;
  /** Street address as written in the data. */
  address: string;
  /** The building's own name ("The Harbor"), when the data gives one. Shown before the address (building-name.ts). */
  name?: string | null;
  /** Where it is, as the data has it. Any part can be missing. */
  place: Place;
  /** One character per unit, in unit order: see WINDOW_CODE. */
  windows: string;
  /** Year built, when the data has it. */
  yearBuilt: number | null;
  /** Its real outline (meters around its middle, x east, y south) and height, from the map, when found (geo/footprint.ts).
   *  The board then draws this in place of the generic shape. */
  realShape?: RealShape | null;
}

export interface Place {
  city: string | null;
  /** Two letter state code. */
  state: string | null;
  zip: string | null;
  /** Exact position, only when the data (or a geocode stored in it) has one. */
  lat: number | null;
  lng: number | null;
}

export const NO_PLACE: Place = { city: null, state: null, zip: null, lat: null, lng: null };

export interface WorldDistrict {
  id: string;
  /** The landlord's display name. */
  name: string;
  buildingIds: string[];
}

export interface WorldManager {
  id: string;
  name: string;
}

export interface WorldTown {
  orgId: string;
  /** The town's manager. For the company view this is the company itself. */
  manager: WorldManager;
  /** IANA time zone of the town, when the data has it. Drives day and night. */
  timeZone: string | null;
  districts: WorldDistrict[];
  buildings: WorldBuilding[];
}

/** unsure: buildings counted in whose number of homes is not known. A count shown must say it leaves them out, and with no homes at all it is not known. */
export type WindowCounts = Record<WindowState, number> & { total: number; unsure: number };

export function countWindows(windows: string): WindowCounts {
  if (windows === HOMES_NOT_KNOWN) return { ...EMPTY_COUNTS, unsure: 1 };
  const c: WindowCounts = { occupied: 0, forRent: 0, movingIn: 0, down: 0, unknown: 0, total: windows.length, unsure: 0 };
  for (let i = 0; i < windows.length; i++) c[CODE_WINDOW[windows[i]] ?? "unknown"]++;
  return c;
}

export function addCounts(a: WindowCounts, b: WindowCounts): WindowCounts {
  return {
    occupied: a.occupied + b.occupied,
    forRent: a.forRent + b.forRent,
    movingIn: a.movingIn + b.movingIn,
    down: a.down + b.down,
    unknown: a.unknown + b.unknown,
    total: a.total + b.total,
    unsure: a.unsure + b.unsure,
  };
}

export const EMPTY_COUNTS: WindowCounts = { occupied: 0, forRent: 0, movingIn: 0, down: 0, unknown: 0, total: 0, unsure: 0 };

/**
 * A building's card details: units and residents, leases, work orders, emergencies, rent ledger, recent activity.
 * Each part is a plain table the source fills from its own records, with words already in plain English. A part the
 * data does not have stays out of the list; the card then says what is missing. Never a made-up row.
 */
export interface DetailColumn {
  label: string;
  /** Numbers, amounts and dates: drawn in the number font and right aligned. */
  numeric?: boolean;
}

export interface DetailSection {
  key: "units" | "leases" | "workOrders" | "emergencies" | "rent" | "bills" | "showings" | "activity";
  title: string;
  columns: DetailColumn[];
  rows: { id: string; cells: (string | null)[] }[];
  /** What to say when there are no rows, for example "No open work orders". */
  empty: string;
  /** One short line under the title, for example the totals. */
  summary?: string;
}

/**
 * Requests: everything people ask for, however they ask, and everything done about it.
 * They come in through the Pesta voice console, where the agents answer every channel. The console sends one event per step
 * (src/lib/world/requests/intake.ts), so each request carries its whole log, from the first word to the resident being told.
 */
export type RequestChannel = "call" | "sms" | "email" | "webChat" | "portalChat" | "portalVoiceNote" | "portalPhoto";

export const CHANNEL_LABEL: Record<RequestChannel, string> = {
  call: "Phone call",
  sms: "Text message",
  email: "Email",
  webChat: "Website chat",
  portalChat: "Resident portal chat",
  portalVoiceNote: "Resident portal voice note",
  portalPhoto: "Resident portal photo",
};

export type RequestKind = "maintenance" | "emergency" | "leasing" | "rent" | "question" | "other";
export const REQUEST_KIND_LABEL: Record<RequestKind, string> = {
  maintenance: "Maintenance",
  emergency: "Emergency",
  leasing: "Leasing",
  rent: "Rent",
  question: "Question",
  other: "Other",
};

export type RequestStatus = "open" | "inProgress" | "done";
export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = { open: "Open", inProgress: "In progress", done: "Done" };

export interface RequestLogEntry {
  /** When, already in the town's local time and in plain words. */
  when: string;
  /** Who did it: "Joy, agent", "Coastline Plumbing", "Ava Chen, resident", "Pesta World". */
  who: string;
  what: string;
}

export interface RequestView {
  id: string;
  /** null when the console has not said yet. */
  channel: RequestChannel | null;
  kind: RequestKind;
  status: RequestStatus;
  /** One line: what it is about. */
  title: string;
  /** Who asked, as they gave it, with what they are ("resident", "new lead"). null when they did not say. */
  from: string | null;
  home: string | null;
  opened: string;
  /** What came with it: "2 photos", "Voice note", "Call recording". */
  media: string[];
  /** The photos and videos the resident sent Mike, to open. */
  files?: MediaView[];
  /** Where to open the photo of the vendor's bill, when they sent one with it. */
  billPhoto?: string;
  /** The resident's own key for a request they sent from their portal, so they can add to it later (residentAddMore). */
  ref?: string;
  /** Oldest first: the whole story. */
  log: RequestLogEntry[];
  /** An emergency too old to sound the alarm on the building card (a console call after EMERGENCY_HOURS). */
  quiet?: boolean;
  /** A job nobody has moved in longer than its stage allows: the office can ask whoever has it for an update. */
  nudge?: { jobKey: string; managerId: string; vendor: string; days: number; asked: string | null; canAsk: boolean };
}

/** Who works this building: the in-house team, and the vendors who cover its area (often for other landlords too). */
export interface TeamView {
  staff: { name: string; role: string }[];
  agents: { name: string; role: string }[];
  vendors: { name: string; trade: string; buildings: number; landlords: number }[];
}

export interface BuildingDetail {
  /** Newest first. */
  requests?: RequestView[];
  team?: TeamView;
  sections: DetailSection[];
  /** What the agents know about the building, sentence by sentence, from the client's fact sheets. */
  notes?: string[];
}

/**
 * Needs you now: the few things in a town a person has to act on, so a whole portfolio fits on one short list.
 * Each item is one plain sentence and one place to go.
 */
export type NeedKind = "emergency" | "nobodyOnIt" | "noNews" | "showing" | "landlordOk" | "billToOk" | "billToPay" | "rentOwed" | "noBuilding";
export const NEED_ORDER: NeedKind[] = ["emergency", "nobodyOnIt", "noNews", "showing", "landlordOk", "billToOk", "billToPay", "rentOwed", "noBuilding"];

/** How a vendor wants the office's alerts: new jobs, asks for an update, bills paid. The agents send them. */
export type VendorAlerts = "text" | "email" | "both";
export const VENDOR_ALERTS: VendorAlerts[] = ["text", "email", "both"];

/** What one tap does to a bill: the office OKs it, records that the landlord said yes, or records that it was paid. */
export type BillAction = "approve" | "landlordApproved" | "paid";

export interface NeedItem {
  id: string;
  kind: NeedKind;
  /** The building to open. null when the request could not be matched to one. */
  buildingId: string | null;
  address: string | null;
  /** One short sentence: what is wrong and what to do. */
  what: string;
  /** When it started, in the town's own time. */
  since: string;
  /** Bigger comes first within its group: days waiting, amount owed. */
  weight: number;
  /** For a job nobody has, or a showing nobody can do: who can take it, the best choice first. */
  choices?: Assignee[];
  /** The dollars at stake, when it is a cost or a bill. */
  amount?: number;
  /** One tap that settles this item, with the words for its button. */
  act?: { action: BillAction | "nudge"; label: string; note: string; amount?: number };
  /** For a job: what it is, for the agents who send it. trade is the console's trade key. */
  job?: { problem: string; home: string | null; trade: string | null };
}

/** Someone who can take a job: the area vendor for its trade, or the building's own tech. */
export interface Assignee {
  name: string;
  role: "vendor" | "inHouse";
  /** Under the name, in plain words: "Plumbing vendor for San Diego". */
  note: string;
  /** The button's words when "Give it to <name>" does not fit, for example "I will show it". */
  label?: string;
}

/**
 * Vendor bills. The words are the ones asked for in the Operations contract's Vendor Bills tab
 * (docs/console-asks.md item 8): Received, Approved, Paid, Disputed.
 */
export type BillStatus = "Received" | "Approved" | "Paid" | "Disputed";

/** One repair at a landlord's building, with its whole log in plain words. */
export interface OwnerJob {
  key: string;
  buildingId: string;
  address: string;
  /** null for a one-home building. */
  home: string | null;
  problem: string;
  /** A work order status word from the Operations template. */
  status: string;
  opened: string;
  days: number;
  /** Who is fixing it, or "Nobody yet". */
  who: string;
  log: RequestLogEntry[];
  /** Whoever has it has not moved it in longer than its stage allows. asked: when the office last asked them for an
   *  update ("Dec 19"); canAsk: false for a day after asking. */
  noNews?: { vendor: string; days: number; asked: string | null; canAsk: boolean };
}

/** Something only the landlord can decide: a repair cost or a vendor bill over their approval limit. */
export interface OwnerAsk {
  id: string;
  kind: "repair" | "bill";
  buildingId: string;
  address: string;
  what: string;
  amount: number;
  since: string;
  /** The landlord already asked for a call about it. */
  calledFor: boolean;
}

/**
 * The landlord portal: one landlord's own buildings, money and decisions, and nothing about anyone else.
 * Built on the server for that landlord only (docs/portals.md).
 */
export interface OwnerPortal {
  owner: { id: string; name: string };
  /** The property manager running the buildings. */
  manager: string;
  /** Approval limit in dollars. null: not in the data. */
  limit: number | null;
  month: string;
  asks: OwnerAsk[];
  rent: { due: number; collected: number; owed: number; homesOwing: number };
  homes: WindowCounts;
  bills: { toPay: number; paid: number; list: { vendor: string; job: string; address: string; amount: number; status: BillStatus; next: string }[] };
  buildings: { id: string; address: string; city: string | null; homes: number; occupied: number; due: number; owed: number; openRepairs: number }[];
  repairs: OwnerJob[];
}

/** What a vendor can tap on a job in their portal, in the order the work happens. */
export type VendorStep = "took" | "cantDo" | "booked" | "onTheWay" | "started" | "needPart" | "backOn" | "finished" | "bill";

/**
 * Where a job is, from the vendor's side. offered: sent to them, not taken yet. toBook: theirs, no visit yet.
 * waitingOwner: the landlord has to OK the cost first. toBill: finished, bill not sent yet.
 */
export type VendorStage = "offered" | "toBook" | "waitingOwner" | "booked" | "onTheWay" | "working" | "parts" | "toBill";

/** One button on a vendor's job. main: the one big next step; the rest are small. */
export interface VendorAction {
  step: VendorStep;
  label: string;
  main: boolean;
  /** booked: the visit time this button books. */
  visit?: number;
}

export interface VendorJob {
  key: string;
  address: string;
  city: string | null;
  /** The unit, or null for a single home. */
  home: string | null;
  problem: string;
  stage: VendorStage;
  /** The visit, in plain words ("Today 10 AM"), or null when none is booked. */
  visit: string | null;
  /** When the job came in. */
  opened: string;
  /** The resident's first name only. null when nobody lives there. */
  resident: string | null;
  /** Who to ask for at the building: its maintenance tech. */
  askFor: string;
  /** The property manager the job is for. */
  manager: string;
  actions: VendorAction[];
  /** The office asked for an update: "Dec 19". null when it has not. */
  asked: string | null;
}

export interface VendorPortal {
  vendor: { id: string; name: string; trade: string; city: string };
  company: string;
  /** null when the data does not keep them (a client's property system copy). */
  papers: {
    insurance: { until: string; state: "ok" | "soon" | "expired" };
    license: { until: string; state: "ok" | "soon" | "expired" };
  } | null;
  offered: VendorJob[];
  today: VendorJob[];
  /** Taken, with no visit booked yet: the vendor picks a time. */
  toBook: VendorJob[];
  toBill: VendorJob[];
  later: VendorJob[];
  /** Jobs finished in the last two weeks. */
  finished: number;
  /** How they want the agents to reach them. null: not picked yet (the agents use text and email). */
  alerts: VendorAlerts | null;
  /** null when the data does not keep bills (a client's property system copy). */
  bills: { toBePaid: number; paid: number; list: { key: string; job: string; address: string; amount: number; status: BillStatus; next: string }[] } | null;
  /**
   * A real client's vendor: their jobs as the voice console last copied the client's property system. Read only: the
   * vendor updates a job the way they do today, and the next copy brings it here. When set, the step lists are empty.
   */
  fromCopy?: { copy: ListCopy; open: VendorCopyJob[]; doneInAll: number };
}

/** One of a vendor's jobs from the client's property system copy. */
export interface VendorCopyJob {
  key: string;
  address: string;
  city: string | null;
  home: string | null;
  problem: string;
  /** The system's own status, in plain words: "New", "In progress", "Put off". */
  status: string;
  opened: string;
}

/** What a resident asks for in their portal. fix and emergency go to Mike, rent to Sarah, other to Joy. */
export type ResidentAskKind = "fix" | "rent" | "other" | "emergency";

/**
 * What a resident taps to say what needs fixing, so a photo opens a work order with a real name at once. Each is the
 * work order's problem, in the resident's words, and the trade that fixes it.
 */
export const FIX_PROBLEMS = [
  { key: "leak", words: "Water leak", trade: "plumbing" },
  { key: "clog", words: "Clogged drain or toilet", trade: "plumbing" },
  { key: "heat", words: "No heat or AC", trade: "hvac" },
  { key: "hotWater", words: "No hot water", trade: "plumbing" },
  { key: "power", words: "No power or lights", trade: "electrical" },
  { key: "appliance", words: "Broken appliance", trade: "appliance" },
  { key: "lock", words: "Door, lock or window", trade: "locks" },
  { key: "pests", words: "Bugs or pests", trade: "pest" },
  { key: "other", words: "Something else", trade: "handyman" },
] as const;
export type FixProblem = (typeof FIX_PROBLEMS)[number]["key"];
export const fixProblem = (key: string | null | undefined) => FIX_PROBLEMS.find((f) => f.key === key) ?? null;

/** One of the resident's own requests, with the steps they may see: never a cost, a bill or the landlord's answer. */
export interface ResidentRequest {
  key: string;
  title: string;
  kind: RequestKind;
  status: RequestStatus;
  opened: string;
  /** How it came in, in words ("Resident portal chat"). null when the console has not said. */
  channel: string | null;
  steps: RequestLogEntry[];
  /** What happens next, when the request is still open and that is known. */
  next: string | null;
  /** The photos and videos they sent Mike with it. */
  files?: MediaView[];
  /** Set while it is still open and the resident sent it from the portal: they can add words or photos to it. */
  ref: string | null;
  /** true when only words can be added: a request from a live chat, kept by the console, which takes words only. */
  textOnly?: boolean;
}

/** The resident portal: one resident's own home, lease, rent and requests. Never another resident, the landlord's money or vendor bills. */
export interface ResidentPortal {
  resident: { id: string; name: string; first: string };
  company: string;
  home: { address: string; city: string | null; state: string | null; unit: string | null; beds: number };
  /** true when the lease starts in the future. */
  movingIn: boolean;
  lease: { start: string; end: string; rent: number; daysLeft: number } | null;
  /** The signed lease agreement, as a link to the document where the property manager keeps it. null when the data has none. */
  agreementUrl: string | null;
  /** This month's rent. null before the lease starts. */
  rent: { month: string; due: number; paid: number; balance: number; lastPaid: string | null } | null;
  /** Rent paid, newest first, at most 12 months: the month, the amount and the day it came in. Empty when none. */
  payments: { month: string; paid: number; on: string | null }[];
  /** The property manager's own payment page. World never takes a payment. null when it is not linked. */
  payUrl: string | null;
  /** The after-hours number Mike answers. null when the console has not given it. */
  afterHours: string | null;
  contacts: { name: string; role: string }[];
  open: ResidentRequest[];
  done: ResidentRequest[];
  /** Their building, to draw it for them as the office board does. null when the data does not say which it is. */
  building: ResidentBuilding | null;
}

/**
 * What a resident's portal needs to draw their own building: its size and where it is, never another home's state.
 * The page adds its real shape and its place on the real map, when the map has them (geo/resident-look.ts).
 */
export interface ResidentBuilding {
  id: string;
  name: string | null;
  kind: PropertyKind | null;
  address: string;
  place: Place;
  /** How many homes it has, as the data gives them. */
  homes: number;
  /** Which of them is theirs, in the data's unit order. null when the data does not say. */
  mine: number | null;
}

/** The portals a property management company can hand out. Pesta HQ can turn each one off for a company. */
export type PortalKind = "landlord" | "vendor" | "resident";
export const PORTAL_KINDS: PortalKind[] = ["landlord", "vendor", "resident"];

/** One property manager's town, as Pesta HQ sees it: size, what needs someone, money, and the agents' week. */
export interface HqTown {
  managerId: string;
  manager: string;
  landlords: number;
  buildings: number;
  homes: WindowCounts;
  /** Needs you now, by group, as the PM sees them. */
  needs: Record<NeedKind, number>;
  /** Vendor bills past their due date and not paid yet. */
  billsLate: number;
  rent: { due: number; paid: number; homesOwing: number };
  /** Requests that came in over the last seven days, and how many each agent worked on. */
  week: { requests: number; joy: number; sarah: number; mike: number };
}

/** A property management company, as Pesta HQ sees it. Never a Pesta or plan price. */
export interface HqCompany {
  orgId: string;
  name: string;
  towns: HqTown[];
  /** Requests from the console that matched no building, for the whole company. */
  unmatched: number;
  /** When the Pesta voice console last sent anything, in words ("12 min ago"). null when it never has. */
  lastHeard: string | null;
  portals: Record<PortalKind, boolean>;
  /** How many people have each portal, and how many invites are still on their way. */
  people: Record<PortalKind, { active: number; invited: number }>;
  /** Who turned which portal on or off, newest first. */
  log: { when: string; who: string; what: string }[];
}

/**
 * Where one person stands with their portal. The PM gives access; the agents send the invite from the console; the person
 * signs in once with it. "off" ends it at once, and every tap they make after that is refused on the server.
 */
export type AccessState = "none" | "invited" | "active" | "off";
/** A name's possessive in plain English: "Owen Castillo's", "Bluebird Rentals'". */
export const whose = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);
/** What the PM can do: give access (or give it again), take back an invite not used yet, or turn access off. */
export type AccessChange = "invite" | "cancel" | "off";

/** One landlord, vendor or resident in the PM's People with access, and where they stand. */
export interface AccessPerson {
  kind: PortalKind;
  id: string;
  name: string;
  /** What ties them to this town, in words: "12 buildings", "Plumbing in Irvine", "4510 Oak Dr, Unit 3, Irvine". */
  about: string;
  state: AccessState;
  /** When they got to this state, in words, or null when nothing ever changed. */
  since: string | null;
}

/** People with access, for one property manager's town. */
export interface PeopleAccess {
  managerId: string;
  manager: string;
  /** The company's portal switches from Pesta HQ. A portal that is off can not be given to anyone. */
  portals: Record<PortalKind, boolean>;
  landlords: AccessPerson[];
  vendors: AccessPerson[];
  /** Only residents who were ever given access: a town has thousands of homes, so the rest are found by search. */
  residents: AccessPerson[];
  /** Homes in the town where someone lives. */
  lived: number;
  /** What a search for a resident found, or null when nothing was searched. At most 12. */
  found: AccessPerson[] | null;
  /** Who gave or took access, newest first. */
  log: { when: string; who: string; what: string }[];
  /** Portals whose people are not in the data yet, with why: their tab says so instead of a list. */
  waiting?: Partial<Record<PortalKind, string>>;
  /** What a portal gives, when it is not the full one (a client's vendors see their jobs only). */
  what?: Partial<Record<PortalKind, string>>;
}

/**
 * Leasing: people who do not live here yet call or write to Sarah, the leasing agent, from outside (the company's
 * website chat, its phone line, email, text). Sarah answers what is open, the rent, what it takes to qualify, and books
 * a showing in the calendar of whoever shows the home. The console holds the calendars and books; World shows it all
 * and keeps the office's decisions (docs/console-asks.md item 12).
 */
export type CalendarKind = "google" | "microsoft" | "apple" | "calendly";
export const CALENDAR_WORD: Record<CalendarKind, string> = { google: "Google Calendar", microsoft: "Outlook", apple: "Apple Calendar", calendly: "Calendly" };

/** Where a showing agent's calendar stands. connected: Sarah books them. linkSent: asked to connect, not yet. none: Sarah cannot book them. */
export type CalendarState = "connected" | "linkSent" | "none";

/** Someone who shows homes: the company's leasing staff for an area. */
export interface ShowingAgent {
  id: string;
  name: string;
  role: string;
  /** The cities they show homes in. */
  area: string[];
  /** Buildings they show for in this town. */
  buildings: number;
  calendar: { kind: CalendarKind | null; state: CalendarState; since: string | null };
  /** Showings booked with them today, and over the next six days. */
  today: number;
  later: number;
}

/** booked: in the showing agent's calendar. came and noShow: after the time. needsAgent: Sarah could not book anyone. */
export type ShowingState = "booked" | "came" | "noShow" | "cancelled" | "needsAgent";

export interface ShowingView {
  key: string;
  /** When the showing is: milliseconds since 1970, UTC. */
  at: number;
  /** 0 today, 1 tomorrow; below 0 for a day gone by. In the town's own time. */
  day: number;
  /** "Today", "Tomorrow", "Sat, Dec 20". */
  dayWord: string;
  /** "11:00 AM". */
  time: string;
  /** The time has gone by. */
  past: boolean;
  buildingId: string;
  address: string;
  city: string | null;
  /** "Unit 1203", or null for a one-home building. */
  home: string | null;
  beds: number | null;
  rent: number | null;
  /** The person looking. Never an ID number. */
  prospect: string;
  /** How Sarah reaches them, in words: "by text". The number or address stays in the console. */
  reach: string;
  channel: RequestChannel | null;
  agent: { id: string; name: string } | null;
  state: ShowingState;
  /** For needsAgent: why nobody has it, in one sentence. */
  why: string | null;
  /** For needsAgent: who can show it, the best choice first. */
  choices?: Assignee[];
  /** They applied after the showing. */
  applied: boolean;
  /** The four facts Sarah needs before a tour (tour-facts.ts). A fact the console did not send is null. */
  facts: TourFacts;
  /** The office asked Sarah to get the missing facts: who, and when in words. */
  factsAsked: { by: string; when: string } | null;
  log: RequestLogEntry[];
}

/** What Sarah knows about the person before a tour. moveIn: 2027-02-01. budget: dollars a month. pets: their words
 *  ("A small dog", "No pets"). home: "Unit 1203", or "The house" for a one home building. */
export interface TourFacts {
  moveIn: string | null;
  budget: number | null;
  pets: string | null;
  home: string | null;
}

/** Someone who asked Sarah about a home and has no showing yet. */
export interface LeadView {
  key: string;
  name: string;
  channel: RequestChannel | null;
  /** When they asked, in words. */
  when: string;
  /** What they asked, in one sentence. */
  asked: string;
  /** What Sarah told them, in one sentence. */
  answer: string;
  /** What happens next. */
  next: string;
  buildingId: string | null;
  address: string | null;
  log: RequestLogEntry[];
}

/** What Sarah tells callers it takes to rent here. The office sets them; Sarah reads them on every call. */
export interface LeasingRules {
  /** Monthly income, as times the rent. */
  income: 2 | 2.5 | 3;
  /** Deposit, in months of rent. */
  deposit: 0.5 | 1 | 2;
  pets: "yes" | "cats" | "no";
  /** Shown under the rules: who changed them last. */
  changed: string | null;
}

export const RULE_WORDS = {
  income: (x: LeasingRules["income"]) => `Monthly income of at least ${x} times the rent`,
  deposit: (x: LeasingRules["deposit"]) => (x === 0.5 ? "A deposit of half a month's rent" : x === 1 ? "A deposit of one month's rent" : "A deposit of two months' rent"),
  pets: (x: LeasingRules["pets"]) => (x === "yes" ? "Cats and dogs are welcome, with a pet deposit" : x === "cats" ? "Cats only" : "No pets"),
} as const;

/** A building with homes Sarah can offer. */
export interface AvailableBuilding {
  buildingId: string;
  address: string;
  city: string | null;
  landlord: string;
  /** beds and rent: null when nobody has entered them yet (a building added in the app). */
  homes: { label: string | null; beds: number | null; rent: number | null; ready: string; showings: number }[];
}

/** Leasing for one property manager's town. */
export interface LeasingView {
  managerId: string;
  manager: string;
  /** Homes for rent now, and homes with a new resident moving in. */
  forRent: number;
  movingIn: number;
  /** Showings Sarah could not book: someone has to pick who shows the home. Soonest first. */
  needs: ShowingView[];
  /** Today's showings, by time. */
  today: ShowingView[];
  /** The next six days, by time. */
  later: ShowingView[];
  /** People who asked and have no showing yet, newest first. */
  leads: LeadView[];
  agents: ShowingAgent[];
  available: AvailableBuilding[];
  rules: LeasingRules;
  /** The last seven days. */
  week: { leads: number; showings: number; came: number; applied: number };
}

/**
 * Leasing in a client's World, read live from the voice console (src/lib/world/console/leasing.ts). Only what the console
 * has: each prospect who called, the tours Sarah booked (as the caller said the day, not a calendar time yet), the visits
 * waiting for a person to schedule, the client's homes listed for rent, what Sarah tells callers, and whether a showing
 * calendar is connected. World books nothing and calls nobody: that stays in the console.
 */
export interface ClientLeasingView {
  client: string;
  /** The agent who answers people looking for a home, as the console names them: the one who took most of these
   *  calls. null when there are none yet; the screen then says "the leasing agent". */
  agent: string | null;
  /** The days the prospects come from, in words: "Nov 20 to Dec 18". null when there are no calls. */
  span: string | null;
  /** Prospects, newest first. */
  prospects: ClientProspect[];
  /** The client's time zone, for showing when a note was written. */
  zone: string;
  /** False when the console's list of what waits for a person could not be read just now. */
  toScheduleRead: boolean;
  /** False when the client's details (calendar, property system) could not be read just now. */
  detailsRead: boolean;
  /** Visits a person has to schedule, from the console's list of what waits for a person. Oldest first. */
  toSchedule: {
    key: string;
    name: string;
    when: string;
    /** When the person asked, in ms: a later office update closes the visit, an earlier one does not. */
    at: number;
    what: string;
    where: string | null;
    phone: string | null;
    callBack: string | null;
    callId: string | null;
    /** The key the office's update is saved under: the caller's prospect when World found their call, else this visit. */
    saveAs: string;
    /** What the office said last under that key. */
    office: OfficeView;
  }[];
  /** Homes listed for rent, from the client's property system. null: the console has no copy of it. */
  homes: { buildingId: string; address: string; home: string; beds: number | null; baths: number | null; sizeSqFt: number | null; rent: number | null }[] | null;
  /** The fact sheets about renting here, as the leasing agent answers from them. */
  facts: { title: string; paragraphs: string[] }[];
  calendar: { connected: boolean; since: string | null };
  /** The client's leasing or property system, in words ("Knock"). null when the console does not say. */
  system: string | null;
  /** The client's page in the voice console, where the calendar is connected. */
  consoleUrl: string | null;
  /** Whether the office's updates can be kept (a database is set), and why not when they cannot be read now. */
  saving: { on: boolean; problem: string | null };
  /** Every tour or visit the agents booked, newest first, from the client's first call on. */
  bookings: ClientBooking[];
  /** The console sends the four tour facts on its bookings (console ask 37). False: none of them carries any yet, so
   *  the page says so once instead of calling every tour short of facts. */
  factsSent: boolean;
  /** The client's office hours are not in the console, so after hours means outside weekdays 9 AM to 6 PM, as the
   *  console's own reports count it. The screen says so. */
  hoursUsual?: boolean;
  /** False when the console's calls could not be read for the bookings just now. */
  bookingsRead: boolean;
  /** When the page was read (milliseconds), so the time filter counts back from the same moment on every screen. */
  now: number;
  /** False while World is still reading back through a long history: more bookings come on the next visit. */
  bookingsComplete: boolean;
  /** The day of the client's first call ("Jun 3, 2026"), once the history is read whole. */
  bookingsSince: string | null;
  /** How far back the booked calls are read so far (milliseconds). null: not known. */
  bookingsReadFrom?: number | null;
  /** For a report over a period: false while older calls are still being read, so the people start later than asked. */
  callsCovered?: boolean;
  /** Homes free to rent, from the client's availability sheet, by building. null: World has no sheet for this client. */
  forRent: { buildings: RentalBuilding[]; twoPrices: boolean } | null;
  /** Why the sheet could not be read just now. null when it was, or when there is none. */
  forRentProblem: string | null;
  /** The client's agents in the voice console, and whether callers reach each one now. */
  team: { name: string; role: string; live: boolean }[];
  /** Who shows homes, as the office says, and whose calendar the agent books into. */
  showing: { people: string[]; calendarOwner: string | null };
}

/** One call in full, read from the voice console when the office taps it. */
export interface CallWords {
  /** What was said, line by line. who null: the console's transcript does not say who. */
  lines: { who: "agent" | "caller" | null; text: string }[];
  agent: string | null;
  /** The recording, a link the console signs for a day. null: none. */
  recording: string | null;
  /** The call's page in the voice console. */
  consoleUrl: string | null;
  /** "3 min 12 sec". */
  length: string | null;
}

/** One tour or visit an agent booked, as the console keeps it on the call. */
export interface ClientBooking {
  key: string;
  /** The console's call, to read and hear it. */
  callId: string;
  /** When the call came in: "Wed, Dec 16, 2:51 PM". */
  came: string;
  /** The same moment in milliseconds, for the time filter. */
  at: number;
  /** The call came in outside office hours. */
  afterHours: boolean;
  who: string;
  /** "Tour of a two bedroom at the building", as the console wrote it. */
  what: string;
  /** The day and time the caller chose, as they said it. null when not given. */
  when: string | null;
  agent: string | null;
  buildingId: string | null;
  address: string | null;
  phone: string | null;
  callBack: string | null;
  /** The four facts the agent had before the tour, as the console sent them on the booking (console ask 37). */
  facts: TourFacts;
  /** The office asked the agent to find out the missing ones: the day, in words ("Dec 25"). null: not asked. */
  factsAsked: string | null;
}

/** One home free to rent on the client's availability sheet. */
export interface RentalHome {
  unit: string | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  /** "Now", "Jan 15", or the sheet's own words. null: the sheet gives no date. */
  ready: string | null;
  /** The price the agent quotes (a move-in soon, when the sheet prices two ways). Never market rent. */
  rent: number | null;
  /** The quote for a later move-in, when the sheet has one. */
  rentLater: number | null;
  special: string | null;
}

export interface RentalBuilding {
  /** As the sheet writes it. null: the sheet has no building column. */
  name: string | null;
  buildingId: string | null;
  address: string | null;
  homes: RentalHome[];
  /** Rows of this building on the sheet, rented and held ones included. */
  onSheet: number;
}

export interface ClientProspect {
  /** The key of the caller's first call in the list. Office moves are kept under it. */
  key: string;
  /** Their last call in the console, to read and hear it. */
  callId: string;
  /** Every call key of this caller, the first one included: older moves may be kept under any of them. */
  aliases: string[];
  name: string;
  /** Their last call. */
  when: string;
  /** Their last call in milliseconds, for the time filter. */
  at: number;
  /** Their first call in the calls World read, in milliseconds: when they first asked, for the leasing funnel. */
  firstAt: number;
  /** How many times they called in the calls World read. */
  calls: number;
  /** Their number to call them back from the office's own phone ("+1 415 555 0134"), and as a tel: link. */
  phone: string | null;
  callBack: string | null;
  /** What they asked, in one or two sentences. */
  asked: string;
  agent: string | null;
  /** From the agents' call: "Tour booked" when Sarah booked one, otherwise "Contacted" (an agent answered them).
   *  Lead status words from src/contracts/ops.ts. */
  stage: Extract<LeadStatus, "Tour booked" | "Contacted">;
  /** They asked to visit and nobody has set a time yet: a person has to call them back. */
  wantsVisit: boolean;
  /** The tour as booked: what, then when as the caller said it. */
  tour: string | null;
  buildingId: string | null;
  address: string | null;
  /** What the office has said since: their stage, who shows the home, their notes (leasing-moves.ts). */
  office: OfficeView;
}

/** What the office can do to a showing: pick who shows it, or write down whether the visitor came. */
export type ShowingAction = "give" | "came" | "noShow" | "askFacts";

/**
 * The office's lists, the pages every property manager expects next to the board: Residents, Repairs, Rent and Vendors.
 * One manager's town at a time, searched, filtered and paged on the server, so a portfolio of thousands of homes stays
 * one short page on a phone.
 */
export interface ListQuery {
  /** Words to look for in names, addresses, homes and landlords. null: everyone. */
  find: string | null;
  /** Which chip is on. Unknown words fall back to "all". */
  show: string;
  /** From 1. */
  page: number;
}

export interface Paged<T> {
  rows: T[];
  /** How many match the search and the chip, across every page. */
  matching: number;
  page: number;
  pages: number;
}

export type ResidentShow = "all" | "owing" | "ending" | "repairs" | "movingIn";
export const RESIDENT_SHOWS: ResidentShow[] = ["all", "owing", "ending", "repairs", "movingIn"];

export interface ResidentRow {
  /** Opens their portal. */
  id: string;
  name: string;
  buildingId: string;
  address: string;
  /** null for a one-home building. */
  home: string | null;
  landlord: string;
  /** Monthly rent. null: the data does not give it. */
  rent: number | null;
  /** What they still owe this month. null before the lease starts, or when the data keeps no balances. */
  balance: number | null;
  /** "Jun 20, 2027". */
  leaseEnd: string;
  daysLeft: number;
  /** "Moves in Jan 4", or null when they live there already. */
  movesIn: string | null;
  openRequests: number;
}

export interface ResidentList extends Paged<ResidentRow> {
  counts: Record<ResidentShow, number>;
  /** Set for a real client's World: its property system copy, which keeps leases but no balances. */
  copy?: ListCopy;
}

/**
 * Rent in a real client's World, from its property system copy: what each lease is set to pay. The copy keeps no
 * payments or balances, so who paid and who owes stays missing.
 */
export interface RentRoll extends Paged<RollBuilding> {
  kind: "roll";
  copy: ListCopy;
  /** Monthly rent on the current leases that give an amount, and how many leases that is of all current ones. */
  monthly: number;
  withRent: number;
  leases: number;
  /** Homes in the buildings that give theirs, and how many of those have a current lease. null: no building gives its homes. */
  homes: number | null;
  rented: number;
  /** Buildings with no count of homes in the copy: left out of homes and rented. */
  unsure: number;
  /** Leases that end in the next 60 days, soonest first. */
  ending: ResidentRow[];
}

export interface RollBuilding {
  id: string;
  address: string;
  /** Monthly rent of its current leases. */
  rent: number;
  /** Homes with a current lease: two leases on one home count once. */
  rented: number;
  homes: number | null;
}

export type RepairShow = "all" | "emergency" | "nobody" | "nonews" | "landlord" | "on" | "parts" | "done";
export const REPAIR_SHOWS: RepairShow[] = ["all", "emergency", "nobody", "nonews", "landlord", "on", "parts", "done"];

export interface RepairRow {
  key: string;
  buildingId: string;
  address: string;
  home: string | null;
  landlord: string;
  problem: string;
  /** Which chip it falls under. "all" never. */
  group: Exclude<RepairShow, "all" | "nonews">;
  /** Nobody has moved it in longer than its stage allows (OwnerJob.noNews). */
  noNews?: { vendor: string; days: number; asked: string | null; canAsk: boolean };
  /** The status in plain words. */
  status: string;
  who: string;
  opened: string;
  days: number;
}

/**
 * Where a real client's list comes from: the voice console's copy of their own property system. It is only as new as
 * the last copy, so the page says when that was. Nothing on such a list can be changed from World.
 */
export interface ListCopy {
  /** "Buildium". */
  system: string;
  /** When the console last copied it: "Dec 15". null: not known. */
  copied: string | null;
  /** Whole days since then. null: not known. */
  days: number | null;
}

export interface RepairList extends Paged<RepairRow> {
  counts: Record<RepairShow, number>;
  /** Set for a real client's World. */
  copy?: ListCopy;
}

export interface RentView extends Paged<ResidentRow> {
  month: string;
  due: number;
  paid: number;
  homesOwing: number;
  /** Biggest amount owed first. */
  landlords: { id: string; name: string; due: number; paid: number; homesOwing: number }[];
  /** The landlord picked, to see only their residents who owe. null: everyone. */
  focus: RentView["landlords"][number] | null;
  /** Residents the office asked the rent collection agent to remind: when, by whom, and whether it went out. */
  reminded: Record<string, RentReminded>;
  /** Of everyone who owes this month: nobody reminded yet, asked and waiting to go out, and sent. */
  remindCounts: Record<RemindStage, number>;
  agent: RentAgent;
}

/** Where a resident who owes rent stands with reminders. The Rent page's chips use the same words as show. */
export type RemindStage = "notYet" | "waiting" | "sent";
export const REMIND_STAGES: RemindStage[] = ["notYet", "waiting", "sent"];

export interface RentReminded {
  stage: Exclude<RemindStage, "notYet">;
  /** When the office tapped Remind, and who: "Dec 19, 2:10 PM", "Owen Castillo". */
  asked: string;
  by: string;
  /** When the agent sent it and how, once the console says so: "Dec 19, 2:12 PM", "by text and call". */
  sent: string | null;
  how: string | null;
}

/**
 * The agent who reminds residents who owe rent, by text and call, and sets up payment plans. It is made in the Pesta
 * console (docs/console-asks.md); World only hands it the office's "remind them" through the outbox.
 * name: the agent's name once the console has it. null: not set up yet, so reminders wait.
 */
export interface RentAgent {
  name: string | null;
}

/** Who to remind: one resident, or everyone who owes under one landlord. */
export type RemindWho = { kind: "resident"; id: string } | { kind: "landlord"; id: string };

export interface VendorRow {
  /** Opens their portal. */
  id: string;
  name: string;
  trade: string;
  city: string;
  buildings: number;
  openJobs: number;
  /** Bills not paid yet, and their total. */
  unpaid: number;
  unpaidAmount: number;
  /** Unpaid bills past their due date. */
  late: number;
  /** Every job they have had, open or done, when the data keeps them (a real client's property system). */
  jobsInAll?: number;
}

export interface VendorList extends Paged<VendorRow> {
  /** Every unpaid bill in the town, whoever sent it. null: the data has no bills. */
  bills: { unpaid: number; amount: number; late: number; toOk: number } | null;
  /** Set for a real client's World. */
  copy?: ListCopy;
  /** Trades, for the chips: "all" first. */
  trades: string[];
  counts: Record<string, number>;
}

/**
 * Agent results: what Joy, Sarah and Mike did for one manager's town, measured from each request's own times. This is
 * the proof page: calls and messages answered when the office was closed, how fast, tours booked, emergencies routed.
 * Every number is counted from the requests; a number the data cannot give shows as missing.
 */
export interface OfficeHours {
  /** Weekdays the office is open, 0 is Sunday. */
  days: number[];
  /** Local hours, 0 to 24: open from `open` up to `close`. */
  open: number;
  close: number;
  /** "Weekdays 8 AM to 6 PM". */
  words: string;
}

export interface AgentResults {
  /** "Dec 12 to Dec 18". */
  span: string;
  hours: OfficeHours;
  requests: number;
  /** Came in while the office was closed. */
  afterHours: number;
  afterHoursAnswered: number;
  /** An agent answered. */
  answered: number;
  /** Still waiting for an agent. */
  waiting: number;
  /** Half of the answers came faster than this. null when nothing was answered. */
  medianReplySec: number | null;
  workOrders: number;
  /** came and applied: null when nobody logs them (a client's World counts what the office writes down in Leasing). */
  tours: { booked: number; came: number | null; applied: number | null; couldNotBook: number | null };
  // couldNotBook null: the visits waiting could not be read just now, so the page says so instead of "none".
  /** People who asked Sarah about renting a home (leasing requests). */
  leasingAsked: number;
  emergencies: { count: number; medianHelpMin: number | null };
  /** By the names callers hear: Joy, Sarah and Mike in the demo, the console's own names in a client's World. */
  agents: { name: string; role: string; requests: number; afterHours: number }[];
  channels: { channel: RequestChannel; count: number }[];
  /** Oldest first, one per day of the span. */
  byDay: { label: string; date: string; office: number; after: number }[];
  /** Minutes the agents talked on the phone, when the voice console says. Shown when the reply time is not known. */
  talkMinutes?: number | null;
  /** True in a client's World: the numbers come straight from the voice console's calls. */
  live?: boolean;
  /** Everything handled, the work hours it saved, and each agent from A to Z. */
  report?: AgentReport;
  /** For a report over a month or from the beginning: false while older calls are still being read. */
  covered?: boolean;
}

/** One kind of office task the agents did, as the hours saved count it: how many, times the minutes each takes a person. */
export type SavedTask = "answer" | "workOrder" | "vendor" | "update" | "tour" | "lead" | "rent" | "emergency";
export interface SavedLine {
  task: SavedTask;
  /** "Answer a call or message and write it down". */
  what: string;
  count: number;
  /** Minutes one takes a person in the office (report.ts, SAVED_MINUTES). */
  each: number;
  minutes: number;
}

/** One agent from A to Z: what they handled, what it was about, what came of it, and their own pipeline. */
export interface AgentCard {
  name: string;
  role: string;
  handled: number;
  afterHours: number;
  /** What the calls and messages were about, biggest first. */
  types: { word: string; count: number }[];
  /** What came of them, biggest first. */
  outcomes: { word: string; count: number }[];
  /** Their own steps, A to Z, each counting the ones that got that far. null: not known yet. */
  pipeline: { label: string; n: number | null }[];
  /** A few plain facts: "Vendor contacts", "34". */
  facts: { label: string; value: string }[];
  /** Minutes of office work this agent did, counted the same way as the total. */
  savedMinutes: number;
}

export interface AgentReport {
  /** Minutes of office work the agents did for you: the sum of lines. */
  savedMinutes: number;
  lines: SavedLine[];
  agents: AgentCard[];
  /** What is not counted yet and why, in plain words. */
  notCounted: string[];
}

/** The link to the Pesta voice console's MCP server, as the office sees it. */
export interface ConsoleStatus {
  connected: boolean;
  /** Why it is not connected, in plain words. null when it is. */
  why: string | null;
  /** The company's name in the console. */
  company: string | null;
  /** The console's own numbers for the last seven days. null when it could not say. */
  week: { calls: number | null; minutes: number | null; waiting: number | null; outcomes: { word: string; count: number }[] } | null;
  /** When World last brought calls in, in the town's time. null: never yet. */
  lastPull: string | null;
}

/** What one "Bring in new calls" did. */
export interface ConsolePull {
  /** New calls added to World's log. */
  calls: number;
  /** Of those, how many World could put on a building. */
  matched: number;
  /** Calls World already had. */
  already: number;
}

/** A client company as the voice console keeps it, read live by Pesta HQ. Nothing of it is stored in World. */
/** One page of Pesta HQ's client list. */
export interface ConsoleClientPage {
  /** Every client HQ may show. */
  total: number;
  /** The clients the search found. */
  found: number;
  page: number;
  pages: number;
  query: string;
  cards: ConsoleClientCard[];
}

export interface ConsoleClientCard {
  /** The console's id for the client (its address there). */
  slug: string;
  name: string;
  /** "live", "onboarding", ... as the console says it, in plain words. */
  status: string;
  /** null when the console did not say: a missing number is never shown as 0. */
  agents: number | null;
  agentsLive: number | null;
  messagesWaiting: number | null;
  callsWeek: number | null;
  /** Why the card could not be read. null when it was. */
  problem: string | null;
}

/** One client company as Pesta HQ shows it: the card, plus its World (buildings, homes, what needs someone) and its week. */
export interface HqClientCompany {
  card: ConsoleClientCard;
  /** Who manages the company: as the Pesta team saved it, else the property managers its property system names. */
  managers: { name: string; title: string | null }[];
  managersFrom: "saved" | "system" | null;
  /** null: not known yet (shown as a ghost, never as 0). */
  buildings: number | null;
  homes: number | null;
  occupied: number | null;
  /** Buildings whose number of homes is not known: left out of homes and occupied. */
  unsure: number;
  /** What needs someone now in the company's World, by kind. null: the latest calls could not be read. */
  needs: Record<NeedKind, number> | null;
  /** The last 7 days, from the console's calls. null: they could not be read. */
  week: {
    /** Each agent that answered, most first, with its job as the console names it. */
    byAgent: { name: string; job: string | null; calls: number }[];
    urgent: number;
    tours: number;
    /** False when there were more calls than World reads at once: then each count is "at least". */
    complete: boolean;
  } | null;
}

export interface ConsoleClientProfile {
  slug: string;
  name: string;
  status: string;
  industry: string | null;
  website: string | null;
  officeHours: string | null;
  /** Only who it is; the number stays in the console. */
  emergencyContact: string | null;
  properties: string[];
  lines: { number: string; rings: string | null }[];
  agents: { name: string; job: string | null; state: "live" | "answering" | "paused" | "notLive"; channels: string[]; numbers: string[]; greeting: string | null }[];
  week: { calls: number | null; minutes: number | null; waiting: number | null; outcomes: { word: string; count: number }[] } | null;
  calls: { at: string; agent: string | null; channel: string | null; who: string | null; what: string | null; filed: string | null; where: string | null; urgent: boolean }[];
  /** The client's page in the console, for the Pesta team. */
  consoleHref: string | null;
}


/** Why Pesta HQ says a client needs someone: plain rules on the client's own card, never a score. */
export type HqReason = "failed" | "noAgent" | "waiting" | "quiet";
export type HqHubFilter = "all" | "attention" | "live" | "setup" | "paused" | HqReason;
export type HqHubSort = "name" | "calls" | "waiting";

/** Pesta HQ's control center: every client counted, and one page of the list. */
export interface HqHub {
  /** Every client HQ may show. */
  total: number;
  /** Clients by status, as the console's list says it. */
  byStatus: { word: string; count: number }[];
  /** Clients whose card has been read so far. The week's numbers count only these. */
  read: number;
  /** Minutes since the oldest of those cards was read. null: none read yet. */
  readAgoMin: number | null;
  /** Added up over the read clients. null: none read yet. */
  week: { calls: number; waiting: number; agents: number; agentsLive: number } | null;
  /** Read clients with at least one reason. */
  needy: number;
  attention: { key: HqReason; word: string; count: number }[];
  query: string;
  filter: HqHubFilter;
  sort: HqHubSort;
  found: number;
  page: number;
  pages: number;
  /** This page's clients. The name and status may be missing until their card is read. */
  rows: { slug: string; name: string | null; status: string | null }[];
}
