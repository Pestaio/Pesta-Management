import { NextResponse, type NextRequest } from "next/server";
import { finishLogin, LOGIN_COOKIE } from "@/lib/world/pesta-login";
import { newClientSession, PORTAL_COOKIE, SESSION_COOKIE, SESSION_HOURS, signInOn } from "@/lib/world/sign-in";

// "Sign in with Pesta", steps 2 and 3 (src/lib/world/pesta-login.ts): back from the voice console, into their own World.

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!signInOn()) return NextResponse.redirect(new URL("/world", request.url));
  const q = request.nextUrl.searchParams;
  const done = await finishLogin({ code: q.get("code"), state: q.get("state"), error: q.get("error") }, request.cookies.get(LOGIN_COOKIE)?.value, request.url);
  const token = done.ok ? await newClientSession(done.slug) : null;
  const to = new URL(token ? "/world/mine" : "/world/sign-in", request.url);
  if (!token) to.searchParams.set("problem", done.ok ? "off" : done.problem);
  const res = NextResponse.redirect(to);
  res.cookies.delete({ name: LOGIN_COOKIE, path: "/world/sign-in" });
  if (token) {
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_HOURS * 3600 });
    // One person per phone: a client signing in here ends a portal sign-in on it.
    res.cookies.delete(PORTAL_COOKIE);
  }
  return res;
}
