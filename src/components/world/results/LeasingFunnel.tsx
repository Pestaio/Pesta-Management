"use client";

import Link from "next/link";
import { useState } from "react";
import { leasingFunnel, shareOf, type FunnelPerson } from "@/lib/world/funnel";
import { inPeriod, PERIODS, type Period } from "@/lib/world/periods";
import { fmt } from "../board/words";

// Leasing from A to Z on a client's Performance page: of the people who first asked about a home in the period, how
// far each got, up to a signed lease (a new tenant). The tour comes from the agent's call; every later step is what the
// office marks in Leasing. Real counts only: a step nobody marks says so.

export function LeasingFunnel({ people, tours, marked, now, span, leasingHref }: { people: FunnelPerson[]; tours?: number[]; marked: boolean; now: number; span: string | null; leasingHref: string }) {
  const [period, setPeriod] = useState<Period>("month");
  const f = leasingFunnel(people, period, now, marked);
  const words = PERIODS.find((x) => x.key === period)!.words;
  // Tours, not people: someone who booked twice is one person here and two tours in Leasing.
  const booked = tours ? inPeriod(tours.map((at) => ({ at })), period, now).length : null;
  const steps = [
    { label: "Asked about a home", n: f.asked , more: null },
    { label: "Tour booked", n: f.tour, more: booked !== null && booked !== f.tour ? booked : null },
    { label: "Came to the tour", n: f.came , more: null },
    { label: "Applied", n: f.applied , more: null },
    { label: "Approved", n: f.approved , more: null },
    { label: "Lease signed", sub: "New tenant", n: f.signed, more: null },
  ];
  const signedShare = shareOf(f.signed, f.asked);
  return (
    <section className="wo-sec wre-sec" aria-labelledby="wre-sarah">
      <div className="wre-sec-top">
        <h2 id="wre-sarah" className="w-head">Leasing, A to Z</h2>
        <div className="wre-period" role="group" aria-label="People who first asked">
          {PERIODS.map((x) => (
            <button key={x.key} type="button" aria-pressed={period === x.key} onClick={() => setPeriod(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <p className="wre-s">
        Everyone who first asked about a home {words || (span ? `from ${span.split(" to ")[0]} on` : "so far")}, and how far they got.
      </p>
      {f.signed !== null && f.asked > 0 && (
        <p className="wre-funnel-sum">
          <span className="w-num">{fmt(f.signed)}</span> of <span className="w-num">{fmt(f.asked)}</span> signed a lease
          {signedShare !== null && (
            <>
              {" "}
              (<span className="w-num">{signedShare}%</span>)
            </>
          )}
          .
        </p>
      )}
      <ol className="wre-funnel is-az">
        {steps.map((s, i) => {
          const pct = i === 0 ? null : shareOf(s.n, f.asked);
          return (
            <li key={s.label} className={`wre-step${i === steps.length - 1 ? " is-end" : ""}`}>
              <span className="wre-step-i" aria-hidden>{i + 1}</span>
              {s.n === null ? <span className="wre-step-n is-word">Not marked yet</span> : <span className="w-num wre-step-n">{fmt(s.n)}</span>}
              <span className="wre-s">
                {s.label}
                {s.sub ? <b className="wre-step-sub">{s.sub}</b> : null}
              </span>
              {pct !== null && <span className="wre-step-pct"><span className="w-num">{pct}%</span> of those who asked</span>}
              {s.more !== null && <span className="wre-step-pct"><span className="w-num">{fmt(s.more)}</span> {s.more === 1 ? "tour" : "tours"} booked</span>}
            </li>
          );
        })}
      </ol>
      <p className="wre-s wre-note">
        {marked
          ? <>{booked !== null && booked !== f.tour ? <>Someone who booked twice is one person and two tours. </> : null}Came, applied, approved and lease signed count what your office marks for each person in Leasing.{f.lost ? <> Marked lost: <span className="w-num">{fmt(f.lost)}</span>.</> : null}</>
          : "Came, applied, approved and lease signed show once your office can mark them in Leasing. Ask the Pesta team."}{" "}
        <Link href={leasingHref} className="wre-link">Open Leasing</Link>
      </p>
    </section>
  );
}
