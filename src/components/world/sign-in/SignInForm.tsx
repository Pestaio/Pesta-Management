"use client";

import { useActionState } from "react";
import { signIn } from "@/lib/world/sign-in-actions";

export function SignInForm({ next, focus = true }: { next: string; focus?: boolean }) {
  const [state, act, busy] = useActionState(signIn, null);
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
