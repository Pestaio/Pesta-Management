// The office's leasing moves in a client's World (docs/plan.md, "Leasing moves"): what happened with each prospect
// after the agents talked to them. Kept as a list of moves, never changed or removed, so the story of each prospect
// is always there. Pure: the store (store/moves-store.ts) keeps them; this file checks and adds them up.

/** Where the office says a prospect is. The voice console's own stage (tour booked, visit to schedule, asked) shows
 *  until the office picks one of these. */
export const OFFICE_STAGES = ["tourBooked", "toured", "noShow", "applied", "leased", "lost"] as const;
export type OfficeStage = (typeof OFFICE_STAGES)[number];

export const OFFICE_STAGE_WORDS: Record<OfficeStage, string> = {
  tourBooked: "Tour booked",
  toured: "Came to the tour",
  noShow: "Did not come",
  applied: "Applied",
  leased: "Signed the lease",
  lost: "Not moving forward",
};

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
  shownBy: string | null;
  notes: { text: string; at: string }[];
}

export const NO_OFFICE: OfficeView = { stage: null, stageAt: null, shownBy: null, notes: [] };

/** Every prospect's office view, from the moves in the order they were made. */
export function officeViews(moves: LeasingMove[]): Map<string, OfficeView> {
  const out = new Map<string, OfficeView>();
  const sorted = [...moves].sort((a, b) => a.at.localeCompare(b.at));
  for (const m of sorted) {
    const v = out.get(m.prospect) ?? { ...NO_OFFICE, notes: [] };
    if (m.kind === "stage" && (OFFICE_STAGES as readonly string[]).includes(m.value)) {
      v.stage = m.value as OfficeStage;
      v.stageAt = m.at;
    } else if (m.kind === "note" && m.value) v.notes.push({ text: m.value, at: m.at });
    else if (m.kind === "shownBy") v.shownBy = m.value || null;
    out.set(m.prospect, v);
  }
  return out;
}

/** The next steps that make sense from where a prospect is, as big buttons. Every stage stays one tap away under
 *  "Something else", so a slip is easy to put right. */
export function nextSteps(stage: OfficeStage | "toSchedule" | "asked"): OfficeStage[] {
  switch (stage) {
    case "asked":
    case "toSchedule":
      return ["tourBooked", "lost"];
    case "tourBooked":
      return ["toured", "noShow"];
    case "toured":
      return ["applied", "lost"];
    case "noShow":
      return ["tourBooked", "lost"];
    case "applied":
      return ["leased", "lost"];
    case "leased":
    case "lost":
      return [];
  }
}

export type CheckedMove = { ok: true; kind: MoveKind; value: string } | { ok: false; problem: string };

const NOTE_MAX = 500;
const NAME_MAX = 80;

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
    if (/\d{9,}/.test(value.replace(/[\s.-]/g, "")) || /\b\d{3}-\d{2}-\d{4}\b/.test(value))
      return { ok: false, problem: "That looks like a card, bank or Social Security number. Please take it out. World never keeps it." };
    if (/\b(password|passcode|pass code|pin|code|combo|combination|lock ?box|keypad|gate)\b\W{0,12}(is\W{0,4})?[A-Za-z]*\d{3,}/i.test(value))
      return { ok: false, problem: "Please take out the password or code. Door and gate codes never go in World." };
    return { ok: true, kind, value };
  }
  return { ok: false, problem: "Pick what to change." };
}

/** A prospect's key as the console gives it (its call id): plain letters, digits, dashes and underscores. */
export function prospectKeyOk(key: unknown): key is string {
  return typeof key === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(key);
}
