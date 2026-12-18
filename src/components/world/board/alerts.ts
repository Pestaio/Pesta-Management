import type { NeedItem } from "@/lib/world/model";

// What pops up over a building on the board, from the same list as Needs now: nothing here is made up.
//   emergency: an emergency is open (the agent is on it, or it waits for a call back)
//   needsYou:  a request nobody has yet, a landlord's yes, or a vendor bill to OK or pay
//   rent:      homes that still owe this month's rent
export type AlertKind = "emergency" | "needsYou" | "rent";
export const ALERT_KINDS: AlertKind[] = ["emergency", "needsYou", "rent"];

export interface BuildingAlert {
  emergency: number;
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
    if (!a) out.set(n.buildingId, (a = { emergency: 0, needsYou: 0, rent: 0, first: n.what }));
    if (k === "rent") a.rent += n.amount ?? n.weight;
    else a[k] += 1;
    // Needs come most urgent first, so the first sentence kept is the one that matters most.
  }
  return out;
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
