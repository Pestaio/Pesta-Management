import { checkMove, type LeasingMove } from "./leasing-moves";

// Who manages a client company, as the Pesta team says it once in Pesta HQ. The voice console keeps the people who sign
// in, mostly without a name (console ask 30), so World keeps the names and titles itself, with the company's other
// saved moves (moves-store.ts), under a key no call id can be. Only a name and a title: never a phone or an email.

export const MANAGERS_KEY = "company-managers";
const MOST = 8;
const TITLE_MAX = 40;

export interface CompanyManager {
  name: string;
  /** "Broker", "CEO". null: not said. */
  title: string | null;
}

/** The newest list saved, oldest move first. Empty when none was saved. */
export function managersOf(moves: LeasingMove[]): CompanyManager[] {
  let out: CompanyManager[] = [];
  for (const m of [...moves].sort((a, b) => a.at.localeCompare(b.at))) {
    if (m.prospect !== MANAGERS_KEY || m.kind !== "shownBy") continue;
    try {
      const v: unknown = JSON.parse(m.value);
      const list = checkManagers(v);
      if (list.ok) out = list.value;
    } catch {
      // A value World cannot read is skipped; the one before it stands.
    }
  }
  return out;
}

/** The list the Pesta team sends, checked like any name: no phone numbers or emails, a short list, no repeats. */
export function checkManagers(raw: unknown): { ok: true; value: CompanyManager[] } | { ok: false; problem: string } {
  const out: CompanyManager[] = [];
  for (const one of Array.isArray(raw) ? raw : []) {
    const r = one && typeof one === "object" ? (one as Record<string, unknown>) : {};
    const name = checkMove("shownBy", r.name);
    if (!name.ok) return name;
    if (!name.value) continue;
    const title = checkMove("shownBy", r.title ?? "");
    if (!title.ok) return title;
    if (title.value.length > TITLE_MAX) return { ok: false, problem: `Keep the title under ${TITLE_MAX} letters.` };
    if (out.some((m) => m.name.toLowerCase() === name.value.toLowerCase())) continue;
    out.push({ name: name.value, title: title.value || null });
  }
  if (out.length > MOST) return { ok: false, problem: `Up to ${MOST} people for now.` };
  return { ok: true, value: out };
}
