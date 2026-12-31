"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import { openPortal } from "@/lib/world/portal-actions";

// The one big button on the link page. The link is used only here, on a tap.

export function OpenPortal({ token }: { token: string }) {
  const [said, act, busy] = useActionState(async () => {
    try {
      return await openPortal(token);
    } catch (e) {
      // Opening the portal is a move to another page, which Next does with an error of its own.
      unstable_rethrow(e);
      return { problem: "That did not go through. Check your internet and try again." };
    }
  }, null);
  return (
    <form action={act}>
      <button type="submit" className="wof-go wsi-go" disabled={busy}>
        {busy ? "Opening…" : "Open my portal"}
      </button>
      {said?.problem && (
        <p className="wsi-said" role="alert">
          {said.problem}
        </p>
      )}
    </form>
  );
}
