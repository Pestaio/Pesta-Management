import type { NeedItem } from "@/lib/world/model";
import { LOCKOUT } from "@/lib/world/lockout";

// What pops up over a building on the board, from the same list as Needs now: nothing here is made up.
//   emergency: an emergency is open (the agent is on it, or it waits for a call back)
//   needsYou:  a request nobody has yet, a vendor with no news, a showing nobody can do, a landlord's yes, or a vendor
//              bill to OK or pay. With emergencies and rent it adds up to the number on Needs you now.
//   rent:      homes that still owe this month's rent
export type AlertKind = "emergency" | "needsYou" | "rent";
export const ALERT_KINDS: AlertKind[] = ["emergency", "needsYou", "rent"];

/** Emergencies the board must draw so nobody can miss them, read from the words of the report itself. */
export type Hazard = "fire" | "flood" | "gas" | "lockout";
export const HAZARD_WORD: Record<Hazard, string> = { fire: "Fire", flood: "Flooding", gas: "Gas smell", lockout: "Locked out" };


const HAZARD_TEST: [Hazard, RegExp][] = [
  ["fire", /\b(fire|flames?|burning|on fire)\b|\bsmoke\b(?!\s+(detector|alarm))/i],
  ["gas", /\bgas\s+(smell|leak)|\bsmell(s|ing)? (of )?gas\b/i],
  ["flood", /\bflood(ing|ed)?\b|\bburst pipe|\bwater (leak|is )?(coming|pouring|everywhere|through)|\bleak through|\bsewage\b/i],
  ["lockout", LOCKOUT],
];

/** Which hazard an emergency's words describe, if any. Fire first: it is the one that cannot wait at all. A lockout
 *  last: a person outside their own door, day or night, is still an emergency Mike takes at once. */
export function hazardOf(what: string): Hazard | null {
  for (const [h, re] of HAZARD_TEST) if (re.test(what)) return h;
  return null;
}

export interface HazardReport {
  /** null: an emergency of another kind (no heat, no power). */
  hazard: Hazard | null;
  /** null: no building found for it yet. */
  buildingId: string | null;
  address: string | null;
  what: string;
  since: string;
}

export interface BuildingAlert {
  emergency: number;
  /** Fire, flooding, gas or a lockout, when an open emergency says so. The worst one. */
  hazard: Hazard | null;
  needsYou: number;
  /** Dollars still owed this month. */
  rent: number;
  /** The most urgent item, in one plain sentence, for the pin's label. */
  first: string;
}

export interface AlertTotals {
  emergency: number;
  needsYou: number;
  rent: number;
  /** Buildings with rent still owed. */
  rentBuildings: number;
}

const KIND: Partial<Record<NeedItem["kind"], AlertKind>> = {
  emergency: "emergency",
  nobodyOnIt: "needsYou",
  noNews: "needsYou",
  showing: "needsYou",
  landlordOk: "needsYou",
  billToOk: "needsYou",
  billToPay: "needsYou",
  rentOwed: "rent",
};

/** Needs grouped by building. Needs that match no building are left to Needs now, which shows every one. */
export function alertsByBuilding(needs: NeedItem[]): Map<string, BuildingAlert> {
  const out = new Map<string, BuildingAlert>();
  for (const n of needs) {
    const k = KIND[n.kind];
    if (!k || !n.buildingId) continue;
    let a = out.get(n.buildingId);
    if (!a) out.set(n.buildingId, (a = { emergency: 0, hazard: null, needsYou: 0, rent: 0, first: n.what }));
    if (k === "rent") a.rent += n.amount ?? n.weight;
    else a[k] += 1;
    if (k === "emergency") {
      const h = hazardOf(n.what);
      if (h && (!a.hazard || HAZARD_RANK[h] < HAZARD_RANK[a.hazard])) {
        a.hazard = h;
        a.first = n.what;
      }
    }
    // Needs come most urgent first, so the first sentence kept is the one that matters most.
  }
  return out;
}

const HAZARD_RANK: Record<Hazard, number> = { fire: 0, gas: 1, flood: 2, lockout: 3 };

/** What waits with no building found yet: it has no pin, so the board says how many there are. */
export function looseNeeds(needs: NeedItem[]): { emergency: number; needsYou: number } {
  const loose = needs.filter((n) => !n.buildingId && n.kind !== "rentOwed");
  const emergency = loose.filter((n) => n.kind === "emergency").length;
  return { emergency, needsYou: loose.length - emergency };
}

/** What to call an emergency on the board. */
export const hazardWord = (h: Hazard | null) => (h ? HAZARD_WORD[h] : "Emergency");

/** Every emergency open now: fire, gas, floods and lockouts first, then the rest. These are never hidden, and their
 *  number is the same as on the Right now bar. */
export function hazards(needs: NeedItem[], only?: Set<string>): HazardReport[] {
  const out: HazardReport[] = [];
  for (const n of needs) {
    if (n.kind !== "emergency" || (only && n.buildingId && !only.has(n.buildingId))) continue;
    out.push({ hazard: hazardOf(n.what), buildingId: n.buildingId, address: n.address, what: n.what, since: n.since });
  }
  const rank = (h: Hazard | null) => (h ? HAZARD_RANK[h] : 9);
  return out.sort((a, b) => rank(a.hazard) - rank(b.hazard));
}

export function alertTotals(alerts: Map<string, BuildingAlert>, only?: Set<string>): AlertTotals {
  const t: AlertTotals = { emergency: 0, needsYou: 0, rent: 0, rentBuildings: 0 };
  for (const [id, a] of alerts) {
    if (only && !only.has(id)) continue;
    t.emergency += a.emergency;
    t.needsYou += a.needsYou;
    t.rent += a.rent;
    if (a.rent > 0) t.rentBuildings += 1;
  }
  return t;
}

/** Buildings whose emergencies went up since the last look: their pin pops so a new one is noticed. */
export function freshEmergencies(before: Map<string, BuildingAlert> | null, now: Map<string, BuildingAlert>): Set<string> {
  const out = new Set<string>();
  if (!before) return out;
  for (const [id, a] of now) if (a.emergency > (before.get(id)?.emergency ?? 0)) out.add(id);
  return out;
}
