"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { actOnShowing, askForCalendar, saveLeasingRules } from "@/lib/world/actions";
import { money } from "@/lib/world/dates";
import { CALENDAR_WORD, CHANNEL_LABEL, RULE_WORDS, type LeadView, type LeasingRules, type LeasingView, type ShowingAgent, type ShowingView } from "@/lib/world/model";
import { fmt } from "../board/words";
import { openBuilding } from "../card/url";

// Leasing: people looking for a home reach Sarah from outside (the website chat, the phone line, email, text). Sarah
// answers and books each showing in the calendar of whoever shows the home. This screen puts first the few things only a
// person can do, then the day, then everything else, so a big portfolio still reads in one look.

const PAGE = 6;
const failed = () => ({ ok: false as const, problem: "That did not go through. Try again in a moment." });

/** After any action here or in Needs you now, both read the data again. */
function useActed(onOther: () => void) {
  const ref = useRef(onOther);
  useEffect(() => {
    ref.current = onOther;
  });
  useEffect(() => {
    const f = (e: Event) => (e as CustomEvent).detail !== "leasing" && ref.current();
    window.addEventListener("w-acted", f);
    return () => window.removeEventListener("w-acted", f);
  }, []);
}

export function LeasingScreen({ data: d, canAct }: { data: LeasingView; canAct: boolean }) {
  const router = useRouter();
  const [said, setSaid] = useState("");
  const saidRef = useRef<HTMLParagraphElement>(null);
  useActed(() => router.refresh());
  const done = (words: string) => {
    setSaid(words);
    router.refresh();
    window.dispatchEvent(new CustomEvent("w-acted", { detail: "leasing" }));
    requestAnimationFrame(() => saidRef.current?.focus());
  };
  const homesIn = d.available.length;

  return (
    <div className="wls">
      <section className="wls-hero">
        <p className="wo-kicker">{d.manager}</p>
        <h1 className="w-play">Leasing</h1>
        <p className="wh-lede">
          Sarah answers everyone looking for a home, day and night: what is open, the rent, and what it takes to rent here. She books each showing in the
          calendar of whoever shows the home.
        </p>
        <ul className="wls-stats" aria-label="Leasing at a glance">
          <Stat n={d.forRent} label="Homes for rent" />
          <Stat n={d.today.length} label="Showings today" />
          <Stat n={d.week.leads} label="Asked this week" />
          <Stat n={d.week.applied} label="Applied this week" />
        </ul>
      </section>

      {said && (
        <p ref={saidRef} tabIndex={-1} className="wn-done wls-said" role="status">
          {said}
        </p>
      )}

      <div className="wls-cols">
        <div className="wls-col">
          {d.needs.length > 0 && <NeedsBox list={d.needs} managerId={d.managerId} canAct={canAct} onDone={done} />}
          <TodayBox list={d.today} managerId={d.managerId} canAct={canAct} onDone={done} />
          <LaterBox list={d.later} />
          <LeadsBox list={d.leads} />
        </div>
        <div className="wls-col">
          <AgentsBox list={d.agents} managerId={d.managerId} canAct={canAct} onDone={done} />
          <RulesBox rules={d.rules} managerId={d.managerId} canAct={canAct} onDone={done} />
          <HomesBox list={d.available} homes={d.forRent} buildings={homesIn} movingIn={d.movingIn} />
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

function where(s: Pick<ShowingView, "home" | "address">) {
  return s.home ? `${s.home}, ${s.address}` : s.address;
}

function OpenButton({ id, address }: { id: string; address: string }) {
  return (
    <button type="button" className="wn-open" aria-label={`Open ${address}`} onClick={() => openBuilding(id)}>
      Open
    </button>
  );
}

/** Showings Sarah could not book. Each one gets its best choice as one big button. */
function NeedsBox({ list, managerId, canAct, onDone }: { list: ShowingView[]; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <section className="wls-box is-alert" aria-labelledby="wls-needs">
      <h2 id="wls-needs" className="w-head">
        Showings nobody can do <span className="wls-count w-num">{fmt(list.length)}</span>
      </h2>
      <p className="wls-hint">Sarah could not book these. Pick who shows each home, and Sarah books it in their calendar and tells the visitor.</p>
      <ul className="wls-list">
        {list.slice(0, shown).map((s) => (
          <NeedRow key={s.key} s={s} managerId={managerId} canAct={canAct} onDone={onDone} />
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

function NeedRow({ s, managerId, canAct, onDone }: { s: ShowingView; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const choices = canAct ? (s.choices ?? []) : [];
  const give = async (name: string) => {
    setBusy(true);
    setProblem("");
    const r = await actOnShowing(managerId, s.key, "give", name).catch(failed);
    setBusy(false);
    if (r.ok) onDone(r.value.done);
    else setProblem(r.problem);
  };
  return (
    <li className="wls-item">
      <div className="wls-row">
        <div className="wls-when">
          <b>{s.dayWord}</b>
          <span className="w-num">{s.time}</span>
        </div>
        <div className="wls-what">
          <b>{where(s)}</b>
          <span>
            For {s.prospect}. {s.why}
          </span>
        </div>
        <OpenButton id={s.buildingId} address={s.address} />
      </div>
      {choices.length > 0 && (
        <div className="wn-pick">
          <button type="button" className="wn-give" disabled={busy} onClick={() => give(choices[0].name)}>
            {choices[0].label ?? `Give it to ${choices[0].name}`}
            <small>{choices[0].note}</small>
          </button>
          {choices.length > 1 && (
            <button type="button" className="wn-other" aria-expanded={more} disabled={busy} onClick={() => setMore(!more)}>
              {more ? "Fewer choices" : "Someone else"}
            </button>
          )}
          {more &&
            choices.slice(1).map((c) => (
              <button key={c.name} type="button" className="wn-give is-second" disabled={busy} onClick={() => give(c.name)}>
                {c.label ?? `Give it to ${c.name}`}
                <small>{c.note}</small>
              </button>
            ))}
        </div>
      )}
      {canAct && choices.length === 0 && <p className="wls-hint">Nobody in this town has a calendar Sarah can book. Ask a showing agent to connect one.</p>}
      {problem && <p className="wa-problem">{problem}</p>}
    </li>
  );
}

const STATE_WORD = { booked: "Booked", came: "Came", noShow: "Did not come", cancelled: "Cancelled", needsAgent: "Nobody yet" } as const;

/** Today, by who shows the homes, so each showing agent sees their own day. */
function TodayBox({ list, managerId, canAct, onDone }: { list: ShowingView[]; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const byAgent = new Map<string, ShowingView[]>();
  for (const s of list) {
    const k = s.agent?.name ?? "Nobody yet";
    byAgent.set(k, [...(byAgent.get(k) ?? []), s]);
  }
  const toAsk = list.filter((s) => s.past && s.state === "booked").length;
  return (
    <section className="wls-box" aria-labelledby="wls-today">
      <h2 id="wls-today" className="w-head">
        Today <span className="wls-count w-num">{fmt(list.length)}</span>
      </h2>
      {list.length === 0 ? (
        <p className="wls-empty">No showings today.</p>
      ) : (
        <p className="wls-hint">
          {toAsk > 0 ? `${fmt(toAsk)} ${toAsk === 1 ? "showing has" : "showings have"} gone by with no word yet. Tap whether the visitor came, and Sarah follows up.` : "Each showing agent's day, by time."}
        </p>
      )}
      {[...byAgent.entries()].map(([agent, rows], i) => (
        <details key={agent} className="wls-group" open={i < 3 || byAgent.size <= 4}>
          <summary>
            <b>{agent}</b>
            <span className="w-num">
              {fmt(rows.length)} {rows.length === 1 ? "showing" : "showings"}
            </span>
          </summary>
          <ul className="wls-list">
            {rows.map((s) => (
              <TodayRow key={s.key} s={s} managerId={managerId} canAct={canAct} onDone={onDone} />
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

function TodayRow({ s, managerId, canAct, onDone }: { s: ShowingView; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const ask = s.past && s.state === "booked";
  const act = async (action: "came" | "noShow") => {
    setBusy(true);
    setProblem("");
    const r = await actOnShowing(managerId, s.key, action).catch(failed);
    setBusy(false);
    if (r.ok) onDone(r.value.done);
    else setProblem(r.problem);
  };
  return (
    <li className={`wls-item${s.past ? " is-past" : ""}`}>
      <div className="wls-row">
        <div className="wls-when">
          <span className="w-num">{s.time}</span>
        </div>
        <div className="wls-what">
          <b>{where(s)}</b>
          <span>
            {s.prospect}
            {s.beds !== null && s.rent !== null && (
              <>
                {" "}
                · {s.beds} bed · <span className="w-num">{money(s.rent)}</span>
              </>
            )}
          </span>
        </div>
        {!ask && <span className={`wls-chip is-${s.state}`}>{s.applied ? "Applied" : STATE_WORD[s.state]}</span>}
      </div>
      {ask && canAct && (
        <div className="wls-ask" role="group" aria-label={`Did ${s.prospect} come?`}>
          <span>Did {s.prospect.split(" ")[0]} come?</span>
          <button type="button" className="wls-yes" disabled={busy} onClick={() => act("came")}>
            Came
          </button>
          <button type="button" className="wls-no" disabled={busy} onClick={() => act("noShow")}>
            Did not come
          </button>
        </div>
      )}
      {ask && !canAct && <span className="wls-chip">No word yet</span>}
      {problem && <p className="wa-problem">{problem}</p>}
    </li>
  );
}

/** The next six days, one day at a time. */
function LaterBox({ list }: { list: ShowingView[] }) {
  const days = new Map<string, ShowingView[]>();
  for (const s of list) days.set(s.dayWord, [...(days.get(s.dayWord) ?? []), s]);
  return (
    <section className="wls-box" aria-labelledby="wls-later">
      <h2 id="wls-later" className="w-head">
        Next six days <span className="wls-count w-num">{fmt(list.length)}</span>
      </h2>
      {list.length === 0 && <p className="wls-empty">No showings booked yet.</p>}
      {[...days.entries()].map(([day, rows], i) => (
        <details key={day} className="wls-group" open={i === 0 && rows.length <= 12}>
          <summary>
            <b>{day}</b>
            <span className="w-num">
              {fmt(rows.length)} {rows.length === 1 ? "showing" : "showings"}
            </span>
          </summary>
          <ul className="wls-list is-tight">
            {rows.map((s) => (
              <li key={s.key} className="wls-item">
                <div className="wls-row">
                  <div className="wls-when">
                    <span className="w-num">{s.time}</span>
                  </div>
                  <div className="wls-what">
                    <b>{where(s)}</b>
                    <span>
                      {s.prospect}, shown by {s.agent?.name ?? "nobody yet"}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

/** People who asked and have no showing yet, with what Sarah told them. */
function LeadsBox({ list }: { list: LeadView[] }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <section className="wls-box" aria-labelledby="wls-leads">
      <h2 id="wls-leads" className="w-head">
        Asked Sarah, no showing yet <span className="wls-count w-num">{fmt(list.length)}</span>
      </h2>
      {list.length === 0 ? <p className="wls-empty">Nobody is waiting on an answer.</p> : <p className="wls-hint">Sarah answered each one and follows up. Nothing to do unless you want to.</p>}
      <ul className="wls-list">
        {list.slice(0, shown).map((l) => (
          <li key={l.key} className="wls-item">
            <div className="wls-row">
              <div className="wls-what">
                <b>{l.name}</b>
                <span>
                  {l.channel ? CHANNEL_LABEL[l.channel] : "Reached out"}, <span className="w-num">{l.when}</span>
                  {l.address ? `, about ${l.address}` : ""}
                </span>
              </div>
              {l.buildingId && <OpenButton id={l.buildingId} address={l.address ?? "the building"} />}
            </div>
            <p className="wls-qa">
              <span>{l.asked}</span>
              <span>
                <b>Sarah:</b> {l.answer.replace(/^Answered: /, "")}
              </span>
              <span className="wls-next">{l.next}</span>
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

const CAL_CHIP = { connected: "is-done", linkSent: "is-wait", none: "is-late" } as const;

function calendarWords(a: ShowingAgent) {
  if (a.calendar.state === "connected") return a.calendar.kind ? CALENDAR_WORD[a.calendar.kind] : "Calendar connected";
  if (a.calendar.state === "linkSent") return a.calendar.since ?? "Link sent";
  return "No calendar";
}

/** Who shows homes, and whether Sarah can book them. Those she cannot come first. */
function AgentsBox({ list, managerId, canAct, onDone }: { list: ShowingAgent[]; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  return (
    <section className="wls-box" aria-labelledby="wls-agents">
      <h2 id="wls-agents" className="w-head">
        Who shows homes
      </h2>
      <p className="wls-hint">Sarah books a showing agent only in a calendar they connected: Google Calendar, Outlook, Apple Calendar or Calendly.</p>
      <ul className="wls-list">
        {list.map((a) => (
          <AgentRow key={a.id} a={a} managerId={managerId} canAct={canAct} onDone={onDone} />
        ))}
      </ul>
      <p className="wls-foot">Calendars connect in the Pesta voice console. World never sees the sign-in.</p>
    </section>
  );
}

function AgentRow({ a, managerId, canAct, onDone }: { a: ShowingAgent; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const ask = async () => {
    setBusy(true);
    setProblem("");
    const r = await askForCalendar(managerId, a.id).catch(failed);
    setBusy(false);
    if (r.ok) onDone(r.value.done);
    else setProblem(r.problem);
  };
  return (
    <li className="wls-item">
      <div className="wls-row">
        <div className="wls-what">
          <b>{a.name}</b>
          <span>
            {a.role}, {a.area.join(" and ")} · <span className="w-num">{fmt(a.buildings)}</span> {a.buildings === 1 ? "building" : "buildings"}
          </span>
          <span>
            <span className="w-num">{fmt(a.today)}</span> today, <span className="w-num">{fmt(a.later)}</span> in the next six days
          </span>
        </div>
        <span className={`wls-chip ${CAL_CHIP[a.calendar.state]}`}>{calendarWords(a)}</span>
      </div>
      {a.calendar.state !== "connected" && canAct && (
        <div className="wn-pick">
          <button type="button" className={`wn-give${a.calendar.state === "linkSent" ? " is-second" : ""}`} disabled={busy} onClick={ask}>
            {a.calendar.state === "linkSent" ? "Ask again" : "Ask them to connect a calendar"}
            <small>The console sends {a.name} a link. Sarah cannot book them until they do.</small>
          </button>
        </div>
      )}
      {problem && <p className="wa-problem">{problem}</p>}
    </li>
  );
}

const INCOME: LeasingRules["income"][] = [2, 2.5, 3];
const DEPOSIT: LeasingRules["deposit"][] = [0.5, 1, 2];
const PETS: LeasingRules["pets"][] = ["yes", "cats", "no"];
const DEPOSIT_WORD = { 0.5: "Half a month", 1: "One month", 2: "Two months" } as const;
const PET_WORD = { yes: "Cats and dogs", cats: "Cats only", no: "No pets" } as const;

/** What Sarah tells callers it takes to rent here. Three choices, one tap each, then Save. */
function RulesBox({ rules, managerId, canAct, onDone }: { rules: LeasingRules; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ income: rules.income, deposit: rules.deposit, pets: rules.pets });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const save = async () => {
    setBusy(true);
    setProblem("");
    const r = await saveLeasingRules(managerId, draft).catch(failed);
    setBusy(false);
    if (!r.ok) return setProblem(r.problem);
    setEditing(false);
    onDone(r.value.done);
  };
  return (
    <section className="wls-box" aria-labelledby="wls-rules">
      <h2 id="wls-rules" className="w-head">
        What Sarah says it takes to rent
      </h2>
      {!editing ? (
        <>
          <ul className="wls-rules">
            <li>{RULE_WORDS.income(rules.income)}.</li>
            <li>{RULE_WORDS.deposit(rules.deposit)}.</li>
            <li>{RULE_WORDS.pets(rules.pets)}.</li>
          </ul>
          {rules.changed && <p className="wls-foot">{rules.changed}.</p>}
          {canAct && (
            <button
              type="button"
              className="wt-btn"
              onClick={() => {
                setDraft({ income: rules.income, deposit: rules.deposit, pets: rules.pets });
                setEditing(true);
              }}
            >
              Change what Sarah says
            </button>
          )}
        </>
      ) : (
        <div className="wls-form">
          <Choice legend="Monthly income, at least" value={draft.income} options={INCOME} word={(x) => `${x} times the rent`} onPick={(income) => setDraft({ ...draft, income })} />
          <Choice legend="Deposit" value={draft.deposit} options={DEPOSIT} word={(x) => DEPOSIT_WORD[x]} onPick={(deposit) => setDraft({ ...draft, deposit })} />
          <Choice legend="Pets" value={draft.pets} options={PETS} word={(x) => PET_WORD[x]} onPick={(pets) => setDraft({ ...draft, pets })} />
          <div className="wn-confirm-row">
            <button type="button" className="wn-give" disabled={busy} onClick={save}>
              {busy ? "Saving" : "Save"}
              <small>Sarah tells callers this from now on.</small>
            </button>
            <button type="button" className="wn-other" disabled={busy} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
          {problem && <p className="wa-problem">{problem}</p>}
        </div>
      )}
    </section>
  );
}

function Choice<T extends string | number>({ legend, value, options, word, onPick }: { legend: string; value: T; options: T[]; word: (x: T) => string; onPick: (x: T) => void }) {
  return (
    <fieldset className="wls-choice">
      <legend>{legend}</legend>
      <div role="radiogroup" aria-label={legend}>
        {options.map((o) => (
          <button key={String(o)} type="button" role="radio" aria-checked={o === value} onClick={() => onPick(o)}>
            {word(o)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** The homes Sarah can offer, building by building, biggest first. */
function HomesBox({ list, homes, buildings, movingIn }: { list: LeasingView["available"]; homes: number; buildings: number; movingIn: number }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <section className="wls-box" aria-labelledby="wls-homes">
      <h2 id="wls-homes" className="w-head">
        Homes Sarah offers
      </h2>
      <p className="wls-hint">
        <span className="w-num">{fmt(homes)}</span> {homes === 1 ? "home" : "homes"} for rent in <span className="w-num">{fmt(buildings)}</span> {buildings === 1 ? "building" : "buildings"}.{" "}
        {movingIn > 0 && (
          <>
            <span className="w-num">{fmt(movingIn)}</span> more {movingIn === 1 ? "has" : "have"} someone moving in.
          </>
        )}
      </p>
      <ul className="wls-list">
        {list.slice(0, shown).map((b) => (
          <li key={b.buildingId} className="wls-item">
            <div className="wls-row">
              <div className="wls-what">
                <b>{b.address}</b>
                <span>
                  {b.city ?? "City missing"} · {b.landlord}
                </span>
              </div>
              <OpenButton id={b.buildingId} address={b.address} />
            </div>
            <ul className="wls-homes">
              {b.homes.slice(0, 8).map((h, i) => (
                <li key={i}>
                  <b>{h.label ?? "The home"}</b> {h.beds} bed · <span className="w-num">{money(h.rent)}</span>
                  {h.showings > 0 && (
                    <>
                      {" "}
                      · <span className="w-num">{h.showings}</span> {h.showings === 1 ? "showing" : "showings"}
                    </>
                  )}
                </li>
              ))}
              {b.homes.length > 8 && <li>And {fmt(b.homes.length - 8)} more</li>}
            </ul>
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
