// The office's leasing moves in a client's World (docs/plan.md, "Leasing moves"): what happened with each prospect
// after the agents talked to them. Kept as a list of moves, never changed or removed, so the story of each prospect
// is always there. Pure: the store (moves-store.ts) keeps them; this file checks and adds them up.

import { LISTS, type LeadStatus } from "@/contracts/ops";

/** Where the office says a prospect is: the Operations sheet's own Lead status words (src/contracts/ops.ts), so the same
 *  word means the same thing in World, in the sheet and to the agents. "New" is left out: every prospect here already
 *  talked to an agent. */
export type OfficeStage = Exclude<LeadStatus, "New">;
export const OFFICE_STAGES: readonly OfficeStage[] = LISTS["Lead status"].filter((s): s is OfficeStage => s !== "New");

/** Moves saved before World took the sheet's words (2026-12-18), read as the word they meant. */
const OLD_STAGE: Record<string, OfficeStage> = { tourBooked: "Tour booked", toured: "Toured", applied: "Applied", leased: "Lease signed", lost: "Lost" };

/** The note a "Did not come" tap writes. A missed tour is not a Lead status in the sheet, so it is kept as a note. */
export const NO_SHOW_NOTE = "Did not come to the tour.";

const stageWord = (v: string): OfficeStage | null => (OFFICE_STAGES as readonly string[]).includes(v) ? (v as OfficeStage) : (OLD_STAGE[v] ?? null);

export type MoveKind = "stage" | "note" | "shownBy";

export interface LeasingMove {
  /** A new id from the store (a random UUID), never "last one plus one". */
  id: string;
  prospect: string;
  kind: MoveKind;
  /** The stage, the note's words, or the name of who shows the home ("" takes the name away). */
  value: string;
  at: string;
}

/** What the office has said about one prospect, from all its moves, oldest first. */
export interface OfficeView {
  stage: OfficeStage | null;
  stageAt: string | null;
  /** How far the person got before any "Lost": the last stage set that is not Lost. A slip put right counts as put
   *  right, and a person lost after applying still counts as applied. */
  reached: Exclude<OfficeStage, "Lost"> | null;
  shownBy: string | null;
  notes: { text: string; at: string }[];
}

export const NO_OFFICE: OfficeView = { stage: null, stageAt: null, reached: null, shownBy: null, notes: [] };

/** Every prospect's office view, from the moves in the order they were made. */
export function officeViews(moves: LeasingMove[]): Map<string, OfficeView> {
  const out = new Map<string, OfficeView>();
  const sorted = [...moves].sort((a, b) => a.at.localeCompare(b.at));
  for (const m of sorted) {
    const v = out.get(m.prospect) ?? { ...NO_OFFICE, notes: [] };
    const word = m.kind === "stage" ? stageWord(m.value) : null;
    if (word) {
      v.stage = word;
      v.stageAt = m.at;
      if (word !== "Lost") v.reached = word;
    } else if (m.kind === "stage" && m.value === "noShow") v.notes.push({ text: NO_SHOW_NOTE, at: m.at });
    else if (m.kind === "note" && m.value) v.notes.push({ text: m.value, at: m.at });
    else if (m.kind === "shownBy") v.shownBy = m.value || null;
    out.set(m.prospect, v);
  }
  return out;
}

/** The next steps that make sense from where a prospect is, as big buttons. Every stage stays one tap away under
 *  "Something else", so a slip is easy to put right. */
export function nextSteps(stage: LeadStatus): OfficeStage[] {
  switch (stage) {
    case "New":
    case "Contacted":
      return ["Tour booked", "Lost"];
    case "Tour booked":
      return ["Toured", "Lost"];
    case "Toured":
      return ["Applied", "Lost"];
    case "Applied":
      return ["Approved", "Lost"];
    case "Approved":
      return ["Lease signed", "Lost"];
    case "Lease signed":
    case "Lost":
      return [];
  }
}

export type CheckedMove = { ok: true; kind: MoveKind; value: string } | { ok: false; problem: string };

const NOTE_MAX = 500;
const NAME_MAX = 80;

/** A password, PIN or door, gate, alarm or lockbox code followed by its digits. A zip, postal or area code is fine. */
const SECRET_CODE =
  /\b(password|passcode|pass code|pin|combo|combination|lock ?box|keypad|(?<!\b(?:zip|postal|area|promo|country)\s)code)\b\W{0,12}(is\W{0,4})?[A-Za-z]*\d{3,}/i;

/** True when a note holds a Social Security number, or a long run of digits that is not a phone number: a card or bank
 *  number. A phone number (10 digits, or 11 starting with 1) and a zip code are fine, so the office can write
 *  "called back on 415 555 0134" or "wants 94110". */
export function looksLikeSecretNumber(text: string): boolean {
  if (/\b\d{3}[-\s.]\d{2}[-\s.]\d{4}\b/.test(text)) return true;
  if (/\b(account|acct|routing|card|ssn|social security)\b\D{0,20}\d{4,}/i.test(text)) return true;
  // A date next to an hour ("12-30-2026 4 pm") is not a long number: dates are taken out before counting digits.
  const undated = text.replace(/\b(?:\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2})(?![-/.]?\d)/g, " date ");
  for (const run of undated.match(/\+?\d[\d\s().-]{7,}\d/g) ?? []) {
    const digits = run.replace(/\D/g, "");
    if (digits.length < 9) continue;
    if (digits.length === 10 || (digits.length === 11 && digits.startsWith("1"))) continue;
    return true;
  }
  return false;
}

/** What the office sends, checked before anything is kept. World never keeps a card, bank or Social Security number,
 *  a password or a door or gate code, so a note that looks like one comes back to be fixed. */
export function checkMove(kind: unknown, raw: unknown): CheckedMove {
  const value = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (kind === "stage") {
    return (OFFICE_STAGES as readonly string[]).includes(value) ? { ok: true, kind, value } : { ok: false, problem: "Pick what happened." };
  }
  if (kind === "shownBy") {
    if (value.length > NAME_MAX) return { ok: false, problem: `Keep the name under ${NAME_MAX} letters.` };
    if (/\d{3,}|@/.test(value)) return { ok: false, problem: "Just the person's name here, no phone number or email." };
    return { ok: true, kind, value };
  }
  if (kind === "note") {
    if (value.length < 2) return { ok: false, problem: "Write the note first." };
    if (value.length > NOTE_MAX) return { ok: false, problem: `That is a long note. Keep it under ${NOTE_MAX} letters.` };
    if (looksLikeSecretNumber(value))
      return { ok: false, problem: "That looks like a card, bank or Social Security number. Please take it out. World never keeps it." };
    if (SECRET_CODE.test(value)) return { ok: false, problem: "Please take out the password or code. Door and gate codes never go in World." };
    return { ok: true, kind, value };
  }
  return { ok: false, problem: "Pick what to change." };
}

/**
 * The company's showing team, kept as office moves under two keys no call id can be: who shows homes, and whose
 * calendar the voice console's showing calendar is. The console says a calendar is connected but not whose (console
 * ask 28), so the office says it once.
 */
export const TEAM_PEOPLE = "team-showers";
export const TEAM_CALENDAR = "team-calendar";
const TEAM_MAX = 8;

export interface ShowingTeam {
  people: string[];
  /** The person whose calendar the leasing agent books into. null: not said. */
  calendarOwner: string | null;
}

export const NO_TEAM: ShowingTeam = { people: [], calendarOwner: null };

const splitNames = (v: string) => v.split(",").map((n) => n.trim()).filter(Boolean);

/** The showing team, from the newest team moves. */
export function showingTeam(moves: LeasingMove[]): ShowingTeam {
  let people: string[] = [];
  let calendarOwner: string | null = null;
  for (const m of [...moves].sort((a, b) => a.at.localeCompare(b.at))) {
    if (m.kind !== "shownBy") continue;
    if (m.prospect === TEAM_PEOPLE) people = splitNames(m.value);
    else if (m.prospect === TEAM_CALENDAR) calendarOwner = m.value.trim() || null;
  }
  return { people, calendarOwner: calendarOwner && people.includes(calendarOwner) ? calendarOwner : null };
}

/** The team the office sends, checked like any name: no phone numbers or emails, a short list. */
export function checkTeam(people: unknown, calendarOwner: unknown): { ok: true; value: ShowingTeam } | { ok: false; problem: string } {
  const names: string[] = [];
  for (const raw of Array.isArray(people) ? people : []) {
    const one = checkMove("shownBy", raw);
    if (!one.ok) return one;
    if (one.value.includes(",")) return { ok: false, problem: "One name at a time, with no commas." };
    if (one.value && !names.some((n) => n.toLowerCase() === one.value.toLowerCase())) names.push(one.value);
  }
  if (names.length > TEAM_MAX) return { ok: false, problem: `Up to ${TEAM_MAX} people for now.` };
  const owner = typeof calendarOwner === "string" ? calendarOwner.trim() : "";
  if (owner && !names.includes(owner)) return { ok: false, problem: "Pick the calendar's owner from the people who show homes." };
  return { ok: true, value: { people: names, calendarOwner: owner || null } };
}

/** A prospect's key as the console gives it (its call id): plain letters, digits, dashes and underscores. */
export function prospectKeyOk(key: unknown): key is string {
  return typeof key === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(key);
}
