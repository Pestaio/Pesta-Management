"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { changeAccess } from "@/lib/world/actions";
import { whose, type AccessChange, type AccessState, type PortalKind } from "@/lib/world/model";

// The one next step for one person: give access, take back the invite, turn it off, or give it again. Turning off takes
// two taps, because the person loses their portal at once; everything else is one tap.

export function AccessButton({ managerId, portal, id, name, state, closed }: { managerId: string; portal: PortalKind; id: string; name: string; state: AccessState; closed: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ n: number; text: string; bad: boolean } | null>(null);
  const saidRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (said) saidRef.current?.focus();
  }, [said]);

  const go = async (change: AccessChange) => {
    setBusy(true);
    const r = await changeAccess(managerId, portal, id, change).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(false);
    setAsking(false);
    setSaid((cur) => ({ n: (cur?.n ?? 0) + 1, text: r.ok ? r.value.done : r.problem, bad: !r.ok }));
    router.refresh();
  };

  let button: React.ReactNode = null;
  if (asking) {
    button = (
      <span className="wp-ask">
        <span>Turn off {whose(name)} access now?</span>
        <button type="button" className="wn-give wh-off" disabled={busy} onClick={() => go("off")}>
          Yes, turn it off
        </button>
        <button type="button" className="wn-other" disabled={busy} onClick={() => setAsking(false)}>
          Keep it on
        </button>
      </span>
    );
  } else if (state === "active") {
    button = (
      <button type="button" className="wp-btn" disabled={busy} onClick={() => setAsking(true)} aria-label={`Turn off ${whose(name)} access`}>
        Turn off
      </button>
    );
  } else if (state === "invited") {
    button = (
      <button type="button" className="wp-btn" disabled={busy} onClick={() => go("cancel")} aria-label={`Take back the invite for ${name}`}>
        Take back the invite
      </button>
    );
  } else if (!closed) {
    button = (
      <button type="button" className="wp-btn is-go" disabled={busy} onClick={() => go("invite")} aria-label={`${state === "off" ? "Give access again to" : "Give access to"} ${name}`}>
        {state === "off" ? "Give access again" : "Give access"}
      </button>
    );
  }

  return (
    <>
      {button}
      {said && (
        <p ref={saidRef} key={said.n} tabIndex={-1} className={`wp-said ${said.bad ? "wa-problem" : "wn-done"}`} role="status">
          {said.text}
        </p>
      )}
    </>
  );
}
