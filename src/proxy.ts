import { NextResponse, type NextRequest } from "next/server";
import { clientMayOpen, SESSION_COOKIE, sessionOf, signInOn } from "./lib/world/sign-in";

// The sign-in (src/lib/world/sign-in.ts). With a password set, every World page needs a signed-in session. The
// console's own doors (/world/api/...) keep their own key checks, and the health check stays open for Render.
// A client signed in with their Pesta login only ever gets their own World (/world/mine); any other page sends them there.

export async function proxy(request: NextRequest) {
  if (!signInOn()) return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (path.startsWith("/world/api/") || path === "/world/sign-in" || path.startsWith("/world/sign-in/")) return NextResponse.next();
  const session = await sessionOf(request.cookies.get(SESSION_COOKIE)?.value);
  if (session?.kind === "team") return NextResponse.next();
  if (session?.kind === "client") return clientMayOpen(path) ? NextResponse.next() : NextResponse.redirect(new URL("/world/mine", request.url));
  const to = new URL("/world/sign-in", request.url);
  to.searchParams.set("next", path + request.nextUrl.search);
  return NextResponse.redirect(to);
}

export const config = { matcher: ["/world", "/world/:path*"] };
