"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { stepAsVendor } from "@/lib/world/actions";
import type { VendorAction, VendorJob, VendorPortal, VendorStage } from "@/lib/world/model";
import { fmt } from "../board/words";

// The vendor's jobs, made for a phone in one hand. Five big tabs say what to do: New jobs to take, Today's visits, jobs
// to Book a time for, jobs to Bill, and Later. A tab lists its jobs in short rows; tapping one opens just that job, with
// where it stands, one big next step, and Previous and Next to go through the rest. Every tap is logged on the job, and
// the agents pass it on from the console: World calls and texts nobody.

type GroupId = "offered" | "today" | "toBook" | "toBill" | "later";

const GROUPS: { id: GroupId; tab: string; title: string; hint: string | null; empty: string }[] = [
  { id: "offered", tab: "New", title: "New jobs", hint: "The office sent you these. Take the ones you can do.", empty: "No new jobs right now." },
  { id: "today", tab: "Today", title: "Today", hint: null, empty: "Nothing booked for today." },
  { id: "toBook", tab: "Book", title: "Pick a visit time", hint: "These are yours. Pick when you can go, and the agents tell the resident.", empty: "Nothing to book." },
  { id: "toBill", tab: "Bill", title: "Send your bill", hint: "You finished these. Send a bill for each one.", empty: "No bills to send." },
  { id: "later", tab: "Later", title: "Coming up", hint: null, empty: "Nothing else right now." },
];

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

/** The five steps every job goes through, and which one each stage is on. */
const STEPS = ["Take it", "Book", "Go", "Fix", "Bill"] as const;
const STEP_AT: Record<VendorStage, number> = { offered: 0, toBook: 1, waitingOwner: 1, booked: 2, onTheWay: 2, working: 3, parts: 3, toBill: 4 };

/** What to tap when the office asked for an update, by where the job is. */
const ASKED_NEXT: Partial<Record<VendorStage, string>> = {
  offered: "Take the job or say you can't, below.",
  toBook: "Pick a visit time below.",
  toBill: "Send your bill below.",
};

type Tap = (job: VendorJob, a: VendorAction, more?: { amount?: number; invoice?: string }) => Promise<void>;

export function VendorJobs({ portal: o, asVendor }: { portal: VendorPortal; asVendor: string }) {
  const router = useRouter();
  const lists: Record<GroupId, VendorJob[]> = { offered: o.offered, today: o.today, toBook: o.toBook, toBill: o.toBill, later: o.later };
  // Today always has a tab; the others only when they have a job.
  const shown = GROUPS.filter((g) => g.id === "today" || lists[g.id].length > 0);
  const [tab, setTab] = useState<GroupId>(() => shown.find((g) => lists[g.id].length > 0)?.id ?? "today");
  const [open, setOpen] = useState<string | null>(null);
  const [said, setSaid] = useState<{ n: number; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(null);
  const [focus, setFocus] = useState<{ n: number; to: "job" | "said" | string } | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  // A job moves to its next tab after a step: the open job is followed there. A job that is gone (bill sent, can't
  // do it) closes, and the answer is said at the top of the list.
  const openGroup = open ? GROUPS.find((g) => lists[g.id].some((j) => j.key === open))?.id ?? null : null;
  const active: GroupId = openGroup ?? (shown.some((g) => g.id === tab) ? tab : "today");
  const jobs = lists[active];
  const at = open && openGroup ? jobs.findIndex((j) => j.key === open) : -1;
  const job = at >= 0 ? jobs[at] : null;
  const group = GROUPS.find((g) => g.id === active)!;

  useEffect(() => {
    if (!focus) return;
    const el =
      focus.to === "job" ? panel.current?.querySelector<HTMLElement>(".wv-open-title")
      : focus.to === "said" ? panel.current?.querySelector<HTMLElement>(".wv-said")
      : panel.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(focus.to)}"]`);
    el?.focus();
  }, [focus]);
  const focusOn = (to: "job" | "said" | string) => setFocus((f) => ({ n: (f?.n ?? 0) + 1, to }));

  const show = (key: string) => {
    setOpen(key);
    setSaid(null);
    setProblem(null);
    focusOn("job");
  };
  const back = () => {
    const key = open;
    setTab(active);
    setOpen(null);
    setProblem(null);
    if (key) focusOn(key);
  };
  const pickTab = (id: GroupId) => {
    setTab(id);
    setOpen(null);
    setSaid(null);
    setProblem(null);
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = shown.findIndex((g) => g.id === active);
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? shown.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = shown[(to + shown.length) % shown.length];
    pickTab(next.id);
    document.getElementById(`wv-tab-${next.id}`)?.focus();
  };

  const tap: Tap = async (j, a, more) => {
    setBusy(j.key);
    setProblem(null);
    const r = await stepAsVendor(asVendor, j.key, a.step, { visit: a.visit, ...more }).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(null);
    if (!r.ok) {
      setProblem({ key: j.key, text: r.problem });
      if (r.problem.startsWith("This job changed")) router.refresh();
      return;
    }
    setSaid((cur) => ({ n: (cur?.n ?? 0) + 1, text: r.value.done }));
    focusOn("said");
    router.refresh();
  };

  const saidLine = said && (
    <p key={said.n} tabIndex={-1} className="wn-done wv-said" role="status">
      {said.text}
    </p>
  );

  return (
    <section className="wo-sec wv-board" aria-labelledby="wv-jobs-title">
      <h2 id="wv-jobs-title" className="w-head">
        My jobs
      </h2>
      <div className="wv-tabs" role="tablist" aria-label="My jobs">
        {shown.map((g) => {
          const n = lists[g.id].length;
          return (
            <button
              key={g.id}
              id={`wv-tab-${g.id}`}
              type="button"
              role="tab"
              aria-selected={g.id === active}
              aria-controls="wv-panel"
              tabIndex={g.id === active ? 0 : -1}
              className={`wv-tab${(g.id === "offered" || g.id === "toBill") && n > 0 ? " is-call" : ""}`}
              onClick={() => pickTab(g.id)}
              onKeyDown={onTabKey}
            >
              <span className="wv-tab-n w-num">{fmt(n)}</span>
              <span className="wv-tab-word">{g.tab}</span>
            </button>
          );
        })}
      </div>

      <div id="wv-panel" ref={panel} role="tabpanel" aria-labelledby={`wv-tab-${active}`} className="wv-panel">
        {job ? (
          <div className="wv-open">
            <div className="wv-open-nav">
              <button type="button" className="wv-back" onClick={back}>
                <span aria-hidden="true">‹ </span>Back to the list
              </button>
              <span className="wv-of">
                Job <span className="w-num">{fmt(at + 1)}</span> of <span className="w-num">{fmt(jobs.length)}</span>
              </span>
            </div>
            {saidLine}
            <JobView job={job} busy={busy} problem={problem?.key === job.key ? problem.text : null} tap={tap} />
            {jobs.length > 1 && (
              <div className="wv-flip">
                <button type="button" className="wv-flip-btn" disabled={at === 0} onClick={() => show(jobs[at - 1].key)}>
                  <span aria-hidden="true">‹ </span>Previous job
                </button>
                <button type="button" className="wv-flip-btn" disabled={at === jobs.length - 1} onClick={() => show(jobs[at + 1].key)}>
                  Next job<span aria-hidden="true"> ›</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {saidLine}
            <h3 className="wv-panel-title">{group.title}</h3>
            {group.hint && jobs.length > 0 && <p className="wo-hint">{group.hint}</p>}
            {jobs.length === 0 ? (
              <p className="wn-clear">{group.empty}</p>
            ) : (
              <ul className="wv-rows">
                {jobs.map((j) => (
                  <li key={j.key}>
                    <button type="button" className={`wv-row is-${j.stage}`} data-row={j.key} onClick={() => show(j.key)}>
                      <span className="wv-row-top">
                        <span className="wo-tag">{TAG[j.stage]}</span>
                        {j.visit && <span className="wv-when w-num">{j.visit}</span>}
                      </span>
                      <b className="wv-row-addr">
                        {j.address}
                        {j.home && `, Unit ${j.home}`}
                      </b>
                      <span className="wv-row-problem">{j.problem}</span>
                      {j.asked && <span className="wv-row-asked">The office asked for an update</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** Where the job stands: five steps, the ones done ticked, the one to do now lit. */
function Steps({ stage }: { stage: VendorStage }) {
  const now = STEP_AT[stage];
  return (
    <ol className="wv-steps" aria-label="Where this job is">
      {STEPS.map((s, i) => (
        <li key={s} className={i < now ? "is-done" : i === now ? "is-now" : undefined} aria-current={i === now ? "step" : undefined}>
          <span className="wv-step-dot" aria-hidden="true">
            {i < now ? (
              <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
                <path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : (
              <span className="w-num">{i + 1}</span>
            )}
          </span>
          <span className="wv-step-word">
            {s}
            <span className="w-sr">{i < now ? ", done" : i === now ? ", now" : ""}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function JobView({ job: j, busy, problem, tap }: { job: VendorJob; busy: string | null; problem: string | null; tap: Tap }) {
  const off = busy !== null;
  const main = j.actions.filter((a) => a.main);
  const small = j.actions.filter((a) => !a.main);
  return (
    <article className={`wv-job is-${j.stage}`} data-job={j.key}>
      <div className="wo-ask-top">
        <span className="wo-tag">{TAG[j.stage]}</span>
        {j.visit && <span className="wv-when w-num">{j.visit}</span>}
      </div>
      <h3 className="wo-ask-addr wv-open-title" tabIndex={-1}>
        {j.address}
        {j.home && `, Unit ${j.home}`}
      </h3>
      {j.city && <span className="wv-city">{j.city}</span>}
      <p className="wv-problem">{j.problem}</p>
      <Steps stage={j.stage} />
      {j.asked && (
        <p className="wv-asked" role="note">
          The office asked for an update on <span className="w-num">{j.asked}</span>. {ASKED_NEXT[j.stage] ?? "Tap where the job stands below."}
        </p>
      )}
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
        <BillForm key={j.key} job={j} off={off} tap={tap} />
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
      <p className="wv-meta">
        {j.resident ? `${j.resident} lives there. ` : ""}Ask for {j.askFor}, the building&apos;s tech. Came in {j.opened}.
      </p>
    </article>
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
