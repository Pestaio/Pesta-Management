"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { stepAsVendor } from "@/lib/world/actions";
import type { VendorAction, VendorJob, VendorPortal, VendorStage } from "@/lib/world/model";
import { fmt } from "../board/words";

// The vendor's jobs, made for a phone in one hand: new jobs first, then today in visit order, then jobs to book and
// bills to send, then the rest. Each job shows one big next step. Every tap is logged on the job, and the agents pass it on from the
// console: World calls and texts nobody.

const FIRST_LATER = 6;

const TAG: Record<VendorStage, string> = {
  offered: "New job",
  toBook: "Pick a visit time",
  waitingOwner: "Wait for the owner's OK",
  booked: "Booked",
  onTheWay: "On the way",
  working: "Working on it",
  parts: "Waiting for a part",
  toBill: "Send your bill",
};

type Tap = (job: VendorJob, a: VendorAction, more?: { amount?: number; invoice?: string }) => Promise<void>;

/** What to tap when the office asked for an update, by where the job is. */
const ASKED_NEXT: Partial<Record<VendorStage, string>> = {
  offered: "Take the job or say you can't, below.",
  toBook: "Pick a visit time below.",
  toBill: "Send your bill below.",
};

export function VendorJobs({ portal: o, asVendor }: { portal: VendorPortal; asVendor: string }) {
  const router = useRouter();
  const [said, setSaid] = useState<{ n: number; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(null);
  const [allLater, setAllLater] = useState(false);
  const saidRef = useRef<HTMLParagraphElement>(null);
  // The job moves to its next place once the page is read again, so the answer is said at the top, and focus goes there.
  useEffect(() => {
    if (said) saidRef.current?.focus();
  }, [said]);

  const tap: Tap = async (job, a, more) => {
    setBusy(job.key);
    setProblem(null);
    const r = await stepAsVendor(asVendor, job.key, a.step, { visit: a.visit, ...more }).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(null);
    if (!r.ok) {
      setProblem({ key: job.key, text: r.problem });
      if (r.problem.startsWith("This job changed")) router.refresh();
      return;
    }
    setSaid((cur) => ({ n: (cur?.n ?? 0) + 1, text: r.value.done }));
    router.refresh();
  };
  const list = (jobs: VendorJob[]) => (
    <ul className="wv-jobs">
      {jobs.map((j) => (
        <JobCard key={j.key} job={j} busy={busy} problem={problem?.key === j.key ? problem.text : null} tap={tap} />
      ))}
    </ul>
  );
  const later = allLater ? o.later : o.later.slice(0, FIRST_LATER);

  return (
    <>
      {said && (
        <p ref={saidRef} key={said.n} tabIndex={-1} className="wn-done wv-said" role="status">
          {said.text}
        </p>
      )}
      {o.offered.length > 0 && (
        <section className="wo-sec wo-asks" aria-labelledby="wv-new">
          <h2 id="wv-new" className="w-head">
            New jobs <span className="w-num wk-count">{fmt(o.offered.length)}</span>
          </h2>
          <p className="wo-hint">The office sent you these. Take the ones you can do.</p>
          {list(o.offered)}
        </section>
      )}
      <section className="wo-sec" aria-labelledby="wv-today">
        <h2 id="wv-today" className="w-head">
          Today {o.today.length > 0 && <span className="w-num wk-count">{fmt(o.today.length)}</span>}
        </h2>
        {o.today.length === 0 ? <p className="wn-clear">Nothing booked for today.</p> : list(o.today)}
      </section>
      {o.toBook.length > 0 && (
        <section className="wo-sec" aria-labelledby="wv-book">
          <h2 id="wv-book" className="w-head">
            Pick a visit time <span className="w-num wk-count">{fmt(o.toBook.length)}</span>
          </h2>
          <p className="wo-hint">These are yours. Tap when you can go, and the agents tell the resident.</p>
          {list(o.toBook)}
        </section>
      )}
      {o.toBill.length > 0 && (
        <section className="wo-sec" aria-labelledby="wv-bill">
          <h2 id="wv-bill" className="w-head">
            Send your bill <span className="w-num wk-count">{fmt(o.toBill.length)}</span>
          </h2>
          {list(o.toBill)}
        </section>
      )}
      <section className="wo-sec" aria-labelledby="wv-later">
        <h2 id="wv-later" className="w-head">
          Coming up {o.later.length > 0 && <span className="w-num wk-count">{fmt(o.later.length)}</span>}
        </h2>
        {o.later.length === 0 ? <p className="wn-clear">Nothing else right now.</p> : list(later)}
        {!allLater && o.later.length > FIRST_LATER && (
          <button type="button" className="wn-other wo-showall" onClick={() => setAllLater(true)}>
            Show all {fmt(o.later.length)}
          </button>
        )}
      </section>
    </>
  );
}

function JobCard({ job: j, busy, problem, tap }: { job: VendorJob; busy: string | null; problem: string | null; tap: Tap }) {
  const off = busy !== null;
  const main = j.actions.filter((a) => a.main);
  const small = j.actions.filter((a) => !a.main);
  return (
    <li className={`wv-job is-${j.stage}`} data-job={j.key}>
      <div className="wo-ask-top">
        <span className="wo-tag">{TAG[j.stage]}</span>
        {j.visit && <span className="wv-when w-num">{j.visit}</span>}
      </div>
      <b className="wo-ask-addr">
        {j.address}
        {j.home && `, Unit ${j.home}`}
      </b>
      {j.city && <span className="wv-city">{j.city}</span>}
      <p className="wv-problem">{j.problem}</p>
      {j.asked && (
        <p className="wv-asked" role="note">
          The office asked for an update on <span className="w-num">{j.asked}</span>. {ASKED_NEXT[j.stage] ?? "Tap where the job stands below."}
        </p>
      )}
      <p className="wv-meta">
        {j.resident ? `${j.resident} lives there. ` : ""}Ask for {j.askFor}, the building&apos;s tech. Came in {j.opened}.
      </p>
      {j.stage === "waitingOwner" && <p className="wo-called">The owner has to OK the cost first. Don&apos;t start yet: the agents will tell you when to go ahead.</p>}
      {j.stage === "toBook" ? (
        <div className="wv-book">
          <span className="wv-pick">When can you go?</span>
          <div className="wv-slots">
            {j.actions.map((a) => (
              <button key={a.visit} type="button" className="wv-slot" disabled={off} onClick={() => tap(j, a)}>
                {a.label}
              </button>
            ))}
          </div>
        </div>
      ) : j.stage === "toBill" ? (
        <BillForm job={j} off={off} tap={tap} />
      ) : (
        (main.length > 0 || small.length > 0) && (
          <div className="wo-ask-do">
            {main.map((a) => (
              <button key={a.step} type="button" className="wn-give" disabled={off} onClick={() => tap(j, a)}>
                {a.label}
              </button>
            ))}
            {small.map((a) => (
              <button key={a.step} type="button" className="wn-other" disabled={off} onClick={() => tap(j, a)}>
                {a.label}
              </button>
            ))}
          </div>
        )
      )}
      {problem && <p className="wa-problem">{problem}</p>}
    </li>
  );
}

/** The bill: how much, and the invoice number if they have one. Nothing else is asked, and no bank or card number is kept. */
function BillForm({ job: j, off, tap }: { job: VendorJob; off: boolean; tap: Tap }) {
  const [amount, setAmount] = useState("");
  const [invoice, setInvoice] = useState("");
  const send = j.actions.find((a) => a.step === "bill");
  if (!send) return null;
  return (
    <form
      className="wv-billform"
      onSubmit={(e) => {
        e.preventDefault();
        void tap(j, send, { amount: Number(amount.replace(/[$,\s]/g, "")), invoice: invoice.trim() || undefined });
      }}
    >
      <label>
        <span>How much? (dollars)</span>
        <input inputMode="decimal" autoComplete="off" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="420.50" className="w-num" />
      </label>
      <label>
        <span>Invoice number, if you have one</span>
        <input autoComplete="off" maxLength={24} value={invoice} onChange={(e) => setInvoice(e.target.value)} className="w-num" />
      </label>
      <button type="submit" className="wn-give" disabled={off || amount.trim() === ""}>
        {send.label}
      </button>
    </form>
  );
}
