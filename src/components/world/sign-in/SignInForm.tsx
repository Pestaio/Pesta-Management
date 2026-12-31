"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import { signIn } from "@/lib/world/sign-in-actions";

/** No internet says so on the form. Going to the next page is not an error: Next gets that one back. */
async function tryIn(was: { problem: string } | null, form: FormData) {
  try {
    return await signIn(was, form);
  } catch (e) {
    unstable_rethrow(e);
    return { problem: "That did not go through. Check your internet and try again." };
  }
}

export function SignInForm({ next, focus = true }: { next: string; focus?: boolean }) {
  const [state, act, busy] = useActionState(tryIn, null);
  return (
    <form action={act} className="wsi-form">
      <input type="hidden" name="next" value={next} />
      <label className="wsi-label" htmlFor="wsi-pw">Team password</label>
      <input id="wsi-pw" className="wsi-input" type="password" name="password" autoComplete="current-password" required maxLength={200} autoFocus={focus} aria-describedby={state ? "wsi-said" : undefined} />
      <button type="submit" className="wof-go wsi-go" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      <p id="wsi-said" className="wsi-said" role="status">{state?.problem ?? ""}</p>
    </form>
  );
}
