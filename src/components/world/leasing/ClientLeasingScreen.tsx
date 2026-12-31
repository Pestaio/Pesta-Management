"use client";

import { useState, useTransition } from "react";
import { askForTourFacts, saveLeasingMove, saveShowingTeam } from "@/lib/world/actions";
import { money } from "@/lib/world/dates";
import { inPeriod, PERIODS, type Period } from "@/lib/world/periods";
import type { LeadStatus } from "@/contracts/ops";
import { nextSteps, NO_SHOW_NOTE, OFFICE_STAGES, type MoveKind, type OfficeView, type ShowingTeam } from "@/lib/world/leasing-moves";
import type { ClientBooking, ClientLeasingView, ClientProspect, RentalHome } from "@/lib/world/model";
import { FACT_WORDS, factsInWords, missingFacts, moveInWords } from "@/lib/world/tour-facts";
import { fmt } from "../board/words";
import { openBuilding } from "../card/url";
import { CallIcon, Chip, DateFace, Empty, Face, Facts, PageHead, Panel, type Tone } from "../kit/Kit";
import { Row, Rows } from "../kit/Row";
import { Search, Seg, StatTabs, TabPane, useTab } from "../kit/Tabs";
import { CallPanel } from "./CallPanel";
import { whose } from "@/lib/world/model";

// Leasing in a client's World, read live from the voice console: the first page a client sees. Built from the page kit
// (src/components/world/kit): the numbers at the top are its parts, and one part shows at a time. Who to call back,
// every tour booked, every person looking for a home, the homes free to rent from the client's own sheet, and the team.
// Each call can be heard and read in place. Nothing here books, calls or texts anyone: the agents do that in the console.
// The company's own office (canChange) writes down what happened with each prospect: one Update button, then big
// plain choices.

const PAGE = 12;

// The chip shows the sheet's own Lead status word; only its colour is World's.
const STAGE_TONE: Record<LeadStatus, Tone> = {
  New: "wait",
  Contacted: "wait",
  "Tour booked": "navy",
  Toured: "good",
  Applied: "good",
  Approved: "good",
  "Lease signed": "good",
  Lost: "wait",
};

const stageOf = (p: ClientProspect): LeadStatus => p.office.stage ?? p.stage;

const TABS = ["call", "tours", "people", "homes", "team"] as const;

/** "Mon, Dec 21, 2:02 PM" gives a small date block: DEC over 21. */
function dayOf(when: string) {
  const m = /([A-Z][a-z]{2}) (\d{1,2})\b/.exec(when);
  return m ? <DateFace month={m[1]!} day={m[2]!} /> : null;
}

export function ClientLeasingScreen({ data, canChange = false }: { data: ClientLeasingView; canChange?: boolean }) {
  // What the office saved on this page, on top of what the page loaded with.
  const [saved, setSaved] = useState<Record<string, OfficeView>>({});
  // Kept here, not in the Team part: that part is taken away when another one opens, and what was saved must stay.
  const [showing, setShowing] = useState(data.showing);
  const [period, setPeriod] = useState<Period>("all");
  const all = { ...data, prospects: data.prospects.map((p) => (saved[p.key] ? { ...p, office: saved[p.key]! } : p)) };
  // The time filter counts tours and people looking. Who to call back and the homes for rent are about now, so they stay.
  const d = { ...all, bookings: inPeriod(all.bookings, period, data.now), prospects: inPeriod(all.prospects, period, data.now) };
  const words = PERIODS.find((x) => x.key === period)!.words;
  const after = d.bookings.filter((b) => b.afterHours).length;
  const free = d.forRent ? d.forRent.buildings.reduce((n, b) => n + b.homes.length, 0) : d.homes ? d.homes.length : null;
  // A visit the office closed on this page leaves the list at once, by the same rule the server uses (withOffice).
  const visits = d.toSchedule
    .map((v) => (saved[v.saveAs] ? { ...v, office: saved[v.saveAs]! } : v))
    .filter((v) => !(v.office.stage && v.office.stageAt && Date.parse(v.office.stageAt) >= v.at));
  const waiting = all.prospects.filter((p) => p.wantsVisit && !p.office.stage);
  const extra = waiting.filter((p) => !d.toSchedule.some((v) => v.name === p.name || v.saveAs === p.key));
  const toDo = visits.length + extra.length;
  const canClose = canChange && d.saving.on && !d.saving.problem;
  const [tab, setTab] = useTab(TABS, toDo > 0 ? "call" : "tours");
  const leasingAgent = d.agent ?? "Your leasing agent";
  const since = words ? ` ${words}` : d.bookingsSince ? ` since ${d.bookingsSince}` : " so far";
  return (
    <div className="wpk wls2">
      <datalist id="wls-showers">
        {showing.people.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <PageHead
        kicker={`${d.client} · Leasing`}
        title="Leasing"
        lede={
          d.bookings.length > 0 ? (
            <>
              {leasingAgent} booked <b className="w-num">{fmt(d.bookings.length)}</b> {d.bookings.length === 1 ? "tour" : "tours"}
              {since}
              {after > 0 ? (
                <>
                  , <span className="w-num">{fmt(after)}</span> of them {d.hoursUsual ? "outside weekdays 9 AM to 6 PM" : "while your office was closed"}
                </>
              ) : null}
              . {leasingAgent} answers everyone looking for a home, day and night.
            </>
          ) : all.bookings.length > 0 ? (
            <>No tours booked {words}. {leasingAgent} answers everyone looking for a home, day and night.</>
          ) : (
            <>{leasingAgent} answers everyone looking for a home, day and night.</>
          )
        }
        tools={<Seg label="Show tours and people from" options={PERIODS.map((x) => ({ key: x.key, label: x.label }))} value={period} onChange={setPeriod} />}
      />
      <StatTabs
        label="Leasing"
        open={tab}
        onOpen={setTab}
        tabs={[
          { key: "call", label: "To call back", n: toDo, tone: "hot" },
          { key: "tours", label: "Tours booked", n: d.bookings.length },
          { key: "people", label: "People looking", n: d.prospects.length },
          { key: "homes", label: "Homes for rent", n: free, sub: d.forRentProblem ? "Could not be read" : "Not linked", small: true },
          { key: "team", label: "Agents answering", n: d.team.filter((a) => a.live).length, small: true },
        ]}
      />
      <TabPane k={tab}>
        {tab === "call" && <DoNow visits={visits} wants={extra} read={d.toScheduleRead} canClose={canClose} onSaved={(key, v) => setSaved((x) => ({ ...x, [key]: v }))} />}
        {tab === "tours" && <BookingsBox key={period} d={d} words={words} canAsk={canChange && d.saving.on && !d.saving.problem} />}
        {tab === "people" && (
          <ProspectsBox key={period} list={d.prospects} span={words ? null : d.span} words={words} zone={d.zone} saving={d.saving} canChange={canChange} onSaved={(key, v) => setSaved((x) => ({ ...x, [key]: v }))} />
        )}
        {tab === "homes" && <ForRentBox d={d} />}
        {tab === "team" && (
          <div className="wpk-cols is-even">
            <TeamBox d={d} team={showing} setTeam={setShowing} />
            <FactsBox facts={d.facts} agent={d.agent} />
          </div>
        )}
      </TabPane>
    </div>
  );
}

function OpenButton({ id, address }: { id: string; address: string }) {
  return (
    <button type="button" className="wpk-btn" aria-label={`Open ${address}`} onClick={() => openBuilding(id)}>
      Open the building
    </button>
  );
}

/** The button that opens the office's own phone to call the person back. World itself calls nobody. */
function CallBack({ tel, phone, name }: { tel: string | null; phone: string | null; name: string }) {
  if (!tel) return null;
  return (
    <a className="wpk-btn is-main" href={tel} aria-label={`Call ${name} back on ${phone ?? "their number"}`}>
      Call back <span className="w-num">{phone}</span>
    </a>
  );
}

const callLabel = (name: string, phone: string | null) => `Call ${name} back on ${phone ?? "their number"}`;

/** What only a person can do: people who want to see a home and are waiting for a time. */
function DoNow({ visits, wants, read, canClose, onSaved }: { visits: ClientLeasingView["toSchedule"]; wants: ClientProspect[]; read: boolean; canClose: boolean; onSaved: (key: string, v: OfficeView) => void }) {
  const n = visits.length + wants.length;
  const [said, setSaid] = useState("");
  const done = (key: string, v: OfficeView, words: string) => {
    setSaid(words);
    onSaved(key, v);
  };
  return (
    <Panel
      id="wls-do"
      flat
      title="Call them back"
      count={n}
      hint={canClose ? "They want to see a home. Call them and pick a time together. Then tap their name and say how it went." : "They want to see a home. Call them and pick a time together."}
    >
      {!read && <p className="wpk-hint">Some could not be read from the voice console just now. Reload the page in a minute.</p>}
      <p className="wls-up-said wls-do-said" role="status">{said}</p>
      {n === 0 ? (
        <Empty>Nobody is waiting for a call. Everyone who wanted a visit has a time.</Empty>
      ) : (
        <Rows label="People to call back">
          {visits.map((v) => (
            <Row
              key={v.key}
              face={<Face name={v.name} />}
              title={v.name}
              meta={
                <>
                  Asked <span className="w-num">{v.when}</span>
                  {v.where ? ` · ${v.where}` : ""}
                </>
              }
              snippet={v.what}
              side={<CallBack tel={v.callBack} phone={v.phone} name={v.name} />}
            >
              {canClose && <CalledBack who={v.name} saveAs={v.saveAs} seen={v.office.stageAt} onDone={done} />}
              <Clamp text={v.what} />
              {v.callId && (
                <div className="wpk-btns">
                  <CallPanel callId={v.callId} who={v.name} />
                </div>
              )}
            </Row>
          ))}
          {wants.map((p) => (
            <Row
              key={p.key}
              face={<Face name={p.name} />}
              title={p.name}
              meta={
                <>
                  Called <span className="w-num">{p.when}</span>
                  {p.address ? ` · about ${p.address}` : ""}
                </>
              }
              snippet={p.asked}
              side={<CallBack tel={p.callBack} phone={p.phone} name={p.name} />}
            >
              {canClose && <CalledBack who={p.name} saveAs={p.key} seen={p.office.stageAt} onDone={done} />}
              <Clamp text={p.asked} />
              <div className="wpk-btns">
                <CallPanel callId={p.callId} who={p.name} />
              </div>
            </Row>
          ))}
        </Rows>
      )}
    </Panel>
  );
}

/** After the office called the person back, one tap says how it went and takes them off the list: a time was picked
 *  (the sheet's "Tour booked") or they talked and no tour is wanted (the sheet's "Contacted"). Kept in World as a
 *  leasing move; the message in the voice console stays as it is, and World never writes to the console. */
function CalledBack({ who, saveAs, seen, onDone }: { who: string; saveAs: string; seen: string | null; onDone: (key: string, v: OfficeView, words: string) => void }) {
  const [busy, start] = useTransition();
  const [said, setSaid] = useState("");
  const key = saveAs.replace(/[^A-Za-z0-9_-]/g, "");
  const save = (stage: "Tour booked" | "Contacted", words: string) =>
    start(async () => {
      setSaid("Saving…");
      const r = await saveLeasingMove(key, "stage", stage, seen).catch(() => null);
      if (!r) return setSaid("That did not save. Check your internet and try again.");
      if (!r.ok) return setSaid(r.problem);
      onDone(saveAs, r.value, words);
    });
  return (
    <div className="wls-up" role="group" aria-label={`How the call with ${who} went`}>
      <h3 className="wls-up-h">Called them? How did it go?</h3>
      <div className="wls-up-steps">
        <button type="button" className="wls-step" disabled={busy} onClick={() => save("Tour booked", `Saved: ${who} has a tour time.`)}>
          Tour set
        </button>
        <button type="button" className="wls-step is-quiet" disabled={busy} onClick={() => save("Contacted", `Saved: ${who} was called, no tour.`)}>
          Done, no tour
        </button>
      </div>
      <p className="wls-up-said wls-do-said" role="status">{said}</p>
    </div>
  );
}

/** Every tour booked, newest first: the day of the call, who, for what, and the day they chose. */
function BookingsBox({ d, words, canAsk }: { d: ClientLeasingView; words: string; canAsk: boolean }) {
  const [shown, setShown] = useState(PAGE);
  const [q, setQ] = useState("");
  const list = q.trim() ? d.bookings.filter((b) => `${b.who} ${b.what} ${b.address ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) : d.bookings;
  const usual = d.hoursUsual === true;
  const agent = d.agent ?? "The leasing agent";
  const short = d.factsSent ? d.bookings.filter((b) => missingFacts(b.facts).length > 0).length : 0;
  return (
    <Panel flat
      id="wls-tours"
      title="Tours booked"
      count={d.bookings.length}
      hint={
        <>
          {words ? `Every one ${words}.` : d.bookingsSince ? `Every one since the first call, ${d.bookingsSince}.` : "Every one so far."} The person chose a day and time; your team confirms it.{" "}
          {!d.factsSent
            ? "The voice console does not send the four tour facts yet (move in, budget, pets and which home). Each tour shows them once it does."
            : short > 0
              ? `${fmt(short)} ${short === 1 ? "tour is" : "tours are"} missing facts. Tap one to see which.`
              : d.bookings.length > 0
                ? `${agent} had all four facts for every tour.`
                : ""}
        </>
      }
      tools={d.bookings.length > 6 ? <Search value={q} onChange={setQ} label="Find a tour" placeholder="Name or building" /> : undefined}
    >
      {!d.bookingsRead ? (
        <Empty>The tours could not be read from the voice console just now. Reload the page in a minute.</Empty>
      ) : list.length === 0 ? (
        <Empty>{q ? "No tour matches that." : words ? `No tour booked ${words}.` : "No tour booked yet. Each one the agents book shows here."}</Empty>
      ) : (
        <Rows label="Tours booked">
          {list.slice(0, shown).map((b) => (
            <Booking key={b.key} b={b} usual={usual} facts={d.factsSent} agent={agent} canAsk={canAsk} />
          ))}
        </Rows>
      )}
      {list.length > shown && (
        <button type="button" className="wpk-btn wpk-more" onClick={() => setShown(shown + PAGE * 2)}>
          Show more ({fmt(list.length - shown)} left)
        </button>
      )}
      {!d.bookingsComplete && <p className="wpk-hint">Older tours are still coming in from the voice console. Reload the page in a minute to see them all.</p>}
    </Panel>
  );
}

function Booking({ b, usual, facts, agent, canAsk }: { b: ClientBooking; usual: boolean; facts: boolean; agent: string; canAsk: boolean }) {
  const missing = missingFacts(b.facts);
  return (
    <Row
      face={dayOf(b.came) ?? <Face name={b.who} />}
      title={b.who}
      chips={
        b.afterHours || facts ? (
          <>
            {b.afterHours && <Chip tone="hot">{usual ? "Outside 9 to 6" : "After hours"}</Chip>}
            {facts && missing.length > 0 && <Chip tone="wait">{missing.length === 1 ? "1 fact missing" : `${missing.length} facts missing`}</Chip>}
          </>
        ) : undefined
      }
      meta={b.what}
      aside={
        <>
          <small>Day chosen</small>
          <b>{b.when ?? "Not given"}</b>
        </>
      }
      side={<CallIcon tel={b.callBack} label={callLabel(b.who, b.phone)} />}
    >
      <Facts
        items={[
          { k: "Call came in", v: <span className="w-num">{b.came}</span> },
          { k: "Day and time chosen", v: b.when ?? "Not given" },
          ...(b.agent ? [{ k: "Booked by", v: b.agent }] : []),
          ...(b.phone ? [{ k: "Phone", v: <span className="w-num">{b.phone}</span> }] : []),
        ]}
      />
      {facts && <TourFacts b={b} agent={agent} missing={missing} canAsk={canAsk} />}
      <div className="wpk-btns">
        <CallBack tel={b.callBack} phone={b.phone} name={b.who} />
        <CallPanel callId={b.callId} who={b.who} />
        {b.buildingId && <OpenButton id={b.buildingId} address={b.address ?? "the building"} />}
      </div>
    </Row>
  );
}

/** The four facts the agent had before the tour: when they move in, their budget, pets, and which home. */
function TourFacts({ b, agent, missing, canAsk }: { b: ClientBooking; agent: string; missing: ReturnType<typeof missingFacts>; canAsk: boolean }) {
  const f = b.facts;
  const not = <span className="wls-nofact">Not known yet</span>;
  const who = agent === "The leasing agent" ? "the leasing agent" : agent;
  const [asked, setAsked] = useState<string | null>(b.factsAsked);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const first = b.who.split(" ")[0] || "them";
  const ask = async () => {
    setBusy(true);
    setProblem("");
    const r = await askForTourFacts(b.callId, missing).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(false);
    if (r.ok) setAsked(new Date(r.value.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
    else setProblem(r.problem);
  };
  return (
    <div className="wls-facts">
      <h3 className="wpk-h3">What {who} knew before the tour</h3>
      <Facts
        items={[
          { k: FACT_WORDS.moveIn.label, v: f.moveIn ? <span className="w-num">{moveInWords(f.moveIn)}</span> : not },
          { k: FACT_WORDS.budget.label, v: f.budget !== null ? <><span className="w-num">{money(f.budget)}</span> a month</> : not },
          { k: FACT_WORDS.pets.label, v: f.pets ?? not },
          { k: FACT_WORDS.home.label, v: f.home ?? not },
        ]}
      />
      {missing.length > 0 &&
        (asked ? (
          <p className="wpk-hint" role="status">
            Your office asked {who} to find out on <span className="w-num">{asked}</span>. {agent} gets in touch with {first} before the tour, once the voice console picks it up.
          </p>
        ) : (
          <>
            <p className="wpk-hint">
              Not known yet: {factsInWords(missing)}.{canAsk ? "" : " Ask about it when your team confirms the tour."}
            </p>
            {canAsk && (
              <div className="wpk-btns">
                <button type="button" className="wpk-btn is-main" disabled={busy} onClick={ask}>
                  {busy ? "Asking..." : `Ask ${who} to find out`}
                </button>
              </div>
            )}
            {problem && <p className="wa-problem" role="alert">{problem}</p>}
          </>
        ))}
    </div>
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
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<LeadStatus | "all" | "visit">("all");
  // The person just updated stays in the list, even when their new stage no longer fits the choice above it.
  const [kept, setKept] = useState<string | null>(null);
  const canSave = canChange && saving.on && !saving.problem;
  const stages = [...new Set(list.map(stageOf))];
  const visits = list.filter((p) => p.wantsVisit && !p.office.stage).length;
  const needle = q.trim().toLowerCase();
  const shownList = list.filter(
    (p) =>
      p.key === kept ||
      (stage === "all" || (stage === "visit" ? p.wantsVisit && !p.office.stage : stageOf(p) === stage)) &&
        (!needle || `${p.name} ${p.address ?? ""} ${p.asked} ${p.phone ?? ""}`.toLowerCase().includes(needle)),
  );
  return (
    <Panel flat
      id="wls-people"
      title="People looking for a home"
      count={list.length}
      hint={list.length ? <>Newest first{words ? `, ${words}` : span ? `, ${span}` : ""}.{canSave && " Open a person and tap Update to write down what happened."}</> : undefined}
    >
      {canChange && !saving.on && <p className="wpk-hint">Saving your updates is not switched on yet. Ask the Pesta team.</p>}
      {saving.problem && <p className="wpk-hint">{saving.problem}</p>}
      {list.length > 0 && (
        <div className="wpk-tools">
          <Search value={q} onChange={(v) => { setKept(null); setQ(v); }} label="Find a person" placeholder="Name, building or phone" />
          {stages.length > 1 || visits ? (
            <Seg
              label="Show"
              value={stage}
              onChange={(s) => { setKept(null); setStage(s); }}
              options={[
                { key: "all" as const, label: "All", n: list.length },
                ...(visits ? [{ key: "visit" as const, label: "Wants a visit", n: visits }] : []),
                ...stages.map((s) => ({ key: s, label: s, n: list.filter((p) => stageOf(p) === s).length })),
              ]}
            />
          ) : null}
        </div>
      )}
      {list.length === 0 ? (
        <Empty>{words ? `No one looking for a home called ${words}.` : "No one looking for a home has called yet."}</Empty>
      ) : shownList.length === 0 ? (
        <Empty>Nobody matches that.</Empty>
      ) : (
        <Rows label="People looking for a home">
          {shownList.slice(0, shown).map((p) => (
            <Prospect key={p.key} p={p} zone={zone} canSave={canSave} onSaved={(v) => { setKept(p.key); onSaved(p.key, v); }} />
          ))}
        </Rows>
      )}
      {shownList.length > shown && (
        <button type="button" className="wpk-btn wpk-more" onClick={() => setShown(shown + PAGE * 2)}>
          Show more ({fmt(shownList.length - shown)} left)
        </button>
      )}
    </Panel>
  );
}

function Prospect({ p, zone, canSave, onSaved }: { p: ClientProspect; zone: string; canSave: boolean; onSaved: (v: OfficeView) => void }) {
  const [upd, setUpd] = useState(false);
  const stage = stageOf(p);
  return (
    <Row
      face={<Face name={p.name} />}
      title={p.name}
      chips={
        <>
          <Chip tone={STAGE_TONE[stage]}>{stage}</Chip>
          {p.wantsVisit && !p.office.stage && <Chip tone="hot">Wants a visit</Chip>}
        </>
      }
      meta={
        <>
          <span className="w-num">{p.when}</span>
          {p.calls > 1 ? ` · called ${p.calls} times` : ""}
          {p.agent ? ` · talked to ${p.agent}` : ""}
        </>
      }
      snippet={p.asked}
      side={<CallIcon tel={p.callBack} label={callLabel(p.name, p.phone)} />}
    >
      <Clamp text={p.asked} />
      {(p.tour || p.office.shownBy || p.address || p.phone) && (
        <Facts
          items={[
            ...(p.tour ? [{ k: "Tour", v: p.tour }] : p.address ? [{ k: "About", v: p.address }] : []),
            ...(p.office.shownBy ? [{ k: "Shows the home", v: p.office.shownBy }] : []),
            ...(p.phone ? [{ k: "Phone", v: <span className="w-num">{p.phone}</span> }] : []),
          ]}
        />
      )}
      {p.office.notes.length > 0 && <Notes notes={p.office.notes} zone={zone} />}
      <div className="wpk-btns">
        <CallBack tel={p.callBack} phone={p.phone} name={p.name} />
        <CallPanel callId={p.callId} who={p.name} />
        {p.buildingId && <OpenButton id={p.buildingId} address={p.address ?? "the building"} />}
        {canSave && (
          <button type="button" className="wpk-btn" aria-expanded={upd} aria-controls={`wls-up-${p.key}`} onClick={() => setUpd(!upd)}>
            {upd ? "Close" : "Update"}
          </button>
        )}
      </div>
      {canSave && upd && <Updater p={p} stage={stage} onSaved={onSaved} />}
    </Row>
  );
}

const bedWords = (beds: number | null, baths: number | null, sqft: number | null) =>
  [beds === null ? null : beds === 0 ? "Studio" : `${beds} bed`, baths === null || baths <= 0 ? null : `${baths} bath`, sqft ? `${fmt(sqft)} sq ft` : null].filter(Boolean).join(" · ");

/** The homes free to rent, by building, from the client's own sheet (or its property system). */
function ForRentBox({ d }: { d: ClientLeasingView }) {
  return (
    <Panel flat
      id="wls-rent"
      title="Homes for rent"
      count={d.forRent ? d.forRent.buildings.reduce((n, b) => n + b.homes.length, 0) : d.homes ? d.homes.length : null}
      hint={d.forRent ? <>From your homes for rent sheet, read live: the same list {d.agent ?? "the leasing agent"} quotes from. Prices are what callers hear.</> : undefined}
    >
      {d.forRent ? (
        <div className="wlr-grid">
          {d.forRent.buildings.map((b, i) => (
            <RentBuilding key={`${b.name ?? "b"}-${i}`} b={b} twoPrices={d.forRent!.twoPrices} />
          ))}
        </div>
      ) : d.forRentProblem ? (
        <Empty>{d.forRentProblem}</Empty>
      ) : d.homes && d.homes.length ? (
        <Rows label="Homes for rent">
          {d.homes.map((h) => (
            <Row
              key={`${h.buildingId}-${h.home}`}
              face={<Face name={h.address} small />}
              title={`${h.home}, ${h.address}`}
              meta={bedWords(h.beds, h.baths, h.sizeSqFt) || "Size not in the data"}
              aside={h.rent ? <b className="w-num">{money(h.rent)}</b> : <small>Rent not in the data</small>}
              side={<OpenButton id={h.buildingId} address={h.address} />}
            />
          ))}
        </Rows>
      ) : (
        <Empty>Your homes for rent sheet is not linked to World yet. The Pesta team links it, and every free home shows here.</Empty>
      )}
    </Panel>
  );
}

function RentBuilding({ b, twoPrices }: { b: NonNullable<ClientLeasingView["forRent"]>["buildings"][number]; twoPrices: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? b.homes : b.homes.slice(0, 6);
  return (
    <div className="wlr">
      <div className="wlr-top">
        <div>
          <h3 className="wlr-name">{b.name ?? "Your building"}</h3>
          <p className="wlr-sub">
            <span className="w-num">{fmt(b.homes.length)}</span> free of <span className="w-num">{fmt(b.onSheet)}</span> on the list
            {b.address ? ` · ${b.address}` : ""}
          </p>
        </div>
        {b.buildingId && (
          <button type="button" className="wpk-btn" aria-label={`Open ${b.name ?? b.address ?? "the building"}`} onClick={() => openBuilding(b.buildingId!)}>
            Open
          </button>
        )}
      </div>
      {b.homes.length === 0 ? (
        <Empty>Nothing free here right now.</Empty>
      ) : (
        <ul className="wlr-list">
          {shown.map((h, i) => (
            <RentHome key={`${h.unit ?? i}`} h={h} twoPrices={twoPrices} />
          ))}
        </ul>
      )}
      {b.homes.length > 6 && (
        <button type="button" className="wpk-btn is-quiet" aria-expanded={all} onClick={() => setAll(!all)}>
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
        <b>{h.unit ? `Unit ${h.unit}` : "No unit number"}</b>
        <span>{bedWords(h.beds, h.baths, h.sqft) || "Size not on the sheet"}</span>
        <span className="wlr-tags">
          {h.ready ? <Chip tone={h.ready === "Now" ? "good" : "wait"}>{h.ready === "Now" ? "Ready now" : `Ready ${h.ready}`}</Chip> : <small className="wlr-noready">Ready date not on the sheet</small>}
          {h.special && (
            <Chip tone="hot" title={h.special}>
              Special: {h.special.length > 48 ? `${h.special.slice(0, 46)}...` : h.special}
            </Chip>
          )}
        </span>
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
    </li>
  );
}

/** Who works on leasing: the agents in the console (live or not), the people who show homes, and the calendar. */
function TeamBox({ d, team, setTeam }: { d: ClientLeasingView; team: ShowingTeam; setTeam: (t: ShowingTeam) => void }) {
  const showers = new Map<string, number>();
  for (const p of d.prospects) if (p.office.shownBy) showers.set(p.office.shownBy, (showers.get(p.office.shownBy) ?? 0) + 1);
  const names = [...team.people, ...[...showers.keys()].filter((n) => !team.people.some((x) => x.toLowerCase() === n.toLowerCase()))];
  const connected = d.detailsRead && d.calendar.connected;
  const agent = d.agent ?? "The leasing agent";
  return (
    <Panel id="wls-team" title="Your leasing team">

      <h3 className="wpk-h3">Who shows the homes</h3>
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

      <h3 className="wpk-h3">Agents in the voice console</h3>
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

      <h3 className="wpk-h3">Showing calendar</h3>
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
        <a className="wpk-btn is-main" href={d.consoleUrl} target="_blank" rel="noreferrer">
          {connected ? "Change it in the voice console" : "Connect it in the voice console"}
        </a>
      )}
    </Panel>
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
  const save = (nextPeople: string[], nextOwner: string | null, done: string, after?: () => void) =>
    start(async () => {
      setSaid("Saving…");
      const r = await saveShowingTeam(nextPeople, nextOwner).catch(() => null);
      if (!r) return setSaid("That did not save. Check your internet and try again.");
      if (!r.ok) return setSaid(r.problem);
      onSaved(r.value);
      setSaid(done);
      after?.();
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
                  <input type="radio" name="wlt-owner-pick" checked={owner === n} disabled={busy} onChange={() => save(people, n, `Saved: the calendar is ${whose(n)}.`)} />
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
          save([...people, who], owner, `Saved: ${who} shows homes.`, () => setAdd(""));
        }}
      >
        <label htmlFor="wlt-add">Add a person who shows homes</label>
        <input id="wlt-add" className="wls-in" value={add} readOnly={busy} maxLength={80} autoComplete="off" placeholder="Their name" onChange={(e) => setAdd(e.target.value)} />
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
    <Panel id="wls-facts" title={`What ${agent ?? "the leasing agent"} tells callers`} hint="From your fact sheets in the voice console. Tap one to read it.">
      {facts.length === 0 ? (
        <Empty>The voice console has no fact sheet about renting here yet.</Empty>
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
    </Panel>
  );
}
