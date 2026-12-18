import "server-only";
import type { Loaded } from "../source";
import type { ClientLeasingView, ClientProspect } from "../model";
import { dateFormat } from "../dates";
import { consoleLink, callConsoleTool, listOf } from "./mcp";
import { scrub } from "./knowledge";
import { NO_OFFICE, officeViews, type LeasingMove } from "../leasing-moves";
import { movesStore, type MovesStore } from "../moves-store";
import { consoleSlugOf, consoleWorld, type ConsoleWorld } from "./world";

// Leasing in a client's World (docs/plan.md, "Leasing in a client's World"), read live from the voice console and
// never written: the prospects who called, the tours Sarah booked, the visits waiting for a person to schedule, the
// homes listed for rent, what Sarah tells callers, and whether a showing calendar is connected.

const OFFICE = "office";
const CALLS = 100;
const SYSTEM: Record<string, string> = { buildium: "Buildium", appfolio: "AppFolio", yardi: "Yardi", rentvine: "Rentvine", knock: "Knock" };
/** Fact sheets about renting, by their title. */
const RENTING = /leas|apply|applic|rent|pet|tour|show|qualif|move|deposit|fee|parking/i;

type Rec = Record<string, unknown>;
const text = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);
const word = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

const PHONE = /(\+?\d[\d\s().-]{7,}\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;

/**
 * A call's words fit for the Leasing room: no list dashes, no phone number or email (they stay in the console), nothing
 * scrub drops, and whole sentences only, up to about max characters.
 */
export function tidy(raw: unknown, max = 320): string {
  if (typeof raw !== "string") return "";
  const flat = raw
    .replace(/^\s*[-*\u2022]\s*/gm, "")
    .replace(PHONE, "(number in the console)")
    .replace(EMAIL, "(email in the console)")
    .replace(/\s+/g, " ")
    .trim();
  let out = "";
  for (const s of scrub(flat).split(/(?<=[.!?])\s+/)) {
    if (out && out.length + s.length + 1 > max) break;
    out = out ? `${out} ${s}` : s.slice(0, max);
  }
  return out;
}

/** A call is a prospect's when the console says the caller was one, or the call booked a tour or took a lead. */
export function isProspectCall(c: Rec): boolean {
  if (["spam", "no_contact"].includes(word(c.call_type)) || ["spam", "no_contact"].includes(word(c.outcome))) return false;
  return word(c.caller_type) === "prospect" || (c.booking !== null && typeof c.booking === "object") || ["booked", "lead", "tour_booked"].includes(word(c.call_type)) || word(c.filed_as) === "tour_booked";
}

/** The tour a call booked, as the console keeps it: what, then when as the caller said it. */
export function tourOf(booking: unknown): string | null {
  if (!booking || typeof booking !== "object") return null;
  const b = booking as Rec;
  const parts = [text(b.what, 120), text(b.when_text, 80)].filter(Boolean);
  return parts.length ? parts.join(", ") : "A tour, time not given";
}

/** The client's leasing, from the console's answers. Pure. */
export function leasingFrom(
  w: Pick<ConsoleWorld, "name" | "zone" | "town" | "units" | "sheets" | "placeOf">,
  calls: Rec[],
  waiting: Rec[],
  details: Rec | null,
  now: number,
): ClientLeasingView {
  const zone = w.zone ?? "UTC";
  const when = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
  const day = dateFormat({ month: "short", day: "numeric", timeZone: zone });
  const address = new Map(w.town.buildings.map((b) => [b.id, b.address]));

  const visits = waiting.filter((m) => /visit|tour|showing/i.test(String(m.kind ?? "")));
  const visitCalls = new Set(visits.map((m) => text(m.call_id, 100)).filter(Boolean));
  const seen = new Set<string>();
  const prospects: ClientProspect[] = [];
  let oldest = Infinity;
  for (const c of calls) {
    const id = text(c.id, 100);
    const t = typeof c.at === "string" ? Date.parse(c.at) : NaN;
    if (!id || seen.has(id) || !Number.isFinite(t) || t > now + 60_000 || !isProspectCall(c)) continue;
    seen.add(id);
    oldest = Math.min(oldest, t);
    const tour = tourOf(c.booking);
    const buildingId = w.placeOf(c.property);
    prospects.push({
      key: `p-${id}`,
      name: text(c.caller_name, 60) ?? text(c.booking && (c.booking as Rec).who, 60) ?? "Someone looking for a home",
      when: when(t),
      asked: tidy(c.summary) || "The call has no summary.",
      agent: text(c.agent, 60),
      stage: tour ? "Tour booked" : "Contacted",
      wantsVisit: !tour && visitCalls.has(id),
      tour,
      buildingId,
      address: buildingId ? (address.get(buildingId) ?? null) : null,
      office: NO_OFFICE,
    });
  }

  const toSchedule = visits
    .map((m) => ({ m, t: typeof m.at === "string" ? Date.parse(m.at) : NaN }))
    .filter((x) => Number.isFinite(x.t))
    .sort((a, b) => a.t - b.t)
    .map(({ m, t }) => ({
      key: `v-${text(m.id, 100) ?? t}`,
      name: text(m.from, 60) ?? "Someone looking for a home",
      when: when(t),
      what: tidy(m.summary ?? m.message) || "Wants to visit a home.",
      where: text(m.where, 120),
    }));

  let homes: ClientLeasingView["homes"] = null;
  if (w.units.size) {
    homes = [];
    for (const [buildingId, list] of w.units) {
      for (const u of list) {
        if (u.occupied === false && u.listed) homes.push({ buildingId, address: address.get(buildingId) ?? "Address missing", home: u.number, beds: u.bedrooms, baths: u.bathrooms, sizeSqFt: u.sizeSqFt, rent: u.marketRent });
      }
    }
    homes.sort((a, b) => a.address.localeCompare(b.address, "en", { numeric: true }) || a.home.localeCompare(b.home, "en", { numeric: true }));
  }

  const linked = Array.isArray(details?.connected_accounts) ? (details!.connected_accounts as Rec[]) : [];
  const cal = linked.find((x) => word(x.kind) === "calendar" && word(x.status) === "connected");
  const since = cal && typeof cal.since === "string" && Number.isFinite(Date.parse(cal.since)) ? day(Date.parse(cal.since)) : null;

  return {
    client: w.name,
    span: Number.isFinite(oldest) ? `${day(oldest)} to ${day(now)}` : null,
    prospects,
    toSchedule,
    homes,
    facts: (w.sheets ?? []).filter((s) => RENTING.test(s.title)),
    calendar: { connected: !!cal, since },
    system: SYSTEM[word(details?.pms)] ?? null,
    consoleUrl: typeof details?.console_url === "string" && /^https:\/\//.test(details.console_url) ? details.console_url : null,
    saving: { on: false, problem: null },
  };
}

/** The office's updates on each prospect (leasing-moves.ts). null: no database, so saving is not switched on. */
export function withOffice(view: ClientLeasingView, moves: Loaded<LeasingMove[]> | null): ClientLeasingView {
  if (!moves) return { ...view, saving: { on: false, problem: null } };
  if (!moves.ok) return { ...view, saving: { on: true, problem: moves.missing } };
  const office = officeViews(moves.value);
  return { ...view, prospects: view.prospects.map((p) => ({ ...p, office: office.get(p.key) ?? NO_OFFICE })), saving: { on: true, problem: null } };
}

export async function consoleLeasing(orgId: string, managerId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now(), store: MovesStore | null = movesStore(env)): Promise<Loaded<ClientLeasingView>> {
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  if (managerId !== OFFICE) return { ok: false, missing: "This client's World has one office." };
  const w = await consoleWorld(orgId, env, now);
  if (!w.ok) return w;
  const link = { ...base, org: slug };
  const [l, m, d] = await Promise.all([
    callConsoleTool<unknown>(link, "list_calls", { limit: CALLS }),
    callConsoleTool<unknown>(link, "list_messages"),
    callConsoleTool<Rec>(link, "get_client_details"),
  ]);
  if (!l.ok) return { ok: false, missing: l.problem };
  const view = leasingFrom(w.value, listOf<Rec>(l, "calls"), m.ok ? listOf<Rec>(m, "waiting") : [], d.ok ? d.value : null, now);
  return { ok: true, value: withOffice(view, store ? await store.list(orgId) : null) };
}
