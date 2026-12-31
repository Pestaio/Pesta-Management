import "server-only";
import { cookies } from "next/headers";
import { consoleClientSlugs } from "./console/clients";
import { getCurrentUser } from "./current-user";
import { PORTAL_COOKIE, SESSION_COOKIE, sessionOf, signInOn } from "./sign-in";
import { signedOutBefore } from "./sign-out-all";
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
 * Whose landlord portal to show. A landlord signed in with their link (portal-access.ts) only ever gets their own: what the address
 * asks for is ignored. On demo data, "View as" picks one. On real data nobody else gets one.
 */
export async function landlordViewer(asked: unknown): Promise<LandlordViewer | null> {
  const user = await getCurrentUser();
  if (user.portal) return user.portal === "landlord" && user.ownerId ? { orgId: user.orgId, ownerId: user.ownerId, demo: false } : null;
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
  if (user.portal) return user.portal === "vendor" && user.vendorId ? { orgId: user.orgId, vendorId: user.vendorId, demo: false } : null;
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
  if (user.portal) return user.portal === "resident" && user.residentId ? { orgId: user.orgId, residentId: user.residentId, demo: false } : null;
  const id = await demoViewAs(asked);
  return id ? { orgId: user.orgId, residentId: id, demo: true } : null;
}

export interface HqViewer {
  name: string;
  /** On demo data, which has no sign-ins, anyone may look at Pesta HQ. The screen says so. */
  demo: boolean;
}

/** Pesta HQ is for Pesta's own team: a platform admin. On demo data anyone may look, labelled demo. A client signed in
 *  with their Pesta login never gets in: they see only their own World (clientViewer). */
export async function hqViewer(): Promise<HqViewer | null> {
  // With the sign-in on, only a Pesta team session. "Not a client" is not enough: a client whose World was switched off
  // still holds a signed session until it runs out, and must not count as the team.
  if (signInOn() && !(await teamSession())) return null;
  const user = await getCurrentUser();
  if (user.portal) return null;
  if (user.role === "platform-admin") return { name: user.name, demo: false };
  const source = await getSource();
  return source.name === "demo" ? { name: user.name, demo: true } : null;
}

/** A Pesta team session (signed in with the team password), on a phone not signed in to a portal. Never on demo data
 *  with the sign-in off: then nobody is signed in, so nothing the team alone may save can be saved. */
export async function teamSession(): Promise<boolean> {
  if (!signInOn()) return false;
  const jar = await cookies();
  if (jar.get(PORTAL_COOKIE)) return false;
  const session = await sessionOf(jar.get(SESSION_COOKIE)?.value, Date.now(), process.env, await signedOutBefore());
  return session?.kind === "team";
}

export interface ClientViewer {
  /** Their company's World: "console-<their id in the voice console>". */
  orgId: string;
  slug: string;
}

/** The client company signed in with their Pesta login, from the signed session cookie only (never the address), and
 *  only while the Pesta team still has their World switched on. */
export async function clientViewer(): Promise<ClientViewer | null> {
  // With the sign-in off there are no sessions at all, so no client.
  if (!signInOn()) return null;
  if ((await getCurrentUser()).portal) return null;
  const session = await sessionOf((await cookies()).get(SESSION_COOKIE)?.value, Date.now(), process.env, await signedOutBefore());
  if (session?.kind !== "client" || !(await consoleClientSlugs()).includes(session.slug)) return null;
  return { orgId: `console-${session.slug}`, slug: session.slug };
}

/** May this person read this company's World: the Pesta team (HQ), or the client company itself. */
export async function mayLookAt(orgId: string): Promise<boolean> {
  const client = await clientViewer();
  if (client) return client.orgId === orgId;
  return (await hqViewer()) !== null;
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
  // A phone signed in to a portal is that one person only: "View as" never shows anyone else there.
  if ((await getCurrentUser()).portal || (await clientViewer())) return null;
  const source = await getSource();
  return source.name === "demo" && typeof asked === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(asked) ? asked : null;
}

/** The words for a phone whose portal sign-in no longer works (access taken back or turned off, or the link's record is
 *  gone), or null when this is not a portal phone. Shown instead of anything else, never the demo pick list. */
export async function portalGone(): Promise<string | null> {
  const user = await getCurrentUser();
  const signedIn = user.ownerId ?? user.vendorId ?? user.residentId;
  return user.portal && !signedIn ? "This phone is not signed in to your portal any more. Ask your property manager for a new link." : null;
}
