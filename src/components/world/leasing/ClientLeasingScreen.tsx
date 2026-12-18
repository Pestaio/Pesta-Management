"use client";

import { useState } from "react";
import { money } from "@/lib/world/dates";
import type { ClientLeasingView, ClientProspect } from "@/lib/world/model";
import { fmt } from "../board/words";
import { openBuilding } from "../card/url";

// Leasing in a client's World, read live from the voice console. What only a person can do comes first (visits to
// schedule, connecting the showing calendar), then every prospect the agents talked to, then the homes for rent and what
// Sarah tells callers. Nothing here books, calls or texts anyone: Sarah does that in the console.

const PAGE = 8;

const STAGE: Record<ClientProspect["stage"], { word: string; cls: string }> = {
  tourBooked: { word: "Tour booked", cls: "is-done" },
  toSchedule: { word: "Visit to schedule", cls: "is-late" },
  asked: { word: "Asked", cls: "is-wait" },
};

export function ClientLeasingScreen({ data: d }: { data: ClientLeasingView }) {
  const booked = d.prospects.filter((p) => p.stage === "tourBooked").length;
  return (
    <div className="wls">
      <section className="wls-hero">
        <p className="wo-kicker">{d.client}</p>
        <h1 className="w-play">Leasing</h1>
        <p className="wh-lede">
          Every person looking for a home who talked to the agents, the tours Sarah booked, and the visits a person still has to schedule. Read live from the voice
          console{d.span ? `, ${d.span}` : ""}.
        </p>
        <ul className="wls-stats" aria-label="Leasing at a glance">
          <Stat n={d.prospects.length} label="Prospects" />
          <Stat n={booked} label="Tours booked" />
          <Stat n={d.toSchedule.length} label="Visits to schedule" />
          {d.homes && <Stat n={d.homes.length} label="Homes listed for rent" />}
        </ul>
      </section>

      <div className="wls-cols">
        <div className="wls-col">
          <ScheduleBox list={d.toSchedule} consoleUrl={d.consoleUrl} />
          <ProspectsBox list={d.prospects} />
        </div>
        <div className="wls-col">
          <CalendarBox d={d} />
          <HomesBox homes={d.homes} />
          <FactsBox facts={d.facts} />
        </div>
      </div>
    </div>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <li>
      <b className="w-num">{fmt(n)}</b>
      <span>{label}</span>
    </li>
  );
}

function OpenButton({ id, address }: { id: string; address: string }) {
  return (
    <button type="button" className="wn-open" aria-label={`Open ${address}`} onClick={() => openBuilding(id)}>
      Open
    </button>
  );
}

function ScheduleBox({ list, consoleUrl }: { list: ClientLeasingView["toSchedule"]; consoleUrl: string | null }) {
  return (
    <section className="wls-box" aria-labelledby="wls-sched">
      <h2 id="wls-sched" className="w-head">
        Visits to schedule <span className="wls-count w-num">{fmt(list.length)}</span>
      </h2>
      {list.length === 0 ? (
        <p className="wls-empty">Nobody is waiting for a visit to be scheduled.</p>
      ) : (
        <p className="wls-hint">
          Sarah took these and told them the office will set the time. Call them back from the voice console, where their number is
          {consoleUrl && (
            <>
              {" "}(<a href={consoleUrl} target="_blank" rel="noreferrer">open the console</a>)
            </>
          )}
          .
        </p>
      )}
      <ul className="wls-list">
        {list.map((v) => (
          <li key={v.key} className="wls-item">
            <div className="wls-row">
              <div className="wls-what">
                <b>{v.name}</b>
                <span>
                  <span className="w-num">{v.when}</span>
                  {v.where ? `, ${v.where}` : ""}
                </span>
              </div>
            </div>
            <p className="wls-qa">
              <span>{v.what}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProspectsBox({ list }: { list: ClientProspect[] }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <section className="wls-box" aria-labelledby="wls-prospects">
      <h2 id="wls-prospects" className="w-head">
        Prospects <span className="wls-count w-num">{fmt(list.length)}</span>
      </h2>
      {list.length === 0 ? (
        <p className="wls-empty">No one looking for a home has called yet.</p>
      ) : (
        <p className="wls-hint">Newest first. Each one talked to an agent; a tour shows the day as the caller said it.</p>
      )}
      <ul className="wls-list">
        {list.slice(0, shown).map((p) => (
          <li key={p.key} className="wls-item">
            <div className="wls-row">
              <div className="wls-what">
                <b>{p.name}</b>
                <span>
                  <span className="w-num">{p.when}</span>
                  {p.agent ? `, talked to ${p.agent}` : ""}
                  {p.address ? `, about ${p.address}` : ""}
                </span>
              </div>
              <span className={`wls-chip ${STAGE[p.stage].cls}`}>{STAGE[p.stage].word}</span>
              {p.buildingId && <OpenButton id={p.buildingId} address={p.address ?? "the building"} />}
            </div>
            <p className="wls-qa">
              <span>{p.asked}</span>
              {p.tour && (
                <span>
                  <b>Tour:</b> {p.tour}
                </span>
              )}
            </p>
          </li>
        ))}
      </ul>
      {list.length > shown && (
        <button type="button" className="wk-more" onClick={() => setShown(shown + PAGE * 2)}>
          Show more ({fmt(list.length - shown)} left)
        </button>
      )}
    </section>
  );
}

function CalendarBox({ d }: { d: ClientLeasingView }) {
  return (
    <section className="wls-box" aria-labelledby="wls-cal">
      <h2 id="wls-cal" className="w-head">Showing calendar</h2>
      {d.calendar.connected ? (
        <p className="wls-hint">
          <span className="wls-chip is-done">Connected</span> A calendar is connected in the voice console{d.calendar.since ? ` since ${d.calendar.since}` : ""}, so
          Sarah can offer real open times.
        </p>
      ) : (
        <p className="wls-hint">
          <span className="wls-chip is-late">Not connected</span> No showing calendar yet, so Sarah takes the day the caller wants and the office sets the time.
        </p>
      )}
      <ul className="wls-cal-ways">
        <li>
          <b>Google Calendar.</b> Sarah sees the free times and books the tour while the caller is on the phone.
        </li>
        <li>
          <b>Calendly.</b> Sarah sends the caller a link, and they pick the time themselves.
        </li>
        <li>
          <b>Outlook and others.</b> Asked of the voice console; not there yet.
        </li>
      </ul>
      {d.system && <p className="wls-hint">Their leasing or property system: {d.system}.</p>}
      {d.consoleUrl ? (
        <a className="wls-cta" href={d.consoleUrl} target="_blank" rel="noreferrer">
          {d.calendar.connected ? "Change it in the voice console" : "Connect it in the voice console"}
        </a>
      ) : (
        <p className="wls-hint">The calendar is connected in the voice console.</p>
      )}
    </section>
  );
}

function HomesBox({ homes }: { homes: ClientLeasingView["homes"] }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <section className="wls-box" aria-labelledby="wls-homes">
      <h2 id="wls-homes" className="w-head">
        Homes listed for rent {homes && <span className="wls-count w-num">{fmt(homes.length)}</span>}
      </h2>
      {homes === null ? (
        <p className="wls-empty">Their property system is not copied into the voice console, so World cannot list the homes. What Sarah tells callers is below.</p>
      ) : homes.length === 0 ? (
        <p className="wls-empty">No home is listed for rent in their property system.</p>
      ) : (
        <>
          <ul className="wls-list">
            {homes.slice(0, shown).map((h) => (
              <li key={`${h.buildingId}-${h.home}`} className="wls-item">
                <div className="wls-row">
                  <div className="wls-what">
                    <b>
                      {h.home}, {h.address}
                    </b>
                    <span>
                      {[h.beds === null ? null : h.beds === 0 ? "Studio" : `${h.beds} bed`, h.baths === null ? null : `${h.baths} bath`, h.sizeSqFt ? `${fmt(h.sizeSqFt)} sq ft` : null]
                        .filter(Boolean)
                        .join(", ") || "Size not in the data"}
                      {", "}
                      {h.rent ? <span className="w-num">{money(h.rent)}</span> : "rent not in the data"}
                    </span>
                  </div>
                  <OpenButton id={h.buildingId} address={h.address} />
                </div>
              </li>
            ))}
          </ul>
          {homes.length > shown && (
            <button type="button" className="wk-more" onClick={() => setShown(shown + PAGE * 2)}>
              Show more ({fmt(homes.length - shown)} left)
            </button>
          )}
        </>
      )}
    </section>
  );
}

function FactsBox({ facts }: { facts: ClientLeasingView["facts"] }) {
  return (
    <section className="wls-box" aria-labelledby="wls-facts">
      <h2 id="wls-facts" className="w-head">What Sarah tells callers</h2>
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
