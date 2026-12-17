// Vendor bills, kept simple. A vendor finishes a job and sends a bill. The office OKs it, up to the landlord's
// approval limit (Owner View, APPROVAL LIMIT, in the Operations template); above the limit the landlord has to say
// yes first. Then it is paid in the bank or the PMS, and World records that it was. World never moves money.
import { amount, money } from "./dates";
import type { BillAction, BillStatus, NeedItem } from "./model";

export interface Bill {
  /** World's key for the bill. */
  key: string;
  vendor: string;
  amount: number;
  /** The vendor's invoice number, when they gave one. */
  number: string | null;
  problem: string;
  home: string | null;
  status: BillStatus;
  /** The landlord said yes to a bill over their limit. */
  landlordOk: boolean;
  /** Milliseconds, UTC. */
  received: number;
  due: number;
  /** When the office marked it paid. */
  paid?: number;
}

/** Net 30, the payment terms in the template's Vendors tab. */
export const NET_DAYS = 30;

export interface BillPlace {
  buildingId: string;
  address: string;
  landlord: string;
  /** The landlord's approval limit in dollars. null: not in the data, so every bill goes to the landlord. */
  limit: number | null;
  /** " in Unit 4" or "". */
  where: (home: string | null) => string;
  day: (t: number) => string;
}

/** "Harbor Homes' limit", "Dana Brooks' limit", "Cedar Group's limit". */
export const whose = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

export function overLimit(b: Bill, limit: number | null): boolean {
  return limit === null || b.amount > limit;
}

/** What a bill needs from someone now, with the one tap that settles it. */
export function billNeed(b: Bill, at: BillPlace, now: number): NeedItem | null {
  const base = { id: b.key, buildingId: at.buildingId, address: at.address, weight: now - b.due };
  const job = `${b.problem}${at.where(b.home)}`;
  if (b.status === "Received" && overLimit(b, at.limit) && !b.landlordOk) {
    const why = at.limit === null ? `${at.landlord} has no approval limit in the data` : `over ${whose(at.landlord)} ${money(at.limit)} limit`;
    return {
      ...base,
      kind: "landlordOk",
      what: `${b.vendor} sent a bill for ${amount(b.amount)}, ${why}. ${job}.`,
      since: `Due ${at.day(b.due)}`,
      act: { action: "landlordApproved", label: `${at.landlord} said yes`, note: "Tap once the landlord has said yes" },
    };
  }
  if (b.status === "Received") {
    return {
      ...base,
      kind: "billToOk",
      what: `${b.vendor} sent a bill for ${amount(b.amount)}. ${job}.`,
      since: `Due ${at.day(b.due)}`,
      act: { action: "approve", label: "OK the bill", amount: b.amount, note: at.limit === null ? "The landlord said yes" : `Within ${whose(at.landlord)} ${money(at.limit)} limit` },
    };
  }
  if (b.status === "Approved") {
    return {
      ...base,
      kind: "billToPay",
      what: `${b.vendor}: ${amount(b.amount)}${b.number ? `, invoice ${b.number}` : ""}. ${job}.`,
      since: `Due ${at.day(b.due)}`,
      act: { action: "paid", label: "It's paid", note: "Paid from your bank or PMS" },
    };
  }
  return null;
}

/** Whether a tap fits the bill as it stands now. */
export function canAct(b: Bill, action: BillAction, limit: number | null): boolean {
  if (action === "landlordApproved") return b.status === "Received" && overLimit(b, limit) && !b.landlordOk;
  if (action === "approve") return b.status === "Received" && (!overLimit(b, limit) || b.landlordOk);
  return b.status === "Approved";
}

/** What the office sees once the tap went through. */
export function actDone(b: Bill, action: BillAction, landlord: string): string {
  if (action === "landlordApproved") return `${landlord} said yes. ${whose(b.vendor)} bill is ready to pay.`;
  if (action === "approve") return `OK. ${whose(b.vendor)} bill is ready to pay.`;
  return `Paid. The agents let ${b.vendor} know.`;
}
