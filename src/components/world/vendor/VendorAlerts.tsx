"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setAlertsAsVendor } from "@/lib/world/actions";
import type { VendorAlerts } from "@/lib/world/model";

// How the vendor hears from the office: new jobs, asks for an update, bills paid. Three big buttons, one tap.
// The agents send every message from the Pesta console; World itself texts and emails nobody.

const CHOICES: { key: VendorAlerts; label: string }[] = [
  { key: "text", label: "Text" },
  { key: "email", label: "Email" },
  { key: "both", label: "Both" },
];

export function VendorAlertsPicker({ now, asVendor }: { now: VendorAlerts | null; asVendor: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const pick = (k: VendorAlerts) =>
    start(async () => {
      const r = await setAlertsAsVendor(asVendor, k).catch(() => ({ ok: false as const, problem: "That did not go through. Try again." }));
      setSaid(r.ok ? { ok: true, text: r.value.done } : { ok: false, text: r.problem });
      if (r.ok) router.refresh();
    });
  return (
    <section className="wo-sec" aria-labelledby="wv-alerts">
      <h2 id="wv-alerts" className="w-head">How we reach you</h2>
      <p className="wo-hint">New jobs, asks for an update and paid bills. {now ? "" : "Until you pick, they come by text and email."}</p>
      <div className="wv-alerts" role="group" aria-label="How we reach you">
        {CHOICES.map((c) => (
          <button key={c.key} type="button" className="wv-alert-btn" aria-pressed={now === c.key} disabled={busy} onClick={() => pick(c.key)}>
            {c.label}
          </button>
        ))}
      </div>
      {said && <p className={`wof-said${said.ok ? "" : " is-bad"}`} role={said.ok ? "status" : "alert"}>{said.text}</p>}
    </section>
  );
}
