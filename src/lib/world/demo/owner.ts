// DEMO DATA. The landlord portal, built from the same demo buildings, requests and bills the property manager sees, so
// both sides always agree. Only this landlord's buildings are read: nothing about any other landlord is ever in it.
import { addCounts, countWindows, EMPTY_COUNTS, type OwnerAsk, type OwnerJob, type OwnerPortal, type WorldDistrict, type WorldTown } from "../model";
import { dateFormat } from "../dates";
import type { Bill } from "../bills";
import { billOf, type RequestRecord } from "../requests/intake";
import { approvalLimit, demoBills, demoNeeds, demoSummary, midSentence } from "./detail";
import { demoProperty, demoShared, type DemoOwnerAnswer } from "./portfolio";

/** A landlord and the town they are in. live: what the voice console sent about one of their buildings. */
export interface OwnerHere {
  managerId: string;
  town: WorldTown;
  district: WorldDistrict;
  zone: string | null;
  live: (buildingId: string) => RequestRecord[];
}

const CALL_ME = "Asked for a call before saying yes.";
const calledFor = (key: string): boolean => (demoShared.ownerAnswers.get(key) ?? []).some((a: DemoOwnerAnswer) => a.answer === "callMe");

export function ownerPortal(h: OwnerHere, now: number): OwnerPortal {
  const name = h.district.name;
  const manager = h.town.manager.name;
  const limit = approvalLimit(name);
  const tz = h.zone ?? "UTC";
  const day = dateFormat({ month: "short", day: "numeric", timeZone: tz });
  const asks: OwnerAsk[] = [];
  const repairs: OwnerJob[] = [];
  const buildings: OwnerPortal["buildings"] = [];
  const rows: (OwnerPortal["bills"]["list"][number] & { order: number })[] = [];
  let homes = EMPTY_COUNTS;
  let due = 0;
  let collected = 0;
  let homesOwing = 0;
  let toPay = 0;
  let paid = 0;
  let month = dateFormat({ month: "long", timeZone: tz })(now);
  const byId = new Map(h.town.buildings.map((b) => [b.id, b]));

  for (const id of h.district.buildingIds) {
    const b = byId.get(id);
    const p = demoProperty(id);
    if (!b || !p) continue;
    const s = demoSummary(p, h.zone, now);
    month = s.month;
    const c = countWindows(b.windows);
    homes = addCounts(homes, c);
    due += s.rentDue;
    collected += s.rentPaid;
    homesOwing += s.homesOwing;
    const where = (home: string | null) => (home && p.units.length > 1 ? ` in Unit ${home}` : "");

    // Repair costs over the limit, waiting for this landlord's yes.
    for (const n of demoNeeds(p, h.zone, now)) {
      if (n.kind !== "landlordOk" || !n.id.endsWith("-o")) continue;
      const job = s.jobs.find((j) => `${j.key}-o` === n.id);
      if (!job) continue;
      asks.push({
        id: n.id, kind: "repair", buildingId: id, address: b.address,
        what: `${job.problem}${where(job.home)}. ${job.who} needs your OK to do the repair.`,
        amount: n.amount ?? 0, since: n.since,
        calledFor: calledFor(n.id),
      });
    }

    // Vendor bills: the made-up ones, and any the voice console sent.
    const live = h.live(id);
    const bills: Bill[] = [...demoBills(p, h.zone, now), ...live.map(billOf).filter((x): x is Bill => x !== null)];
    for (const bill of bills) {
      const waiting = bill.status === "Received" && bill.amount > limit && !bill.landlordOk;
      if (waiting) {
        const record = bill.key.startsWith("live-") ? live.find((r) => `live-${r.id}-bill` === bill.key) : null;
        const called = record ? record.events.some((e) => e.step === "note" && e.text === CALL_ME) : calledFor(bill.key);
        asks.push({
          id: bill.key, kind: "bill", buildingId: id, address: b.address,
          what: `${bill.vendor} finished: ${midSentence(bill.problem)}${where(bill.home)}. This is their bill.`,
          amount: bill.amount, since: `Due ${day(bill.due)}`, calledFor: called,
        });
      }
      if (bill.status === "Paid") paid += bill.amount;
      else toPay += bill.amount;
      rows.push({
        vendor: bill.vendor,
        job: `${bill.problem}${bill.home && p.units.length > 1 ? `, Unit ${bill.home}` : ""}`,
        address: b.address,
        amount: bill.amount,
        status: bill.status,
        next: bill.status === "Paid" ? `Paid ${day(bill.paid ?? bill.received)}` : bill.status === "Approved" ? `${manager} pays it by ${day(bill.due)}` : waiting ? "Needs your OK" : `${manager} is checking it`,
        order: bill.status === "Paid" ? 2e13 - (bill.paid ?? 0) : waiting ? 0 : bill.due,
      });
    }

    repairs.push(...s.jobs);
    buildings.push({ id, address: b.address, city: b.place.city, homes: c.total, occupied: c.occupied, due: s.rentDue, owed: s.rentDue - s.rentPaid, openRepairs: s.jobs.filter((j) => j.status !== "Completed").length });
  }

  asks.sort((a, b) => b.amount - a.amount);
  repairs.sort((a, b) => Number(a.status === "Completed") - Number(b.status === "Completed") || b.days - a.days);
  rows.sort((a, b) => a.order - b.order);
  buildings.sort((a, b) => b.homes - a.homes || a.address.localeCompare(b.address));
  return {
    owner: { id: h.district.id, name },
    manager,
    limit,
    month,
    asks,
    rent: { due, collected, owed: due - collected, homesOwing },
    homes,
    bills: { toPay, paid, list: rows.map(({ order, ...r }) => (void order, r)) },
    buildings,
    repairs,
  };
}
