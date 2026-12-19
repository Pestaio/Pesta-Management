"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { linkStore } from "./portal-access";
import { newPortalSession, PORTAL_COOKIE, portalCookieOptions, portalLinksOn } from "./sign-in";

// Opening a portal with the one-time link from the property manager, and signing this phone out of it again
// (portal-access.ts). The link is used only when the person taps "Open my portal", never when a phone or a chat app
// just loads the page to show a preview.

export async function openPortal(token: string): Promise<{ problem: string }> {
  if (!portalLinksOn()) return { problem: "Portal links are not switched on yet. Ask your property manager." };
  if (typeof token !== "string" || token.length > 100) return { problem: "This link is not right. Ask your property manager for a new one." };
  const used = await linkStore().use(token, Date.now());
  if (!used.ok) return { problem: used.problem };
  const session = await newPortalSession(used.value.portal, used.value.id);
  if (!session) return { problem: "Portal links are not switched on yet. Ask your property manager." };
  (await cookies()).set(PORTAL_COOKIE, session, portalCookieOptions());
  redirect(`/world/${used.value.portal}`);
}

export async function leavePortal(): Promise<void> {
  (await cookies()).delete(PORTAL_COOKIE);
  redirect("/world/join?out=1");
}
