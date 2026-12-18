"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadTownHall, loadTownHallAsHq } from "@/lib/world/actions";
import { money } from "@/lib/world/dates";
import { whose, type HallPart, type TownHallView } from "@/lib/world/model";
import type { Loaded } from "@/lib/world/source";
import { fmt } from "../board/words";
import type { MenuLinks } from "../menu-links";
import { NEED_GROUP } from "../needs/NeedsNow";
import { replyWords } from "../results/ResultsScreen";

// Town Hall's card (docs/plan.md, "Town Hall"): the office in the middle of the board. What came in while the office
// was away, what needs someone, today's showings and this month's rent, and a door to every office page. Only what
// the data has: a part it does not have says so, and the rest still show.

const plural = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;

function Missing({ part }: { part: HallPart<unknown> }) {
  return part.ok ? null : <p className="wk-note">{part.missing}</p>;
}

/** rooms: the office pages, when the company's own office is looking (not Pesta HQ). */
export function TownHallCard({ managerId, hqOrg, rooms, onClose }: { managerId: string; hqOrg?: string; rooms?: MenuLinks; onClose: () => void }) {
  const [data, setData] = useState<{ key: string; value: Loaded<TownHallView> } | null>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const key = `${hqOrg ?? ""}/${managerId}`;

  useEffect(() => {
    let live = true;
    (hqOrg ? loadTownHallAsHq(hqOrg, managerId) : loadTownHall(managerId)).then(
      (value) => live && setData({ key, value }),
      () => live && setData({ key, value: { ok: false, missing: "Town Hall could not be loaded. Try again in a moment." } }),
    );
    return () => {
      live = false;
    };
  }, [hqOrg, managerId, key]);

  useEffect(() => {
    headRef.current?.focus();
  }, []);

  const d = data?.key === key ? data.value : null;
  const v = d?.ok ? d.value : null;

  return (
    <aside
      className="wk wth"
      aria-labelledby="wth-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="wk-head">
        <div>
          <p className="wk-kicker">Town Hall</p>
          <h2 id="wth-title" ref={headRef} tabIndex={-1} className="w-head wk-title">
            {v ? `${whose(v.manager)} office` : "The office"}
          </h2>
          <p className="wk-where">What came in, what needs you, and every office room.</p>
        </div>
        <button type="button" className="wk-x" onClick={onClose} aria-label="Close Town Hall">
          ×
        </button>
      </header>

      {!d && (
        <p className="wk-note" role="status">
          Loading Town Hall
        </p>
      )}
      {d && !d.ok && <p className="wk-note">{d.missing}</p>}

      {v && (
        <>
          <section className="wk-sec wth-sec" aria-labelledby="wth-needs">
            <h3 id="wth-needs" className="w-head">Needs you now</h3>
            {v.needs.ok ? (
              v.needs.value.total === 0 ? (
                <p className="wth-calm">Nothing needs you right now. The agents have it.</p>
              ) : (
                <>
                  <ul className="wth-chips">
                    {v.needs.value.kinds.map((k) => (
                      <li key={k.kind} className={`wth-chip wth-${k.kind}`}>
                        {NEED_GROUP[k.kind].label} <span className="w-num">{fmt(k.count)}</span>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="wt-btn wth-go" onClick={() => {
                      onClose();
                      window.dispatchEvent(new Event("w-open-needs"));
                    }}>
                    Open Needs you now
                  </button>
                </>
              )
            ) : (
              <Missing part={v.needs} />
            )}
          </section>

          <section className="wk-sec wth-sec" aria-labelledby="wth-week">
            <h3 id="wth-week" className="w-head">While the office was closed</h3>
            {v.week.ok ? (
              <>
                <p className="wth-lead">
                  {v.week.value.afterHours === null || v.week.value.afterHoursAnswered === null ? (
                    <>The office hours are not on record, so World cannot tell which requests came in after hours.</>
                  ) : v.week.value.afterHours === 0 ? (
                    <>Nothing came in after hours in the last seven days.</>
                  ) : (
                    <>
                      <span className="w-num">{fmt(v.week.value.afterHours)}</span> {v.week.value.afterHours === 1 ? "request" : "requests"} came in after hours in the last seven days, and the agents answered{" "}
                      <span className="w-num">{fmt(v.week.value.afterHoursAnswered)}</span>.
                    </>
                  )}
                </p>
                <dl className="wth-stats">
                  <div><dt>Requests</dt><dd className="w-num">{fmt(v.week.value.requests)}</dd></div>
                  <div><dt>Answered</dt><dd className="w-num">{fmt(v.week.value.answered)}</dd></div>
                  <div><dt>Half answered within</dt><dd className={v.week.value.medianReplySec === null ? undefined : "w-num"}>{v.week.value.medianReplySec === null ? "Not in the data" : replyWords(v.week.value.medianReplySec)}</dd></div>
                  <div><dt>Work orders</dt><dd className="w-num">{fmt(v.week.value.workOrders)}</dd></div>
                  <div><dt>Tours booked</dt><dd className="w-num">{fmt(v.week.value.toursBooked)}</dd></div>
                  <div><dt>Emergencies</dt><dd className="w-num">{fmt(v.week.value.emergencies)}</dd></div>
                </dl>
                <p className="wth-small">
                  {[
                    `${v.week.value.span}.`,
                    v.week.value.hours && `Office hours: ${v.week.value.hours}.`,
                    v.week.value.partial && "Counted from the latest requests only: more came in than World read.",
                    v.week.value.waiting > 0 && `${plural(v.week.value.waiting, "request was", "requests were")} not answered by an agent.`,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </p>
                {rooms && <Link className="wth-link" href={rooms.results}>See Agent results</Link>}
              </>
            ) : (
              <Missing part={v.week} />
            )}
          </section>

          {v.console.ok && v.console.value.connected && (
            <section className="wk-sec wth-sec" aria-labelledby="wth-console">
              <h3 id="wth-console" className="w-head">The voice console, last seven days</h3>
              {v.console.value.week ? (
                <>
                  <dl className="wth-stats">
                    <div><dt>Calls</dt><dd className="w-num">{fmt(v.console.value.week.calls)}</dd></div>
                    <div><dt>Minutes</dt><dd className="w-num">{fmt(v.console.value.week.minutes)}</dd></div>
                    <div><dt>Waiting for a person</dt><dd className="w-num">{fmt(v.console.value.week.waiting)}</dd></div>
                  </dl>
                  {v.console.value.week.outcomes.length > 0 && (
                    <ul className="wth-chips">
                      {v.console.value.week.outcomes.slice(0, 6).map((o) => (
                        <li key={o.word} className="wth-chip">
                          <span className="w-num">{fmt(o.count)}</span> {o.word}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="wk-note">The console did not give its numbers just now.</p>
              )}
            </section>
          )}

          <section className="wk-sec wth-sec" aria-labelledby="wth-desk">
            <h3 id="wth-desk" className="w-head">At the front desk</h3>
            {v.team.ok ? (
              v.team.value.length === 0 ? (
                <p className="wk-note">No agent is live yet.</p>
              ) : (
                <ul className="wth-desk">
                  {v.team.value.map((a) => (
                    <li key={a.name}>
                      <span className="wth-face" aria-hidden>{a.name.slice(0, 1)}</span>
                      <span>
                        <b>{a.name}</b>
                        <span className="wth-role">{a.note ? `${a.role}. ${a.note}.` : a.role}</span>
                      </span>
                      {a.requests !== null && (
                        <span className="wth-did">
                          <span className="w-num">{fmt(a.requests)}</span> this week
                          {a.afterHours ? (
                            <>
                              , <span className="w-num">{fmt(a.afterHours)}</span> after hours
                            </>
                          ) : null}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <Missing part={v.team} />
            )}
          </section>

          <section className="wk-sec wth-sec" aria-labelledby="wth-show">
            <h3 id="wth-show" className="w-head">Showings today</h3>
            {v.showings.ok ? (
              <>
                {v.showings.value.today.length === 0 ? (
                  <p className="wth-calm">No showings today.</p>
                ) : (
                  <ul className="wth-list">
                    {v.showings.value.today.map((s) => (
                      <li key={s.key} className={s.past ? "wth-past" : undefined}>
                        <span className="w-num wth-time">{s.time}</span>
                        <span>
                          {s.address}
                          {s.home && `, ${s.home}`}
                          <span className="wth-role">{s.who ? `Shown by ${s.who}` : "Nobody to show it yet"}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {(v.showings.value.needPerson > 0 || v.showings.value.leads > 0) && (
                  <p className="wth-small">
                    {[v.showings.value.needPerson > 0 && `${plural(v.showings.value.needPerson, "showing needs", "showings need")} someone to show the home.`, v.showings.value.leads > 0 && `${plural(v.showings.value.leads, "person asked about a home and has", "people asked about a home and have")} no showing yet.`]
                      .filter(Boolean)
                      .join(" ")}
                  </p>
                )}
                {rooms && <Link className="wth-link" href={rooms.leasing}>Open Leasing</Link>}
              </>
            ) : (
              <>
                <Missing part={v.showings} />
                {hqOrg?.startsWith("console-") && (
                  <Link className="wth-link" href={`/world/hq/leasing?org=${encodeURIComponent(hqOrg)}`}>
                    Open Leasing
                  </Link>
                )}
              </>
            )}
          </section>

          <section className="wk-sec wth-sec" aria-labelledby="wth-rent">
            <h3 id="wth-rent" className="w-head">Rent for {v.rent.ok ? v.rent.value.month : "this month"}</h3>
            {v.rent.ok ? (
              <>
                <p className="wth-lead">
                  <span className="w-num">{money(v.rent.value.paid)}</span> paid of <span className="w-num">{money(v.rent.value.due)}</span> due.{" "}
                  {v.rent.value.homesOwing === 0 ? "Every home has paid." : `${plural(v.rent.value.homesOwing, "home still owes", "homes still owe")}.`}
                </p>
                {v.rent.value.due > 0 && (
                  <div className="wth-bar" role="img" aria-label={`${Math.round((Math.min(v.rent.value.paid, v.rent.value.due) / v.rent.value.due) * 100)} percent paid`}>
                    <span style={{ width: `${(Math.min(v.rent.value.paid, v.rent.value.due) / v.rent.value.due) * 100}%` }} />
                  </div>
                )}
                {rooms && <Link className="wth-link" href={rooms.rent}>Open Rent</Link>}
              </>
            ) : (
              <Missing part={v.rent} />
            )}
          </section>

          {rooms ? (
            <nav className="wk-sec wth-sec" aria-labelledby="wth-rooms">
              <h3 id="wth-rooms" className="w-head">Office rooms</h3>
              <ul className="wth-rooms">
                <li><Link href={rooms.repairs}>Repairs</Link></li>
                <li><Link href={rooms.residents}>Residents</Link></li>
                <li><Link href={rooms.rent}>Rent</Link></li>
                <li><Link href={rooms.vendors}>Vendors</Link></li>
                <li><Link href={rooms.leasing}>Leasing</Link></li>
                <li><Link href={rooms.results}>Agent results</Link></li>
                <li><Link href={rooms.landlords}>Landlords</Link></li>
                <li><Link href={rooms.people}>People with access</Link></li>
              </ul>
            </nav>
          ) : (
            <p className="wk-note">Pesta HQ sees Town Hall read only. The office rooms open for the company&apos;s own team.</p>
          )}
        </>
      )}
    </aside>
  );
}
