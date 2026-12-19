"use server";

import { cookies, headers } from "next/headers";
import { addressOf, rightTry, waitMinutes, wrongTry } from "./guesses";
import { redirect } from "next/navigation";
import { nextPath, newSession, passwordOk, PORTAL_COOKIE, SESSION_COOKIE, SESSION_HOURS, signInOn } from "./sign-in";

// Signing in and out of Pesta World. The password is checked on the server only and never sent back or logged.

export async function signIn(_: { problem: string } | null, form: FormData): Promise<{ problem: string } | null> {
  if (!signInOn()) redirect("/world");
  const h = await headers();
  const who = addressOf(h.get("x-forwarded-for"), h.get("x-real-ip"));
  const wait = waitMinutes(who);
  if (wait) return { problem: `Too many wrong tries. Try again in ${wait} ${wait === 1 ? "minute" : "minutes"}.` };
  if (!(await passwordOk(form.get("password")))) {
    wrongTry(who);
    // A wrong try costs a moment, so guessing is slow.
    await new Promise((r) => setTimeout(r, 800));
    return { problem: "That password is not right. Ask the Pesta team for it." };
  }
  rightTry(who);
  const token = await newSession();
  if (!token) return { problem: "The sign-in is not set up yet." };
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_HOURS * 3600 });
  // One person per phone: the team signing in here ends a portal sign-in on it.
  jar.delete(PORTAL_COOKIE);
  redirect(nextPath(form.get("next")));
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/world/sign-in");
}
