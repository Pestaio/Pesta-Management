"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { pullConsoleCalls } from "@/lib/world/actions";

/** "Bring in new calls": World reads the console's calls since the last time and adds them to its log. */
export function PullCalls({ managerId }: { managerId: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  function go() {
    start(async () => {
      const r = await pullConsoleCalls(managerId).catch(() => null);
      if (!r) return setSaid({ ok: false, text: "World could not reach the voice console. Check your internet and try again." });
      if (!r.ok) {
        setSaid({ ok: false, text: r.problem });
        return;
      }
      const { calls, matched } = r.value;
      const off = calls - matched;
      const text =
        calls === 0
          ? "No new calls since the last time. Everything is already here."
          : `Brought in ${calls} new ${calls === 1 ? "call" : "calls"}. ${matched} ${matched === 1 ? "is" : "are"} on a building${off > 0 ? `, and ${off} without an address World knows ${off === 1 ? "is" : "are"} in Needs you now` : ""}.`;
      setSaid({ ok: true, text });
      router.refresh();
    });
  }

  return (
    <div className="wcl-pull">
      <button type="button" className="wof-go" onClick={go} disabled={busy} aria-busy={busy}>
        {busy ? "Bringing in calls…" : "Bring in new calls"}
      </button>
      <p className={said?.ok === false ? "wcl-said is-bad" : "wcl-said"} role="status">
        {said?.text ?? ""}
      </p>
    </div>
  );
}
