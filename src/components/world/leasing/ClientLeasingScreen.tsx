"use client";

import { useState, useTransition } from "react";
import { saveLeasingMove, saveShowingTeam } from "@/lib/world/actions";
import { money } from "@/lib/world/dates";
import { inPeriod, PERIODS, type Period } from "@/lib/world/periods";
import type { LeadStatus } from "@/contracts/ops";
import { nextSteps, NO_SHOW_NOTE, OFFICE_STAGES, type MoveKind, type OfficeView, type ShowingTeam } from "@/lib/world/leasing-moves";
import type { ClientBooking, ClientLeasingView, ClientProspect, RentalHome } from "@/lib/world/model";
import { fmt } from "../board/words";
import { openBuilding } from "../card/url";
import { CallPanel } from "./CallPanel";

// Leasing in a client's World, read live from the voice console: the first page a client sees, so it leads with what
// the agents brought in. Every tour booked since the first call, the people who want a visit set, every person looking
// for a home, the homes free to rent from the client's own sheet, and who works on it. Each call can be heard and read
// in place. Nothing here books, calls or texts anyone: the agents do that in the console. The company's own office
// (canChange) writes down what happened with each prospect: one Update button, then big plain choices.

const PAGE = 8;

// The chip shows the sheet's own Lead status word; only its colour is World's.
const STAGE_CLS: Record<LeadStatus, string> = {
  New: "is-wait",
  Contacted: "is-wait",
  "Tour booked": "is-done",
  Toured: "is-done",
  Applied: "is-done",
  Approved: "is-done",
  "Lease signed": "is-done",
  Lost: "is-wait",
};

const stageOf = (p: ClientProspect): LeadStatus => p.office.stage ?? p.stage;

export function ClientLeasingScreen({ data, canChange = false }: { data: ClientLeasingView; canChange?: boolean }) {
  // What the office saved on this page, on top of what the page loaded with.
  const [saved, setSaved] = useState<Record<string, OfficeView>>({});
  const [period, setPeriod] = useState<Period>("all");
  const all = { ...data, prospects: data.prospects.map((p) => (saved[p.key] ? { ...p, office: saved[p.key]! } : p)) };
  // The time filter counts tours and people looking. Who to call back and the homes for rent are about now, so they stay.
  const d = { ...all, bookings: inPeriod(all.bookings, period, data.now), prospects: inPeriod(all.prospects, period, data.now) };
  const words = PERIODS.find((x) => x.key === period)!.words;
  const after = d.bookings.filter((b) => b.afterHours).length;
  const free = d.forRent ? d.forRent.buildings.reduce((n, b) => n + b.homes.length, 0) : d.homes ? d.homes.length : null;
  const waiting = all.prospects.filter((p) => p.wantsVisit && !p.office.stage);
  const toDo = d.toSchedule.length + waiting.filter((p) => !d.toSchedule.some((v) => v.name === p.name)).length;
  const leasingAgent = d.agent ?? "Your leasing agent";
  return (
    <div className="wls wls2">
      <datalist id="wls-showers">
        {d.showing.people.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <section className="wls-band">
        <p className="wls-kick">{d.client} · Leasing</p>
        <h1 className="w-play wls-h1">
          {d.bookings.length > 0 ? (
            <>
              Your agents booked <span className="w-num wls-gold">{fmt(d.bookings.length)}</span> {d.bookings.length === 1 ? "tour" : "tours"}
              {words ? ` ${words}` : d.bookingsSince ? ` since ${d.bookingsSince}` : " so far"}.
            </>
          ) : all.bookings.length > 0 ? (
            <>No tours booked {words}.</>
          ) : (
            <>{leasingAgent} answers everyone looking for a home, day and night.</>
          )}
        </h1>
        <p className="wls-lede">
          {all.bookings.length > 0 ? `${leasingAgent} answers everyone looking for a home, day and night. ` : ""}
          {after > 0 ? (
            <>
              <span className="w-num">{fmt(after)}</span> of the tours were booked{" "}
              {d.hoursUsual ? "outside weekdays 9 AM to 6 PM. Your office hours are not set yet, so World counts those." : "while your office was closed."}
            </>
          ) : null}
        </p>
        <div className="wls-period" role="group" aria-label="Show tours and people from">
          {PERIODS.map((x) => (
            <button key={x.key} type="button" aria-pressed={period === x.key} onClick={() => setPeriod(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
        <nav className="wls-jump" aria-label="On this page">
          <a href="#wls-tours">
            Tours booked <span className="w-num">{fmt(d.bookings.length)}</span>
          </a>
          {toDo > 0 && (
            <a href="#wls-do" className="is-hot">
              To call back <span className="w-num">{fmt(toDo)}</span>
            </a>
          )}
          <a href="#wls-people">
            People looking <span className="w-num">{fmt(d.prospects.length)}</span>
          </a>
          <a href="#wls-rent">Homes for rent {free !== null && <span className="w-num">{fmt(free)}</span>}</a>
          <a href="#wls-team">Your team</a>
        </nav>
      </section>

      {toDo > 0 && <DoNow visits={d.toSchedule} wants={waiting} read={d.toScheduleRead} />}

      <BookingsBox key={period} d={d} words={words} />

      <div className="wls-cols">
        <div className="wls-col">
          <ProspectsBox key={period} list={d.prospects} span={words ? null : d.span} words={words} zone={d.zone} saving={d.saving} canChange={canChange} onSaved={(key, v) => setSaved((x) => ({ ...x, [key]: v }))} />
        </div>
        <div className="wls-col">
          <ForRentBox d={d} />
          <TeamBox d={d} />
          <FactsBox facts={d.facts} agent={d.agent} />
        </div>
      </div>
    </div>
  );
}

function OpenButton({ id, address }: { id: string; address: string }) {
  return (
    <button type="button" className="wn-open" aria-label={`Open ${address}`} onClick={() => openBuilding(id)}>
      Open
    </button>
  );
}

/** A big button that opens the office's own phone to call the person back. World itself calls nobody. */
function CallBack({ tel, phone, name }: { tel: string | null; phone: string | null; name: string }) {
  if (!tel) return null;
  return (
    <a className="wls-call" href={tel} aria-label={`Call ${name} back on ${phone ?? "their number"}`}>
      Call back <span className="w-num">{phone}</span>
    </a>
  );
}

/** What only a person can do: people who want to see a home and are waiting for a time. */
function DoNow({ visits, wants, read }: { visits: ClientLeasingView["toSchedule"]; wants: ClientProspect[]; read: boolean }) {
  const extra = wants.filter((p) => !visits.some((v) => v.name === p.name));
  return (
    <section className="wls-box is-alert wls-do" id="wls-do" aria-labelledby="wls-do-h">
      <h2 id="wls-do-h" className="w-head">
        Call them back <span className="wls-count w-num">{fmt(visits.length + extra.length)}</span>
      </h2>
      <p className="wls-hint">They want to see a home. Call them and pick a time together.</p>
      {!read && <p className="wls-hint">Some could not be read from the voice console just now. Reload the page in a minute.</p>}
      <ul className="wls-list">
        {visits.map((v) => (
          <li key={v.key} className="wls-item">
            <div className="wls-row">
              <div className="wls-what">
                <b>{v.name}</b>
                <span>
                  Asked <span className="w-num">{v.when}</span>
                  {v.where ? `, ${v.where}` : ""}
                </span>
              </div>
              <CallBack tel={v.callBack} phone={v.phone} name={v.name} />
            </div>
            <Clamp text={v.what} />
            {v.callId && <CallPanel callId={v.callId} who={v.name} />}
          </li>
        ))}
        {extra.map((p) => (
          <li key={p.key} className="wls-item">
            <div className="wls-row">
              <div className="wls-what">
                <b>{p.name}</b>
                <span>
                  Called <span className="w-num">{p.when}</span>
                  {p.address ? `, about ${p.address}` : ""}
                </span>
              </div>
              <CallBack tel={p.callBack} phone={p.phone} name={p.name} />
            </div>
            <Clamp text={p.asked} />
            <CallPanel callId={p.callId} who={p.name} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every tour booked, newest first: when the call came in, who, for what, and the day they chose. */
function BookingsBox({ d, words }: { d: ClientLeasingView; words: string }) {
  const [shown, setShown] = useState(PAGE);
  const list = d.bookings;
  return (
    <section className="wls-box wls-tours" id="wls-tours" aria-labelledby="wls-tours-h">
      <div className="wls-box-top">
        <h2 id="wls-tours-h" className="w-head">
          Tours booked <span className="wls-count w-num">{fmt(list.length)}</span>
        </h2>
        <p className="wls-hint">
          {words ? `Every one ${words}.` : d.bookingsSince ? `Every one since the first call, ${d.bookingsSince}.` : "Every one so far."} The person chose a day and time; your team confirms it.
        </p>
      </div>
      {!d.bookingsRead ? (
        <p className="wls-empty">The tours could not be read from the voice console just now. Reload the page in a minute.</p>
      ) : list.length === 0 ? (
        <p className="wls-empty">{words ? `No tour booked ${words}.` : "No tour booked yet. Each one the agents book shows here."}</p>
      ) : (
        <ul className="wls-list wlb">
          {list.slice(0, shown).map((b) => (
            <Booking key={b.key} b={b} usual={d.hoursUsual === true} />
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button type="button" className="wk-more" onClick={() => setShown(shown + PAGE * 3)}>
          Show more ({fmt(list.length - shown)} left)
        </button>
      )}
      {!d.bookingsComplete && <p className="wls-hint">Older tours are still coming in from the voice console. Reload the page in a minute to see them all.</p>}
    </section>
  );
}

function Booking({ b, usual }: { b: ClientBooking; usual: boolean }) {
  return (
    <li className="wls-item wlb-item">
      <div className="wlb-grid">
        <div className="wlb-cell">
          <span className="wlb-k">Call came in</span>
          <span className="w-num">{b.came}</span>
          {b.afterHours && <span className="wls-chip is-gold">{usual ? "Outside 9 to 6" : "After hours"}</span>}
        </div>
        <div className="wlb-cell">
          <span className="wlb-k">Who</span>
          <b>{b.who}</b>
        </div>
        <div className="wlb-cell is-wide">
          <span className="wlb-k">For</span>
          <span>{b.what}</span>
        </div>
        <div className="wlb-cell">
          <span className="wlb-k">Day and time chosen</span>
          <b>{b.when ?? "Not given"}</b>
        </div>
      </div>
      <div className="wlb-do">
        <CallBack tel={b.callBack} phone={b.phone} name={b.who} />
        {b.buildingId && <OpenButton id={b.buildingId} address={b.address ?? "the building"} />}
        <CallPanel callId={b.callId} who={b.who} />
      </div>
    </li>
  );
}

/** Long words of a call, two lines at first; one tap shows them all. */
function Clamp({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const long = text.length > 150;
  return (
    <p className={`wls-qa wls-clamp${long && !all ? " is-cut" : ""}`}>
      <span>{text}</span>
      {long && (
        <button type="button" className="wls-link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Less" : "Read more"}
        </button>
      )}
    </p>
  );
}

function ProspectsBox({ list, span, words, zone, saving, canChange, onSaved }: { list: ClientProspect[]; span: string | null; words: string; zone: string; saving: ClientLeasingView["saving"]; canChange: boolean; onSaved: (key: string, v: OfficeView) => void }) {
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const canSave = canChange && saving.on && !saving.problem;
  return (
    <section className="wls-box" id="wls-people" aria-labelledby="wls-prospects">
      <h2 id="wls-prospects" className="w-head">
        People looking for a home <span className="wls-count w-num">{fmt(list.length)}</span>
      </h2>
      {list.length === 0 ? (
        <p className="wls-empty">{words ? `No one looking for a home called ${words}.` : "No one looking for a home has called yet."}</p>
      ) : (
        <p className="wls-hint">
          Newest first{words ? `, ${words}` : span ? `, ${span}` : ""}.{canSave && " Tap Update to write down what happened."}
        </p>
      )}
      {canChange && !saving.on && <p className="wls-hint">Saving your updates is not switched on yet. Ask the Pesta team.</p>}
      {saving.problem && <p className="wls-hint">{saving.problem}</p>}
      <ul className="wls-list">
        {list.slice(0, shown).map((p) => {
          const stage = stageOf(p);
          return (
            <li key={p.key} className="wls-item">
              <div className="wls-row">
                <div className="wls-what">
                  <b>{p.name}</b>
                  <span>
                    <span className="w-num">{p.when}</span>
                    {p.calls > 1 ? `, called ${p.calls} times` : ""}
                    {p.agent ? `, talked to ${p.agent}` : ""}
                  </span>
                </div>
                <span className="wls-chips">
                  <span className={`wls-chip ${STAGE_CLS[stage]}`}>{stage}</span>
                  {p.wantsVisit && !p.office.stage && <span className="wls-chip is-late">Wants a visit</span>}
                </span>
              </div>
              <Clamp text={p.asked} />
              {(p.tour || p.office.shownBy || p.address) && (
                <p className="wls-qa">
                  {p.tour && (
                    <span>
                      <b>Tour:</b> {p.tour}
                    </span>
                  )}
                  {p.address && !p.tour && (
                    <span>
                      <b>About:</b> {p.address}
                    </span>
                  )}
                  {p.office.shownBy && (
                    <span>
                      <b>Shows the home:</b> {p.office.shownBy}
                    </span>
                  )}
                </p>
              )}
              {p.office.notes.length > 0 && <Notes notes={p.office.notes} zone={zone} />}
              <div className="wlb-do">
                <CallBack tel={p.callBack} phone={p.phone} name={p.name} />
                {p.buildingId && <OpenButton id={p.buildingId} address={p.address ?? "the building"} />}
                <CallPanel callId={p.callId} who={p.name} />
                {canSave && (
                  <button type="button" className="wls-upd" aria-expanded={open === p.key} aria-controls={`wls-up-${p.key}`} onClick={() => setOpen(open === p.key ? null : p.key)}>
                    {open === p.key ? "Close" : "Update"}
                  </button>
                )}
              </div>
              {canSave && open === p.key && <Updater p={p} stage={stageOf(p)} onSaved={(v) => onSaved(p.key, v)} />}
            </li>
          );
        })}
      </ul>
      {list.length > shown && (
        <button type="button" className="wk-more" onClick={() => setShown(shown + PAGE * 2)}>
          Show more ({fmt(list.length - shown)} left)
        </button>
      )}
    </section>
  );
}

const bedWords = (beds: number | null, baths: number | null, sqft: number | null) =>
  [beds === null ? null : beds === 0 ? "Studio" : `${beds} bed`, baths === null || baths <= 0 ? null : `${baths} bath`, sqft ? `${fmt(sqft)} sq ft` : null].filter(Boolean).join(" · ");

/** The homes free to rent, by building, from the client's own sheet (or its property system). */
function ForRentBox({ d }: { d: ClientLeasingView }) {
  return (
    <section className="wls-box" id="wls-rent" aria-labelledby="wls-rent-h">
      <h2 id="wls-rent-h" className="w-head">Homes for rent</h2>
      {d.forRent ? (
        <>
          <p className="wls-hint">From your homes for rent sheet, read live: the same list {d.agent ?? "the leasing agent"} quotes from. Prices are what callers hear.</p>
          {d.forRent.buildings.map((b, i) => (
            <RentBuilding key={`${b.name ?? "b"}-${i}`} b={b} twoPrices={d.forRent!.twoPrices} />
          ))}
        </>
      ) : d.forRentProblem ? (
        <p className="wls-empty">{d.forRentProblem}</p>
      ) : d.homes && d.homes.length ? (
        <ul className="wls-list">
          {d.homes.map((h) => (
            <li key={`${h.buildingId}-${h.home}`} className="wls-item">
              <div className="wls-row">
                <div className="wls-what">
                  <b>
                    {h.home}, {h.address}
                  </b>
                  <span>
                    {bedWords(h.beds, h.baths, h.sizeSqFt) || "Size not in the data"}
                    {", "}
                    {h.rent ? <span className="w-num">{money(h.rent)}</span> : "rent not in the data"}
                  </span>
                </div>
                <OpenButton id={h.buildingId} address={h.address} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="wls-empty">Your homes for rent sheet is not linked to World yet. The Pesta team links it, and every free home shows here.</p>
      )}
    </section>
  );
}

function RentBuilding({ b, twoPrices }: { b: NonNullable<ClientLeasingView["forRent"]>["buildings"][number]; twoPrices: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? b.homes : b.homes.slice(0, 5);
  return (
    <div className="wlr">
      <div className="wlr-top">
        <div>
          <h3 className="wlr-name">{b.name ?? "Your building"}</h3>
          <p className="wlr-sub">
            <span className="w-num">{fmt(b.homes.length)}</span> free of <span className="w-num">{fmt(b.onSheet)}</span> on the list
            {b.address ? `, ${b.address}` : ""}
          </p>
        </div>
        {b.buildingId && <OpenButton id={b.buildingId} address={b.name ?? b.address ?? "the building"} />}
      </div>
      {b.homes.length === 0 ? (
        <p className="wls-empty">Nothing free here right now.</p>
      ) : (
        <ul className="wlr-list">
          {shown.map((h, i) => (
            <RentHome key={`${h.unit ?? i}`} h={h} twoPrices={twoPrices} />
          ))}
        </ul>
      )}
      {b.homes.length > 5 && (
        <button type="button" className="wls-link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${b.homes.length}`}
        </button>
      )}
    </div>
  );
}

function RentHome({ h, twoPrices }: { h: RentalHome; twoPrices: boolean }) {
  return (
    <li className="wlr-home">
      <div className="wlr-what">
        <b>{h.unit ? `Unit ${h.unit}` : "A home"}</b>
        <span>{bedWords(h.beds, h.baths, h.sqft) || "Size not on the sheet"}</span>
      </div>
      <div className="wlr-price">
        {h.rent !== null ? (
          <>
            <b className="w-num">{money(h.rent)}</b>
            <span>{twoPrices ? "a month, moving in soon" : "a month"}</span>
            {h.rentLater !== null && h.rentLater !== h.rent && (
              <span>
                <span className="w-num">{money(h.rentLater)}</span> moving in later
              </span>
            )}
          </>
        ) : (
          <span>Price not on the sheet</span>
        )}
      </div>
      <div className="wlr-tags">
        {h.ready && <span className={`wls-chip ${h.ready === "Now" ? "is-done" : "is-wait"}`}>{h.ready === "Now" ? "Ready now" : `Ready ${h.ready}`}</span>}
        {h.special && <span className="wls-chip is-gold" title={h.special}>Special: {h.special.length > 60 ? `${h.special.slice(0, 58)}...` : h.special}</span>}
      </div>
    </li>
  );
}

/** Who works on leasing: the agents in the console (live or not), the people who show homes, and the calendar. */
function TeamBox({ d }: { d: ClientLeasingView }) {
  const [team, setTeam] = useState(d.showing);
  const showers = new Map<string, number>();
  for (const p of d.prospects) if (p.office.shownBy) showers.set(p.office.shownBy, (showers.get(p.office.shownBy) ?? 0) + 1);
  const names = [...team.people, ...[...showers.keys()].filter((n) => !team.people.some((x) => x.toLowerCase() === n.toLowerCase()))];
  const connected = d.detailsRead && d.calendar.connected;
  const agent = d.agent ?? "The leasing agent";
  return (
    <section className="wls-box" id="wls-team" aria-labelledby="wls-team-h">
      <h2 id="wls-team-h" className="w-head">Your leasing team</h2>

      <h3 className="wlt-h">Who shows the homes</h3>
      {connected && !team.calendarOwner && d.saving.on && (
        <WhoseCalendar since={d.calendar.since} team={team} onSaved={setTeam} />
      )}
      {names.length === 0 ? (
        <p className="wls-hint">Nobody added yet. Add the people who show your homes below.</p>
      ) : (
        <ul className="wlt-list wlt-people">
          {names.map((name) => {
            const owner = team.calendarOwner === name;
            const n = showers.get(name) ?? 0;
            return (
              <li key={name} className={owner ? "is-owner" : undefined}>
                <span className="wlt-face" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>
                <span className="wlt-who">
                  <b>{name}</b>
                  <span className="wlt-role">
                    {owner
                      ? connected
                        ? `${agent} books tours straight into this calendar.`
                        : "Their calendar is not connected in the voice console."
                      : "Shows homes"}
                    {n > 0 && (
                      <>
                        {" "}· Shows <span className="w-num">{fmt(n)}</span> {n === 1 ? "person" : "people"}
                      </>
                    )}
                  </span>
                </span>
                {owner ? (
                  <span className={`wls-chip ${connected ? "is-done" : "is-late"}`}>
                    {connected ? `Calendar connected${d.calendar.since ? ` ${d.calendar.since}` : ""}` : "Calendar not connected"}
                  </span>
                ) : (
                  <span className="wls-chip">No calendar</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {d.saving.on ? (
        <TeamEditor team={team} connected={connected} onSaved={setTeam} />
      ) : (
        <p className="wls-hint">Saving your team is not switched on yet. Ask the Pesta team.</p>
      )}

      <h3 className="wlt-h">Agents in the voice console</h3>
      {d.team.length === 0 ? (
        <p className="wls-empty">The voice console did not list the agents just now.</p>
      ) : (
        <ul className="wlt-list">
          {d.team.map((a) => (
            <li key={a.name}>
              <span className={`wlt-dot${a.live ? " is-on" : ""}`} aria-hidden />
              <b>{a.name}</b>
              <span className="wlt-role">{a.role}</span>
              <span className={`wls-chip ${a.live ? "is-done" : "is-late"}`}>{a.live ? "Answering" : "Not answering"}</span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="wlt-h">Showing calendar</h3>
      {!d.detailsRead ? (
        <p className="wls-hint">Could not be read from the voice console just now. Reload the page in a minute.</p>
      ) : connected ? (
        <p className="wls-hint">
          <span className="wls-chip is-done">Connected</span> {agent} sees the free times, books the tour while the person is on the phone, and
          moves or cancels it when they call back{d.calendar.since ? `. Connected ${d.calendar.since}` : ""}.
        </p>
      ) : (
        <p className="wls-hint">
          <span className="wls-chip is-late">Not connected</span> {agent} takes the day the person wants, and your team confirms the time.
        </p>
      )}
      <details className="wls-fact">
        <summary>How a calendar works</summary>
        <p>
          <b>Google Calendar.</b> The agent sees the free times and books the tour while the person is on the phone. Connect the calendar of the
          person who shows the homes, or a shared Showings calendar.
        </p>
        <p>
          <b>Calendly.</b> The agent sends a link, and the person picks the time.
        </p>
        <p>
          <b>Outlook and others.</b> Coming to the voice console.
        </p>
        {d.system && <p>Your leasing or property system: {d.system}.</p>}
      </details>
      {d.consoleUrl && (
        <a className="wls-cta" href={d.consoleUrl} target="_blank" rel="noreferrer">
          {connected ? "Change it in the voice console" : "Connect it in the voice console"}
        </a>
      )}
    </section>
  );
}

/** The voice console says a showing calendar is connected, not whose: one question, one answer. */
function WhoseCalendar({ since, team, onSaved }: { since: string | null; team: ShowingTeam; onSaved: (t: ShowingTeam) => void }) {
  const [name, setName] = useState(team.people.length === 1 ? team.people[0]! : "");
  const [said, setSaid] = useState("");
  const [busy, start] = useTransition();
  return (
    <form
      className="wlt-ask"
      onSubmit={(e) => {
        e.preventDefault();
        const who = name.trim();
        if (!who) return setSaid("Write the name first.");
        start(async () => {
          setSaid("Saving…");
          const people = team.people.some((n) => n === who) ? team.people : [...team.people, who];
          const r = await saveShowingTeam(people, who).catch(() => null);
          if (!r) return setSaid("That did not save. Check your internet and try again.");
          if (!r.ok) return setSaid(r.problem);
          onSaved(r.value);
        });
      }}
    >
      <p>
        <b>Your showing calendar is connected</b>
        {since ? <> since <span className="w-num">{since}</span></> : null}. Whose calendar is it?
      </p>
      <div className="wlt-ask-row">
        <label className="w-sr" htmlFor="wlt-owner">Name of the person who shows the homes</label>
        <input id="wlt-owner" className="wls-in" value={name} maxLength={80} autoComplete="off" placeholder="Their name" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="wls-save" disabled={busy}>Save</button>
      </div>
      <p className="wls-up-said" role="status">{said}</p>
    </form>
  );
}

/** Add or take away the people who show homes, and pick whose calendar the agent books into. */
function TeamEditor({ team, connected, onSaved }: { team: ShowingTeam; connected: boolean; onSaved: (t: ShowingTeam) => void }) {
  const { people, calendarOwner: owner } = team;
  const [add, setAdd] = useState("");
  const [said, setSaid] = useState("");
  const [busy, start] = useTransition();
  const save = (nextPeople: string[], nextOwner: string | null, done: string) =>
    start(async () => {
      setSaid("Saving…");
      const r = await saveShowingTeam(nextPeople, nextOwner).catch(() => null);
      if (!r) return setSaid("That did not save. Check your internet and try again.");
      if (!r.ok) return setSaid(r.problem);
      onSaved(r.value);
      setSaid(done);
    });
  return (
    <details className="wls-else wlt-edit">
      <summary>{people.length ? "Change who shows homes" : "Add who shows homes"}</summary>
      {people.length > 0 && (
        <ul className="wlt-edit-list">
          {people.map((n) => (
            <li key={n}>
              <b>{n}</b>
              {connected && (
                <label className="wlt-pick">
                  <input type="radio" name="wlt-owner-pick" checked={owner === n} disabled={busy} onChange={() => save(people, n, `Saved: the calendar is ${n}'s.`)} />
                  Their calendar is the connected one
                </label>
              )}
              <button
                type="button"
                className="wls-step is-quiet"
                disabled={busy}
                onClick={() => save(people.filter((x) => x !== n), owner === n ? null : owner, `Saved: ${n} taken off.`)}
              >
                Take off
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="wls-up-row"
        onSubmit={(e) => {
          e.preventDefault();
          const who = add.trim();
          if (!who) return setSaid("Write the name first.");
          save([...people, who], owner, `Saved: ${who} shows homes.`);
          setAdd("");
        }}
      >
        <label htmlFor="wlt-add">Add a person who shows homes</label>
        <input id="wlt-add" className="wls-in" value={add} maxLength={80} autoComplete="off" placeholder="Their name" onChange={(e) => setAdd(e.target.value)} />
        <button type="submit" className="wls-save" disabled={busy}>Add</button>
      </form>
      <p className="wls-up-said" role="status">{said}</p>
    </details>
  );
}

/** When a note was written, in the client's own time zone, so the server and the phone show the same words. */
const noteTime = (iso: string, zone: string) => {
  try {
    return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
  } catch {
    return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  }
};

function Notes({ notes, zone }: { notes: OfficeView["notes"]; zone: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? notes : notes.slice(-2);
  return (
    <ul className="wls-notes" aria-label="Notes">
      {shown.map((n, i) => (
        <li key={`${n.at}-${i}`}>
          <span className="w-num">{noteTime(n.at, zone)}</span> {n.text}
        </li>
      ))}
      {notes.length > 2 && !all && (
        <li>
          <button type="button" className="wls-link" onClick={() => setAll(true)}>
            Show all {notes.length} notes
          </button>
        </li>
      )}
    </ul>
  );
}

/** The office's choices for one prospect: what happened, who shows the home, and a note. Saved one at a time. */
function Updater({ p, stage, onSaved }: { p: ClientProspect; stage: LeadStatus; onSaved: (v: OfficeView) => void }) {
  const [busy, start] = useTransition();
  const [said, setSaid] = useState("");
  const [who, setWho] = useState(p.office.shownBy ?? "");
  const [note, setNote] = useState("");
  const steps = nextSteps(stage);
  const others = OFFICE_STAGES.filter((s) => s !== stage && !steps.includes(s));
  const id = `wls-up-${p.key}`;

  const save = (kind: MoveKind, value: string, done: string, after?: () => void) =>
    start(async () => {
      setSaid("Saving…");
      const r = await saveLeasingMove(p.key.replace(/[^A-Za-z0-9_-]/g, ""), kind, value, p.office.stageAt).catch(() => null);
      if (!r) return setSaid("That did not save. Check your internet and try again.");
      if (!r.ok) return setSaid(r.problem);
      onSaved(r.value);
      after?.();
      setSaid(done);
    });

  return (
    <div className="wls-up" id={id} role="group" aria-label={`Update ${p.name}`}>
      <h3 className="wls-up-h">What happened?</h3>
      <div className="wls-up-steps">
        {steps.map((s) => (
          <button key={s} type="button" className="wls-step" disabled={busy} onClick={() => save("stage", s, `Saved: ${s}.`)}>
            {s}
          </button>
        ))}
        {stage === "Tour booked" && (
          <button type="button" className="wls-step" disabled={busy} onClick={() => save("note", NO_SHOW_NOTE, "Saved: did not come.")}>
            Did not come
          </button>
        )}
      </div>
      {others.length > 0 && (
        <details className="wls-else">
          <summary>Something else</summary>
          <div className="wls-up-steps">
            {others.map((s) => (
              <button key={s} type="button" className="wls-step is-quiet" disabled={busy} onClick={() => save("stage", s, `Saved: ${s}.`)}>
                {s}
              </button>
            ))}
          </div>
        </details>
      )}

      <form
        className="wls-up-row"
        onSubmit={(e) => {
          e.preventDefault();
          save("shownBy", who, who.trim() ? `Saved: ${who.trim()} shows the home.` : "Saved: nobody picked yet.");
        }}
      >
        <label htmlFor={`${id}-who`}>Who shows the home</label>
        <input id={`${id}-who`} className="wls-in" list="wls-showers" value={who} maxLength={80} autoComplete="off" placeholder="A name" onChange={(e) => setWho(e.target.value)} />
        <button type="submit" className="wls-save" disabled={busy}>Save</button>
      </form>

      <form
        className="wls-up-row"
        onSubmit={(e) => {
          e.preventDefault();
          save("note", note, "Note saved.", () => setNote(""));
        }}
      >
        <label htmlFor={`${id}-note`}>Add a note</label>
        <textarea id={`${id}-note`} className="wls-in" rows={2} value={note} maxLength={500} placeholder="What they want, when they can move" onChange={(e) => setNote(e.target.value)} />
        <button type="submit" className="wls-save" disabled={busy}>Save note</button>
      </form>
      <p className="wls-up-said" role="status">{said}</p>
    </div>
  );
}


function FactsBox({ facts, agent }: { facts: ClientLeasingView["facts"]; agent: string | null }) {
  return (
    <section className="wls-box" aria-labelledby="wls-facts">
      <h2 id="wls-facts" className="w-head">What {agent ?? "the leasing agent"} tells callers</h2>
      {facts.length === 0 ? (
        <p className="wls-empty">The voice console has no fact sheet about renting here yet.</p>
      ) : (
        facts.map((f) => (
          <details key={f.title} className="wls-fact">
            <summary>{f.title}</summary>
            {f.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </details>
        ))
      )}
    </section>
  );
}
