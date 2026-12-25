"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { nudgeVendor, remindRent } from "@/lib/world/actions";
import type { RemindWho } from "@/lib/world/model";

/**
 * "Remind" on someone who owes rent, or "Remind all" under a landlord. The rent collection agent does the texting and
 * calling from the console; World only hands it the ask. Reminding many people asks once more before it goes.
 */
export function RemindButton({ managerId, who, label, sure, compact, aria }: { managerId: string; who: RemindWho; label: string; sure?: string; compact?: boolean; aria?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const go = () =>
    start(async () => {
      setAsking(false);
      const r = await remindRent(managerId, who).catch(() => ({ ok: false as const, problem: "That did not go through. Try again." }));
      setSaid(r.ok ? { ok: true, text: r.value.done } : { ok: false, text: r.problem });
      if (r.ok) router.refresh();
    });
  // In a list row the answer is a short pill, so the row keeps its shape; the full answer is read out and on hover.
  if (said?.ok && compact)
    return (
      <span className="wof-pill is-navy wof-asked" role="status" title={said.text}>
        Asked<span className="w-sr">. {said.text}</span>
      </span>
    );
  if (said?.ok) return <p className="wof-said" role="status">{said.text}</p>;
  return (
    <div className="wof-remind">
      {asking ? (
        <>
          <span className="wof-sure">{sure}</span>
          <button type="button" className="wof-go" onClick={go} disabled={busy}>Yes, remind</button>
          <button type="button" className="wof-btn" onClick={() => setAsking(false)} disabled={busy}>No</button>
        </>
      ) : (
        <button type="button" className={`wof-go wof-bell${compact ? " is-compact" : ""}`} onClick={() => (sure ? setAsking(true) : go())} disabled={busy} aria-busy={busy} aria-label={aria}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zM9.5 19a2.5 2.5 0 0 0 5 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          {busy ? (compact ? "Sending" : "Sending to the agent") : label}
        </button>
      )}
      {said && !said.ok && <p className="wof-said is-bad" role="alert">{said.text}</p>}
    </div>
  );
}

/** "Ask for an update" on a job nobody has moved in days. The agents send the ask by text and email. */
export function NudgeButton({ managerId, jobKey, vendor }: { managerId: string; jobKey: string; vendor: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const go = () =>
    start(async () => {
      const r = await nudgeVendor(managerId, jobKey).catch(() => ({ ok: false as const, problem: "That did not go through. Try again." }));
      setSaid(r.ok ? { ok: true, text: r.value.done } : { ok: false, text: r.problem });
      if (r.ok) router.refresh();
    });
  // A short pill in the row, so the row keeps its shape. The full answer is read out and shown on hover.
  if (said?.ok)
    return (
      <span className="wof-pill is-navy wof-asked" role="status" title={said.text}>
        Asked today<span className="w-sr">. {said.text}</span>
      </span>
    );
  return (
    <div className="wof-remind">
      <button type="button" className="wof-go" onClick={go} disabled={busy} aria-busy={busy} aria-label={`Ask ${vendor} for an update`}>
        {busy ? "Sending to the agents" : "Ask for an update"}
      </button>
      {said && !said.ok && <p className="wof-said is-bad" role="alert">{said.text}</p>}
    </div>
  );
}
