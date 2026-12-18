import Link from "next/link";
import type { ResidentPortal, ResidentRequest } from "@/lib/world/model";
import { amount } from "@/lib/world/dates";
import { fmt } from "../board/words";
import type { ThemeChoice } from "../ThemeToggle";
import { PortalHead } from "../landlord/LandlordScreen";
import { AskBox } from "./AskBox";
import { TalkNow, type TalkAgent } from "./TalkNow";

// The resident portal. Made for a resident on their phone: talk to an agent right now, pay the rent, then send a
// message or an emergency, their requests with every step, and their home and lease. Only their own; the server builds it
// for them alone (src/lib/world/viewer.ts). Never another resident, the landlord's money or vendor bills.

const FIRST_DONE = 4;

const STATUS = { open: ["Sent", "is-new"], inProgress: ["Being fixed", "is-on"], done: ["Done", "is-done"] } as const;
const STATUS_OTHER = { open: ["Sent", "is-new"], inProgress: ["Being handled", "is-on"], done: ["Done", "is-done"] } as const;

export function ResidentScreen({ portal: o, theme, demo, agents }: { portal: ResidentPortal; theme: ThemeChoice; demo: { notice?: string; asResident: string } | null; agents: TalkAgent[] }) {
  const h = o.home;
  const where = `${h.address}${h.unit ? `, Unit ${h.unit}` : ""}`;
  return (
    <div className="wo">
      <PortalHead role="Resident" theme={theme} />
      {demo && (
        <p className="ws-notice">
          {demo.notice} This is the resident portal as {o.resident.name} sees it. <Link href="/world/resident">Pick another resident</Link>{" "}
          or <Link href="/world">go back to the property manager</Link>.
        </p>
      )}
      <main className="wo-main wr-main">
        <section className="wo-hero">
          <p className="wo-kicker">
            {where}
            {h.city && `, ${h.city}`}
          </p>
          <h1 className="w-play">Hi {o.resident.first}</h1>
          {o.movingIn && o.lease && (
            <p className="wr-welcome">
              Welcome home. You move in on <span className="w-num">{o.lease.start}</span>.
            </p>
          )}
        </section>

        <TalkNow agents={agents} company={o.company} />

        <section className="wo-sec" aria-labelledby="wr-rent">
          <h2 id="wr-rent" className="w-head">My rent</h2>
          {o.rent ? (
            <>
              <div className="wo-tiles wv-tiles">
                <div className={`wo-tile wo-wide ${o.rent.balance > 0 ? "wr-owe" : "wr-paid"}`}>
                  <span className="wo-label">{o.rent.balance > 0 ? `Still to pay for ${o.rent.month}` : `${o.rent.month} is paid`}</span>
                  <span className="wo-big w-num">{amount(o.rent.balance > 0 ? o.rent.balance : o.rent.paid)}</span>
                  {o.rent.balance > 0 && o.rent.paid > 0 && (
                    <span className="wo-sub">
                      You paid <span className="w-num">{amount(o.rent.paid)}</span> of <span className="w-num">{amount(o.rent.due)}</span>.
                    </span>
                  )}
                </div>
                <div className="wo-tile">
                  <span className="wo-label">Rent each month</span>
                  <span className="wo-big w-num">{amount(o.rent.due)}</span>
                </div>
                <div className="wo-tile">
                  <span className="wo-label">Last payment</span>
                  <span className="wo-big w-num">{o.rent.lastPaid ?? "None yet"}</span>
                </div>
              </div>
              <PayRent url={o.payUrl} owe={o.rent.balance > 0} company={o.company} />
            </>
          ) : (
            <>
              <p className="wk-empty">
                Your first rent is due when your lease starts{o.lease && <>, on <span className="w-num">{o.lease.start}</span></>}.
              </p>
              <PayRent url={o.payUrl} owe={false} company={o.company} />
            </>
          )}
        </section>

        <AskBox asResident={demo?.asResident ?? ""} afterHours={o.afterHours} />

        <Requests open={o.open} done={o.done} />

        <section className="wo-sec" aria-labelledby="wr-home">
          <h2 id="wr-home" className="w-head">My home and lease</h2>
          <p className="wr-addr">
            <b>{where}</b>
            <span>
              {[h.city, h.state].filter(Boolean).join(", ")}
              {h.beds > 0 && (
                <>
                  {" "}· <span className="w-num">{h.beds}</span> {h.beds === 1 ? "bedroom" : "bedrooms"}
                </>
              )}
            </span>
          </p>
          {o.lease ? (
            <ul className="wr-facts">
              <li>
                <span>Lease starts</span>
                <b className="w-num">{o.lease.start}</b>
              </li>
              <li>
                <span>Lease ends</span>
                <b className="w-num">{o.lease.end}</b>
              </li>
              <li>
                <span>Rent</span>
                <b className="w-num">{amount(o.lease.rent)}</b>
              </li>
            </ul>
          ) : (
            <p className="wk-empty">Your lease is not in the data yet.</p>
          )}
          {o.agreementUrl ? (
            <a className="wn-give is-second wr-doc" href={o.agreementUrl} rel="noopener noreferrer" target="_blank">
              See my lease agreement
              <small>Opens the signed document</small>
            </a>
          ) : (
            <p className="wr-nopay">Your signed lease agreement is not in this data yet. Talk to Sarah and she sends you a copy.</p>
          )}
          {o.lease && !o.movingIn && (
            <p className="wo-hint wr-move">
              Your lease ends in <span className="w-num">{fmt(o.lease.daysLeft)}</span> {o.lease.daysLeft === 1 ? "day" : "days"}. Staying or moving out? Ask for
              something and Sarah sends you the next steps.
            </p>
          )}
          {o.movingIn && <p className="wo-hint wr-move">Questions about moving in, keys or parking? Ask for something and Sarah answers.</p>}
          <h3 className="wr-sub">Who helps you</h3>
          <ul className="wr-people">
            {o.contacts.map((c) => (
              <li key={c.name}>
                <b>{c.name}</b>
                <span>{c.role}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="wo-foot">Joy, Mike and Sarah are {o.company}&apos;s agents. Everything you send here reaches them, and every step shows under My requests.</p>
      </main>
    </div>
  );
}

function PayRent({ url, owe, company }: { url: string | null; owe: boolean; company: string }) {
  if (url)
    return (
      <a className={`wn-give wr-pay ${owe ? "" : "is-second"}`} href={url} rel="noopener noreferrer" target="_blank">
        Pay rent
        <small>Opens {company}&apos;s payment page</small>
      </a>
    );
  return (
    <p className="wr-nopay">
      You pay rent on {company}&apos;s own payment page. Its link is not in this data yet. Pesta World never takes payments and never keeps card or bank numbers.
    </p>
  );
}

function Requests({ open, done }: { open: ResidentRequest[]; done: ResidentRequest[] }) {
  return (
    <section className="wo-sec" aria-labelledby="wr-reqs">
      <h2 id="wr-reqs" className="w-head">
        My requests {open.length > 0 && <span className="w-num wk-count">{fmt(open.length)}</span>}
      </h2>
      {open.length === 0 ? <p className="wn-clear">Nothing open. Everything you asked for is taken care of.</p> : <RequestList rows={open} openFirst />}
      {done.length > 0 && (
        <>
          <h3 className="wr-sub">Done lately</h3>
          <RequestList rows={done.slice(0, FIRST_DONE)} />
          {done.length > FIRST_DONE && (
            <details className="wo-more">
              <summary>Show all {fmt(done.length)}</summary>
              <RequestList rows={done.slice(FIRST_DONE)} />
            </details>
          )}
        </>
      )}
    </section>
  );
}

function RequestList({ rows, openFirst = false }: { rows: ResidentRequest[]; openFirst?: boolean }) {
  return (
    <ul className="wo-jobs">
      {rows.map((q, i) => {
        const [word, cls] = (q.kind === "maintenance" ? STATUS : STATUS_OTHER)[q.status];
        const last = q.steps[q.steps.length - 1];
        return (
          <li key={q.key}>
            <details className={`wo-job wr-req${q.kind === "emergency" ? " is-sos" : ""}`} open={openFirst && i === 0}>
              <summary>
                <span className="wo-job-what">
                  <b>{q.title}</b>
                  <span>
                    {q.channel ? `${q.channel}, ` : ""}
                    <span className="w-num">{q.opened}</span>
                  </span>
                </span>
                <span className={`wo-chip ${cls}`}>{word}</span>
                <span className="wo-job-meta">
                  {q.next ? q.next : last ? `${last.who}: ${last.what}` : ""}
                </span>
              </summary>
              <ol className="wq-log">
                {q.steps.map((e, j) => (
                  <li key={j}>
                    <span className="wq-when w-num">{e.when}</span>
                    <span>
                      <b>{e.who}</b> {e.what}
                    </span>
                  </li>
                ))}
                {q.next && (
                  <li className="wr-next">
                    <span className="wq-when">Next</span>
                    <span>{q.next}</span>
                  </li>
                )}
              </ol>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
