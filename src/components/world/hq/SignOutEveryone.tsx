"use client";

import { useActionState, useState } from "react";
import { signOutEveryoneNow } from "@/lib/world/sign-in-actions";

// Pesta HQ: sign out every team and client session at once (src/lib/world/sign-out-all.ts). Two taps, so a slip of the
// finger never signs everyone out.

type Said = { done: string } | { problem: string } | null;

export function SignOutEveryone() {
  const [sure, setSure] = useState(false);
  const [said, act, busy] = useActionState<Said>(
    async () => {
      const r = await signOutEveryoneNow().catch(() => ({ problem: "That did not go through. Check your internet and try again." }));
      setSure(false);
      return r;
    },
    null,
  );
  return (
    <section className="wo-sec whc-all" aria-labelledby="whc-all-h">
      <h2 id="whc-all-h" className="w-head">Sign out everyone</h2>
      <p>
        Use this if the team password got out or someone left. Everyone on the Pesta team and every client company is signed out
        on every phone and computer. You stay in. Landlords, vendors and residents keep their portals.
      </p>
      {sure ? (
        <form action={act} className="whc-all-go">
          <button type="submit" className="wof-go whc-all-yes" disabled={busy}>
            {busy ? "Signing everyone out…" : "Yes, sign out everyone"}
          </button>
          <button type="button" className="wof-btn" onClick={() => setSure(false)} disabled={busy}>
            Keep everyone in
          </button>
        </form>
      ) : (
        <button type="button" className="wof-btn" onClick={() => setSure(true)}>
          Sign out everyone
        </button>
      )}
      {said && (
        <p className={"problem" in said ? "wsi-said" : "whc-all-done"} role={"problem" in said ? "alert" : "status"}>
          {"problem" in said ? said.problem : said.done}
        </p>
      )}
    </section>
  );
}
