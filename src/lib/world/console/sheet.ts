import "server-only";
import type { RentalHome } from "../model";
import { scrub } from "./knowledge";

// A client's availability sheet: the Google Sheet the client keeps of its homes for rent, the same one the voice
// console's leasing agent reads on every call. World reads it the console's way (the console's src/lib/sheets.ts,
// copied, not changed): headers matched by meaning, the price to quote from the "quote" columns and never market rent,
// any row not plainly available held back, a past "available" date read as ready now, and a move-in special kept as
// written. Only reads, and only Google Sheets links. The link comes from World's settings (PESTA_WORLD_CLIENT_SHEETS)
// or, once it gives it, from the console (docs/console-asks.md item 27); it is never written in World's code or git.

export type Row = Record<string, string>;

/** One home on the sheet that is free to rent. */
export type SheetHome = RentalHome;

export interface SheetBuildingHomes {
  /** As the sheet writes it. null: the sheet has no building column (one building). */
  name: string | null;
  homes: SheetHome[];
  /** Rows of this building on the sheet, rented and held ones included. */
  onSheet: number;
}

export interface SheetAvailability {
  buildings: SheetBuildingHomes[];
  /** The sheet prices a later move-in apart ("within 4 weeks" and "after 4 weeks"). */
  twoPrices: boolean;
}

/** Any Google Sheets link as its CSV export for one tab; null for anything else. */
export function sheetCsvUrl(link: string): string | null {
  const m = link.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!m) return null;
  const gid = link.match(/[#&?]gid=(\d+)/)?.[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${gid ? `&gid=${gid}` : ""}`;
}

/** Quoted fields, doubled quotes, commas and line breaks inside quotes. Pure. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

const norm = (s: string) => s.toLowerCase().replace(/</g, " under ").replace(/>/g, " over ").replace(/[^a-z0-9]+/g, " ").trim();

/** Rows keyed by the normalised header. The first row with two cells is the header, so a title banner is skipped. */
export function toRows(table: string[][]): { headers: string[]; rows: Row[] } {
  const hIdx = table.findIndex((r) => r.filter((c) => c.trim()).length >= 2);
  if (hIdx === -1) return { headers: [], rows: [] };
  const seen = new Map<string, number>();
  const headers = table[hIdx].map((h, i) => {
    const base = norm(h) || `col ${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} ${n}`;
  });
  const rows = table
    .slice(hIdx + 1)
    .map((r) => {
      const o: Row = {};
      headers.forEach((h, i) => (o[h] = (r[i] ?? "").trim()));
      return o;
    })
    .filter((o) => Object.values(o).some((v) => v !== ""));
  return { headers, rows };
}

const ALIASES = {
  property: ["property", "building", "community", "complex", "address", "site", "location", "prop"],
  unit: ["unit", "apt", "apartment", "unit number", "unit no", "suite", "number"],
  beds: ["beds", "bedrooms", "bed", "br", "bd", "bdrm"],
  baths: ["baths", "bathrooms", "bath", "ba"],
  rent: ["rent", "monthly rent", "price", "asking", "rate", "amount"],
  available: ["available", "availability", "available date", "avail", "move in", "date available", "ready"],
  status: ["status", "state", "leased", "occupied"],
  sqft: ["sqft", "sq ft", "square feet", "size"],
} as const;

function findColumn(headers: string[], meaning: keyof typeof ALIASES): string | null {
  const aliases = ALIASES[meaning];
  for (const a of aliases) {
    const exact = headers.find((h) => h === a);
    if (exact) return exact;
  }
  for (const a of aliases) {
    const partial = headers.find((h) => h.split(" ").includes(a));
    if (partial) return partial;
  }
  for (const a of aliases) {
    const loose = headers.find((h) => h.includes(a));
    if (loose) return loose;
  }
  return null;
}

/** "$2,450" is 2450; "Call for pricing" is null, never 0 (which would read as free). */
const num = (s: string | undefined) => {
  const cleaned = String(s ?? "").replace(/[^0-9.]/g, "");
  if (!/\d/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};

/** The columns to quote from: "quote" columns when the sheet has them, never market rent when anything else exists. */
function priceColumns(h: string[]): { soon: string | null; later: string | null } {
  const quotes = h.filter((x) => /\bquote\b/.test(x) && !/furnish/.test(x));
  const soon =
    quotes.find((x) => /\b(under|within|less|soon|lt)\b/.test(x) && !/lease ending/.test(x)) ??
    quotes.find((x) => !/\b(over|after|later|gt)\b/.test(x) && !/lease ending/.test(x)) ??
    null;
  const later = quotes.find((x) => x !== soon && /\b(over|after|later|gt)\b/.test(x)) ?? null;
  if (soon) return { soon, later };
  const rents = h.filter((x) => ALIASES.rent.some((a) => x === a || x.split(" ").includes(a)));
  return { soon: rents.find((x) => !/market/.test(x)) ?? rents[0] ?? null, later: null };
}

/** "1x1" is 1 bed 1 bath, "studio" is 0 beds: some sheets have a unit type column instead. */
function unitType(v: string | undefined): { beds: number | null; baths: number | null } {
  const t = String(v ?? "").trim().toLowerCase();
  const m = t.match(/^(\d+)\s*(?:x|br\s*\/?|bd\s*\/?|\/)\s*(\d+(?:\.\d)?)/);
  if (m) return { beds: Number(m[1]), baths: Number(m[2]) };
  if (/studio/.test(t)) return { beds: 0, baths: null };
  return { beds: null, baths: null };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A day as a sheet writes it ("9/7/2026", "Sep 7, 2026", "7 Sep 2026", "2026-09-07", "Oct 1"), as [year, month, day]. */
export function parseDay(v: string, today: { y: number; m: number; d: number }): [number, number, number] | null {
  const t = v.trim().replace(/(\d)(st|nd|rd|th)\b/gi, "$1");
  const us = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  const w = t.match(/^([A-Za-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/);
  const dm = t.match(/^(\d{1,2}) ([A-Za-z]{3,9})\.?,? (\d{4})$/);
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const monthOf = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase());
  // "Oct 1" with no year: this year, unless that is months ago; then next year.
  const yearOf = (mo: number, d: number) => (Date.UTC(today.y, mo, d) < Date.UTC(today.y, today.m, today.d) - 90 * 86_400_000 ? today.y + 1 : today.y);
  let y: number, mo: number, d: number;
  if (us) [y, mo, d] = [Number(us[3].length === 2 ? `20${us[3]}` : us[3]), Number(us[1]) - 1, Number(us[2])];
  else if (w && monthOf(w[1]) >= 0) [y, mo, d] = [w[3] ? Number(w[3]) : yearOf(monthOf(w[1]), Number(w[2])), monthOf(w[1]), Number(w[2])];
  else if (dm && monthOf(dm[2]) >= 0) [y, mo, d] = [Number(dm[3]), monthOf(dm[2]), Number(dm[1])];
  else if (iso) [y, mo, d] = [Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])];
  else return null;
  const out = new Date(Date.UTC(y, mo, d));
  // "Feb 30" is not a date; it is not March 2 either.
  return out.getUTCFullYear() === y && out.getUTCMonth() === mo && out.getUTCDate() === d ? [y, mo, d] : null;
}

/** When the home is ready: a date on or before today is "Now"; words the sheet uses are kept, short. */
function readyWords(v: string, today: { y: number; m: number; d: number }): string | null {
  const t = v.trim();
  if (!t) return null;
  if (/^(now|immediately|today|asap)$/i.test(t)) return "Now";
  const day = parseDay(t, today);
  if (!day) return scrub(t).slice(0, 40) || null;
  if (Date.UTC(...day) <= Date.UTC(today.y, today.m, today.d)) return "Now";
  return `${MONTHS[day[1]].replace(/^./, (c) => c.toUpperCase())} ${day[2]}`;
}

/** A note to the agent in the special column: how to quote, what to say. Not an offer, so not shown as one. */
const FOR_THE_AGENT = /^\s*(when|say|tell|do not|don'?t|never|always|mention|make sure|remember|note|agent|quote|quoting)\b|\b(when quoting|say that|tell (them|the caller|callers))\b/i;

/** A row not plainly available is held back, a row waiting for the office to check it included. */
const HELD = /leased|occupied|rented|taken|not available|unavailable|off market|confirm|pending|hold/;
const NOT_FREE = /^\s*(no|n\/a|na|none|leased|occupied|rented|taken|not available|unavailable|pending|off market)\s*$/i;

/** The homes free to rent, by building, the way the leasing agent reads the sheet. today: the client's own date. Pure. */
export function availabilityFrom(table: string[][], today: { y: number; m: number; d: number }): SheetAvailability {
  const { headers: h, rows } = toRows(table);
  const price = priceColumns(h);
  const typeCol = h.find((x) => /\b(unit type|floor ?plan|plan|layout)\b/.test(x) || x === "type") ?? null;
  const c = { property: findColumn(h, "property"), unit: findColumn(h, "unit"), beds: findColumn(h, "beds"), baths: findColumn(h, "baths"), rent: price.soon, available: findColumn(h, "available"), status: findColumn(h, "status"), sqft: findColumn(h, "sqft") };
  // "unit type" is not the unit number.
  if (c.unit && c.unit === typeCol) c.unit = h.find((x) => x !== typeCol && /^(unit|apt|apartment|unit number|unit no|suite)$/.test(x)) ?? null;
  const specialCol = h.find((x) => /concession|special|promo/.test(x)) ?? null;

  const byName = new Map<string, SheetBuildingHomes>();
  const order: SheetBuildingHomes[] = [];
  let last: string | null = null;
  for (const r of rows) {
    // A sheet grouped by building often names it only on the first row of its section.
    const named = c.property ? (r[c.property] ?? "").trim() : "";
    if (named) last = named;
    if (!(c.unit && r[c.unit]) && !(c.rent && num(r[c.rent]) != null)) continue;
    const name = c.property ? (named || last)?.slice(0, 80) ?? null : null;
    const key = name ? norm(name) : "";
    let b = byName.get(key);
    if (!b) {
      b = { name, homes: [], onSheet: 0 };
      byName.set(key, b);
      order.push(b);
    }
    b.onSheet++;
    const status = c.status ? (r[c.status] ?? "").toLowerCase() : "";
    if (HELD.test(status)) continue;
    const avail = c.available ? (r[c.available] ?? "") : "";
    if (NOT_FREE.test(avail)) continue;
    const typed = unitType(typeCol ? r[typeCol] : undefined);
    // A special the renter gets ("First month free"), never a line written for the agent ("When quoting, say ...").
    const rawSpecial = specialCol ? scrub(r[specialCol] ?? "").slice(0, 160) : "";
    const special = FOR_THE_AGENT.test(rawSpecial) ? "" : rawSpecial;
    b.homes.push({
      unit: c.unit ? (r[c.unit] || "").slice(0, 20) || null : null,
      beds: c.beds ? num(r[c.beds]) : typed.beds,
      baths: c.baths ? num(r[c.baths]) : typed.baths,
      sqft: c.sqft ? num(r[c.sqft]) : null,
      ready: readyWords(avail, today),
      rent: num(c.rent ? r[c.rent] : undefined),
      rentLater: num(price.later ? r[price.later] : undefined),
      special: special && !/^(none|no|n\/a|na|-)$/i.test(special) ? special : null,
    });
  }
  return { buildings: order, twoPrices: !!price.later };
}

/** World's settings: "client-slug=https://docs.google.com/...;other-slug=...". The sheet link of one client, or null. */
export function sheetLinkOf(slug: string, env: NodeJS.ProcessEnv = process.env): string | null {
  for (const part of (env.PESTA_WORLD_CLIENT_SHEETS ?? "").split(/[;\n]/)) {
    const at = part.indexOf("=");
    if (at < 1) continue;
    if (part.slice(0, at).trim() === slug) {
      const link = part.slice(at + 1).trim();
      return sheetCsvUrl(link) ? link : null;
    }
  }
  return null;
}

/** The client's date today, in its own time zone. */
export function todayIn(zone: string, now: number): { y: number; m: number; d: number } {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const v = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { y: v("year"), m: v("month") - 1, d: v("day") };
}

const FRESH_MS = 60_000;
const kept = new Map<string, { at: number; value: SheetAvailability }>();

/** Reads the sheet's tab as CSV, kept a minute. The problem in plain words when Google does not hand it over. */
export async function readAvailability(link: string, zone: string, now = Date.now(), fetcher: typeof fetch = fetch): Promise<{ ok: true; value: SheetAvailability } | { ok: false; problem: string }> {
  const url = sheetCsvUrl(link);
  if (!url) return { ok: false, problem: "The homes for rent sheet link is not a Google Sheets link." };
  const hit = kept.get(url);
  if (hit && now - hit.at < FRESH_MS) return { ok: true, value: hit.value };
  try {
    const res = await fetcher(url, { redirect: "follow", headers: { Accept: "text/csv" }, signal: AbortSignal.timeout(6_000) });
    const text = await res.text();
    if (!res.ok || /<html/i.test(text.slice(0, 200))) return { ok: false, problem: "Google did not hand over the homes for rent sheet just now. Reload the page in a minute." };
    const value = availabilityFrom(parseCsv(text.slice(0, 2_000_000)), todayIn(zone, now));
    kept.set(url, { at: now, value });
    return { ok: true, value };
  } catch {
    return { ok: false, problem: "The homes for rent sheet could not be read just now. Reload the page in a minute." };
  }
}
