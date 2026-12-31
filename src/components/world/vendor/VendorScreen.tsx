import Link from "next/link";
import { withPm } from "../menu-links";
import { VendorAlertsPicker } from "./VendorAlerts";
import type { VendorPortal } from "@/lib/world/model";
import { amount } from "@/lib/world/dates";
import { fmt } from "../board/words";
import type { ThemeChoice } from "../ThemeToggle";
import { PortalHead } from "../landlord/LandlordScreen";
import { VendorJobs } from "./VendorJobs";
import { LeavePortal } from "../join/LeavePortal";
import { whose } from "@/lib/world/model";

// The vendor portal. Made for a vendor in a truck, one hand on a phone: their jobs in the order the work happens, then
// their bills and papers. Only their own; the server builds it for them alone (src/lib/world/viewer.ts).

const FIRST_BILLS = 8;

const PAPER_WORD = { ok: "Good until", soon: "Runs out", expired: "Ran out" } as const;
const PAPER_CLASS = { ok: "is-done", soon: "is-you", expired: "is-late" } as const;

export function VendorScreen({ portal: o, theme, demo }: { portal: VendorPortal; theme: ThemeChoice; demo: { notice?: string; asVendor: string; pm?: string } | null }) {
  if (o.fromCopy) return <CopyPortal portal={o} from={o.fromCopy} theme={theme} />;
  const ins = o.papers?.insurance;
  return (
    <div className="wo">
      <PortalHead role="Vendor" theme={theme} />
      {demo && (
        <p className="ws-notice">
          {demo.notice} This is the vendor portal as {o.vendor.name} sees it. <Link href={withPm("/world/vendor", demo.pm)}>Pick another vendor</Link>{" "}
          or <Link href={withPm("/world", demo.pm)}>go back to the property manager</Link>.
        </p>
      )}
      <main className="wo-main wv-main">
        <section className="wo-hero">
          <p className="wo-kicker">
            {o.vendor.trade} in {o.vendor.city}, for {o.company}
          </p>
          <h1 className="w-play">{o.vendor.name}</h1>
        </section>

        {ins && ins.state !== "ok" && (
          <p className={`wv-alert is-${ins.state}`} role="note">
            {ins.state === "expired"
              ? <>Your insurance ran out on <span className="w-num">{ins.until}</span>. The office can&apos;t send you new jobs until it has your new insurance. Send it to {o.company} and the agents will add it.</>
              : <>Your insurance runs out on <span className="w-num">{ins.until}</span>. Send the new one to {o.company} before then, so new jobs keep coming.</>}
          </p>
        )}

        <div className="wv-col">
          <VendorJobs portal={o} asVendor={demo?.asVendor ?? ""} />
          <VendorAlertsPicker now={o.alerts} asVendor={demo?.asVendor ?? ""} />

          {ins && o.papers && <section className="wo-sec" aria-labelledby="wv-papers">
            <h2 id="wv-papers" className="w-head">My papers</h2>
            <ul className="wv-papers">
              <li>
                <b>Insurance</b>
                <span className={`wo-chip ${PAPER_CLASS[ins.state]}`}>
                  {PAPER_WORD[ins.state]} <span className="w-num">{ins.until}</span>
                </span>
              </li>
              <li>
                <b>License</b>
                <span className={`wo-chip ${PAPER_CLASS[o.papers.license.state]}`}>
                  {PAPER_WORD[o.papers.license.state]} <span className="w-num">{o.papers.license.until}</span>
                </span>
              </li>
            </ul>
            <p className="wo-hint wv-papers-hint">New papers go to {o.company}. The agents add them here.</p>
          </section>}
        </div>

        <div className="wv-col">
          {o.bills && <Bills bills={o.bills} />}
        </div>

        <p className="wo-foot">
          <span className="w-num">{fmt(o.finished)}</span> {o.finished === 1 ? "job" : "jobs"} finished in the last two weeks. Questions about a job or a bill? Answer
          any text from the agents, day or night.
        </p>
      </main>
      {!demo && <LeavePortal />}
    </div>
  );
}

function Bills({ bills }: { bills: NonNullable<VendorPortal["bills"]> }) {
  return (
          <section className="wo-sec" aria-labelledby="wv-bills">
            <h2 id="wv-bills" className="w-head">
              Bills <span className="w-num wk-count">{fmt(bills.list.length)}</span>
            </h2>
            <div className="wo-tiles wv-tiles">
              <div className="wo-tile">
                <span className="wo-label">Still to be paid</span>
                <span className="wo-big w-num">{amount(bills.toBePaid)}</span>
              </div>
              <div className="wo-tile">
                <span className="wo-label">Paid lately</span>
                <span className="wo-big w-num">{amount(bills.paid)}</span>
              </div>
            </div>
            {bills.list.length === 0 ? (
              <p className="wk-empty">No bills lately.</p>
            ) : (
              <>
                <BillList rows={bills.list.slice(0, FIRST_BILLS)} />
                {bills.list.length > FIRST_BILLS && (
                  <details className="wo-more">
                    <summary>Show all {fmt(bills.list.length)}</summary>
                    <BillList rows={bills.list.slice(FIRST_BILLS)} />
                  </details>
                )}
              </>
            )}
          </section>
  );
}

/**
 * A real client's vendor: their open jobs as the voice console last copied the client's property system. Read only and
 * one list, newest first: the vendor updates a job the way they do today with the office, and the next copy brings it.
 */
function CopyPortal({ portal: o, from, theme }: { portal: VendorPortal; from: NonNullable<VendorPortal["fromCopy"]>; theme: ThemeChoice }) {
  const c = from.copy;
  const old = c.days !== null && c.days > 2;
  return (
    <div className="wo">
      <PortalHead role="Vendor" theme={theme} />
      <main className="wo-main wv-main">
        <section className="wo-hero">
          <p className="wo-kicker">
            {o.vendor.trade}, for {o.company}
          </p>
          <h1 className="w-play">{o.vendor.name}</h1>
        </section>
        <section className="wo-sec" aria-labelledby="wv-open">
          <h2 id="wv-open" className="w-head">
            My open jobs <span className="w-num wk-count">{fmt(from.open.length)}</span>
          </h2>
          <p className={`wo-hint wv-copy${old ? " is-old" : ""}`}>
            From {whose(o.company)} {c.system}
            {c.copied ? <>, as last copied on <span className="w-num">{c.copied}</span></> : null}.
            {old ? " A job you finished since then may still show here." : ""} To update a job, tell {o.company} the way you do today.
          </p>
          {from.open.length === 0 ? (
            <p className="wn-clear">No open jobs right now.</p>
          ) : (
            <ul className="wo-jobs wv-copy-jobs">
              {from.open.map((j) => (
                <li key={j.key} className="wo-job">
                  <span className="wo-job-what">
                    <b>{j.problem}</b>
                    <span>
                      {j.address}
                      {j.home && `, Unit ${j.home}`}
                      {j.city && `, ${j.city}`}
                    </span>
                    <span>
                      Opened <span className="w-num">{j.opened}</span>
                    </span>
                  </span>
                  <span className={`wo-chip ${j.status === "New" ? "is-you" : j.status === "Put off" ? "is-wait" : "is-on"}`}>{j.status}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <p className="wo-foot">
          <span className="w-num">{fmt(from.doneInAll)}</span> {from.doneInAll === 1 ? "job" : "jobs"} done for {o.company} in all.
        </p>
      </main>
      <LeavePortal />
    </div>
  );
}

function BillList({ rows }: { rows: NonNullable<VendorPortal["bills"]>["list"] }) {
  return (
    <ul className="wo-billist">
      {rows.map((b) => (
        <li key={b.key}>
          <span className="wo-job-what">
            <b>{b.job}</b>
            <span>{b.address}</span>
          </span>
          <span className="wo-amt w-num">{amount(b.amount)}</span>
          <span className={`wo-chip ${b.status === "Paid" ? "is-done" : b.status === "Approved" ? "is-on" : "is-wait"}`}>{b.next}</span>
        </li>
      ))}
    </ul>
  );
}
