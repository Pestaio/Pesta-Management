// DEMO DATA. A building's card details, made up from the building's own seed, so they match its windows.
// Dates count back from today, so the demo always looks current. Amounts are US dollars.
// The agents Joy, Sarah and Mike do the work they do in the console: Joy answers maintenance calls,
// Sarah handles leasing and leads, Mike handles emergencies and after hours.
import type { BuildingDetail, DetailSection } from "../model";
import { personName, pick, seeded, type DemoProperty } from "./portfolio";

const DAY = 86_400_000;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** Recent dates in this month or last: no year needed. */
const recent = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const unitName = (p: DemoProperty, label: string) => (p.units.length === 1 ? "the home" : `Unit ${label}`);

const STATE_WORD = { occupied: "Occupied", forRent: "For rent", movingIn: "Moving in", down: "Down", unknown: null } as const;

const PROBLEMS = ["Leaking kitchen faucet", "Dishwasher not draining", "AC not cooling", "Garbage disposal jammed", "Bathroom fan noisy", "Smoke detector chirping", "Running toilet", "Broken blinds", "Door lock sticking", "Oven not heating", "Washer leaking", "Clogged bathroom sink", "Ceiling stain after rain", "Water heater pilot out", "Window will not latch"];
const WO_STATUS = ["New", "Assigned", "Scheduled", "In progress", "Waiting on parts", "Waiting on owner"];
const TECHS = ["Rivera Plumbing", "Bright Air Heating and Cooling", "Keystone Handyman", "Northside Electric", "In house: Sam Patel", "In house: Rosa Ortiz", "Quick Fix Appliance"];
const EMERGENCIES = ["No heat", "Water leak through ceiling", "Burst pipe", "Gas smell reported", "No power to unit", "Sewage backup", "Front door will not lock"];
const DOWN_REASONS = ["make ready after move out", "water damage repair", "renovation"];

/** zone: the town's time zone, so times read as local time there. */
export function demoDetail(p: DemoProperty, zone: string | null, now = Date.now()): BuildingDetail {
  const when = (t: number) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone ?? "UTC" });
  if (p.added) return addedDetail(p, when(p.added.at), p.added.by);
  const r = seeded(`detail:${p.building.id}`);
  const today = Math.floor(now / DAY) * DAY;
  const units = p.units.map((u) => {
    const lived = u.state === "occupied" || u.state === "movingIn" || (u.state === "unknown" && r() < 0.5);
    const resident = lived ? personName(r) : null;
    // Leases run 12 months; moving in starts within three weeks.
    const start = u.state === "movingIn" ? today + Math.floor(1 + r() * 20) * DAY : today - Math.floor(20 + r() * 340) * DAY;
    const end = start + 365 * DAY;
    return { ...u, resident, start, end };
  });

  const unitsSection: DetailSection = {
    key: "units",
    title: "Homes and residents",
    columns: [{ label: "Home" }, { label: "Status" }, { label: "Resident" }, { label: "Beds", numeric: true }, { label: "Rent", numeric: true }],
    rows: units.map((u, i) => ({
      id: `u${i}`,
      cells: [u.label, STATE_WORD[u.state], u.resident ?? (u.state === "down" ? `Down for ${pick(r, DOWN_REASONS)}` : u.state === "unknown" ? null : "No resident"), String(u.beds), money(u.rent)],
    })),
    empty: "No homes in this building",
  };

  const leased = units.filter((u) => u.resident);
  const leases: DetailSection = {
    key: "leases",
    title: "Leases",
    columns: [{ label: "Home" }, { label: "Resident" }, { label: "Starts", numeric: true }, { label: "Ends", numeric: true }, { label: "Rent", numeric: true }],
    rows: leased.map((u, i) => ({ id: `l${i}`, cells: [u.label, u.resident, day(u.start), day(u.end), money(u.rent)] })),
    empty: "No leases right now",
  };

  // Open work orders: about one for every twelve homes, more in older buildings.
  const age = (p.building.yearBuilt ?? 1990) < 1970 ? 1.5 : 1;
  const woCount = Math.floor(units.length * age * (0.04 + r() * 0.06) + (r() < 0.25 ? 1 : 0));
  const wos = Array.from({ length: woCount }, () => {
    const u = pick(r, units);
    const open = Math.floor(r() * 14);
    const status = open === 0 ? pick(r, WO_STATUS.slice(0, 2)) : pick(r, WO_STATUS);
    return { u, problem: pick(r, PROBLEMS), status, opened: today - open * DAY - Math.floor(r() * 10) * 3_600_000, open, tech: status === "New" ? null : pick(r, TECHS) };
  }).sort((a, b) => b.open - a.open);
  const workOrders: DetailSection = {
    key: "workOrders",
    title: "Open Work Orders",
    columns: [{ label: "Home" }, { label: "Problem" }, { label: "Status" }, { label: "Opened", numeric: true }, { label: "Days open", numeric: true }, { label: "Assigned to" }],
    rows: wos.map((w, i) => ({ id: `w${i}`, cells: [w.u.label, w.problem, w.status, recent(w.opened), String(w.open), w.tech ?? "Nobody yet"] })),
    empty: "No open work orders",
  };

  // Emergencies are rare: about one building in forty has one open.
  const ems = r() < 0.025 + Math.min(0.1, units.length / 2000) ? [{ u: pick(r, units), what: pick(r, EMERGENCIES), at: now - Math.floor(10 + r() * 600) * 60_000, ack: 1 + Math.floor(r() * 6) }] : [];
  const emergencies: DetailSection = {
    key: "emergencies",
    title: "Emergencies",
    columns: [{ label: "Home" }, { label: "What happened" }, { label: "Reported", numeric: true }, { label: "Answered in", numeric: true }, { label: "Handled by" }],
    rows: ems.map((e, i) => ({ id: `e${i}`, cells: [e.u.label, e.what, when(e.at), `${e.ack} min`, "Mike, agent"] })),
    empty: "No open emergencies",
  };

  // This month's rent: most paid in full, some partly, a few not yet. Past due first.
  const month = new Date(today).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  const due = units.filter((u) => u.resident && u.state !== "movingIn");
  const ledger = due
    .map((u) => {
      const s = r();
      const paid = s < 0.88 ? u.rent : s < 0.94 ? Math.round((u.rent * (0.3 + r() * 0.5)) / 25) * 25 : 0;
      return { u, paid, balance: u.rent - paid, on: paid > 0 ? recent(today - Math.floor(r() * 12) * DAY) : null };
    })
    .sort((a, b) => b.balance - a.balance);
  const rent: DetailSection = {
    key: "rent",
    title: `Rent Ledger, ${month}`,
    columns: [{ label: "Home" }, { label: "Resident" }, { label: "Due", numeric: true }, { label: "Paid", numeric: true }, { label: "Balance", numeric: true }, { label: "Last payment", numeric: true }],
    rows: ledger.map((l, i) => ({ id: `r${i}`, cells: [l.u.label, l.u.resident, money(l.u.rent), money(l.paid), money(l.balance), l.on ?? "None this month"] })),
    empty: "No rent due this month",
  };

  // Recent activity, newest first: what the agents and the team did here.
  const events: { at: number; text: string }[] = [];
  for (const w of wos.slice(0, 6)) events.push({ at: w.opened, text: `Joy, agent, took a call from ${unitName(p, w.u.label)} about: ${w.problem.toLowerCase()}. Work order opened.` });
  for (const e of ems) events.push({ at: e.at, text: `Mike, agent, answered an emergency call from ${unitName(p, e.u.label)}: ${e.what.toLowerCase()}. On call tech sent.` });
  for (const u of units.filter((x) => x.state === "forRent").slice(0, 3)) {
    events.push({ at: now - Math.floor(1 + r() * 96) * 3_600_000, text: `Sarah, agent, booked a showing of ${unitName(p, u.label)} with a new lead.` });
  }
  for (const u of units.filter((x) => x.state === "movingIn").slice(0, 3)) {
    events.push({ at: now - Math.floor(24 + r() * 200) * 3_600_000, text: `Lease signed for ${unitName(p, u.label)}. Move in on ${recent(u.start)}.` });
  }
  for (const l of ledger.filter((x) => x.paid > 0).slice(-4)) events.push({ at: now - Math.floor(1 + r() * 240) * 3_600_000, text: `Rent received from ${unitName(p, l.u.label)}: ${money(l.paid)}.` });
  events.sort((a, b) => b.at - a.at);
  const activity: DetailSection = {
    key: "activity",
    title: "Recent activity",
    columns: [{ label: "When", numeric: true }, { label: "What happened" }],
    rows: events.slice(0, 10).map((e, i) => ({ id: `a${i}`, cells: [when(e.at), e.text] })),
    empty: "Nothing new in the last two weeks",
  };

  return { sections: [emergencies, workOrders, rent, unitsSection, leases, activity] };
}

/** A building someone added in the app: only what they entered. Residents, leases and rent come in later. */
function addedDetail(p: DemoProperty, at: string, by: string): BuildingDetail {
  const none = (key: DetailSection["key"], title: string, empty: string): DetailSection => ({ key, title, columns: [], rows: [], empty });
  return {
    sections: [
      none("emergencies", "Emergencies", "No open emergencies"),
      none("workOrders", "Open Work Orders", "No open work orders"),
      none("rent", "Rent Ledger", "No rent entered yet"),
      {
        key: "units",
        title: "Homes and residents",
        columns: [{ label: "Home" }, { label: "Status" }, { label: "Resident" }],
        rows: p.units.map((u, i) => ({ id: `u${i}`, cells: [u.label, STATE_WORD[u.state], u.state === "occupied" ? "Not entered yet" : "No resident"] })),
        empty: "No homes in this building",
      },
      none("leases", "Leases", "No leases entered yet"),
      { key: "activity", title: "Recent activity", columns: [{ label: "When", numeric: true }, { label: "What happened" }], rows: [{ id: "a0", cells: [at, `Added to the town by ${by}.`] }], empty: "" },
    ],
  };
}
