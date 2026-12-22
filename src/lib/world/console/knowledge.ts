import "server-only";
import { callConsoleTool, type ConsoleLink } from "./mcp";

// What the agents know about a client, from the console's Rules and facts page (get_rules_and_facts, read only):
// the fact sheets the agents answer from, written by the client and Pesta. World shows them so the office sees what the
// agents say, and reads the client's buildings from a sheet about the buildings when the console has no copy of the
// client's property system (pms.ts).
//
// Only "Knowledge" sheets are kept. The house rules are instructions for the agents, and a sheet about what is not
// published is kept from the public on purpose, so neither is shown. Any sentence that speaks of a code, a password, a
// Social Security number or a bank or card number is dropped whole: World never shows those (CLAUDE.md).

export interface FactSheet {
  title: string;
  /** Paragraphs, each checked by scrub. */
  paragraphs: string[];
}

export interface SheetBuilding {
  name: string | null;
  address: string;
  city: string | null;
  zip: string | null;
  /** The sentences about it, checked by scrub. */
  about: string[];
}

const NEVER = /\b(codes?|passcodes?|passwords?|pin|lock ?box(es)?|keypad|alarm|ssn|social security|routing|account (number|no)|bank account|card number|credit card)\b/i;

/** The sentences of a paragraph, in order. */
export const sentencesOf = (p: string) => p.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z0-9"(])/).filter(Boolean);

/** A paragraph without any sentence World must never show. */
export function scrub(p: string): string {
  return sentencesOf(p).filter((s) => !NEVER.test(s)).join(" ");
}

/** The page's "# Knowledge: ..." sheets, in order, each paragraph scrubbed. Pure. */
export function factSheets(text: unknown): FactSheet[] {
  if (typeof text !== "string") return [];
  const out: FactSheet[] = [];
  for (const block of text.split(/^(?=# )/m)) {
    const m = /^# Knowledge:\s*(.+)$/m.exec(block);
    if (!m || block.indexOf(m[0]) !== 0) continue;
    const title = m[1].trim().slice(0, 80);
    if (/not published|private|internal/i.test(title)) continue;
    const paragraphs = block
      .slice(m[0].length)
      .split(/\n\s*\n/)
      .map((p) => scrub(p.trim()).slice(0, 2000))
      .filter(Boolean);
    if (paragraphs.length) out.push({ title, paragraphs });
  }
  return out;
}

// "The Linden, 1500 Maple Way, Springfield 62701. ..." or "1500 Maple Way, Springfield, IL 62701. ...": a name is optional.
const HEAD = /^(?:([^,\d][^,]{1,58}),\s*)?(\d{1,6}\s[^,]{2,60}),\s*([A-Za-z .'-]{2,40}?)(?:,?\s+[A-Z]{2})?\s+(\d{5})(?:-\d{4})?\b/;

/** The buildings in the sheets about buildings or properties: one per paragraph that opens with an address. Pure. */
export function sheetBuildings(sheets: FactSheet[]): SheetBuilding[] {
  const out: SheetBuilding[] = [];
  for (const s of sheets) {
    if (!/building|propert|communit|home/i.test(s.title)) continue;
    for (const p of s.paragraphs) {
      const m = HEAD.exec(p);
      if (!m) continue;
      const rest = p.slice(m[0].length).replace(/^[.,;]\s*/, "");
      out.push({ name: m[1]?.trim() ?? null, address: m[2].trim(), city: m[3].trim(), zip: m[4], about: sentencesOf(rest).slice(0, 12) });
    }
  }
  return out;
}

/** The client's fact sheets, or null when the console gives none to this key. */
export async function readFactSheets(link: ConsoleLink): Promise<FactSheet[] | null> {
  const got = await callConsoleTool<Record<string, unknown>>(link, "get_rules_and_facts");
  if (!got.ok) return null;
  return factSheets(got.value.text);
}
