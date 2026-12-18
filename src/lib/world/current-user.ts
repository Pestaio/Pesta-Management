import "server-only";

// Stub until the merge. In the console this maps to User and Membership:
// PLATFORM_ADMIN sees every company, an org user sees only their org, a PM sees their own town first.
export interface WorldUser {
  id: string;
  name: string;
  orgId: string;
  role: "platform-admin" | "org-user";
  /** The staff record of this user, when they are a property manager. Their town opens first. */
  staffId: string | null;
  /** The Owner ID when this person is a landlord with portal access (docs/console-asks.md item 9). They see only theirs. */
  ownerId: string | null;
  /** The Vendor ID when this person is a vendor with portal access (item 9). They see only their own jobs and bills. */
  vendorId: string | null;
  /** The resident's ID when this person is a resident with portal access (item 9). They see only their own home. */
  residentId: string | null;
}

export async function getCurrentUser(): Promise<WorldUser> {
  return { id: "demo-user", name: "Demo user", orgId: "demo-org", role: "org-user", staffId: null, ownerId: null, vendorId: null, residentId: null };
}
