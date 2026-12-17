import "server-only";
import { getCurrentUser } from "./current-user";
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
  const source = await getSource();
  if (source.name === "demo" && typeof asked === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(asked)) return { orgId: user.orgId, ownerId: asked, demo: true };
  return null;
}
