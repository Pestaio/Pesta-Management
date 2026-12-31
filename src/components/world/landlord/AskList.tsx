"use client";

import { useRouter } from "next/navigation";
import { useSaving } from "../kit/use-saving";
import { useEffect, useRef, useState } from "react";
import { answerAsLandlord } from "@/lib/world/actions";
import { amount } from "@/lib/world/dates";
import type { OwnerAsk } from "@/lib/world/model";
import { fmt } from "../board/words";

// Needs your OK: the few things only the landlord can decide. One big yes per item, and a quiet "Call me first".
// The answer is logged on the job, and the agents carry it out from the console: World calls and texts nobody.

// The biggest asks come first; a long list opens on tap so the page stays short.
const FIRST = 3;

export function AskList({ asks, manager, asOwner }: { asks: OwnerAsk[]; manager: string; asOwner: string }) {
  const router = useRouter();
  const [said, setSaid] = useState<{ id: string; text: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const save = useSaving(asks);
  const resting = busy !== null || save.busy;
  const saidRef = useRef<HTMLUListElement>(null);
  const answered = new Set(said.map((s) => s.id));
  const left = asks.filter((a) => !answered.has(a.id));
  // After a yes the card goes away, so move focus to the thank-you line once it is drawn.
  useEffect(() => {
    if (said.length > 0) saidRef.current?.focus();
  }, [said.length]);

  const answer = async (a: OwnerAsk, how: "yes" | "callMe") => {
    setBusy(a.id);
    setProblem(null);
    const r = await answerAsLandlord(asOwner, a.id, how).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(null);
    if (!r.ok) return setProblem({ id: a.id, text: r.problem });
    if (how === "callMe") save.saved();
    if (how === "yes") {
      setSaid((cur) => [...cur, { id: a.id, text: r.value.done }]);
    }
    // Read the portal again: the numbers and the repair's log now show the answer.
    router.refresh();
  };

  return (
    <section className="wo-sec wo-asks" aria-labelledby="wo-asks">
      <h2 id="wo-asks" className="w-head">
        Needs your OK {left.length > 0 && <span className="w-num wk-count">{fmt(left.length)}</span>}
      </h2>
      {said.length > 0 && (
        <ul ref={saidRef} tabIndex={-1} className="wo-said" role="status">
          {said.map((s) => (
            <li key={s.id} className="wn-done">
              {s.text}
            </li>
          ))}
        </ul>
      )}
      {left.length === 0 ? (
        <p className="wn-clear">
          <b>All clear.</b> Nothing needs your OK right now.
        </p>
      ) : (
        <ul className="wo-asklist">
          {(all ? left : left.slice(0, FIRST)).map((a) => (
            <li key={a.id} className={`wo-ask is-${a.kind}`}>
              <div className="wo-ask-top">
                <span className="wo-tag">{a.kind === "bill" ? "Vendor bill" : "Repair cost"}</span>
                <span className="wo-ask-amt w-num">{amount(a.amount)}</span>
              </div>
              <b className="wo-ask-addr">{a.address}</b>
              <p>{a.what}</p>
              <span className="wn-since w-num">{a.since}</span>
              <div className="wo-ask-do">
                <button type="button" className="wn-give" disabled={resting} onClick={() => answer(a, "yes")}>
                  Yes, go ahead
                  <small>{a.kind === "bill" ? `${manager} pays ${amount(a.amount)}` : `You OK ${amount(a.amount)} for the repair`}</small>
                </button>
                {a.calledFor ? (
                  <p className="wo-called">You asked for a call. {manager} will call you.</p>
                ) : (
                  <button type="button" className="wn-other" disabled={resting} onClick={() => answer(a, "callMe")}>
                    Call me first
                  </button>
                )}
              </div>
              {problem?.id === a.id && <p className="wa-problem">{problem.text}</p>}
            </li>
          ))}
        </ul>
      )}
      {!all && left.length > FIRST && (
        <button type="button" className="wn-other wo-showall" onClick={() => setAll(true)}>
          Show all {fmt(left.length)}
        </button>
      )}
    </section>
  );
}
