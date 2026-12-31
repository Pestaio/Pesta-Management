"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";

// A sign out button that answers on the spot: with no internet the person reads that they are still signed in, instead
// of the page breaking.

export function SignOutForm({ action, label, button, className }: { action: () => Promise<void>; label: string; button?: string; className?: string }) {
  const [problem, act, busy] = useActionState(async () => {
    try {
      await action();
      return null;
    } catch (e) {
      unstable_rethrow(e);
      return "You are still signed in. Check your internet and try again.";
    }
  }, null);
  return (
    <form action={act} className={className}>
      <button type="submit" className={button} disabled={busy}>
        {label}
      </button>
      {problem && (
        <p className="wsi-still" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
