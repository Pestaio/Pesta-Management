"use client";

import { useState, useTransition } from "react";
import { saveLeasingMove } from "@/lib/world/actions";
import { money } from "@/lib/world/dates";
import type { LeadStatus } from "@/contracts/ops";
import { nextSteps, NO_SHOW_NOTE, OFFICE_STAGES, type MoveKind, type OfficeView } from "@/lib/world/leasing-moves";
import type { ClientLeasingView, ClientProspect } from "@/lib/world/model";
import { fmt } from "../board/words";
import { openBuilding } from "../card/url";

// Leasing in a client's World, read live from the voice console. What only a person can do comes first (visits to
// schedule, connecting the showing calendar), then every prospect the agents talked to, then the homes for rent and what
// the leasing agent tells callers. Nothing here books, calls or texts anyone: the agent does that in the console. The company's own
// office (canChange) writes down what happened with each prospect: one Update button, then big plain choices.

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
  const d = { ...data, prospects: data.prospects.map((p) => (saved[p.key] ? { ...p, office: saved[p.key]! } : p)) };
  const booked = d.prospects.filter((p) => stageOf(p) === "Tour booked").length;
  const leased = d.prospects.filter((p) => stageOf(p) === "Lease signed").length;
  return (
    <div className="wls">
      <section className="wls-hero">
        <p className="wo-kicker">{d.client}</p>
        <h1 className="w-play">Leasing</h1>
        <p className="wh-lede">
          Every person looking for a home who talked to the agents, the tours {agentName(d.agent)} booked, and the visits a person still has to schedule. Read live from the voice
          console{d.span ? `, ${d.span}` : ""}.
        </p>
        <ul className="wls-stats" aria-label="Leasing at a glance">
          <Stat n={d.prospects.length} label="Prospects" />
          <Stat n={booked} label="Tours booked" />
          {d.toScheduleRead && <Stat n={d.toSchedule.length} label="Visits to schedule" />}
          {leased > 0 ? <Stat n={leased} label="Leases signed" /> : d.homes && <Stat n={d.homes.length} label="Homes listed for rent" />}
        </ul>
      </section>

      <div className="wls-cols">
        <div className="wls-col">
          <ScheduleBox list={d.toSchedule} read={d.toScheduleRead} agent={d.agent} />
          <ProspectsBox list={d.prospects} zone={d.zone} saving={d.saving} canChange={canChange} onSaved={(key, v) => setSaved((x) => ({ ...x, [key]: v }))} />
        </div>
        <div className="wls-col">
          <CalendarBox d={d} />
          <HomesBox homes={d.homes} agent={d.agent} />
          <FactsBox facts={d.facts} agent={d.agent} />
        </div>
      </div>
    </div>
  );
}

/** The leasing agent by the name the console gives them, or in words when no call says yet. */
function agentName(agent: string | null, start = false): string {
  return agent ?? (start ? "The leasing agent" : "the leasing agent");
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

/** A big button that opens the office's own phone to call the person back. World itself calls nobody. */
function CallBack({ tel, phone, name }: { tel: string | null; phone: string | null; name: string }) {
  if (!tel) return null;
  return (
    <a className="wls-call" href={tel} aria-label={`Call ${name} back on ${phone ?? "their number"}`}>
      Call back <span className="w-num">{phone}</span>
    </a>
  );
}

function ScheduleBox({ list, read, agent }: { list: ClientLeasingView["toSchedule"]; read: boolean; agent: string | null }) {
  return (
    <section className="wls-box" aria-labelledby="wls-sched">
      <h2 id="wls-sched" className="w-head">
        Visits to schedule {read && <span className="wls-count w-num">{fmt(list.length)}</span>}
      </h2>
      {!read ? (
        <p className="wls-empty">The visits to schedule could not be read from the voice console just now. Reload the page in a minute.</p>
      ) : list.length === 0 ? (
        <p className="wls-empty">Nobody is waiting for a visit to be scheduled.</p>
      ) : (
        <p className="wls-hint">{agentName(agent, true)} took these and told them the office will set the time. Tap Call back to ring them from your phone.</p>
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
              <CallBack tel={v.callBack} phone={v.phone} name={v.name} />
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

function ProspectsBox({ list, zone, saving, canChange, onSaved }: { list: ClientProspect[]; zone: string; saving: ClientLeasingView["saving"]; canChange: boolean; onSaved: (key: string, v: OfficeView) => void }) {
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const canSave = canChange && saving.on && !saving.problem;
  return (
    <section className="wls-box" aria-labelledby="wls-prospects">
      <h2 id="wls-prospects" className="w-head">
        Prospects <span className="wls-count w-num">{fmt(list.length)}</span>
      </h2>
      {list.length === 0 ? (
        <p className="wls-empty">No one looking for a home has called yet.</p>
      ) : (
        <p className="wls-hint">
          Newest first. Each one talked to an agent; a tour shows the day as the caller said it.
          {canSave && " Tap Update to write down what happened."}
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
                    {p.calls > 1 ? "Last called " : ""}
                    <span className="w-num">{p.when}</span>
                    {p.calls > 1 ? `, called ${p.calls} times` : ""}
                    {p.agent ? `, talked to ${p.agent}` : ""}
                    {p.address ? `, about ${p.address}` : ""}
                  </span>
                </div>
                <span className="wls-chips">
                  <span className={`wls-chip ${STAGE_CLS[stage]}`}>{stage}</span>
                  {p.wantsVisit && !p.office.stage && <span className="wls-chip is-late">Wants a visit</span>}
                </span>
                {p.buildingId && <OpenButton id={p.buildingId} address={p.address ?? "the building"} />}
                <CallBack tel={p.callBack} phone={p.phone} name={p.name} />
              </div>
              <p className="wls-qa">
                <span>{p.asked}</span>
                {p.tour && (
                  <span>
                    <b>Tour:</b> {p.tour}
                  </span>
                )}
                {p.office.shownBy && (
                  <span>
                    <b>Shows the home:</b> {p.office.shownBy}
                  </span>
                )}
              </p>
              {p.office.notes.length > 0 && <Notes notes={p.office.notes} zone={zone} />}
              {canSave && (
                <button type="button" className="wls-upd" aria-expanded={open === p.key} aria-controls={`wls-up-${p.key}`} onClick={() => setOpen(open === p.key ? null : p.key)}>
                  {open === p.key ? "Close" : "Update"}
                </button>
              )}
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
        <input id={`${id}-who`} className="wls-in" value={who} maxLength={80} autoComplete="off" placeholder="A name" onChange={(e) => setWho(e.target.value)} />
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

function CalendarBox({ d }: { d: ClientLeasingView }) {
  return (
    <section className="wls-box" aria-labelledby="wls-cal">
      <h2 id="wls-cal" className="w-head">Showing calendar</h2>
      {!d.detailsRead ? (
        <p className="wls-hint">Whether a calendar is connected could not be read from the voice console just now. Reload the page in a minute.</p>
      ) : d.calendar.connected ? (
        <p className="wls-hint">
          <span className="wls-chip is-done">Connected</span> A calendar is connected in the voice console{d.calendar.since ? ` since ${d.calendar.since}` : ""}, so{" "}
          {agentName(d.agent)} can offer real open times.
        </p>
      ) : (
        <p className="wls-hint">
          <span className="wls-chip is-late">Not connected</span> No showing calendar yet, so {agentName(d.agent)} takes the day the caller wants and the office sets the time.
        </p>
      )}
      <ul className="wls-cal-ways">
        <li>
          <b>Google Calendar.</b> {agentName(d.agent, true)} sees the free times and books the tour while the caller is on the phone.
        </li>
        <li>
          <b>Calendly.</b> {agentName(d.agent, true)} sends the caller a link, and they pick the time themselves.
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

function HomesBox({ homes, agent }: { homes: ClientLeasingView["homes"]; agent: string | null }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <section className="wls-box" aria-labelledby="wls-homes">
      <h2 id="wls-homes" className="w-head">
        Homes listed for rent {homes && <span className="wls-count w-num">{fmt(homes.length)}</span>}
      </h2>
      {homes === null ? (
        <p className="wls-empty">Their property system is not copied into the voice console, so World cannot list the homes. What {agentName(agent)} tells callers is below.</p>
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

function FactsBox({ facts, agent }: { facts: ClientLeasingView["facts"]; agent: string | null }) {
  return (
    <section className="wls-box" aria-labelledby="wls-facts">
      <h2 id="wls-facts" className="w-head">What {agentName(agent)} tells callers</h2>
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
