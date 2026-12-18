import "server-only";
import { getCurrentUser } from "./current-user";
import type { PortalKind } from "./model";
import { getSource } from "./source";

// Who a portal is for. Decided on the server only: the browser can ask, but it never decides.

export interface LandlordViewer {
  orgId: string;
  ownerId: string;
  /** Picked with "View as" on demo data, which has no sign-ins. The screen says so. */
  demo: boolean;
}

/**
 * Whose landlord portal to show. A signed-in landlord (console-asks item 9) only ever gets their own: what the address
 * asks for is ignored. On demo data, "View as" picks one. On real data nobody else gets one.
 */
export async function landlordViewer(asked: unknown): Promise<LandlordViewer | null> {
  const user = await getCurrentUser();
  if (user.ownerId) return { orgId: user.orgId, ownerId: user.ownerId, demo: false };
  const id = await demoViewAs(asked);
  return id ? { orgId: user.orgId, ownerId: id, demo: true } : null;
}

export interface VendorViewer {
  orgId: string;
  vendorId: string;
  demo: boolean;
}

/** Whose vendor portal to show: the signed-in vendor's own, or on demo data the one picked with "View as". */
export async function vendorViewer(asked: unknown): Promise<VendorViewer | null> {
  const user = await getCurrentUser();
  if (user.vendorId) return { orgId: user.orgId, vendorId: user.vendorId, demo: false };
  const id = await demoViewAs(asked);
  return id ? { orgId: user.orgId, vendorId: id, demo: true } : null;
}

export interface ResidentViewer {
  orgId: string;
  residentId: string;
  demo: boolean;
}

/** Whose resident portal to show: the signed-in resident's own, or on demo data the one picked with "View as". */
export async function residentViewer(asked: unknown): Promise<ResidentViewer | null> {
  const user = await getCurrentUser();
  if (user.residentId) return { orgId: user.orgId, residentId: user.residentId, demo: false };
  const id = await demoViewAs(asked);
  return id ? { orgId: user.orgId, residentId: id, demo: true } : null;
}

export interface HqViewer {
  name: string;
  /** On demo data, which has no sign-ins, anyone may look at Pesta HQ. The screen says so. */
  demo: boolean;
}

/** Pesta HQ is for Pesta's own team: a platform admin. On demo data anyone may look, labelled demo. */
export async function hqViewer(): Promise<HqViewer | null> {
  const user = await getCurrentUser();
  if (user.role === "platform-admin") return { name: user.name, demo: false };
  const source = await getSource();
  return source.name === "demo" ? { name: user.name, demo: true } : null;
}

const PORTAL_OFF: Record<PortalKind, string> = {
  landlord: "The landlord portal is turned off for now. Your property manager can tell you more.",
  vendor: "The vendor portal is turned off for now. Answer the agents' texts as before; your property manager can tell you more.",
  resident: "The resident portal is turned off for now. You can still call or text the office as before.",
};

const ACCESS_OFF: Record<PortalKind, string> = {
  landlord: "Your access to the landlord portal is turned off. Your property manager can tell you more.",
  vendor: "Your access to the vendor portal is turned off. Answer the agents' texts as before; your property manager can tell you more.",
  resident: "Your access to the resident portal is turned off. You can still call or text the office as before.",
};

/**
 * The words to show instead of a portal, or null when it is open to this person: Pesta HQ may have turned the portal
 * off for the whole company, or the PM may have turned off this one person's access. Checked on every page and tap.
 */
export async function portalClosed(orgId: string, portal: PortalKind, personId: string): Promise<string | null> {
  const source = await getSource();
  const on = await source.portalsOn(orgId);
  if (on.ok && !on.value[portal]) return PORTAL_OFF[portal];
  const access = await source.accessOf(orgId, portal, personId);
  return access.ok && access.value === "off" ? ACCESS_OFF[portal] : null;
}

/** "View as" works on demo data only, and only with a plain ID. */
async function demoViewAs(asked: unknown): Promise<string | null> {
  const source = await getSource();
  return source.name === "demo" && typeof asked === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(asked) ? asked : null;
}
