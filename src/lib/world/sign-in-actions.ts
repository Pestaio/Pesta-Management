"use server";

import { cookies, headers } from "next/headers";
import { addressOf, rightTry, waitMinutes, wrongTry } from "./guesses";
import { redirect } from "next/navigation";
import { nextPath, newSession, passwordOk, PORTAL_COOKIE, SESSION_COOKIE, SESSION_HOURS, sessionOf, signInOn } from "./sign-in";
import { signedOutBefore, signOutEveryone } from "./sign-out-all";

// Signing in and out of Pesta World. The password is checked on the server only and never sent back or logged.

export async function signIn(_: { problem: string } | null, form: FormData): Promise<{ problem: string } | null> {
  if (!signInOn()) redirect("/world");
  const h = await headers();
  const who = addressOf(h.get("x-forwarded-for"), h.get("x-real-ip"), h.get("cf-connecting-ip"));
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
  redirect(teamHome(nextPath(form.get("next"))));
}

/**
 * Where the Pesta team lands. Asked for nothing in particular, that is Pesta HQ, which lists every real client; the
 * World at /world is the made-up demo company, one tap away from HQ.
 */
const teamHome = (path: string) => (path === "/world" ? "/world/hq" : path);

export async function signOut(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/world/sign-in");
}

/**
 * Pesta HQ: signs out every team and client session on every phone and computer, at once (sign-out-all.ts). The person
 * who taps it gets a fresh session, so they stay in. Portal phones stay signed in.
 */
export async function signOutEveryoneNow(): Promise<{ done: string } | { problem: string }> {
  if (!signInOn()) return { problem: "The sign-in is not on, so nobody is signed in." };
  const jar = await cookies();
  // The Pesta team only: a team session, on a phone that is not signed in to a portal.
  const me = await sessionOf(jar.get(SESSION_COOKIE)?.value, Date.now(), process.env, await signedOutBefore());
  if (me?.kind !== "team" || jar.get(PORTAL_COOKIE)) return { problem: "Only the Pesta team can do this." };
  const now = Date.now();
  try {
    await signOutEveryone(process.env, now);
  } catch {
    return { problem: "World could not save this just now, so nobody was signed out. Try again in a minute." };
  }
  const token = await newSession(now);
  if (token) jar.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_HOURS * 3600 });
  return { done: "Everyone else is signed out now, on every phone and computer. They sign in again with the team password or their Pesta login." };
}
