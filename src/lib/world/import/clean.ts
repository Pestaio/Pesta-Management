import { LISTS, type ListName } from "@/contracts/ops";
import { redact } from "../redact";
import { stateCode } from "../validate";
import type { Field } from "./fields";

// One cell to a clean value, or the reason it could not be read. Pure.

export type Value = string | number;
export type Cleaned = { ok: true; value: Value } | { ok: false; why: "badPhone" | "badEmail" | "badDate" | "badNumber" | "unknownWord" };

const ok = (value: Value): Cleaned => ({ ok: true, value });

/** Spaces collapsed, never-kept numbers and codes taken out. */
export function text(s: string, max = 200): string {
  const t = redact(s.replace(/\s+/g, " ").trim());
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** The old system's own id. A home's, building's or lease's id is only ever an id, so it is kept as it is, however many
 *  digits it has. A person's or a company's could be a Social Security or tax number: then it is left out, never blanked
 *  to one same word, which would make many people one. */
function oldId(f: Field, raw: string): string {
  const id = raw.replace(/\s+/g, " ").trim().slice(0, 100);
  if ((f.tab === "Properties" || f.tab === "Units" || f.tab === "Leases") && /^[\w.-]+$/.test(id) && !/^\d{3}-\d{2}-\d{4}$/.test(id)) return id;
  return text(id) === id && !/^\d{2}-?\d{7}$/.test(id) ? id : "";
}

export function longText(s: string): string {
  const t = redact(s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim());
  return t.length > 2000 ? `${t.slice(0, 1999)}…` : t;
}

/** The first phone number in a cell, as (213) 555-0123. US and Canada numbers only. */
export function phone(s: string): string | null {
  for (let piece of s.split(/[,;/|\n]|\bor\b/i)) {
    piece = piece.replace(/^[^:]*:/, "").replace(/\s*(?:extension|ext|x|#)\.?\s*\d+\s*$/i, "");
    const d = piece.replace(/\D/g, "");
    if (!d) continue;
    const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
    if (ten.length === 10 && /^[2-9]\d{2}[2-9]/.test(ten)) return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  }
  return null;
}

/** The first email address in a cell, in lower case. */
export function email(s: string): string | null {
  return s.match(/[^\s@,;<>()"']+@[^\s@,;<>()"']+\.[a-z]{2,}/i)?.[0].toLowerCase() ?? null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function ymd(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** A date as YYYY-MM-DD, from 2025-03-01, 3/1/2025, 3/1/25, Mar 1, 2025 or an Excel day number. US order. */
export function date(s: string): string | null {
  const t = s.trim().toLowerCase();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/);
  if (m) {
    const y = m[3].length === 2 ? (+m[3] < 50 ? 2000 + +m[3] : 1900 + +m[3]) : +m[3];
    return ymd(y, +m[1], +m[2]);
  }
  m = t.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (m && MONTHS.includes(m[1])) return ymd(+m[3], MONTHS.indexOf(m[1]) + 1, +m[2]);
  m = t.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/);
  if (m && MONTHS.includes(m[2])) return ymd(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1]);
  m = t.match(/^(\d{5})(\.\d+)?$/);
  if (m && +m[1] > 20000 && +m[1] < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + +m[1] * 86400000);
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  return null;
}

/** Dollars as a number: $1,250.00, 1250, 1,250/mo, and (45.00), -45, $-45 or 45- for minus. A range is not one amount: null. */
export function money(s: string): number | null {
  const t = s.trim().replace(/\s*(\/|per)\s*(mo|month|mth)\.?$/i, "").replace(/usd/gi, "").replace(/\u2212/g, "-").replace(/\$/g, " ").trim();
  const m = t.match(/^(\()?\s*(-)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(-)?\s*(\))?$/);
  if (!m || !m[1] !== !m[5] || (m[2] && m[4])) return null;
  const n = Math.round(Number(m[3].replace(/,/g, "")) * 100) / 100;
  return n && (m[1] || m[2] || m[4]) ? -n : n;
}

/** A number: 2, 1.5, "2 bd", Studio as 0 bedrooms. */
export function number(s: string, key: string): number | null {
  const t = s.trim().toLowerCase();
  if (key === "Units.Bedrooms" && /^(studio|efficiency|bachelor)\b/.test(t)) return 0;
  const m = t.replace(/,/g, "").match(/^-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  if (key === "Properties.Year built" && (n < 1700 || n > 2100)) return null;
  return n;
}

/** Lower case, letters and digits only, for reading a cell's words (unlike norm, "No" stays "no"). */
export const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function yesNo(s: string): "Yes" | "No" | null {
  const t = words(s);
  if (/^(yes|y|true|t|1|x|on|24 7|always)$/.test(t)) return "Yes";
  if (/^(no|n|false|f|0|off|never)$/.test(t)) return "No";
  return null;
}

// Words other systems use, to the schema's own list words. Each list's own words also match, in any case or spacing.
const SAME: Partial<Record<ListName, [RegExp, string][]>> = {
  "Unit status": [
    [/^(occupied|occupied no notice|current|leased|rented)$/, "Occupied"],
    [/^(vacant|vacant unrented|available|vacant not rented|vacant available)$/, "Vacant-Unrented"],
    [/^(vacant rented|vacant leased|pre leased|preleased|vacant pre leased)$/, "Vacant-Rented"],
    [/^(notice unrented|occupied notice unrented|on notice not leased)$/, "Notice-Unrented"],
    [/^(notice rented|occupied notice rented|on notice leased|notice pre leased)$/, "Notice-Rented"],
    [/^(down|offline|not ready|out of service|non revenue|unavailable)$/, "Down"],
    [/^(model|model unit|show unit)$/, "Model"],
  ],
  "Resident status": [
    [/^(current|active|current resident|in place|occupied)$/, "Current"],
    [/^(notice|on notice|notice given|gave notice)$/, "Notice"],
    [/^(future|upcoming|pending move in|future resident)$/, "Future"],
    [/^(past|former|moved out|evicted|past resident|inactive)$/, "Past"],
    [/^(applicant|applied|application)$/, "Applicant"],
  ],
  "Lease status": [
    [/^(current|active|in effect)$/, "Current"],
    [/^(notice|on notice)$/, "Notice"],
    [/^(month to month|mtm|m2m)$/, "Month-to-month"],
    [/^(future|upcoming|pending)$/, "Future"],
    [/^(past|expired|ended|terminated|former|closed)$/, "Past"],
    [/^(eviction|evict|in eviction)$/, "Eviction"],
  ],
  "Lease type": [
    [/^(fixed|fixed term|annual|yearly|term|\d+ months?|lease)$/, "Fixed term"],
    [/^(month to month|mtm|m2m|monthly)$/, "Month-to-month"],
  ],
  "Property type": [
    [/\b(duplex|triplex|fourplex|quadplex|2 4 units?)\b/, "Multifamily (2-4 units)"],
    [/\b(apartment|apartments|apartment building|apartment complex)\b/, "Apartment building"],
    [/\b(single family|sfh|sfr|house)\b/, "Single-family home"],
    [/\b(condo|condominium|condos)\b/, "Condo"],
    [/\b(townhome|townhouse|townhomes|townhouses)\b/, "Townhome"],
    [/\b(mixed use)\b/, "Mixed-use"],
    [/\b(commercial|retail|office|industrial)\b/, "Commercial"],
    [/\bstudent\b/, "Student housing"],
    [/\bsenior\b/, "Senior living"],
    [/\b(hoa|association)\b/, "HOA"],
  ],
  Trade: [
    [/\bplumb/, "Plumbing"],
    [/\belectric/, "Electrical"],
    [/\b(hvac|heating|cooling|air conditioning|a c|ac)\b/, "HVAC"],
    [/\bappliance/, "Appliance"],
    [/\b(locksmith|locks?|keys?)\b/, "Locks and keys"],
    [/\b(pest|exterminat|termite)/, "Pest"],
    [/\b(roof|leak|gutter)/, "Roof and leaks"],
    [/\b(door|window|glass|glazing)/, "Doors and windows"],
    [/\b(floor|carpet|tile)/, "Flooring"],
    [/\bpaint/, "Paint"],
    [/\b(landscap|gardener|gardening|lawn|tree)/, "Landscaping"],
    [/\b(trash|waste|junk|hauling|dumpster)/, "Trash"],
    [/\belevator/, "Elevator"],
    [/\b(fire|sprinkler|life safety|alarm)/, "Fire and life safety"],
    [/\b(clean|janitor|maid)/, "Cleaning"],
    [/\b(general|handyman|maintenance|contractor)/, "General"],
  ],
  "Resident type": [
    [/^(tenant|primary|primary tenant|resident|leaseholder|lessee|financially responsible)$/, "Tenant"],
    [/^(co tenant|cotenant|roommate|co resident|co applicant)$/, "Co-tenant"],
    [/^(occupant|minor|child|dependent|non financially responsible)$/, "Occupant"],
    [/^(guarantor|cosigner|co signer)$/, "Guarantor"],
  ],
  "Contact preference": [
    [/^(phone|call|phone call|voice)$/, "Phone call"],
    [/^(text|sms|text message)$/, "Text"],
    [/^(email|e mail)$/, "Email"],
    [/^(portal|resident portal|online)$/, "Portal"],
  ],
};

/** A list word from the schema, or null. Trades take the first trade named ("Plumbing, HVAC"). */
export function listWord(list: ListName, s: string): string | null {
  const t = words(s);
  if (!t) return null;
  for (const w of LISTS[list] as readonly string[]) if (words(w) === t) return w;
  for (const [re, w] of SAME[list] ?? []) if (re.test(t)) return w;
  return null;
}

/** A cell for a field: its clean value, or why it could not be read. Empty cells never get here. */
export function clean(f: Field, raw: string): Cleaned {
  switch (f.kind) {
    case "text":
      if (f.key.endsWith(".Old system ID")) return ok(oldId(f, raw));
      if (f.key === "Properties.State") return ok(stateCode(raw) ?? text(raw));
      return ok(text(raw));
    case "long":
      return ok(longText(raw));
    case "phone": {
      const v = phone(raw);
      return v ? ok(v) : { ok: false, why: "badPhone" };
    }
    case "email": {
      const v = email(raw);
      return v ? ok(v) : { ok: false, why: "badEmail" };
    }
    case "date": {
      const v = date(raw);
      return v ? ok(v) : { ok: false, why: "badDate" };
    }
    case "money": {
      const v = money(raw);
      return v == null ? { ok: false, why: "badNumber" } : ok(v);
    }
    case "number": {
      const v = number(raw, f.key);
      return v == null ? { ok: false, why: "badNumber" } : ok(v);
    }
    case "yesno": {
      const v = yesNo(raw);
      return v ? ok(v) : { ok: false, why: "unknownWord" };
    }
    case "list": {
      const v = listWord(f.list!, raw);
      return v ? ok(v) : { ok: false, why: "unknownWord" };
    }
  }
}
