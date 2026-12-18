// The town as the board sees it. This is a view model: it holds no sheet column names and no status words.
// Sources (FixtureSource now, SheetSource and ConsoleSource later) map their rows into it in src/lib/world/map/.

/** How a unit shows as a window. "unknown" means the data has no usable status: shown as missing, never guessed. */
export type WindowState = "occupied" | "forRent" | "movingIn" | "down" | "unknown";

export const WINDOW_STATES: readonly WindowState[] = ["occupied", "forRent", "movingIn", "down", "unknown"];

/** One character per window state, so a building's windows travel to the browser as one short string. */
export const WINDOW_CODE: Record<WindowState, string> = { occupied: "o", forRent: "r", movingIn: "m", down: "d", unknown: "u" };
export const CODE_WINDOW: Record<string, WindowState> = { o: "occupied", r: "forRent", m: "movingIn", d: "down", u: "unknown" };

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
  /** Where it is, as the data has it. Any part can be missing. */
  place: Place;
  /** One character per unit, in unit order: see WINDOW_CODE. */
  windows: string;
  /** Year built, when the data has it. */
  yearBuilt: number | null;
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

export type WindowCounts = Record<WindowState, number> & { total: number };

export function countWindows(windows: string): WindowCounts {
  const c: WindowCounts = { occupied: 0, forRent: 0, movingIn: 0, down: 0, unknown: 0, total: windows.length };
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
  };
}

export const EMPTY_COUNTS: WindowCounts = { occupied: 0, forRent: 0, movingIn: 0, down: 0, unknown: 0, total: 0 };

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
  key: "units" | "leases" | "workOrders" | "emergencies" | "rent" | "bills" | "activity";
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
  /** Oldest first: the whole story. */
  log: RequestLogEntry[];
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
}

/**
 * Needs you now: the few things in a town a person has to act on, so a whole portfolio fits on one short list.
 * Each item is one plain sentence and one place to go.
 */
export type NeedKind = "emergency" | "nobodyOnIt" | "landlordOk" | "billToOk" | "billToPay" | "rentOwed" | "noBuilding";
export const NEED_ORDER: NeedKind[] = ["emergency", "nobodyOnIt", "landlordOk", "billToOk", "billToPay", "rentOwed", "noBuilding"];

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
  /** For a job nobody has: who can take it, the best choice first. */
  choices?: Assignee[];
  /** The dollars at stake, when it is a cost or a bill. */
  amount?: number;
  /** One tap that settles this item, with the words for its button. */
  act?: { action: BillAction; label: string; note: string; amount?: number };
  /** For a job: what it is, for the agents who send it. trade is the console's trade key. */
  job?: { problem: string; home: string | null; trade: string | null };
}

/** Someone who can take a job: the area vendor for its trade, or the building's own tech. */
export interface Assignee {
  name: string;
  role: "vendor" | "inHouse";
  /** Under the name, in plain words: "Plumbing vendor for San Diego". */
  note: string;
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
  buildings: { id: string; address: string; city: string | null; homes: number; occupied: number; owed: number; openRepairs: number }[];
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
}

export interface VendorPortal {
  vendor: { id: string; name: string; trade: string; city: string };
  company: string;
  papers: {
    insurance: { until: string; state: "ok" | "soon" | "expired" };
    license: { until: string; state: "ok" | "soon" | "expired" };
  };
  offered: VendorJob[];
  today: VendorJob[];
  /** Taken, with no visit booked yet: the vendor picks a time. */
  toBook: VendorJob[];
  toBill: VendorJob[];
  later: VendorJob[];
  /** Jobs finished in the last two weeks. */
  finished: number;
  bills: { toBePaid: number; paid: number; list: { key: string; job: string; address: string; amount: number; status: BillStatus; next: string }[] };
}

/** What a resident asks for in their portal. emergency goes to Mike, the rest to Joy. */
export type ResidentAskKind = "fix" | "rent" | "other" | "emergency";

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
  /** The property manager's own payment page. World never takes a payment. null when it is not linked. */
  payUrl: string | null;
  /** The after-hours number Mike answers. null when the console has not given it. */
  afterHours: string | null;
  contacts: { name: string; role: string }[];
  open: ResidentRequest[];
  done: ResidentRequest[];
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
}
