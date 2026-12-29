// DEMO DATA. The vendor portal, built from the same demo jobs and bills the property manager and the landlord see, so
// all three always agree. Only this vendor's jobs and bills are read: a first name and a unit is all it knows about a
// resident, and nothing about rent, landlords' limits or other vendors' prices is ever in it.
import type { VendorAction, VendorJob, VendorPortal, VendorStage } from "../model";
import { amount as billAmount, dateFormat, startOfDayIn } from "../dates";
import { overLimit } from "../bills";
import { approvalLimit, demoVendorSide, type DemoVendorJob } from "./detail";
import { DEMO_COMPANY, demoProperty, demoShared, type DemoProperty } from "./portfolio";
import { TRADE_WORD, vendorPapers } from "./team";

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** A vendor and the buildings their trade covers in their city. */
export interface VendorHere {
  id: string;
  name: string;
  trade: string;
  city: string;
  zone: string | null;
  buildingIds: string[];
}

/** When a visit is, in plain words: "Today 10 AM", "Tomorrow 1 PM", "Fri Dec 22, 9 AM". */
export function visitWords(t: number, now: number, zone: string | null): string {
  const tz = zone ?? "UTC";
  const today = startOfDayIn(tz)(now);
  const hour = dateFormat({ hour: "numeric", timeZone: tz })(t);
  if (t >= today && t < today + DAY) return `Today ${hour}`;
  if (t >= today + DAY && t < today + 2 * DAY) return `Tomorrow ${hour}`;
  return `${dateFormat({ weekday: "short", month: "short", day: "numeric", timeZone: tz })(t)}, ${hour}`;
}

/** The visit times a vendor can book with one tap: the next two working days, morning and afternoon. No Sundays. */
export function visitSlots(now: number, zone: string | null): number[] {
  const tz = zone ?? "UTC";
  const startOfDay = startOfDayIn(tz);
  const weekday = dateFormat({ weekday: "short", timeZone: tz });
  const days: number[] = [];
  for (let d = 1; days.length < 2 && d < 5; d++) {
    // Noon, then back to midnight: a day boundary that does not move with daylight saving.
    const start = startOfDay(startOfDay(now) + d * DAY + 12 * HOUR);
    if (weekday(start + 12 * HOUR) !== "Sun") days.push(start);
  }
  return [days[0] + 9 * HOUR, days[0] + 13 * HOUR, days[1] + 9 * HOUR];
}

/** The buttons for a job, in the order the work happens. One big next step, at most one small one. */
function actionsFor(stage: VendorStage, now: number, zone: string | null): VendorAction[] {
  switch (stage) {
    case "offered":
      return [{ step: "took", label: "Take it", main: true }, { step: "cantDo", label: "Can't do it", main: false }];
    case "toBook":
      return visitSlots(now, zone).map((visit) => ({ step: "booked", label: visitWords(visit, now, zone), main: false, visit }));
    case "booked":
      return [{ step: "onTheWay", label: "I'm on my way", main: true }, { step: "started", label: "I'm here, start the job", main: false }];
    case "onTheWay":
      return [{ step: "started", label: "I'm here, start the job", main: true }];
    case "working":
      return [{ step: "finished", label: "Finished", main: true }, { step: "needPart", label: "Need a part", main: false }];
    case "parts":
      return [{ step: "backOn", label: "The part is here", main: true }];
    case "toBill":
      return [{ step: "bill", label: "Send my bill", main: true }];
    case "waitingOwner":
      return [];
  }
}

export function vendorJobView(j: DemoVendorJob, now: number, zone: string | null): VendorJob {
  const opened = dateFormat({ month: "short", day: "numeric", timeZone: zone ?? "UTC" })(j.opened);
  return {
    key: j.key,
    address: j.address,
    city: j.city,
    home: j.home,
    problem: j.problem,
    stage: j.stage,
    // A finished job's visit is over: only a visit still to come, or today's, is shown.
    visit: j.visit === null || j.stage === "toBill" ? null : visitWords(j.visit, now, zone),
    opened,
    resident: j.resident,
    askFor: j.askFor,
    manager: j.manager,
    actions: actionsFor(j.stage, now, zone),
    asked: j.asked === null ? null : dateFormat({ month: "short", day: "numeric", timeZone: zone ?? "UTC" })(j.asked),
  };
}

/** This vendor's jobs at one building, as they stand now. */
export function vendorJobsAt(p: DemoProperty, h: VendorHere, now: number): DemoVendorJob[] {
  return demoVendorSide(p, h.zone, now).jobs.filter((j) => j.vendor === h.name);
}

export function vendorPortal(h: VendorHere, now: number): VendorPortal {
  const tz = h.zone ?? "UTC";
  const today = startOfDayIn(tz)(now);
  const day = dateFormat({ month: "short", day: "numeric", timeZone: tz });
  const jobs: DemoVendorJob[] = [];
  const bills: (NonNullable<VendorPortal["bills"]>["list"][number] & { order: number })[] = [];
  let toBePaid = 0;
  let paid = 0;
  let finished = 0;

  for (const id of h.buildingIds) {
    const p = demoProperty(id);
    if (!p) continue;
    const side = demoVendorSide(p, h.zone, now);
    jobs.push(...side.jobs.filter((j) => j.vendor === h.name));
    finished += side.all.filter((j) => j.status === "Completed" && j.who === h.name).length;
    const limit = approvalLimit(p.landlord);
    for (const b of side.bills) {
      if (b.vendor !== h.name) continue;
      if (b.status === "Paid") paid += b.amount;
      else toBePaid += b.amount;
      const next =
        b.status === "Paid" ? `Paid ${day(b.paid!)}`
        : b.status === "Approved" ? `Approved. Paid by ${day(b.due)}`
        : overLimit(b, limit) && !b.landlordOk ? "Waiting for the owner's OK"
        : "The office is checking it";
      bills.push({
        key: b.key,
        job: `${b.problem}${b.home ? `, Unit ${b.home}` : ""}`,
        address: p.building.address,
        amount: b.amount,
        status: b.status,
        next,
        // Still to be paid first, then paid; newest first in each, so a bill just sent is on top.
        order: b.status === "Paid" ? 2e15 - b.paid! : 1e15 - b.received,
      });
    }
  }

  const views = jobs.map((j) => ({ raw: j, view: vendorJobView(j, now, h.zone) }));
  const at = (j: DemoVendorJob) => j.visit ?? 0;
  const isToday = (j: DemoVendorJob) => j.stage === "working" || j.stage === "onTheWay" || (j.stage === "booked" && j.visit !== null && j.visit < today + DAY);
  const rank: Record<VendorStage, number> = { working: 0, onTheWay: 1, booked: 2, parts: 3, toBook: 4, waitingOwner: 5, offered: 6, toBill: 7 };
  const pickOut = (keep: (j: DemoVendorJob) => boolean) =>
    views
      .filter((v) => keep(v.raw))
      .sort((a, b) => (a.raw.asked === null ? 1 : 0) - (b.raw.asked === null ? 1 : 0) || rank[a.raw.stage] - rank[b.raw.stage] || at(a.raw) - at(b.raw) || a.raw.opened - b.raw.opened)
      .map((v) => v.view);
  const papers = vendorPapers(h.city, h.trade, now);

  return {
    vendor: { id: h.id, name: h.name, trade: TRADE_WORD[h.trade], city: h.city },
    company: DEMO_COMPANY,
    papers: {
      insurance: { until: day(papers.insurance.until), state: papers.insurance.state },
      license: { until: day(papers.license.until), state: papers.license.state },
    },
    offered: pickOut((j) => j.stage === "offered"),
    today: pickOut(isToday),
    toBook: pickOut((j) => j.stage === "toBook"),
    toBill: pickOut((j) => j.stage === "toBill"),
    later: pickOut((j) => !isToday(j) && j.stage !== "offered" && j.stage !== "toBook" && j.stage !== "toBill"),
    finished,
    alerts: demoShared.vendorAlerts.get(h.id)?.by ?? null,
    bills: { toBePaid, paid, list: bills.sort((a, b) => a.order - b.order).map(({ order, ...b }) => (void order, b)) },
  };
}

/** The bill sentence after a vendor sends one: what they typed, read back. */
export const billSentWords = (amount: number) => `Bill sent: ${billAmount(amount)}. You can follow it in Bills.`;
