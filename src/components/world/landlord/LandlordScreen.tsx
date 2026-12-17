import Link from "next/link";
import type { OwnerPortal } from "@/lib/world/model";
import { amount } from "@/lib/world/dates";
import { fmt } from "../board/words";
import { ThemeToggle, type ThemeChoice } from "../ThemeToggle";
import { AskList } from "./AskList";

// The landlord portal. Made for one landlord on a phone or a laptop: what needs their OK first, then this month's money,
// then their buildings, repairs and bills. Only their own; the server builds it for them alone (src/lib/world/viewer.ts).

const FIRST_BILLS = 8;
const FIRST_DONE = 6;

export function PortalHead({ role, theme }: { role: string; theme: ThemeChoice }) {
  return (
    <header className="wo-head">
      <span className="wt-brand">
        {/* The official Pesta logo, unchanged (public/brand/README.md). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size static brand files */}
        <img className="wt-logo wt-logo-std" src="/brand/pesta-logo-trimmed.png" alt="Pesta" width={91} height={32} />
        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
        <img className="wt-logo wt-logo-rev" src="/brand/pesta-logo-reversed.png" alt="Pesta" width={91} height={32} />
        <span className="w-play wt-brand-word">World</span>
      </span>
      <span className="wo-role">{role}</span>
      <ThemeToggle initial={theme} />
    </header>
  );
}

export function LandlordScreen({ portal: o, theme, demo }: { portal: OwnerPortal; theme: ThemeChoice; demo: { notice?: string; asOwner: string } | null }) {
  const pct = o.rent.due > 0 ? Math.round((o.rent.collected / o.rent.due) * 100) : null;
  const open = o.repairs.filter((r) => r.status !== "Completed");
  const done = o.repairs.filter((r) => r.status === "Completed");
  return (
    <div className="wo">
      <PortalHead role="Landlord" theme={theme} />
      {demo && (
        <p className="ws-notice">
          {demo.notice} This is the landlord portal as {o.owner.name} sees it. <Link href="/world/landlord">Pick another landlord</Link>{" "}
          or <Link href="/world">go back to the property manager</Link>.
        </p>
      )}
      <main className="wo-main">
        <section className="wo-hero">
          <p className="wo-kicker">Your buildings, managed by {o.manager}</p>
          <h1 className="w-play">{o.owner.name}</h1>
        </section>

        <AskList asks={o.asks} manager={o.manager} asOwner={demo?.asOwner ?? ""} />

        <section className="wo-sec" aria-labelledby="wo-month">
          <h2 id="wo-month" className="w-head">{o.month} so far</h2>
          <div className="wo-tiles">
            <div className="wo-tile wo-wide">
              <span className="wo-label">Rent collected</span>
              <span className="wo-big w-num">{amount(o.rent.collected)}</span>
              <span className="wo-sub">
                of <span className="w-num">{amount(o.rent.due)}</span> due{pct !== null && <> (<span className="w-num">{pct}%</span>)</>}
              </span>
              {pct !== null && (
                <span className="wo-bar" role="img" aria-label={`${pct}% of the rent is collected`}>
                  <span style={{ width: `${pct}%` }} />
                </span>
              )}
            </div>
            <div className="wo-tile">
              <span className="wo-label">Still owed</span>
              <span className="wo-big w-num">{amount(o.rent.owed)}</span>
              <span className="wo-sub">{o.rent.homesOwing === 0 ? "Everyone has paid" : `${fmt(o.rent.homesOwing)} ${o.rent.homesOwing === 1 ? "home" : "homes"}`}</span>
            </div>
            <div className="wo-tile">
              <span className="wo-label">Homes lived in</span>
              <span className="wo-big w-num">
                {fmt(o.homes.occupied)} <small>of {fmt(o.homes.total)}</small>
              </span>
              <span className="wo-sub">
                {[o.homes.forRent && `${fmt(o.homes.forRent)} for rent`, o.homes.movingIn && `${fmt(o.homes.movingIn)} moving in`, o.homes.down && `${fmt(o.homes.down)} down for work`].filter(Boolean).join(", ") || "Every home is lived in"}
              </span>
            </div>
            <div className="wo-tile">
              <span className="wo-label">Repairs open</span>
              <span className="wo-big w-num">{fmt(open.length)}</span>
              <span className="wo-sub">{fmt(done.length)} finished lately</span>
            </div>
            <div className="wo-tile">
              <span className="wo-label">Vendor bills</span>
              <span className="wo-big w-num">{amount(o.bills.paid)}</span>
              <span className="wo-sub">
                paid, <span className="w-num">{amount(o.bills.toPay)}</span> still to pay
              </span>
            </div>
          </div>
        </section>

        <section className="wo-sec" aria-labelledby="wo-bldgs">
          <h2 id="wo-bldgs" className="w-head">
            My buildings <span className="w-num wk-count">{fmt(o.buildings.length)}</span>
          </h2>
          {o.buildings.length === 0 ? (
            <p className="wk-empty">No buildings yet.</p>
          ) : (
            <ul className="wo-bldgs">
              {o.buildings.map((b) => (
                <li key={b.id}>
                  <span className="wo-addr">
                    <b>{b.address}</b>
                    {b.city && <span>{b.city}</span>}
                  </span>
                  <span className="wo-fact">
                    <span className="w-num">{fmt(b.occupied)}/{fmt(b.homes)}</span> lived in
                  </span>
                  <span className={`wo-fact${b.owed > 0 ? " is-owed" : ""}`}>{b.owed > 0 ? <><span className="w-num">{amount(b.owed)}</span> owed</> : "Rent paid"}</span>
                  <span className="wo-fact">{b.openRepairs === 0 ? "No repairs" : <><span className="w-num">{fmt(b.openRepairs)}</span> {b.openRepairs === 1 ? "repair" : "repairs"}</>}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="wo-sec" aria-labelledby="wo-repairs">
          <h2 id="wo-repairs" className="w-head">
            Repairs <span className="w-num wk-count">{fmt(open.length)}</span>
          </h2>
          <p className="wo-hint">Tap a repair to see every step, from the first call to the fix.</p>
          {open.length === 0 && <p className="wk-empty">No open repairs.</p>}
          <ul className="wo-jobs">
            {open.map((j) => (
              <Job key={j.key} job={j} />
            ))}
          </ul>
          {done.length > 0 && (
            <details className="wo-more">
              <summary>Finished lately ({fmt(done.length)})</summary>
              <ul className="wo-jobs">
                {done.slice(0, FIRST_DONE * 5).map((j) => (
                  <Job key={j.key} job={j} />
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className="wo-sec" aria-labelledby="wo-bills">
          <h2 id="wo-bills" className="w-head">
            Vendor Bills <span className="w-num wk-count">{fmt(o.bills.list.length)}</span>
          </h2>
          {o.bills.list.length === 0 ? (
            <p className="wk-empty">No vendor bills lately.</p>
          ) : (
            <>
              <BillList rows={o.bills.list.slice(0, FIRST_BILLS)} />
              {o.bills.list.length > FIRST_BILLS && (
                <details className="wo-more">
                  <summary>Show all {fmt(o.bills.list.length)}</summary>
                  <BillList rows={o.bills.list.slice(FIRST_BILLS)} />
                </details>
              )}
            </>
          )}
        </section>

        <p className="wo-foot">
          {o.limit !== null ? (
            <>
              Your approval limit is <span className="w-num">{amount(o.limit)}</span>. Repairs and bills above it wait for your OK. To change it, ask {o.manager}.
            </>
          ) : (
            <>Every repair and bill waits for your OK. To set an approval limit, ask {o.manager}.</>
          )}
        </p>
      </main>
    </div>
  );
}

const STATUS_CLASS: Record<string, string> = {
  New: "is-new",
  Assigned: "is-on",
  Scheduled: "is-on",
  "In progress": "is-on",
  "Waiting on parts": "is-wait",
  "Waiting on owner approval": "is-you",
  Completed: "is-done",
};
const STATUS_WORD: Record<string, string> = { "Waiting on owner approval": "Waiting for you" };

function Job({ job: j }: { job: OwnerPortal["repairs"][number] }) {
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

function BillList({ rows }: { rows: OwnerPortal["bills"]["list"] }) {
  return (
    <ul className="wo-billist">
      {rows.map((b, i) => (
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
  );
}
