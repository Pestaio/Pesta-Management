import { NextResponse, type NextRequest } from "next/server";
import {
  clientMayOpen,
  newPortalSession,
  PORTAL_COOKIE,
  portalCookieOptions,
  portalMayOpen,
  portalSessionOf,
  portalSessionStale,
  SESSION_COOKIE,
  sessionOf,
  signInOn,
} from "./lib/world/sign-in";
import { signedOutBefore } from "./lib/world/sign-out-all";

// The sign-in (src/lib/world/sign-in.ts). With a password set, every World page needs a signed-in session. The
// console's own doors (/world/api/...) keep their own key checks, and the health check stays open for Render.
// A client signed in with their Pesta login only ever gets their own World (/world/mine); any other page sends them there.
// A phone signed in to a landlord, vendor or resident portal with its one-time link only ever gets that portal, even if
// the team is signed in on it too. The link pages (/world/join) are open: the link itself is the key.

const PORTAL_PAGE = /^\/world\/(landlord|vendor|resident)(\/|$)/;
const JOIN = (path: string) => path === "/world/join" || path.startsWith("/world/join/");

export async function proxy(request: NextRequest) {
  if (!signInOn()) return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (path.startsWith("/world/api/") || path === "/world/sign-in" || path.startsWith("/world/sign-in/")) return NextResponse.next();

  const portal = await portalSessionOf(request.cookies.get(PORTAL_COOKIE)?.value);
  if (portal) {
    const res = portalMayOpen(path, portal.portal) ? NextResponse.next() : NextResponse.redirect(new URL(`/world/${portal.portal}`, request.url));
    // 60 days from the last visit: someone who uses their portal never has to ask for a new link.
    if (portalSessionStale(portal)) {
      const fresh = await newPortalSession(portal.portal, portal.linkId);
      if (fresh) res.cookies.set(PORTAL_COOKIE, fresh, portalCookieOptions());
    }
    return res;
  }
  if (JOIN(path)) return NextResponse.next();

  const session = await sessionOf(request.cookies.get(SESSION_COOKIE)?.value, Date.now(), process.env, await signedOutBefore());
  if (session?.kind === "team") return NextResponse.next();
  if (session?.kind === "client") return clientMayOpen(path) ? NextResponse.next() : NextResponse.redirect(new URL("/world/mine", request.url));
  // A landlord, vendor or resident whose phone is not signed in gets the page about their link, not the team's password.
  if (PORTAL_PAGE.test(path)) return NextResponse.redirect(new URL("/world/join", request.url));
  const to = new URL("/world/sign-in", request.url);
  to.searchParams.set("next", path + request.nextUrl.search);
  return NextResponse.redirect(to);
}

export const config = { matcher: ["/world", "/world/:path*"] };
