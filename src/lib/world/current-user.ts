import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import type { PortalKind } from "./model";
import { linkOpens, linkStore } from "./portal-access";
import { PORTAL_COOKIE, portalSessionOf } from "./sign-in";

// Stub until the merge. In the console this maps to User and Membership:
// PLATFORM_ADMIN sees every company, an org user sees only their org, a PM sees their own town first.
//
// One thing is real already: a landlord, vendor or resident who opened their portal with the one-time link from their
// property manager (portal-access.ts). This phone then carries their signed portal cookie, and they are that one person,
// in that one portal, and nobody else: never the office.
export interface WorldUser {
  id: string;
  name: string;
  orgId: string;
  role: "platform-admin" | "org-user";
  /** The staff record of this user, when they are a property manager. Their town opens first. */
  staffId: string | null;
  /** The portal this phone is signed in to, or null for the office. Set even when their access was taken back since:
   *  then the person IDs below are null, and they see only a note to ask for a new link. Never the office. */
  portal: PortalKind | null;
  /** The Owner ID when this person is a landlord signed in to their portal. They see only theirs. */
  ownerId: string | null;
  /** The Vendor ID when this person is a vendor signed in to their portal. They see only their own jobs and bills. */
  vendorId: string | null;
  /** The resident's ID when this person is a resident signed in to their portal. They see only their own home. */
  residentId: string | null;
}

const OFFICE: WorldUser = { id: "demo-user", name: "Demo user", orgId: "demo-org", role: "org-user", staffId: null, portal: null, ownerId: null, vendorId: null, residentId: null };

/** The portal session on this phone, when there is one. Outside a request (tests, scripts) there is none. */
async function portalCookie(): Promise<string | undefined> {
  try {
    return (await cookies()).get(PORTAL_COOKIE)?.value;
  } catch {
    return undefined;
  }
}

/** Who is using World on this request. Read once per request. */
export const getCurrentUser = cache(async (): Promise<WorldUser> => {
  const session = await portalSessionOf(await portalCookie());
  if (!session) return OFFICE;
  const store = linkStore();
  const read = await store.byId(session.linkId);
  // A record that cannot be read now is not a reason to show anything: the page shows its error and Try again.
  if (!read.ok) throw new Error(read.missing);
  const link = read.value;
  const gone: WorldUser = { ...OFFICE, id: "portal", name: "", orgId: link?.orgId ?? "", portal: session.portal };
  if (!linkOpens(link) || link.portal !== session.portal) return gone;
  void store.seen(link, Date.now());
  const who = link.personId;
  return {
    ...gone,
    id: `portal-${link.id}`,
    name: link.personName,
    ownerId: link.portal === "landlord" ? who : null,
    vendorId: link.portal === "vendor" ? who : null,
    residentId: link.portal === "resident" ? who : null,
  };
});
