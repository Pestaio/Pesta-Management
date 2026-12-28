// DEMO DATA. The resident portal for one home in the demo towns: the resident's own lease, rent and requests, read from
// the same made-up building story the office sees (detail.ts). Nothing else from the building is ever put in it.
import { residentMediaPath } from "../media";
import { CHANNEL_LABEL, type RequestLogEntry, type RequestView, type ResidentPortal, type ResidentRequest } from "../model";
import { dateFormat } from "../dates";
import { demoHomes, type DemoHome } from "./detail";
import { DEMO_COMPANY, demoProperty, demoTown, managerOf, seeded, type DemoProperty } from "./portfolio";

const DAY = 86_400_000;

/** A resident in the demo towns: one home in one building. */
export interface ResidentHere {
  id: string;
  p: DemoProperty;
  index: number;
  managerId: string;
  manager: string;
  zone: string | null;
}

/** The building and the home's place in it, from a resident's demo ID ("pm-1-p23-h4"). */
export function residentIdParts(id: string): { buildingId: string; index: number } | null {
  const m = typeof id === "string" ? /^([a-z0-9-]+-p\d+)-h(\d{1,4})$/.exec(id) : null;
  return m ? { buildingId: m[1], index: Number(m[2]) } : null;
}

export function residentHere(id: string): ResidentHere | null {
  const parts = residentIdParts(id);
  if (!parts) return null;
  const p = demoProperty(parts.buildingId);
  if (!p || p.added || parts.index >= p.units.length) return null;
  const managerId = managerOf(p.building.id);
  const t = demoTown(managerId);
  if (!t) return null;
  return { id, p, index: parts.index, managerId, manager: t.town.manager.name, zone: t.town.timeZone ?? null };
}

/** The resident's home as it stands now, or null when nobody lives there. */
export function residentHome(h: ResidentHere, now: number): DemoHome | null {
  const home = demoHomes(h.p, h.zone, now)[h.index];
  return home?.resident ? home : null;
}

// Lines a resident never sees: a cost, a bill, the landlord's answer. What is left is who did what for them.
/** The agent putting what the resident added on the same job: it does not move the job on. */
const READ_ADDED = /^Read what .+ added\b/;

const PRIVATE = /\$|\bbill\b|Vendor Bills|approve|landlord|limit|\bOK\b/i;

/** One of the resident's requests, from their side: "You" for them, and only the steps that are theirs to see. */
export function residentRequest(q: RequestView, name: string, landlord: string): ResidentRequest {
  const first = name.split(" ")[0];
  const you = (s: string) => s.split(name).join("you").split(`tell ${first}`).join("tell you");
  const steps: RequestLogEntry[] = [];
  let next: string | null = null;
  for (const e of q.log) {
    if (e.who.endsWith(", landlord") || PRIVATE.test(e.what) || e.what.includes(landlord)) continue;
    if (e.who === "Pesta World") {
      next = e.what.startsWith("Waiting") ? you(e.what) : null;
      if (e.what === "Closed the request.") steps.push(e);
      continue;
    }
    const mine = e.who.startsWith(`${name},`);
    // What the resident adds keeps them waiting for the same answer, and so does the agent putting it on the job;
    // anyone else's step moves it on.
    if (!mine && !READ_ADDED.test(e.what)) next = null;
    steps.push({ when: e.when, who: mine ? "You" : e.who, what: you(e.what) });
  }
  return {
    key: q.id,
    title: q.title,
    kind: q.kind,
    status: q.status,
    opened: q.opened,
    channel: q.channel ? CHANNEL_LABEL[q.channel] : null,
    steps,
    next: q.status === "done" ? null : next,
    ref: q.status === "done" ? null : q.ref ?? null,
    // Their own photos and videos, opened through the resident's own door.
    files: q.files?.map((f) => ({ ...f, url: residentMediaPath(f.id, null) })),
  };
}

/** How many past months of rent the portal lists. */
const HISTORY_MONTHS = 12;

/**
 * The demo's rent paid, newest first: this month as the Rent Ledger has it, then each earlier month of the lease, paid in
 * full early in the month (made up, like all demo data, and the same on every look).
 */
function demoPayments(h: ResidentHere, home: DemoHome, now: number, tz: string): ResidentPortal["payments"] {
  const monthWord = dateFormat({ month: "long", year: "numeric", timeZone: tz });
  const short = dateFormat({ month: "short", day: "numeric", timeZone: tz });
  const out: ResidentPortal["payments"] = [];
  const d = new Date(now);
  if (home.paid) out.push({ month: monthWord(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 12)), paid: home.paid, on: home.lastPaid ? short(home.lastPaid) : null });
  for (let i = 1; i <= HISTORY_MONTHS; i++) {
    const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1, 12);
    const r = seeded(`paid:${h.id}:${first}`);
    const on = first + Math.floor(r() * 6) * DAY;
    if (on < home.start) break;
    out.push({ month: monthWord(first), paid: home.rent, on: short(on) });
  }
  return out;
}

export function residentPortal(h: ResidentHere, now: number): ResidentPortal | null {
  const home = residentHome(h, now);
  if (!home) return null;
  const tz = h.zone ?? "UTC";
  const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: tz });
  const short = dateFormat({ month: "short", day: "numeric", timeZone: tz });
  const name = home.resident!;
  const b = h.p.building;
  const all = home.requests.map((q) => residentRequest(q, name, h.p.landlord));
  const movingIn = home.start > now;
  return {
    resident: { id: h.id, name, first: name.split(" ")[0] },
    company: DEMO_COMPANY,
    home: { address: b.address, city: b.place.city, state: b.place.state, unit: h.p.units.length === 1 ? null : home.label, beds: home.beds },
    movingIn,
    lease: { start: day(home.start), end: day(home.end), rent: home.rent, daysLeft: Math.max(0, Math.ceil((home.end - now) / DAY)) },
    rent: home.paid === null ? null : { month: home.month, due: home.rent, paid: home.paid, balance: home.balance!, lastPaid: home.lastPaid ? short(home.lastPaid) : null },
    payments: demoPayments(h, home, now, tz),
    // The demo has no lease documents, payment page or after-hours number: the data and the console give them
    // (docs/console-asks.md).
    agreementUrl: null,
    payUrl: null,
    afterHours: null,
    contacts: [
      { name: "Joy, agent", role: "Questions, pets, pool and amenities, day or night" },
      { name: "Sarah, agent", role: "Rent, your lease, renewing and new homes" },
      { name: "Mike, agent", role: "Repairs, lockouts and emergencies, day or night" },
    ],
    open: all.filter((q) => q.status !== "done"),
    done: all.filter((q) => q.status === "done"),
    building: { id: b.id, name: b.name ?? null, kind: b.kind, address: b.address, place: b.place, homes: h.p.units.length, mine: h.index },
  };
}

/**
 * Demo residents to look at the portal as: a few per manager, picked so each shows something different. A real
 * resident signs in with their own link.
 */
export function demoResidents(managerId: string, now: number): { id: string; name: string; home: string; city: string | null; note: string }[] {
  const t = demoTown(managerId);
  if (!t) return [];
  const want = ["Repair open", "Rent still due", "Moving in soon", "All paid up", "Repair done"];
  const found = new Map<string, { id: string; name: string; home: string; city: string | null; note: string }>();
  for (const b of t.town.buildings) {
    if (found.size === want.length) break;
    const p = demoProperty(b.id);
    if (!p || p.added) continue;
    for (const home of demoHomes(p, t.town.timeZone ?? null, now)) {
      if (!home.resident) continue;
      const note = home.start > now ? "Moving in soon"
        : home.requests.some((q) => q.kind === "maintenance" && q.status !== "done") ? "Repair open"
        : home.balance ? "Rent still due"
        : home.requests.some((q) => q.kind === "maintenance") ? "Repair done"
        : "All paid up";
      if (found.has(note)) continue;
      found.set(note, { id: home.id, name: home.resident, home: p.units.length === 1 ? b.address : `${b.address}, Unit ${home.label}`, city: b.place.city, note });
      break;
    }
  }
  return want.map((n) => found.get(n)).filter((x) => x !== undefined);
}
