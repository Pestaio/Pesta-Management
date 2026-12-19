import { NextResponse, type NextRequest } from "next/server";
import { goTo } from "@/lib/world/go-to";
import { LOGIN_COOKIE, LOGIN_MINUTES, startLogin } from "@/lib/world/pesta-login";
import { signInOn } from "@/lib/world/sign-in";

// "Sign in with Pesta", step 1 (src/lib/world/pesta-login.ts): off to the voice console's own sign-in page.

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!signInOn()) return goTo("/world");
  const start = await startLogin(request.url);
  if (!start.ok) {
    return goTo("/world/sign-in", { problem: start.problem });
  }
  const res = NextResponse.redirect(start.go);
  res.cookies.set(LOGIN_COOKIE, start.pending, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/world/sign-in", maxAge: LOGIN_MINUTES * 60 });
  return res;
}
