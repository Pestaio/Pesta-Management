import { Files } from "../card/Files";
import Link from "next/link";
import { withPm } from "../menu-links";
import type { ResidentPortal, ResidentRequest } from "@/lib/world/model";
import { amount } from "@/lib/world/dates";
import { fmt } from "../board/words";
import type { ThemeChoice } from "../ThemeToggle";
import { PortalHead } from "../landlord/LandlordScreen";
import { HomeArt } from "../portal-art";
import { QuickActions } from "./QuickActions";
import { TalkNow, type TalkAgent } from "./TalkNow";
import { AddMore } from "./AddMore";
import { agentNames, namesOf } from "./names";
import { LeavePortal } from "../join/LeavePortal";
import { BuildingPicture, MyBuilding } from "./MyBuilding";
import type { ResidentLook } from "@/lib/world/geo/resident-look";
import { whose } from "@/lib/world/model";

// The resident portal. Made for a resident on their phone: talk to an agent right now, pay the rent, then send a
// message or an emergency, their requests with every step, and their home and lease. Only their own; the server builds it
// for them alone (src/lib/world/viewer.ts). Never another resident, the landlord's money or vendor bills.

const FIRST_DONE = 4;

const STATUS = { open: ["Sent", "is-new"], inProgress: ["Being fixed", "is-on"], done: ["Done", "is-done"] } as const;
const STATUS_OTHER = { open: ["Sent", "is-new"], inProgress: ["Being handled", "is-on"], done: ["Done", "is-done"] } as const;

/** How far into the lease today is, 0 to 100, from its own dates. null when a date does not read. */
function leaseDone(start: string, end: string, daysLeft: number): number | null {
  const s = Date.parse(start);
  const e = Date.parse(end);
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return null;
  const total = (e - s) / 86_400_000;
  return Math.max(0, Math.min(100, ((total - daysLeft) / total) * 100));
}

export function ResidentScreen({ portal: o, theme, demo, agents, look = null }: { portal: ResidentPortal; theme: ThemeChoice; demo: { notice?: string; asResident: string; pm?: string } | null; agents: TalkAgent[]; look?: ResidentLook | null }) {
  const names = agentNames(agents);
  const h = o.home;
  const where = `${h.address}${h.unit ? `, Unit ${h.unit}` : ""}`;
  const owe = !!o.rent && o.rent.balance > 0;
  const fixing = o.open.length;
  const done = o.lease && !o.movingIn ? leaseDone(o.lease.start, o.lease.end, o.lease.daysLeft) : null;
  return (
    <div className="wo wx-res">
      <PortalHead role="Resident" theme={theme} />
      {demo && (
        <p className="ws-notice">
          {demo.notice} This is the resident portal as {o.resident.name} sees it. <Link href={withPm("/world/resident", demo.pm)}>Pick another resident</Link>{" "}
          or <Link href={withPm("/world", demo.pm)}>go back to the property manager</Link>.
        </p>
      )}
      <main className="wo-main wr-main wx-main">
        <section className="wx-hello" id="wr-top" aria-labelledby="wr-hi">
          <div className="wx-hello-text">
            <p className="wx-kicker">
              {where}
              {h.city && `, ${h.city}`}
            </p>
            <h1 id="wr-hi" className="w-play">Hi {o.resident.first}</h1>
            {o.movingIn && o.lease ? (
              <p className="wx-lede">
                Welcome home. You move in on <span className="w-num">{o.lease.start}</span>.
              </p>
            ) : (
              <p className="wx-lede">Everything about your home, in one place.</p>
            )}
            <ul className="wx-pills" aria-label="Right now">
              {o.rent && (
                <li className={owe ? "is-due" : "is-ok"}>
                  {owe ? (
                    <>
                      <span className="w-num">{amount(o.rent.balance)}</span> rent to pay
                    </>
                  ) : (
                    <>{o.rent.month} rent paid</>
                  )}
                </li>
              )}
              <li className={fixing > 0 ? "is-on" : "is-ok"}>
                {fixing > 0 ? (
                  <>
                    <span className="w-num">{fmt(fixing)}</span> {fixing === 1 ? "request" : "requests"} being handled
                  </>
                ) : (
                  "No open requests"
                )}
              </li>
              {o.lease && !o.movingIn && (
                <li className={o.lease.daysLeft <= 60 ? "is-due" : "is-calm"}>
                  Lease ends in <span className="w-num">{fmt(o.lease.daysLeft)}</span> {o.lease.daysLeft === 1 ? "day" : "days"}
                </li>
              )}
            </ul>
          </div>
          {o.building ? (
            <a href="#wr-building" className="wx-hello-art" aria-label="See my building">
              <BuildingPicture b={o.building} shape={look?.shape ?? null} />
            </a>
          ) : (
            <HomeArt />
          )}
        </section>

        <QuickActions payUrl={o.payUrl} owe={owe} company={o.company} names={names} />

        <TalkNow agents={agents} company={o.company} asResident={demo?.asResident ?? ""} afterHours={o.afterHours} names={names} />

        <section className="wo-sec" id="wr-rent" aria-labelledby="wr-rent-h">
          <h2 id="wr-rent-h" className="w-head">My rent</h2>
          {o.rent ? (
            <>
              <div className={`wx-rent ${owe ? "is-due" : "is-ok"}`}>
                <span className="wx-rent-word">{owe ? `Still to pay for ${o.rent.month}` : `${o.rent.month} is paid`}</span>
                <span className="wx-rent-big w-num">{amount(owe ? o.rent.balance : o.rent.paid)}</span>
                {o.rent.due > 0 && (
                  <span className="wx-bar" role="img" aria-label={`You paid ${amount(o.rent.paid)} of ${amount(o.rent.due)}`}>
                    <span style={{ width: `${Math.min(100, Math.round((o.rent.paid / o.rent.due) * 100))}%` }} />
                  </span>
                )}
                {owe && o.rent.paid > 0 && (
                  <span className="wx-rent-sub">
                    You paid <span className="w-num">{amount(o.rent.paid)}</span> of <span className="w-num">{amount(o.rent.due)}</span>.
                  </span>
                )}
              </div>
              <ul className="wx-facts">
                <li>
                  <span>Rent each month</span>
                  <b className="w-num">{amount(o.rent.due)}</b>
                </li>
                <li>
                  <span>Last payment</span>
                  <b className="w-num">{o.rent.lastPaid ?? "None yet"}</b>
                </li>
              </ul>
              <Payments list={o.payments} />
              <PayRent url={o.payUrl} owe={owe} company={o.company} />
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

        <Requests open={o.open} done={o.done} as={demo?.asResident ?? null} />

        <section className="wo-sec" id="wr-home" aria-labelledby="wr-home-h">
          <h2 id="wr-home-h" className="w-head">My home and lease</h2>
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
          {o.building && (
            <div id="wr-building">
              <MyBuilding b={o.building} shape={look?.shape ?? null} real={look?.real ?? null} unit={h.unit} />
            </div>
          )}
          {o.lease ? (
            <div className="wx-lease">
              <div className="wx-lease-ends">
                <span>
                  <small>Starts</small>
                  <b className="w-num">{o.lease.start}</b>
                </span>
                <span>
                  <small>Ends</small>
                  <b className="w-num">{o.lease.end}</b>
                </span>
              </div>
              {done !== null && (
                <span className="wx-bar is-lease" role="img" aria-label={`${fmt(o.lease.daysLeft)} ${o.lease.daysLeft === 1 ? "day" : "days"} left on your lease`}>
                  <span style={{ width: `${done}%` }} />
                  <i style={{ left: `${done}%` }} aria-hidden />
                </span>
              )}
              <p className="wx-lease-left">
                {o.movingIn ? (
                  "Your lease starts soon."
                ) : (
                  <>
                    <b className="w-num">{fmt(o.lease.daysLeft)}</b> {o.lease.daysLeft === 1 ? "day" : "days"} left · <span className="w-num">{amount(o.lease.rent)}</span> a month
                  </>
                )}
              </p>
            </div>
          ) : (
            <p className="wk-empty">Your lease is not in the data yet.</p>
          )}
          {o.agreementUrl ? (
            <a className="wn-give is-second wr-doc" href={o.agreementUrl} rel="noopener noreferrer" target="_blank">
              See my lease agreement
              <small>Opens the signed document</small>
            </a>
          ) : (
            <p className="wr-nopay">Your signed lease agreement is not in this data yet. Ask {names.leasing ?? "the office"} for a copy.</p>
          )}
          {o.lease && !o.movingIn && (
            <p className="wo-hint wr-move">Staying or moving out? Ask for something and {names.leasing ?? "the office"} sends you the next steps.</p>
          )}
          {o.movingIn && <p className="wo-hint wr-move">Questions about moving in, keys or parking? Ask for something and {names.leasing ?? "the office"} answers.</p>}
          <h3 className="wr-sub">Who helps you</h3>
          <ul className="wx-people">
            {o.contacts.map((c) => (
              <li key={c.name}>
                <span className={`wx-ava${names.urgent && c.name.startsWith(names.urgent) ? " is-sos" : /, agent$/.test(c.name) ? " is-agent" : ""}`} aria-hidden>
                  {c.name[0]}
                </span>
                <span>
                  <b>{c.name.replace(/, agent$/, "")}</b>
                  <small>{/, agent$/.test(c.name) ? `Agent. ${c.role}` : c.role}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <p className="wo-foot">{namesOf(agents)} are {whose(o.company)} agents. Everything you write or say here reaches them.</p>
      </main>
      {!demo && <LeavePortal />}
      <nav className="wx-tabs" aria-label="Go to">
        <a href="#wr-top">Home</a>
        <a href="#wr-rent">Rent</a>
        <a href="#wr-reqs-sec">Requests</a>
        <a href="#wr-home">Lease</a>
      </nav>
    </div>
  );
}

function PayRent({ url, owe, company }: { url: string | null; owe: boolean; company: string }) {
  if (url)
    return (
      <a className={`wn-give wr-pay ${owe ? "" : "is-second"}`} href={url} rel="noopener noreferrer" target="_blank">
        Pay rent
        <small>Opens {whose(company)} payment page</small>
      </a>
    );
  return (
    <p className="wr-nopay">
      You pay rent on {whose(company)} own payment page. Its link is not in this data yet. Pesta World never takes payments and never keeps card or bank numbers.
    </p>
  );
}

function Requests({ open, done, as }: { open: ResidentRequest[]; done: ResidentRequest[]; as: string | null }) {
  return (
    <section className="wo-sec" id="wr-reqs-sec" aria-labelledby="wr-reqs">
      <h2 id="wr-reqs" className="w-head">
        My requests {open.length > 0 && <span className="w-num wk-count">{fmt(open.length)}</span>}
      </h2>
      {open.length === 0 ? <p className="wn-clear">Nothing open. Everything you asked for is taken care of.</p> : <RequestList rows={open} openFirst as={as} />}
      {done.length > 0 && (
        <>
          <h3 className="wr-sub">Done lately</h3>
          <RequestList rows={done.slice(0, FIRST_DONE)} as={as} />
          {done.length > FIRST_DONE && (
            <details className="wo-more">
              <summary>Show all {fmt(done.length)}</summary>
              <RequestList rows={done.slice(FIRST_DONE)} as={as} />
            </details>
          )}
        </>
      )}
    </section>
  );
}

function RequestList({ rows, openFirst = false, as }: { rows: ResidentRequest[]; openFirst?: boolean; as: string | null }) {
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
                <Steps status={q.status} kind={q.kind} />
                <span className="wo-job-meta">
                  {q.next ? q.next : last ? `${last.who}: ${last.what}` : ""}
                </span>
              </summary>
              {q.files && <Files files={q.files} as={as} />}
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
              {q.ref && <AddMore refKey={q.ref} asResident={as ?? ""} textOnly={q.textOnly} />}
            </details>
          </li>
        );
      })}
    </ul>
  );
}

/** Where a request is, as three dots a child can read: sent, someone is on it, done. */
function Steps({ status, kind }: { status: ResidentRequest["status"]; kind: ResidentRequest["kind"] }) {
  const at = status === "open" ? 0 : status === "inProgress" ? 1 : 2;
  const words = ["Sent", kind === "maintenance" || kind === "emergency" ? "Being fixed" : "Being handled", "Done"];
  return (
    <span className="wx-steps" aria-hidden>
      {words.map((w, i) => (
        <span key={w} className={i < at ? "is-past" : i === at ? "is-now" : ""}>
          <i />
          {w}
        </span>
      ))}
    </span>
  );
}

/** Rent paid, newest first: the last three in sight, the rest one tap away. */
function Payments({ list }: { list: ResidentPortal["payments"] }) {
  if (list.length === 0) return null;
  const row = (p: ResidentPortal["payments"][number]) => (
    <li key={p.month}>
      <span className="wx-pay-ok" aria-hidden>
        ✓
      </span>
      <span className="wx-pay-m">{p.month}</span>
      <b className="w-num">{amount(p.paid)}</b>
      <span className="wx-pay-on">{p.on ? <>Paid <span className="w-num">{p.on}</span></> : "Paid"}</span>
    </li>
  );
  return (
    <div className="wx-pays">
      <h3 className="wx-pays-h">Payment history</h3>
      <ul>{list.slice(0, 3).map(row)}</ul>
      {list.length > 3 && (
        <details>
          <summary>
            <span>See all <span className="w-num">{list.length}</span> payments</span>
          </summary>
          <ul>{list.slice(3).map(row)}</ul>
        </details>
      )}
    </div>
  );
}
