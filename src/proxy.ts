import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionOk, signInOn } from "./lib/world/sign-in";

// The team sign-in (src/lib/world/sign-in.ts). With a password set, every World page needs a signed-in session. The
// console's own doors (/world/api/...) keep their own key checks, and the health check stays open for Render.

export async function proxy(request: NextRequest) {
  if (!signInOn()) return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (path.startsWith("/world/api/") || path === "/world/sign-in") return NextResponse.next();
  if (await sessionOk(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const to = new URL("/world/sign-in", request.url);
  to.searchParams.set("next", path + request.nextUrl.search);
  return NextResponse.redirect(to);
}

export const config = { matcher: ["/world", "/world/:path*"] };
