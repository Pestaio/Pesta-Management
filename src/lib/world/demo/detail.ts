// DEMO DATA. A building's card details, made up from the building's own seed, so they match its windows.
// Dates count back from today, so the demo always looks current. Amounts are US dollars.
//
// Everything starts as a request, the way it does in the console: a resident calls, texts, emails, writes in the
// resident portal chat, leaves a voice note or sends a photo; a lead writes on the website or calls. An agent answers
// (Joy: front desk and maintenance, Sarah: leasing, Mike: emergencies and after hours), and every step after that is
// logged: the work order, the vendor for the area, the visit, the resident being told, the close. The work order,
// emergency and activity tables are views of the same requests, so they always agree.
import type { Assignee, OwnerJob, BuildingDetail, DetailSection, NeedItem, RequestChannel, RequestKind, RequestLogEntry, RequestStatus, RequestView } from "../model";
import { demoShared, demoTown, managerOf, personName, pick, seeded, type DemoOwnerAnswer, type DemoProperty } from "./portfolio";
import { amount as billAmount, dateFormat, money, startOfDayIn } from "../dates";
import { billNeed, NET_DAYS, whose, type Bill } from "../bills";
import { areaVendor, buildingStaff, demoTeam, TRADE_WORD } from "./team";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MIN = 60_000;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
// A problem put mid-sentence: "AC not cooling" reads "AC not cooling", "Leaking sink" reads "leaking sink".
export const midSentence = (s: string) => s.replace(/[A-Za-z]+/g, (w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase()));
const day = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const STATE_WORD = { occupied: "Occupied", forRent: "For rent", movingIn: "Moving in", down: "Down", unknown: null } as const;

/** Problems and the console trade that fixes them. Handyman jobs go to the building's own tech. */
const PROBLEMS: [string, string][] = [
  ["Leaking kitchen faucet", "plumbing"], ["Dishwasher not draining", "appliance"], ["AC not cooling", "hvac"], ["Garbage disposal jammed", "plumbing"],
  ["Bathroom fan noisy", "electrical"], ["Smoke detector chirping", "handyman"], ["Running toilet", "plumbing"], ["Broken blinds", "handyman"],
  ["Door lock sticking", "locks"], ["Oven not heating", "appliance"], ["Washer leaking", "appliance"], ["Clogged bathroom sink", "plumbing"],
  ["Ceiling stain after rain", "roofing"], ["Water heater pilot out", "gas"], ["Window will not latch", "handyman"], ["Ants in the kitchen", "pest"],
];
const EMERGENCIES: [string, string, string][] = [
  ["No heat", "hvac", "keep doors closed and use the oven only for cooking, never for heat"],
  ["Water leak through ceiling", "plumbing", "move things away from the leak and put a bucket under it"],
  ["Burst pipe", "plumbing", "shut the main water valve under the sink"],
  ["Gas smell", "gas", "leave the home now, do not use switches, and call 911 from outside"],
  ["No power to the home", "electrical", "check the breaker panel by the door"],
  ["Sewage backup", "plumbing", "stop using water and keep away from the drain"],
  ["Front door will not lock", "locks", "stay inside with the chain on until the locksmith comes"],
];
// The Operations template's work order statuses (Settings tab), word for word.
const WO_STATUS = ["New", "Assigned", "Scheduled", "In progress", "Waiting on parts", "Waiting on owner approval"] as const;
const DOWN_REASONS = ["make ready after move out", "water damage repair", "renovation"];

const ASKED: Record<RequestChannel, string> = {
  call: "called",
  sms: "texted",
  email: "emailed",
  webChat: "wrote in the website chat",
  portalChat: "wrote in the resident portal chat",
  portalVoiceNote: "left a voice note in the resident portal",
  portalPhoto: "sent photos in the resident portal",
};

function channelFor(r: () => number, kind: RequestKind): RequestChannel {
  const x = r();
  if (kind === "emergency") return x < 0.88 ? "call" : "portalVoiceNote";
  if (kind === "leasing") return x < 0.38 ? "webChat" : x < 0.72 ? "call" : x < 0.9 ? "email" : "sms";
  if (kind === "rent") return x < 0.5 ? "portalChat" : x < 0.8 ? "call" : "email";
  return x < 0.36 ? "call" : x < 0.54 ? "portalPhoto" : x < 0.68 ? "portalChat" : x < 0.78 ? "portalVoiceNote" : x < 0.88 ? "email" : "sms";
}

/** What a visit costs by trade, low and high, in dollars. */
const PRICE: Record<string, [number, number]> = {
  plumbing: [180, 650], appliance: [150, 600], hvac: [250, 1400], electrical: [150, 500], locks: [90, 300],
  roofing: [400, 2200], gas: [150, 700], pest: [95, 250], handyman: [90, 250],
};
const LIMITS = [500, 750, 1000, 1500];

/** A landlord's approval limit: bills above it need the landlord's yes (Owner View, APPROVAL LIMIT, in the template). */
export function approvalLimit(landlord: string): number {
  return pick(seeded(`limit:${landlord}`), LIMITS);
}

const MEDIA: Partial<Record<RequestChannel, string>> = { call: "Call recording", portalVoiceNote: "Voice note", portalPhoto: "2 photos" };

/** zone: the town's time zone, so times read as local time there. */
export function demoDetail(p: DemoProperty, zone: string | null, now = Date.now()): BuildingDetail {
  return build(p, zone, now).detail;
}

/** What at this building needs someone now: the same requests and rent the card shows, as short sentences. */
export function demoNeeds(p: DemoProperty, zone: string | null, now = Date.now()): NeedItem[] {
  return build(p, zone, now).needs;
}

/** What the landlord portal needs from one building: rent this month and every repair with its whole log. */
export interface DemoSummary {
  month: string;
  rentDue: number;
  rentPaid: number;
  homesOwing: number;
  jobs: OwnerJob[];
}

export function demoSummary(p: DemoProperty, zone: string | null, now = Date.now()): DemoSummary {
  return build(p, zone, now).summary;
}

/** The building's vendor bills as they stand now, with what the office did in the app. */
export function demoBills(p: DemoProperty, zone: string | null, now = Date.now()): Bill[] {
  return build(p, zone, now).bills;
}

function build(p: DemoProperty, zone: string | null, now: number): { detail: BuildingDetail; needs: NeedItem[]; bills: Bill[]; summary: DemoSummary } {
  const tz = zone ?? "UTC";
  const when = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz });
  const slot = dateFormat({ weekday: "short", month: "short", day: "numeric", hour: "numeric", timeZone: tz });
  const recent = dateFormat({ month: "short", day: "numeric", timeZone: tz });
  const managerId = managerOf(p.building.id);
  const manager = demoTown(managerId)?.town.manager.name ?? "The property manager";
  if (p.added) return { detail: addedDetail(p, when(p.added.at), p.added.by), needs: [], bills: [], summary: { month: dateFormat({ month: "long", timeZone: tz })(now), rentDue: 0, rentPaid: 0, homesOwing: 0, jobs: [] } };

  const r = seeded(`detail:${p.building.id}`);
  // Midnight in the town, so made-up times fall in the town's day.
  const startOfDay = startOfDayIn(tz);
  const today = startOfDay(now);
  const city = p.building.place.city ?? "";
  const crew = buildingStaff(p);
  const homeName = (label: string) => (p.units.length === 1 ? "the home" : `Unit ${label}`);
  const limit = approvalLimit(p.landlord);
  const bills: Bill[] = [];

  const units = p.units.map((u) => {
    const lived = u.state === "occupied" || u.state === "movingIn" || (u.state === "unknown" && r() < 0.5);
    const resident = lived ? personName(r) : null;
    // Leases run 12 months; moving in starts within three weeks.
    const start = u.state === "movingIn" ? today + Math.floor(1 + r() * 20) * DAY : today - Math.floor(20 + r() * 340) * DAY;
    return { ...u, resident, start, end: start + 365 * DAY };
  });
  const lived = units.filter((u) => u.resident && u.state !== "movingIn");

  const requests: (RequestView & { at: number })[] = [];
  const add = (q: Omit<RequestView, "id" | "opened" | "log" | "media"> & { at: number; log: [number, string, string][] }) => {
    const log: RequestLogEntry[] = q.log.sort((a, b) => a[0] - b[0]).map(([t, who, what]) => ({ when: when(t), who, what }));
    requests.push({ ...q, id: `q${requests.length}`, opened: when(q.at), media: q.channel && MEDIA[q.channel] ? [MEDIA[q.channel]!] : [], log });
  };

  // Maintenance: open work orders (about one for every twelve homes, more in older buildings) and some finished ones.
  const age = (p.building.yearBuilt ?? 1990) < 1970 ? 1.5 : 1;
  const openCount = Math.floor(units.length * age * (0.04 + r() * 0.06) + (r() < 0.25 ? 1 : 0));
  const doneCount = Math.floor(units.length * 0.05 + (r() < 0.5 ? 1 : 0));
  const wos: { key: string; home: string; problem: string; trade: string; status: string; opened: number; days: number; assigned: string; estimate: number; calledFor: boolean }[] = [];
  const jobs: OwnerJob[] = [];
  for (let i = 0; i < openCount + doneCount; i++) {
    const done = i >= openCount;
    const u = lived.length ? pick(r, lived) : pick(r, units);
    const [problem, trade] = pick(r, PROBLEMS);
    const days = done ? 2 + Math.floor(r() * 12) : Math.floor(r() * 14);
    const at = Math.min(now - 20 * MIN, today - days * DAY + Math.floor((8 + r() * 11) * HOUR));
    const drawn = done ? "Completed" : days === 0 ? pick(r, WO_STATUS.slice(0, 2)) : pick(r, WO_STATUS);
    // A job nobody had, that someone in the app has since picked a vendor or tech for.
    const key = `${p.building.id}-w${i}`;
    const picked = drawn === "New" ? demoShared.picks.get(key) : undefined;
    // A repair cost waiting for the landlord: what it costs (its own seed), and what the landlord answered in their portal.
    const asking = drawn === "Waiting on owner approval";
    const estimate = asking ? Math.round((limit * (1.1 + seeded(`est:${key}`)() * 1.4)) / 5) * 5 : 0;
    const answers: DemoOwnerAnswer[] = asking ? (demoShared.ownerAnswers.get(`${key}-o`) ?? []) : [];
    const yes = answers.find((a) => a.answer === "yes");
    const status = picked || yes ? "Assigned" : drawn;
    const vendor = areaVendor(city, trade);
    const doer = vendor ?? crew.tech;
    const channel = u.resident ? channelFor(r, "maintenance") : "sms";
    const from = u.resident ? `${u.resident}, resident` : `${crew.tech}, maintenance tech`;
    // The office works the request the day it comes in; the visit is in working hours, local time.
    const step = (n: number) => Math.min(now - (6 - n) * MIN, at + 8 * MIN + n * 35 * MIN + Math.floor(r() * 10 * MIN));
    const started = status === "In progress" || status === "Waiting on parts" || status === "Completed";
    const visit = started
      ? Math.min(now - 50 * MIN, startOfDay(at) + DAY + Math.floor(9 + r() * 6) * HOUR)
      : today + Math.floor(1 + r() * 4) * DAY + Math.floor(9 + r() * 7) * HOUR;
    const log: [number, string, string][] = [[at, from, `${cap(ASKED[channel])} about ${homeName(u.label)}: ${midSentence(problem)}.`]];
    log.push([at + (channel === "call" ? 4000 : Math.floor(1 + r() * 3) * MIN), "Joy, agent", channel === "call" ? "Answered the call." : "Replied and asked a few questions."]);
    if (channel === "portalPhoto") log.push([at + 5 * MIN, "Joy, agent", "Looked at the photos and added what they show to the work order."]);
    if (channel === "portalVoiceNote") log.push([at + 5 * MIN, "Joy, agent", "Listened to the voice note and wrote it down."]);
    if (u.resident) log.push([at + 6 * MIN, "Joy, agent", `Matched ${u.resident} to ${homeName(u.label)} and an active lease.`]);
    log.push([at + 7 * MIN, "Joy, agent", `Opened a work order: ${problem}. Trade: ${TRADE_WORD[trade].toLowerCase()}.`]);
    if (status === "New") log.push([at + 8 * MIN, "Pesta World", "Waiting for the office to assign it."]);
    else if (picked) {
      log.push([at + 8 * MIN, "Pesta World", "Waiting for the office to assign it."]);
      log.push([picked.at, `${picked.by}, office`, `Picked ${picked.name} to fix it.`]);
      log.push([picked.at + 1000, "Pesta World", `Waiting for the agents to send it to ${picked.name}.`]);
    } else {
      log.push([step(1), "Joy, agent", vendor ? `Sent it to ${vendor}, the ${TRADE_WORD[trade].toLowerCase()} vendor for ${city || "this area"}, by text.` : `Sent it to ${crew.tech}, the building's maintenance tech.`]);
      log.push([step(2), doer, "Accepted the job."]);
      if (asking) {
        log.push([step(3), manager, `Asked ${p.landlord} to approve the cost: ${money(estimate)}. It is over their ${money(limit)} limit.`]);
        for (const a of answers) log.push([a.at, `${a.by}, landlord`, a.answer === "yes" ? "Said yes to the cost." : "Asked for a call before saying yes."]);
        if (yes) log.push([yes.at + 1000, "Pesta World", `Waiting for the agents to tell ${doer} to go ahead.`]);
      }
      if (status !== "Assigned" && status !== "Waiting on owner approval") {
        log.push([step(3), doer, `Booked the visit for ${slot(visit)}.`]);
        log.push([step(4), "Joy, agent", `Told ${u.resident ?? "the office"} by text: the visit is ${slot(visit)}.`]);
      }
      if (started) log.push([visit, doer, "Arrived and started the job."]);
      if (status === "Waiting on parts") log.push([Math.min(now - 5 * MIN, visit + 40 * MIN), doer, `Needs a part. It should arrive by ${recent(visit + 3 * DAY)}.`]);
      if (status === "Waiting on parts") log.push([Math.min(now - 4 * MIN, visit + 50 * MIN), "Joy, agent", `Told ${u.resident ?? "the office"} the part is on order.`]);
      if (status === "Completed") {
        log.push([visit + 90 * MIN, doer, "Finished the job."]);
        log.push([visit + 2 * HOUR, "Joy, agent", `Told ${u.resident ?? "the office"} it is done and asked if all is well.`]);
        if (u.resident) log.push([visit + 4 * HOUR, from, "Said all is well."]);
        log.push([visit + 4 * HOUR + MIN, "Pesta World", "Closed the request."]);
        // The vendor bills for the job. Its own seed, so the rest of the building stays as it was.
        if (vendor) {
          const b = demoBill(`${key}-b`, vendor, trade, problem, p.units.length === 1 ? null : u.label, visit + 90 * MIN, now, p.landlord, limit, manager, log);
          bills.push(b);
        }
      }
    }
    const qs: RequestStatus = status === "Completed" ? "done" : status === "New" ? "open" : "inProgress";
    add({ at, channel, kind: "maintenance", status: qs, title: problem, from: u.resident ? `${u.resident}, resident` : `${crew.tech}, maintenance tech`, home: u.label, log });
    const assigned = status === "New" ? "Nobody yet" : picked ? picked.name : (vendor ?? `${crew.tech}, in house`);
    if (!done) wos.push({ key, home: u.label, problem, trade, status, opened: at, days, assigned, estimate, calledFor: answers.some((a) => a.answer === "callMe") && !yes });
    const view = requests[requests.length - 1];
    jobs.push({ key, buildingId: p.building.id, address: p.building.address, home: p.units.length === 1 ? null : u.label, problem, status, opened: recent(at), days, who: assigned, log: view.log });
  }

  // Emergencies are rare: about one building in forty has one open. Mike answers, day or night.
  const ems: { home: string; what: string; at: number; ack: number }[] = [];
  if (r() < 0.025 + Math.min(0.1, units.length / 2000)) {
    const u = lived.length ? pick(r, lived) : pick(r, units);
    const [what, trade, safety] = pick(r, EMERGENCIES);
    const at = now - Math.floor(10 + r() * 600) * MIN;
    const ack = 1 + Math.floor(r() * 6);
    const tech = areaVendor(city, trade) ?? crew.tech;
    const channel = channelFor(r, "emergency");
    const from = u.resident ? `${u.resident}, resident` : "A caller";
    add({
      at, channel, kind: "emergency", status: "inProgress", title: what, from, home: u.label,
      log: [
        [at, from, `${cap(ASKED[channel])}: ${midSentence(what)} in ${homeName(u.label)}.`],
        [at + 3000, "Mike, agent", channel === "call" ? "Answered the call." : "Listened to the voice note and called back."],
        [at + 90_000, "Mike, agent", `Gave safety steps: ${safety}.`],
        [at + 2 * MIN, "Mike, agent", `Paged the on call ${TRADE_WORD[trade].toLowerCase()} tech at ${tech}.`],
        [at + ack * MIN, tech, `Answered the page in ${ack} min and is on the way.`],
        [at + ack * MIN + MIN, "Mike, agent", `Told ${u.resident ?? "the caller"} help is on the way, and told ${manager}.`],
      ],
    });
    ems.push({ home: u.label, what, at, ack });
  }

  // Leasing: every home for rent gets leads, from outside: the website chat, calls and email. Sarah answers.
  for (const u of units.filter((x) => x.state === "forRent").slice(0, 4)) {
    const lead = personName(r);
    const at = now - Math.floor(2 + r() * 96) * HOUR;
    const channel = channelFor(r, "leasing");
    const showing = today + Math.floor(1 + r() * 5) * DAY + Math.floor(10 + r() * 7) * HOUR;
    add({
      at, channel, kind: "leasing", status: "open", title: `Showing of ${homeName(u.label)}`, from: `${lead}, new lead`, home: u.label,
      log: [
        [at, `${lead}, new lead`, `${cap(ASKED[channel])} about ${homeName(u.label)}.`],
        [at + (channel === "call" ? 3000 : 2 * MIN), "Sarah, agent", `Answered: ${u.beds} bed, ${money(u.rent)} a month, ready now.`],
        [at + 6 * MIN, "Sarah, agent", `Booked a showing for ${slot(showing)} with ${crew.leasing}.`],
        [at + 7 * MIN, "Sarah, agent", `Sent ${lead} a confirmation by ${channel === "email" ? "email" : "text"}.`],
      ],
    });
  }
  for (const u of units.filter((x) => x.state === "movingIn").slice(0, 2)) {
    const at = now - Math.floor(30 + r() * 200) * HOUR;
    add({
      at, channel: "webChat", kind: "leasing", status: "done", title: `New lease for ${homeName(u.label)}`, from: `${u.resident}, new resident`, home: u.label,
      log: [
        [at - 4 * DAY, `${u.resident}, new lead`, `Wrote in the website chat about ${homeName(u.label)}.`],
        [at - 4 * DAY + 2 * MIN, "Sarah, agent", "Answered and booked a showing."],
        [at - 2 * DAY, crew.leasing, "Showed the home."],
        [at, crew.leasing, `Lease signed. Move in on ${recent(u.start)}.`],
        [at + 5 * MIN, "Sarah, agent", "Sent the welcome note and the resident portal invite."],
      ],
    });
  }

  // This month's rent: most paid in full, some partly, a few not yet. Past due first.
  const month = dateFormat({ month: "long", timeZone: tz })(today);
  const ledger = lived
    .map((u) => {
      const s = r();
      const paid = s < 0.88 ? u.rent : s < 0.94 ? Math.round((u.rent * (0.3 + r() * 0.5)) / 25) * 25 : 0;
      return { u, paid, balance: u.rent - paid, on: paid > 0 ? today - Math.floor(r() * 12) * DAY : null };
    })
    .sort((a, b) => b.balance - a.balance);
  // Some residents with a balance ask about it.
  for (const l of ledger.filter((x) => x.balance > 0).slice(0, 2)) {
    if (r() < 0.5) continue;
    const at = now - Math.floor(3 + r() * 120) * HOUR;
    const channel = channelFor(r, "rent");
    const from = `${l.u.resident}, resident`;
    add({
      at, channel, kind: "rent", status: "done", title: "Question about the balance", from, home: l.u.label,
      log: [
        [at, from, `${cap(ASKED[channel])} to ask what is still due.`],
        [at + (channel === "call" ? 3000 : 3 * MIN), "Joy, agent", `Read the Rent Ledger: ${money(l.balance)} still due for ${month}.`],
        [at + 4 * MIN, "Joy, agent", "Sent the resident portal payment page by text."],
        [at + 5 * MIN, "Pesta World", "Closed the request."],
      ],
    });
  }

  requests.sort((a, b) => b.at - a.at);
  const views: RequestView[] = requests.map(({ at, ...v }) => (void at, v));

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
  const leases: DetailSection = {
    key: "leases",
    title: "Leases",
    columns: [{ label: "Home" }, { label: "Resident" }, { label: "Starts", numeric: true }, { label: "Ends", numeric: true }, { label: "Rent", numeric: true }],
    rows: units.filter((u) => u.resident).map((u, i) => ({ id: `l${i}`, cells: [u.label, u.resident, day(u.start), day(u.end), money(u.rent)] })),
    empty: "No leases right now",
  };
  wos.sort((a, b) => b.days - a.days);
  const workOrders: DetailSection = {
    key: "workOrders",
    title: "Open Work Orders",
    columns: [{ label: "Home" }, { label: "Problem" }, { label: "Status" }, { label: "Opened", numeric: true }, { label: "Days open", numeric: true }, { label: "Assigned to" }],
    rows: wos.map((w, i) => ({ id: `w${i}`, cells: [w.home, w.problem, w.status, recent(w.opened), String(w.days), w.assigned] })),
    empty: "No open work orders",
  };
  const unpaid = bills.filter((b) => b.status !== "Paid").sort((a, b) => a.due - b.due);
  const paidBills = bills.filter((b) => b.status === "Paid").sort((a, b) => b.paid! - a.paid!);
  const sum = (l: Bill[]) => l.reduce((a, b) => a + b.amount, 0);
  const next = (b: Bill) =>
    b.status === "Paid" ? `Paid ${recent(b.paid!)}`
    : b.status === "Approved" ? `Pay by ${recent(b.due)}`
    : b.amount > limit && !b.landlordOk ? `${p.landlord} to OK`
    : "Needs your OK";
  const billsSection: DetailSection = {
    key: "bills",
    title: "Vendor Bills",
    summary: bills.length ? [`${billAmount(sum(unpaid))} to pay.`, paidBills.length ? `${billAmount(sum(paidBills))} paid.` : null, `Bills over ${money(limit)} need ${whose(p.landlord)} OK.`].filter(Boolean).join(" ") : undefined,
    columns: [{ label: "Vendor" }, { label: "Job" }, { label: "Amount", numeric: true }, { label: "Status" }, { label: "Received", numeric: true }, { label: "Next" }],
    rows: [...unpaid, ...paidBills].map((b, i) => ({ id: `b${i}`, cells: [b.vendor, `${b.problem}${b.home ? `, Unit ${b.home}` : ""}`, billAmount(b.amount), b.status, recent(b.received), next(b)] })),
    empty: "No vendor bills in the last two weeks",
  };
  const emergencies: DetailSection = {
    key: "emergencies",
    title: "Emergencies",
    columns: [{ label: "Home" }, { label: "What happened" }, { label: "Reported", numeric: true }, { label: "Answered in", numeric: true }, { label: "Handled by" }],
    rows: ems.map((e, i) => ({ id: `e${i}`, cells: [e.home, e.what, when(e.at), `${e.ack} min`, "Mike, agent"] })),
    empty: "No open emergencies",
  };
  const rent: DetailSection = {
    key: "rent",
    title: `Rent Ledger, ${month}`,
    columns: [{ label: "Home" }, { label: "Resident" }, { label: "Due", numeric: true }, { label: "Paid", numeric: true }, { label: "Balance", numeric: true }, { label: "Last payment", numeric: true }],
    rows: ledger.map((l, i) => ({ id: `r${i}`, cells: [l.u.label, l.u.resident, money(l.u.rent), money(l.paid), money(l.balance), l.on ? recent(l.on) : "None this month"] })),
    empty: "No rent due this month",
  };
  // Recent activity: the newest step of each request, plus rent received.
  const events: { at: number; text: string }[] = requests.map((q) => {
    const last = q.log[q.log.length - 1];
    return { at: q.at, text: `${q.title}: ${last.who}. ${last.what}` };
  });
  for (const l of ledger.filter((x) => x.paid > 0).slice(-4)) events.push({ at: l.on! + 10 * HOUR, text: `Rent received from ${homeName(l.u.label)}: ${money(l.paid)}.` });
  events.sort((a, b) => b.at - a.at);
  const activity: DetailSection = {
    key: "activity",
    title: "Recent activity",
    columns: [{ label: "When", numeric: true }, { label: "What happened" }],
    rows: events.filter((e) => e.at <= now).slice(0, 10).map((e, i) => ({ id: `a${i}`, cells: [when(e.at), e.text] })),
    empty: "Nothing new in the last two weeks",
  };

  const id = p.building.id;
  const waiting = (days: number) => (days === 0 ? "New today" : `Waiting ${days} ${days === 1 ? "day" : "days"}`);
  const where = (home: string) => (p.units.length === 1 ? "" : ` in Unit ${home}`);
  const needs: NeedItem[] = [
    ...ems.map((e, i): NeedItem => ({ id: `${id}-e${i}`, kind: "emergency", buildingId: id, address: p.building.address, what: `${e.what}${where(e.home)}. Mike is on it and help is on the way.`, since: when(e.at), weight: now - e.at })),
    ...wos.filter((w) => w.status === "New").map((w): NeedItem => ({ id: w.key, kind: "nobodyOnIt", buildingId: id, address: p.building.address, what: `${w.problem}${where(w.home)}.`, since: waiting(w.days), weight: w.days, choices: jobChoices(p, w.trade), job: { problem: w.problem, home: p.units.length === 1 ? null : w.home, trade: w.trade } })),
    ...wos.filter((w) => w.status === "Waiting on owner approval").map((w): NeedItem => ({ id: `${w.key}-o`, kind: "landlordOk", buildingId: id, address: p.building.address, what: `${w.problem}${where(w.home)}. ${p.landlord} has to say yes to ${money(w.estimate)}.${w.calledFor ? ` ${p.landlord} asked for a call first.` : ""}`, since: waiting(w.days), weight: w.days, amount: w.estimate })),
  ];
  const place = { buildingId: id, address: p.building.address, landlord: p.landlord, limit, where: (h: string | null) => (h ? ` in Unit ${h}` : ""), day: recent };
  for (const b of bills) {
    const n = billNeed(b, place, now);
    if (n) needs.push(n);
  }
  const owing = ledger.filter((l) => l.balance > 0);
  if (owing.length > 0) {
    const total = owing.reduce((a, l) => a + l.balance, 0);
    const n = owing.length;
    needs.push({ id: `${id}-r`, kind: "rentOwed", buildingId: id, address: p.building.address, what: `${n === 1 ? (p.units.length === 1 ? "The home" : "1 home") : `${n} homes`} still ${n === 1 ? "owes" : "owe"} ${money(total)} for ${month}.`, since: recent(today), weight: total });
  }
  const summary: DemoSummary = { month, rentDue: ledger.reduce((a, l) => a + l.u.rent, 0), rentPaid: ledger.reduce((a, l) => a + l.paid, 0), homesOwing: owing.length, jobs };
  return { detail: { requests: views, team: demoTeam(p, managerId, manager), sections: [emergencies, workOrders, billsSection, rent, unitsSection, leases, activity] }, needs, bills, summary };
}

/**
 * The vendor's bill for a finished job, with its steps added to the job's log: sent, matched, the landlord asked when it
 * is over their limit, approved, paid. Then whatever the office did in the app (demoShared.billMarks).
 */
function demoBill(key: string, vendor: string, trade: string, problem: string, home: string | null, finished: number, now: number, landlord: string, limit: number, manager: string, log: [number, string, string][]): Bill {
  const r = seeded(`bill:${key}`);
  const [lo, hi] = PRICE[trade] ?? [120, 500];
  const amount = Math.round((lo + r() * (hi - lo)) / 5) * 5;
  const number = String(1000 + Math.floor(r() * 9000));
  const received = Math.min(now - 30 * MIN, finished + Math.floor(2 + r() * 30) * HOUR);
  const age = now - received;
  // Newer bills are still waiting; older ones are mostly approved or paid.
  const x = r();
  let status: Bill["status"] = age < DAY || x < 0.35 ? "Received" : age < 3 * DAY || x < 0.6 ? "Approved" : "Paid";
  const over = amount > limit;
  let landlordOk = false;
  let paid: number | undefined;
  log.push([received, vendor, `Sent the bill: ${money(amount)}, invoice ${number}.`]);
  log.push([received + 3 * MIN, "Joy, agent", "Matched the bill to the work order and added it to Vendor Bills."]);
  if (over) log.push([received + 4 * MIN, "Joy, agent", `Asked ${landlord} to OK the bill: it is over their ${money(limit)} limit.`]);
  const okAt = Math.min(now - 20 * MIN, received + Math.floor(3 + r() * 40) * HOUR);
  if (status !== "Received") {
    if (over) {
      landlordOk = true;
      log.push([Math.max(received + 10 * MIN, okAt - HOUR), landlord, "Said yes to the bill."]);
    }
    log.push([okAt, manager, "Approved the bill."]);
  }
  if (status === "Paid") {
    paid = Math.min(now - 10 * MIN, okAt + Math.floor(1 + r() * 6) * DAY);
    log.push([paid, manager, "Marked the bill paid."]);
    log.push([Math.min(now - 5 * MIN, paid + 20 * MIN), "Joy, agent", `Told ${vendor} by email: the bill is paid.`]);
  }
  for (const m of demoShared.billMarks.get(key) ?? []) {
    if (m.action === "landlordApproved") {
      landlordOk = true;
      log.push(m.role === "landlord" ? [m.at, `${m.by}, landlord`, "Said yes to the bill."] : [m.at, `${m.by}, office`, `Wrote down that ${landlord} said yes to the bill.`]);
    } else if (m.action === "approve") {
      status = "Approved";
      log.push([m.at, `${m.by}, office`, "Approved the bill."]);
    } else {
      status = "Paid";
      paid = m.at;
      log.push([m.at, `${m.by}, office`, "Marked the bill paid."]);
      log.push([m.at + 1000, "Pesta World", `Waiting for the agents to tell ${vendor} it is paid.`]);
    }
  }
  // The landlord asked for a call before saying yes, in their portal.
  for (const a of demoShared.ownerAnswers.get(key) ?? []) if (a.answer === "callMe") log.push([a.at, `${a.by}, landlord`, "Asked for a call before saying yes."]);
  return { key, vendor, amount, number, problem, home, status, landlordOk, received, due: received + NET_DAYS * DAY, paid };
}

/** Who can take a job at this building: the area vendor for its trade first, then the building's own tech. */
export function jobChoices(p: DemoProperty, trade: string | null): Assignee[] {
  const city = p.building.place.city ?? "";
  const tech = buildingStaff(p).tech;
  const inHouse: Assignee = { name: tech, role: "inHouse", note: "This building's maintenance tech" };
  const vendor = trade ? areaVendor(city, trade) : null;
  return vendor ? [{ name: vendor, role: "vendor", note: `${TRADE_WORD[trade!]} vendor for ${city || "this area"}` }, inHouse] : [inHouse];
}

/** A building someone added in the app: only what they entered. Residents, leases and rent come in later. */
function addedDetail(p: DemoProperty, at: string, by: string): BuildingDetail {
  const none = (key: DetailSection["key"], title: string, empty: string): DetailSection => ({ key, title, columns: [], rows: [], empty });
  return {
    requests: [],
    sections: [
      none("emergencies", "Emergencies", "No open emergencies"),
      none("workOrders", "Open Work Orders", "No open work orders"),
      none("bills", "Vendor Bills", "No vendor bills yet"),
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
