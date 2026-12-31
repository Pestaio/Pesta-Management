"use client";

import { useState } from "react";
import { amount } from "@/lib/world/dates";
import type { OwnerPortal } from "@/lib/world/model";
import { fmt } from "../board/words";

// The landlord's buildings and their repairs. Tap a building to see only its repairs; tap a status to see only those.
// Six at a time, so the page stays short however big the portfolio.

const PAGE = 6;

const GROUPS: { key: string; label: string; match: (s: string) => boolean; cls: string }[] = [
  { key: "you", label: "Waiting for you", match: (s) => s === "Waiting on owner approval", cls: "is-you" },
  { key: "new", label: "Finding someone", match: (s) => s === "New", cls: "is-new" },
  { key: "on", label: "Being fixed", match: (s) => s === "Assigned" || s === "Scheduled" || s === "In progress", cls: "is-on" },
  { key: "parts", label: "Waiting on parts", match: (s) => s === "Waiting on parts", cls: "is-wait" },
];

const STATUS_CLASS: Record<string, string> = {
  New: "is-new",
  Assigned: "is-on",
  Scheduled: "is-on",
  "In progress": "is-on",
  "Waiting on parts": "is-wait",
  "Waiting on owner approval": "is-you",
  Completed: "is-done",
};
const STATUS_WORD: Record<string, string> = { "Waiting on owner approval": "Waiting for you", New: "Finding someone" };

type Repair = OwnerPortal["repairs"][number];

export function LandlordBody({ buildings, repairs, bills }: { buildings: OwnerPortal["buildings"]; repairs: Repair[]; bills: OwnerPortal["bills"] }) {
  const [bldg, setBldg] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [doneOpen, setDoneOpen] = useState(false);
  const [doneShown, setDoneShown] = useState(PAGE);
  const [billsShown, setBillsShown] = useState(5);
  const here = bldg ? repairs.filter((r) => r.buildingId === bldg) : repairs;
  const open = here.filter((r) => r.status !== "Completed");
  const done = here.filter((r) => r.status === "Completed");
  const g = GROUPS.find((x) => x.key === group);
  const list = g ? open.filter((r) => g.match(r.status)) : open;
  const pick = (id: string | null) => {
    setBldg(id);
    setGroup(null); // The chip picked for another building may have nothing here, and would hide what does.
    setShown(PAGE);
    setDoneShown(PAGE);
    document.getElementById("wx-repairs")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  const name = buildings.find((b) => b.id === bldg)?.address;

  return (
    <div className="wx-cols">
      <div className="wx-col">
        <section className="wo-sec" id="wx-repairs" aria-labelledby="wx-repairs-h">
          <div className="wx-sec-top">
            <h2 id="wx-repairs-h" className="w-head">
              Repairs <span className="w-num wk-count">{fmt(open.length)}</span>
            </h2>
            {bldg && (
              <button type="button" className="wx-clear" onClick={() => pick(null)}>
                {name}: show every building
              </button>
            )}
          </div>
          <div className="wx-chips" role="group" aria-label="Show only">
            <button type="button" aria-pressed={group === null} onClick={() => setGroup(null)}>
              All <span className="w-num">{fmt(open.length)}</span>
            </button>
            {GROUPS.map((x) => {
              const n = open.filter((r) => x.match(r.status)).length;
              if (n === 0) return null;
              return (
                <button key={x.key} type="button" className={x.cls} aria-pressed={group === x.key} onClick={() => setGroup(group === x.key ? null : x.key)}>
                  {x.label} <span className="w-num">{fmt(n)}</span>
                </button>
              );
            })}
          </div>
          {list.length === 0 ? <p className="wn-clear">No open repairs here.</p> : <ul className="wo-jobs">{list.slice(0, shown).map((j) => <Job key={j.key} job={j} />)}</ul>}
          {list.length > shown && (
            <button type="button" className="wn-other wo-showall" onClick={() => setShown(shown + PAGE * 2)}>
              Show more ({fmt(list.length - shown)} left)
            </button>
          )}
          {done.length > 0 && (
            <>
              <button type="button" className="wx-more" aria-expanded={doneOpen} onClick={() => setDoneOpen(!doneOpen)}>
                {doneOpen ? "Hide finished" : `Finished lately (${fmt(done.length)})`}
              </button>
              {doneOpen && (
                <ul className="wo-jobs">
                  {done.slice(0, doneShown).map((j) => (
                    <Job key={j.key} job={j} />
                  ))}
                </ul>
              )}
              {doneOpen && done.length > doneShown && (
                <button type="button" className="wn-other wo-showall" onClick={() => setDoneShown(doneShown + PAGE * 2)}>
                  Show more ({fmt(done.length - doneShown)} left)
                </button>
              )}
            </>
          )}
        </section>
      </div>

      <div className="wx-col">
        <section className="wo-sec" aria-labelledby="wx-bldgs-h">
          <h2 id="wx-bldgs-h" className="w-head">
            My buildings <span className="w-num wk-count">{fmt(buildings.length)}</span>
          </h2>
          {buildings.length === 0 ? (
            <p className="wk-empty">No buildings yet.</p>
          ) : (
            <ul className="wx-bldgs">
              {buildings.map((b) => {
                const pct = b.homes > 0 ? Math.round((b.occupied / b.homes) * 100) : 0;
                return (
                  <li key={b.id}>
                    <button type="button" className="wx-bldg" aria-pressed={bldg === b.id} onClick={() => pick(bldg === b.id ? null : b.id)}>
                      <span className="wx-bldg-top">
                        <b>{b.address}</b>
                        <span>{b.city ?? "City missing"}</span>
                      </span>
                      <span className="wx-bar" role="img" aria-label={`${pct}% lived in`}>
                        <span style={{ width: `${pct}%` }} />
                      </span>
                      <span className="wx-bldg-facts">
                        <span>
                          <b className="w-num">{fmt(b.occupied)}</b>/<span className="w-num">{fmt(b.homes)}</span> lived in
                        </span>
                        <span className={b.owed > 0 ? "is-owed" : "is-ok"}>{b.owed > 0 ? <><b className="w-num">{amount(b.owed)}</b> owed</> : b.due > 0 ? "Rent paid" : "No rent yet"}</span>
                        <span>{b.openRepairs === 0 ? "No repairs" : <><b className="w-num">{fmt(b.openRepairs)}</b> {b.openRepairs === 1 ? "repair" : "repairs"}</>}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="wo-sec" aria-labelledby="wx-bills-h">
          <h2 id="wx-bills-h" className="w-head">
            Vendor Bills <span className="w-num wk-count">{fmt(bills.list.length)}</span>
          </h2>
          {bills.list.length === 0 ? (
            <p className="wk-empty">No vendor bills lately.</p>
          ) : (
            <>
              <ul className="wo-billist">
                {bills.list.slice(0, billsShown).map((b, i) => (
                  <li key={i}>
                    <span className="wo-job-what">
                      <b>{b.vendor}</b>
                      <span>
                        {b.job}, {b.address}
                      </span>
                    </span>
                    <span className="wo-amt w-num">{amount(b.amount)}</span>
                    <span className={`wo-chip ${b.status === "Paid" ? "is-done" : b.next === "Needs your OK" ? "is-you" : "is-on"}`}>{b.next}</span>
                  </li>
                ))}
              </ul>
              {bills.list.length > billsShown && (
                <button type="button" className="wx-more" onClick={() => setBillsShown(bills.list.length)}>
                  Show all {fmt(bills.list.length)}
                </button>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Job({ job: j }: { job: Repair }) {
  return (
    <li>
      <details className="wo-job">
        <summary>
          <span className="wo-job-what">
            <b>{j.problem}</b>
            <span>
              {j.address}
              {j.home && `, Unit ${j.home}`}
            </span>
          </span>
          <span className={`wo-chip ${STATUS_CLASS[j.status] ?? ""}`}>{STATUS_WORD[j.status] ?? j.status}</span>
          <span className="wo-job-meta">
            {j.status === "Completed" ? "Fixed by " : j.who === "Nobody yet" ? "" : "With "}
            {j.who === "Nobody yet" ? "Finding someone" : j.who}
            <span className="w-num"> · {j.opened}</span>
          </span>
        </summary>
        <ol className="wq-log">
          {j.log.map((e, i) => (
            <li key={i}>
              <span className="wq-when w-num">{e.when}</span>
              <span>
                <b>{e.who}</b> {e.what}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}
