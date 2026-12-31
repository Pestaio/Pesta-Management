// Pure, and safe in the browser.
//
// Reports in one tap (docs/competitors.md): the reports people say Buildium, AppFolio and Yardi Breeze make hard. Each
// one is a plain table with a headline, shown on screen and downloaded as a spreadsheet. Every row comes from the
// source; nothing is estimated. A report the data cannot fill says so in plain words.

import { money } from "./dates";
import type { ConversationsView } from "./handoff";
import type { AgentResults, RepairRow, WindowState } from "./model";

/** How far back the agents' reports go: the last 7 days, the last 30 days, or from the client's first call. */
export type ReportPeriod = "week" | "month" | "all";
export const REPORT_PERIODS: ReportPeriod[] = ["week", "month", "all"];
export const PERIOD_WORDS: Record<ReportPeriod, string> = { week: "1 week", month: "1 month", all: "From the beginning" };
/** Days counted, today included. null: from the first call. */
export const PERIOD_DAYS: Record<ReportPeriod, number | null> = { week: 7, month: 30, all: null };
/** The reports a period changes: what the agents did. The portfolio's reports are always as of today. */
export const PERIOD_KINDS: ReportKind[] = ["saved", "talks", "tours", "people"];
export const periodOf = (v: string | null | undefined): ReportPeriod => (v === "month" || v === "all" ? v : "week");

export type ReportKind = "saved" | "talks" | "tours" | "people" | "homes" | "owing" | "empty" | "repairs";
/** In the order the page shows them: what the agents did first, then the portfolio. */
export const REPORT_KINDS: ReportKind[] = ["saved", "talks", "tours", "people", "homes", "owing", "empty", "repairs"];
/** The reports the portfolio's own records fill (source.reportData). */
export const PORTFOLIO_KINDS = ["homes", "owing", "empty", "repairs"] as const;
export type PortfolioKind = (typeof PORTFOLIO_KINDS)[number];

export const REPORT_WORDS: Record<ReportKind, { title: string; what: string; file: string }> = {
  talks: { title: "Every conversation", what: "Everyone who called or wrote, what they asked, and who has them now.", file: "Conversations" },
  tours: { title: "Tours booked", what: "Every tour the agents booked, with the day and time the person chose.", file: "Tours booked" },
  people: { title: "People looking for a home", what: "Everyone who asked about a home, and how far they got.", file: "People looking" },
  homes: { title: "Every home and its rent", what: "Each home, who lives there, the rent and when the lease ends.", file: "Homes and rents" },
  owing: { title: "Who owes rent", what: "Everyone who still owes this month, biggest amount first.", file: "Who owes" },
  empty: { title: "Empty homes", what: "Homes with nobody living in them and nobody moving in.", file: "Empty homes" },
  repairs: { title: "Open repairs", what: "Every repair not done yet, emergencies first, then the oldest.", file: "Open repairs" },
  saved: { title: "Hours the agents saved", what: "What the agents did, and the office hours it saved.", file: "Hours saved" },
};

/** One home, as the reports need it. Dates are already words ("Jun 20, 2027"). */
export interface ReportHome {
  landlord: string;
  building: string;
  /** null for a one-home building. */
  home: string | null;
  state: WindowState;
  beds: number | null;
  resident: string | null;
  rent: number | null;
  leaseStart: string | null;
  leaseEnd: string | null;
  /** What they still owe this month. null before the lease starts or with no resident. */
  owes: number | null;
  lastPaid: string | null;
}

/** What the source gives for the reports of one manager's town. */
export interface ReportData {
  /** "December 2026". */
  month: string;
  homes: ReportHome[];
  /** Every repair, done ones too: the report keeps the open ones. */
  repairs: RepairRow[];
}

export type Cell = string | number | null;
export type ColumnKind = "text" | "money" | "count";

export interface ReportTable {
  kind: ReportKind;
  columns: { label: string; kind: ColumnKind }[];
  rows: Cell[][];
  /** The one number that matters, big: "$4,210". */
  big: string;
  /** What the big number is, short: "owed by 7 homes". */
  small: string;
  /** A last row that adds it all up, when the report has one. */
  total?: Cell[];
}

export type ReportResult = { ok: true; table: ReportTable } | { ok: false; missing: string };

const STATE_WORD: Record<WindowState, string> = {
  occupied: "Rented",
  movingIn: "Someone moving in",
  forRent: "Empty, for rent",
  down: "Empty, not ready to rent",
  unknown: "Not known",
};

const n = (x: number) => x.toLocaleString("en-US");
const plural = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;

/** Unit 2, Unit 10, Unit 10B: numbers in number order. */
const byPlace = (a: ReportHome, b: ReportHome) =>
  a.landlord.localeCompare(b.landlord) || a.building.localeCompare(b.building) || (a.home ?? "").localeCompare(b.home ?? "", "en", { numeric: true });

export function homesReport(d: ReportData): ReportTable {
  const homes = [...d.homes].sort(byPlace);
  const rented = homes.filter((h) => h.state === "occupied" || h.state === "movingIn");
  const rentRoll = rented.reduce((a, h) => a + (h.rent ?? 0), 0);
  return {
    kind: "homes",
    columns: [
      { label: "Landlord", kind: "text" },
      { label: "Building", kind: "text" },
      { label: "Home", kind: "text" },
      { label: "Status", kind: "text" },
      { label: "Resident", kind: "text" },
      { label: "Bedrooms", kind: "count" },
      { label: "Rent", kind: "money" },
      { label: "Lease starts", kind: "text" },
      { label: "Lease ends", kind: "text" },
      { label: "Owes now", kind: "money" },
    ],
    rows: homes.map((h) => [h.landlord, h.building, h.home, STATE_WORD[h.state], h.resident, h.beds, h.resident ? h.rent : null, h.resident ? h.leaseStart : null, h.resident ? h.leaseEnd : null, h.owes]),
    big: n(homes.length),
    small: `${homes.length === 1 ? "home" : "homes"}, ${n(rented.length)} rented for ${money(rentRoll)} a month`,
    total: ["All together", null, null, `${n(rented.length)} rented`, null, null, rentRoll, null, null, homes.reduce((a, h) => a + (h.owes ?? 0), 0)],
  };
}

export function owingReport(d: ReportData): ReportTable {
  const owing = d.homes.filter((h) => (h.owes ?? 0) > 0).sort((a, b) => (b.owes ?? 0) - (a.owes ?? 0) || byPlace(a, b));
  const sum = owing.reduce((a, h) => a + (h.owes ?? 0), 0);
  return {
    kind: "owing",
    columns: [
      { label: "Resident", kind: "text" },
      { label: "Owes", kind: "money" },
      { label: "Building", kind: "text" },
      { label: "Home", kind: "text" },
      { label: "Landlord", kind: "text" },
      { label: "Monthly rent", kind: "money" },
      { label: "Last paid", kind: "text" },
    ],
    rows: owing.map((h) => [h.resident, h.owes, h.building, h.home, h.landlord, h.rent, h.lastPaid ?? "Not this month"]),
    big: money(sum),
    small: owing.length ? `owed by ${plural(owing.length, "home")} for ${d.month}` : `Everyone has paid for ${d.month}`,
    total: owing.length ? ["All together", sum, null, null, null, null, null] : undefined,
  };
}

export function emptyReport(d: ReportData): ReportTable {
  const empty = d.homes.filter((h) => h.state === "forRent" || h.state === "down").sort(byPlace);
  const ready = empty.filter((h) => h.state === "forRent").length;
  return {
    kind: "empty",
    columns: [
      { label: "Landlord", kind: "text" },
      { label: "Building", kind: "text" },
      { label: "Home", kind: "text" },
      { label: "Bedrooms", kind: "count" },
      { label: "Status", kind: "text" },
      { label: "Rent", kind: "money" },
    ],
    rows: empty.map((h) => [h.landlord, h.building, h.home, h.beds, STATE_WORD[h.state], h.rent]),
    big: n(empty.length),
    small: empty.length ? `empty ${empty.length === 1 ? "home" : "homes"}, ${n(ready)} ready to rent` : "Every home has someone in it",
  };
}

export function repairsReport(d: ReportData): ReportTable {
  const open = d.repairs.filter((r) => r.group !== "done");
  const order = (r: RepairRow) => (r.group === "emergency" ? 0 : 1);
  open.sort((a, b) => order(a) - order(b) || b.days - a.days);
  const ems = open.filter((r) => r.group === "emergency").length;
  return {
    kind: "repairs",
    columns: [
      { label: "Problem", kind: "text" },
      { label: "Building", kind: "text" },
      { label: "Home", kind: "text" },
      { label: "Landlord", kind: "text" },
      { label: "Where it stands", kind: "text" },
      { label: "Who has it", kind: "text" },
      { label: "Opened", kind: "text" },
      { label: "Days open", kind: "count" },
    ],
    rows: open.map((r) => [r.problem, r.address, r.home, r.landlord, r.noNews ? `${r.status}. No news in ${plural(r.noNews.days, "day")}` : r.status, r.who, r.opened, r.days]),
    big: n(open.length),
    small: open.length ? `open ${open.length === 1 ? "repair" : "repairs"}${ems ? `, ${plural(ems, "emergency", "emergencies")}` : ""}` : "No repairs waiting",
  };
}

/** Hours saved, from the agents' report. Missing when the report is not counted for this town. */
export function savedReport(r: AgentResults): ReportResult {
  const rep = r.report;
  if (!rep) return { ok: false, missing: "The hours saved are not counted for this town yet." };
  const lines = rep.lines.filter((l) => l.count > 0);
  const hours = (min: number) => Math.round((min / 60) * 10) / 10;
  return {
    ok: true,
    table: {
      kind: "saved",
      columns: [
        { label: "What the agents did", kind: "text" },
        { label: "How many times", kind: "count" },
        { label: "Minutes each for a person", kind: "count" },
        { label: "Hours saved", kind: "count" },
      ],
      rows: lines.map((l) => [l.what, l.count, l.each, hours(l.minutes)]),
      big: n(hours(rep.savedMinutes)),
      small: `office hours saved, ${r.span}${r.covered === false ? ". Older calls are still being read" : ""}`,
      total: ["All together", lines.reduce((a, l) => a + l.count, 0), null, hours(rep.savedMinutes)],
    },
  };
}

/** Every conversation the agents had, newest first, as the Conversations page lists them. */
export function talksReport(v: ConversationsView): ReportTable {
  const list = [...v.list].sort((a, b) => b.at - a.at);
  const held = list.filter((c) => c.heldBy).length;
  return {
    kind: "talks",
    columns: [
      { label: "Last talk", kind: "text" },
      { label: "Name", kind: "text" },
      { label: "Phone", kind: "text" },
      { label: "Agent", kind: "text" },
      { label: "What they asked", kind: "text" },
      { label: "Times", kind: "count" },
      { label: "Who has them now", kind: "text" },
    ],
    rows: list.map((c) => [c.when, c.name, c.phone, c.agent, c.asked, c.times, c.heldBy ? c.heldBy.name : c.agent ?? "The agent"]),
    big: n(list.length),
    small: `${list.length === 1 ? "person" : "people"} talked with your agents, in ${v.reach}${held ? `. ${plural(held, "person", "people")} with your team now` : ""}${v.covered === false ? ". Older calls are still being read" : ""}`,
  };
}

/** One tour, as both the demo's showings and a client's console bookings give it. null: the data does not say. */
export interface TourRow {
  /** When they asked: "Wed, Dec 16, 2:51 PM". */
  asked: string | null;
  who: string;
  what: string | null;
  /** The day and time they chose, as they said it or as booked. */
  when: string | null;
  place: string | null;
  phone: string | null;
  /** Who shows it, or the agent who booked it. */
  by: string | null;
  afterHours: boolean | null;
}

/** One person looking for a home. */
export interface PersonRow {
  last: string;
  name: string;
  phone: string | null;
  asked: string;
  place: string | null;
  /** A lead status word from src/contracts/ops.ts. */
  stage: string;
  calls: number | null;
}

/** What the leasing reports need, read from the demo's showings or a client's voice console. */
export interface LeasingRows {
  tours: TourRow[];
  people: PersonRow[];
  /** "since Sep 10", for the tours. null: not known. */
  toursSince: string | null;
  /** "Sep 10 to Dec 26", for the people. null: not known. */
  peopleSpan: string | null;
  /** Showings asked for that nobody can take yet: not booked, so said apart. */
  toursWaiting?: number;
  /** World is still reading back through older calls: there are more tours to come. */
  toursSoFar: boolean;
  /** World is still reading back through older calls: there are more people to come. */
  peopleSoFar?: boolean;
}

const yes = (b: boolean | null) => (b === null ? null : b ? "Yes" : "No");

export function toursReport(d: LeasingRows): ReportTable {
  const after = d.tours.filter((t) => t.afterHours).length;
  return {
    kind: "tours",
    columns: [
      { label: "Asked on", kind: "text" },
      { label: "Person", kind: "text" },
      { label: "What they want to see", kind: "text" },
      { label: "Day and time", kind: "text" },
      { label: "Where", kind: "text" },
      { label: "Phone", kind: "text" },
      { label: "Booked by", kind: "text" },
      { label: "After hours", kind: "text" },
    ],
    rows: d.tours.map((t) => [t.asked, t.who, t.what, t.when, t.place, t.phone, t.by, yes(t.afterHours)]),
    big: n(d.tours.length),
    small: `${d.tours.length === 1 ? "tour" : "tours"} booked${d.toursSince ? ` ${d.toursSince}` : ""}${after ? `, ${n(after)} outside office hours` : ""}${d.toursWaiting ? `. ${n(d.toursWaiting)} more ${d.toursWaiting === 1 ? "needs" : "need"} someone to show the home` : ""}${d.toursSoFar ? ". Older ones are still being read" : ""}`,
  };
}

export function peopleReport(d: LeasingRows): ReportTable {
  const toured = d.people.filter((p) => p.stage !== "New" && p.stage !== "Contacted" && p.stage !== "Lost").length;
  return {
    kind: "people",
    columns: [
      { label: "Last talk", kind: "text" },
      { label: "Name", kind: "text" },
      { label: "Phone", kind: "text" },
      { label: "What they asked", kind: "text" },
      { label: "Where", kind: "text" },
      { label: "How far they got", kind: "text" },
      { label: "Calls", kind: "count" },
    ],
    rows: d.people.map((p) => [p.last, p.name, p.phone, p.asked, p.place, p.stage, p.calls]),
    big: n(d.people.length),
    small: `${d.people.length === 1 ? "person" : "people"} looking${d.peopleSpan ? `, ${d.peopleSpan}` : ""}${toured ? `. ${n(toured)} booked a tour` : ""}${d.peopleSoFar ? ". Older calls are still being read" : ""}`,
  };
}

/** One report from the town's data. */
export function buildReport(kind: PortfolioKind, d: ReportData): ReportTable {
  if (kind === "homes") return homesReport(d);
  if (kind === "owing") return owingReport(d);
  if (kind === "empty") return emptyReport(d);
  return repairsReport(d);
}

/** The sheet: the title, one line on whose it is and when, a blank row, the header, the rows, and the total. */
export function reportSheet(t: ReportTable, about: string): Cell[][] {
  const words = REPORT_WORDS[t.kind];
  return [[words.title], [`${about} ${words.what}`], [], t.columns.map((c) => c.label), ...t.rows, ...(t.total ? [t.total] : [])];
}

/** What a sheet says of its period: "Over the last 7 days." */
export function periodAbout(p: ReportPeriod): string {
  return p === "all" ? "From the first call on." : `Over the last ${PERIOD_DAYS[p]} days.`;
}

const PERIOD_FILE: Record<ReportPeriod, string> = { week: "1 week", month: "1 month", all: "from the beginning" };

/** "Homes and rents 2026-12-24.xlsx", and for the agents' reports their period: "Conversations 1 month 2026-12-24.xlsx". */
export function reportFileName(kind: ReportKind, isoDay: string, period: ReportPeriod = "week", ext: "xlsx" | "pdf" = "xlsx"): string {
  return PERIOD_KINDS.includes(kind) ? `${REPORT_WORDS[kind].file} ${PERIOD_FILE[period]} ${isoDay}.${ext}` : `${REPORT_WORDS[kind].file} ${isoDay}.${ext}`;
}

/** "All reports 1 month 2026-12-24.xlsx", or the PDF: "Report 1 month 2026-12-24.pdf". */
export function allReportsFileName(period: ReportPeriod, isoDay: string, ext: "xlsx" | "pdf" = "xlsx"): string {
  return ext === "pdf" ? `Report ${PERIOD_FILE[period]} ${isoDay}.pdf` : `All reports ${PERIOD_FILE[period]} ${isoDay}.xlsx`;
}

/** The PDF cover's words for a period: "Last 30 days". */
export const PERIOD_COVER: Record<ReportPeriod, string> = { week: "Last 7 days", month: "Last 30 days", all: "From the first call" };
