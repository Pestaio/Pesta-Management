import { NextResponse, type NextRequest } from "next/server";
import { LOGIN_COOKIE, LOGIN_MINUTES, startLogin } from "@/lib/world/pesta-login";
import { signInOn } from "@/lib/world/sign-in";

// "Sign in with Pesta", step 1 (src/lib/world/pesta-login.ts): off to the voice console's own sign-in page.

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const home = new URL("/world/sign-in", request.url);
  if (!signInOn()) return NextResponse.redirect(new URL("/world", request.url));
  const start = await startLogin(request.url);
  if (!start.ok) {
    home.searchParams.set("problem", start.problem);
    return NextResponse.redirect(home);
  }
  const res = NextResponse.redirect(start.go);
  res.cookies.set(LOGIN_COOKIE, start.pending, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/world/sign-in", maxAge: LOGIN_MINUTES * 60 });
  return res;
}
