"use client";

import { useRouter } from "next/navigation";
import { useSaving } from "../kit/use-saving";
import { useEffect, useRef, useState } from "react";
import { switchPortal } from "@/lib/world/actions";
import type { PortalKind } from "@/lib/world/model";

// Pesta HQ's switches for one company: each portal on or off. Off takes effect at once. Two taps to turn one off,
// because people lose their portal; one tap to turn it back on.

const NAME: Record<PortalKind, { title: string; who: string }> = {
  landlord: { title: "Landlord portal", who: "Landlords see their buildings, money and repairs, and answer the office." },
  vendor: { title: "Vendor portal", who: "Vendors take jobs, report each step and send their bills." },
  resident: { title: "Resident portal", who: "Residents ask for repairs and help, and see their rent and lease." },
};

export function PortalSwitches({ orgId, company, portals }: { orgId: string; company: string; portals: Record<PortalKind, boolean> }) {
  const router = useRouter();
  const [asking, setAsking] = useState<PortalKind | null>(null);
  const save = useSaving(portals);
  const busy = save.busy;
  const [said, setSaid] = useState<{ n: number; text: string; bad: boolean } | null>(null);
  const saidRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (said) saidRef.current?.focus();
  }, [said]);

  const go = async (portal: PortalKind, on: boolean) => {
    save.begin();
    const r = await switchPortal(orgId, portal, on).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    if (r.ok) save.saved();
    else save.failed();
    setAsking(null);
    setSaid((cur) => ({ n: (cur?.n ?? 0) + 1, text: r.ok ? r.value.done : r.problem, bad: !r.ok }));
    router.refresh();
  };

  return (
    <div className="wh-switches">
      {said && (
        <p ref={saidRef} key={said.n} tabIndex={-1} className={said.bad ? "wa-problem" : "wn-done"} role="status">
          {said.text}
        </p>
      )}
      <ul>
        {(Object.keys(NAME) as PortalKind[]).map((k) => {
          const on = portals[k];
          return (
            <li key={k} className={on ? "is-on" : "is-off"}>
              <span className="wh-sw-what">
                <b>{NAME[k].title}</b>
                <span>{NAME[k].who}</span>
              </span>
              <span className={`wo-chip ${on ? "is-done" : "is-late"}`}>{on ? "On" : "Off"}</span>
              {asking === k ? (
                <span className="wh-sw-ask">
                  <span>Turn it off for everyone at {company}?</span>
                  <button type="button" className="wn-give wh-off" disabled={busy} onClick={() => go(k, false)}>
                    Yes, turn it off
                  </button>
                  <button type="button" className="wn-other" disabled={busy} onClick={() => setAsking(null)}>
                    Keep it on
                  </button>
                </span>
              ) : on ? (
                <button type="button" className="wh-sw" disabled={busy} onClick={() => setAsking(k)}>
                  Turn off
                </button>
              ) : (
                <button type="button" className="wh-sw is-on" disabled={busy} onClick={() => go(k, true)}>
                  Turn on
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
