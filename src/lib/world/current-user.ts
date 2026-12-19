import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import type { PortalKind } from "./model";
import { consoleClientSlugs } from "./console/clients";
import { linkOpens, linkStore } from "./portal-access";
import { PORTAL_COOKIE, portalSessionOf, SESSION_COOKIE, sessionOf, signInOn } from "./sign-in";
import { signedOutBefore } from "./sign-out-all";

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

/** The company the Pesta team picked in Pesta HQ: "demo-org" or "console-<id>". Only for the team; a client's own
 *  session always wins. */
export const WORLD_ORG_COOKIE = "pw-org";

/**
 * Whose office World this is. A client signed in with their Pesta login: always their own company, from their signed
 * session. The Pesta team: the company they opened in Pesta HQ, if it is still one World may open. Anyone else, or with
 * the sign-in off: the demo company.
 */
async function officeOrg(): Promise<string> {
  if (!signInOn()) return OFFICE.orgId;
  let jar: Awaited<ReturnType<typeof cookies>>;
  try {
    jar = await cookies();
  } catch {
    return OFFICE.orgId;
  }
  const session = await sessionOf(jar.get(SESSION_COOKIE)?.value, Date.now(), process.env, await signedOutBefore());
  if (session?.kind === "client") return `console-${session.slug}`;
  if (session?.kind !== "team") return OFFICE.orgId;
  const picked = /^console-([a-z0-9-]{1,80})$/.exec(jar.get(WORLD_ORG_COOKIE)?.value ?? "");
  if (picked && (await consoleClientSlugs()).includes(picked[1]!)) return picked[0];
  return OFFICE.orgId;
}

/** Who is using World on this request. Read once per request. */
export const getCurrentUser = cache(async (): Promise<WorldUser> => {
  const session = await portalSessionOf(await portalCookie());
  if (!session) return { ...OFFICE, orgId: await officeOrg() };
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
