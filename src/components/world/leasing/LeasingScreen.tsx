"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { actOnShowing, askForCalendar, saveLeasingRules } from "@/lib/world/actions";
import { money } from "@/lib/world/dates";
import { FACT_WORDS, factsInWords, missingFacts, moveInWords } from "@/lib/world/tour-facts";
import { CALENDAR_WORD, CHANNEL_LABEL, RULE_WORDS, type LeadView, type LeasingRules, type LeasingView, type ShowingAgent, type ShowingView } from "@/lib/world/model";
import { fmt } from "../board/words";
import { openBuilding } from "../card/url";
import { Chip, Empty, Face, Facts, PageHead, Panel, TimeFace } from "../kit/Kit";
import { Row, Rows } from "../kit/Row";
import { useSaving } from "../kit/use-saving";
import { Search, Seg, StatTabs, TabPane, useTab } from "../kit/Tabs";

// Leasing: people looking for a home reach Sarah from outside (the website chat, the phone line, email, text). Sarah
// answers and books each showing in the calendar of whoever shows the home. Built from the page kit
// (src/components/world/kit): the numbers at the top are its parts, one part shows at a time, and what only a person
// can do comes first.

const PAGE = 10;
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

const TABS = ["needs", "today", "week", "asked", "homes", "team"] as const;

export function LeasingScreen({ data: d, canAct }: { data: LeasingView; canAct: boolean }) {
  const router = useRouter();
  const [said, setSaid] = useState("");
  const saidRef = useRef<HTMLParagraphElement>(null);
  useActed(() => router.refresh());
  const [tab, setTab] = useTab(TABS, d.needs.length > 0 ? "needs" : "today");
  const done = (words: string) => {
    setSaid(words);
    router.refresh();
    window.dispatchEvent(new CustomEvent("w-acted", { detail: "leasing" }));
    requestAnimationFrame(() => saidRef.current?.focus());
  };
  const noCalendar = d.agents.filter((a) => a.calendar.state !== "connected").length;

  return (
    <div className="wpk">
      <PageHead
        kicker={d.manager}
        title="Leasing"
        lede="Sarah answers everyone looking for a home, day and night: what is open, the rent, and what it takes to rent here. She books each showing in the calendar of whoever shows the home."
      />
      <StatTabs
        label="Leasing"
        open={tab}
        onOpen={setTab}
        tabs={[
          { key: "needs", label: "Nobody to show", n: d.needs.length, tone: "hot" },
          { key: "today", label: "Showings today", n: d.today.length },
          { key: "week", label: "Next six days", n: d.later.length },
          { key: "asked", label: "Asked, no showing", n: d.leads.length },
          { key: "homes", label: "Homes for rent", n: d.forRent, small: true },
          { key: "team", label: "Who shows homes", n: noCalendar ? noCalendar : d.agents.length, tone: noCalendar ? "hot" : undefined, small: true },
        ]}
      />
      {said && (
        <p ref={saidRef} tabIndex={-1} className="wpk-said" role="status">
          {said}
        </p>
      )}
      <TabPane k={tab}>
        {tab === "needs" && <NeedsBox list={d.needs} managerId={d.managerId} canAct={canAct} onDone={done} />}
        {tab === "today" && <TodayBox list={d.today} managerId={d.managerId} canAct={canAct} onDone={done} />}
        {tab === "week" && <LaterBox list={d.later} managerId={d.managerId} canAct={canAct} onDone={done} />}
        {tab === "asked" && <LeadsBox list={d.leads} />}
        {tab === "homes" && <HomesBox list={d.available} homes={d.forRent} buildings={d.available.length} movingIn={d.movingIn} />}
        {tab === "team" && (
          <div className="wpk-cols">
            <AgentsBox list={d.agents} managerId={d.managerId} canAct={canAct} onDone={done} />
            <RulesBox rules={d.rules} managerId={d.managerId} canAct={canAct} onDone={done} />
          </div>
        )}
      </TabPane>
    </div>
  );
}

function where(s: Pick<ShowingView, "home" | "address">) {
  return s.home ? `${s.home}, ${s.address}` : s.address;
}

function OpenButton({ id, address }: { id: string; address: string }) {
  return (
    <button type="button" className="wpk-btn" aria-label={`Open ${address}`} onClick={() => openBuilding(id)}>
      Open the building
    </button>
  );
}

function More({ left, onMore }: { left: number; onMore: () => void }) {
  return left > 0 ? (
    <button type="button" className="wpk-btn wpk-more" onClick={onMore}>
      Show more ({fmt(left)} left)
    </button>
  ) : null;
}

/** Showings Sarah could not book. Each one gets its best choice as one button on the row. */
function NeedsBox({ list, managerId, canAct, onDone }: { list: ShowingView[]; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const [shown, setShown] = useState(PAGE);
  // When every row has the same reason, it is said once on top instead of on every row.
  const same = list.length > 1 && list.every((s) => s.why === list[0]!.why) ? list[0]!.why : null;
  return (
    <Panel id="wls-needs" flat title="Showings nobody can do" count={list.length} hint={`${same ? same.replace(/ it\.$/, " these.") : "Sarah could not book these."} Pick who shows each home, and Sarah books it in their calendar and tells the visitor.`}>
      {list.length === 0 ? (
        <Empty>Every showing has someone to do it.</Empty>
      ) : (
        <Rows label="Showings nobody can do">
          {list.slice(0, shown).map((s) => (
            <NeedRow key={s.key} s={s} quiet={same !== null} managerId={managerId} canAct={canAct} onDone={onDone} />
          ))}
        </Rows>
      )}
      <More left={list.length - shown} onMore={() => setShown(shown + PAGE * 2)} />
    </Panel>
  );
}

function NeedRow({ s, quiet, managerId, canAct, onDone }: { s: ShowingView; quiet: boolean; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const save = useSaving(s);
  const busy = save.busy;
  const [problem, setProblem] = useState("");
  const choices = canAct ? (s.choices ?? []) : [];
  const give = async (name: string) => {
    save.begin();
    setProblem("");
    const r = await actOnShowing(managerId, s.key, "give", name).catch(failed);
    if (!r.ok) {
      save.failed();
      return setProblem(r.problem);
    }
    save.saved();
    onDone(r.value.done);
  };
  const first = choices[0];
  return (
    <Row
      face={<TimeFace time={s.time} />}
      title={where(s)}
      chips={
        <>
          <Chip tone="hot">{s.dayWord}</Chip>
          <FactsChip s={s} />
        </>
      }
      meta={`For ${s.prospect}`}
      snippet={quiet ? undefined : s.why}
      side={
        first ? (
          <button type="button" className="wpk-btn is-main" disabled={busy} onClick={() => give(first.name)}>
            {first.label ?? `Give it to ${first.name}`}
          </button>
        ) : undefined
      }
      alert={problem}
    >
      {!quiet && <p>{s.why}</p>}
      {first?.note && (
        <p className="wpk-hint">
          {first.name}: {first.note}
        </p>
      )}
      {choices.length > 1 && (
        <>
          <h3 className="wpk-h3">Or someone else</h3>
          <div className="wpk-btns">
            {choices.slice(1).map((c) => (
              <button key={c.name} type="button" className="wpk-btn" disabled={busy} title={c.note} onClick={() => give(c.name)}>
                {c.label ?? `Give it to ${c.name}`}
              </button>
            ))}
          </div>
        </>
      )}
      {canAct && choices.length === 0 && <p className="wpk-hint">Nobody in this town has a calendar Sarah can book. Ask a showing agent to connect one.</p>}
      <TourFactsBox s={s} managerId={managerId} canAct={canAct} onDone={onDone} />
      <div className="wpk-btns">
        <OpenButton id={s.buildingId} address={s.address} />
      </div>
    </Row>
  );
}

const STATE_WORD = { booked: "Booked", came: "Came", noShow: "Did not come", cancelled: "Cancelled", needsAgent: "Nobody yet" } as const;
const STATE_TONE = { booked: "navy", came: "good", noShow: "crit", cancelled: "wait", needsAgent: "hot" } as const;

/** Today, by who shows the homes, so each showing agent sees their own day. */
function TodayBox({ list, managerId, canAct, onDone }: { list: ShowingView[]; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const byAgent = new Map<string, ShowingView[]>();
  for (const s of list) {
    const k = s.agent?.name ?? "Nobody yet";
    byAgent.set(k, [...(byAgent.get(k) ?? []), s]);
  }
  const toAsk = list.filter((s) => s.past && s.state === "booked").length;
  return (
    <Panel
      id="wls-today"
      flat
      title="Showings today"
      count={list.length}
      hint={list.length ? (toAsk > 0 ? `${fmt(toAsk)} ${toAsk === 1 ? "showing has" : "showings have"} gone by with no word yet. Tap whether the visitor came, and Sarah follows up.` : "Each showing agent's day, by time.") : undefined}
    >
      {list.length === 0 && <Empty>No showings today.</Empty>}
      {[...byAgent.entries()].map(([agent, rows]) => (
        <div key={agent} className="wpk-group">
          <h3 className="wpk-h3">
            {agent}
            <span className="w-num">
              {fmt(rows.length)} {rows.length === 1 ? "showing" : "showings"}
            </span>
          </h3>
          <Rows>
            {rows.map((s) => (
              <TodayRow key={s.key} s={s} managerId={managerId} canAct={canAct} onDone={onDone} />
            ))}
          </Rows>
        </div>
      ))}
    </Panel>
  );
}

function TodayRow({ s, managerId, canAct, onDone }: { s: ShowingView; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const save = useSaving(s);
  const busy = save.busy;
  const [problem, setProblem] = useState("");
  const ask = s.past && s.state === "booked";
  const act = async (action: "came" | "noShow") => {
    save.begin();
    setProblem("");
    const r = await actOnShowing(managerId, s.key, action).catch(failed);
    if (!r.ok) {
      save.failed();
      return setProblem(r.problem);
    }
    save.saved();
    onDone(r.value.done);
  };
  return (
    <Row
      face={<TimeFace time={s.time} />}
      title={where(s)}
      chips={
        <>
          {ask ? <Chip tone="hot">No word yet</Chip> : s.applied ? <Chip tone="good">Applied</Chip> : s.state !== "booked" ? <Chip tone={STATE_TONE[s.state]}>{STATE_WORD[s.state]}</Chip> : null}
          <FactsChip s={s} />
        </>
      }
      meta={
        <>
          {s.prospect}
          {s.beds !== null && s.rent !== null && (
            <>
              {" "}
              · {s.beds} bed · <span className="w-num">{money(s.rent)}</span>
            </>
          )}
        </>
      }
      side={
        ask && canAct ? (
          <span className="wpk-btns" role="group" aria-label={`Did ${s.prospect} come?`}>
            <button type="button" className="wpk-btn is-main" disabled={busy} onClick={() => act("came")}>
              Came
            </button>
            <button type="button" className="wpk-btn" disabled={busy} onClick={() => act("noShow")}>
              Did not come
            </button>
          </span>
        ) : undefined
      }
      alert={problem}
    >
      <TourFactsBox s={s} managerId={managerId} canAct={canAct} onDone={onDone} />
    </Row>
  );
}

/** The next six days, one day at a time. */
function LaterBox({ list, managerId, canAct, onDone }: { list: ShowingView[]; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const days = new Map<string, ShowingView[]>();
  for (const s of list) days.set(s.dayWord, [...(days.get(s.dayWord) ?? []), s]);
  const [day, setDay] = useState<string>([...days.keys()][0] ?? "");
  const rows = days.get(day) ?? [];
  const short = list.filter((s) => missingFacts(s.facts).length > 0).length;
  return (
    <Panel
      id="wls-later"
      flat
      title="Next six days"
      count={list.length}
      hint={short > 0 ? `${fmt(short)} ${short === 1 ? "showing is" : "showings are"} missing facts Sarah needs before the tour. Tap one to see what, and ask Sarah to find out.` : list.length ? "Sarah has all four facts for every showing: move in, budget, pets and which home." : undefined}
      tools={days.size > 1 ? <Seg label="Day" value={day} onChange={setDay} options={[...days.entries()].map(([k, r]) => ({ key: k, label: k, n: r.length }))} /> : undefined}
    >
      {list.length === 0 ? (
        <Empty>No showings booked yet.</Empty>
      ) : (
        <Rows label={day}>
          {rows.map((s) => (
            <Row key={s.key} face={<TimeFace time={s.time} />} title={where(s)} chips={<FactsChip s={s} />} meta={`${s.prospect} · shown by ${s.agent?.name ?? "nobody yet"}`}>
              <TourFactsBox s={s} managerId={managerId} canAct={canAct} onDone={onDone} />
            </Row>
          ))}
        </Rows>
      )}
    </Panel>
  );
}

/** Upcoming showings only: whether Sarah has the four facts she needs before the tour. */
function FactsChip({ s }: { s: ShowingView }) {
  if (s.past || (s.state !== "booked" && s.state !== "needsAgent")) return null;
  const n = missingFacts(s.facts).length;
  return n === 0 ? null : <Chip tone="wait">{n === 1 ? "1 fact missing" : `${n} facts missing`}</Chip>;
}

/** The four facts Sarah needs before a tour, and one button to have her find out the missing ones. */
function TourFactsBox({ s, managerId, canAct, onDone }: { s: ShowingView; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const save = useSaving(s);
  const busy = save.busy;
  const [problem, setProblem] = useState("");
  const missing = missingFacts(s.facts);
  const upcoming = !s.past && (s.state === "booked" || s.state === "needsAgent");
  const f = s.facts;
  const not = <span className="wls-nofact">Not known yet</span>;
  const ask = async () => {
    save.begin();
    setProblem("");
    const r = await actOnShowing(managerId, s.key, "askFacts").catch(failed);
    if (!r.ok) {
      save.failed();
      return setProblem(r.problem);
    }
    save.saved();
    onDone(r.value.done);
  };
  const first = s.prospect.split(" ")[0];
  return (
    <div className="wls-facts">
      <h3 className="wpk-h3">What Sarah knows before the tour</h3>
      <Facts
        items={[
          { k: FACT_WORDS.moveIn.label, v: f.moveIn ? <span className="w-num">{moveInWords(f.moveIn)}</span> : not },
          { k: FACT_WORDS.budget.label, v: f.budget !== null ? <><span className="w-num">{money(f.budget)}</span> a month</> : not },
          { k: FACT_WORDS.pets.label, v: f.pets ?? not },
          { k: FACT_WORDS.home.label, v: f.home ?? not },
        ]}
      />
      {missing.length > 0 && upcoming && (
        s.factsAsked ? (
          <p className="wpk-hint">
            {s.factsAsked.by} asked Sarah to find out on <span className="w-num">{s.factsAsked.when}</span>. Sarah gets in touch with {first} before the tour.
          </p>
        ) : (
          <>
            <p className="wpk-hint">Sarah does not know {factsInWords(missing)} yet.</p>
            {canAct && (
              <div className="wpk-btns">
                <button type="button" className="wpk-btn is-main" disabled={busy} onClick={ask}>
                  Ask Sarah to find out
                </button>
              </div>
            )}
          </>
        )
      )}
      {problem && <p className="wpk-problem">{problem}</p>}
    </div>
  );
}

/** People who asked and have no showing yet, with what Sarah told them. */
function LeadsBox({ list }: { list: LeadView[] }) {
  const [shown, setShown] = useState(PAGE);
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const found = needle ? list.filter((l) => `${l.name} ${l.address ?? ""} ${l.asked}`.toLowerCase().includes(needle)) : list;
  return (
    <Panel flat
      id="wls-leads"
      title="Asked Sarah, no showing yet"
      count={list.length}
      hint={list.length ? "Sarah answered each one and follows up. Nothing to do unless you want to." : undefined}
      tools={list.length > 6 ? <Search value={q} onChange={setQ} label="Find a person" placeholder="Name or building" /> : undefined}
    >
      {found.length === 0 ? (
        <Empty>{list.length ? "Nobody matches that." : "Nobody is waiting on an answer."}</Empty>
      ) : (
        <Rows label="Asked Sarah, no showing yet">
          {found.slice(0, shown).map((l) => (
            <Row
              key={l.key}
              face={<Face name={l.name} />}
              title={l.name}
              chips={<Chip tone="navy">{l.channel ? CHANNEL_LABEL[l.channel] : "Reached out"}</Chip>}
              meta={
                <>
                  <span className="w-num">{l.when}</span>
                  {l.address ? ` · about ${l.address}` : ""}
                </>
              }
              snippet={l.asked}
            >
              <p>{l.asked}</p>
              <p>
                <b>Sarah:</b> {l.answer.replace(/^Answered: /, "")}
              </p>
              <p className="wpk-hint">{l.next}</p>
              {l.buildingId && (
                <div className="wpk-btns">
                  <OpenButton id={l.buildingId} address={l.address ?? "the building"} />
                </div>
              )}
            </Row>
          ))}
        </Rows>
      )}
      <More left={found.length - shown} onMore={() => setShown(shown + PAGE * 2)} />
    </Panel>
  );
}

const CAL_TONE = { connected: "good", linkSent: "wait", none: "hot" } as const;

function calendarWords(a: ShowingAgent) {
  if (a.calendar.state === "connected") return a.calendar.kind ? CALENDAR_WORD[a.calendar.kind] : "Calendar connected";
  if (a.calendar.state === "linkSent") return a.calendar.since ?? "Link sent";
  return "No calendar";
}

/** Who shows homes, and whether Sarah can book them. Those she cannot come first. */
function AgentsBox({ list, managerId, canAct, onDone }: { list: ShowingAgent[]; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  return (
    <Panel id="wls-agents" title="Who shows homes" count={list.length} hint="Sarah books a showing agent only in a calendar they connected: Google Calendar, Outlook, Apple Calendar or Calendly. Calendars connect in the Pesta voice console; World never sees the sign-in.">
      <Rows label="Who shows homes">
        {list.map((a) => (
          <AgentRow key={a.id} a={a} managerId={managerId} canAct={canAct} onDone={onDone} />
        ))}
      </Rows>
    </Panel>
  );
}

function AgentRow({ a, managerId, canAct, onDone }: { a: ShowingAgent; managerId: string; canAct: boolean; onDone: (w: string) => void }) {
  const save = useSaving(a);
  const busy = save.busy;
  const [problem, setProblem] = useState("");
  const ask = async () => {
    save.begin();
    setProblem("");
    const r = await askForCalendar(managerId, a.id).catch(failed);
    if (!r.ok) {
      save.failed();
      return setProblem(r.problem);
    }
    save.saved();
    onDone(r.value.done);
  };
  const needs = a.calendar.state !== "connected" && canAct;
  return (
    <Row
      face={<Face name={a.name} />}
      title={a.name}
      chips={<Chip tone={CAL_TONE[a.calendar.state]}>{calendarWords(a)}</Chip>}
      meta={
        <>
          {a.role}, {a.area.join(" and ")} · <span className="w-num">{fmt(a.buildings)}</span> {a.buildings === 1 ? "building" : "buildings"}
        </>
      }
      snippet={
        <>
          <span className="w-num">{fmt(a.today)}</span> today, <span className="w-num">{fmt(a.later)}</span> in the next six days
        </>
      }
      side={
        needs ? (
          <button type="button" className={`wpk-btn${a.calendar.state === "linkSent" ? "" : " is-main"}`} disabled={busy} title={`The console sends ${a.name} a link. Sarah cannot book them until they do.`} onClick={ask}>
            {a.calendar.state === "linkSent" ? "Ask again" : "Ask for a calendar"}
          </button>
        ) : undefined
      }
      alert={problem}
    />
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
    <Panel id="wls-rules" title="What Sarah says it takes to rent" hint="Sarah tells every caller this. Change it in one tap.">
      {!editing ? (
        <>
          <ul className="wpk-list">
            <li>{RULE_WORDS.income(rules.income)}.</li>
            <li>{RULE_WORDS.deposit(rules.deposit)}.</li>
            <li>{RULE_WORDS.pets(rules.pets)}.</li>
          </ul>
          {rules.changed && <p className="wpk-hint">{rules.changed}.</p>}
          {canAct && (
            <button
              type="button"
              className="wpk-btn"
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
          {problem && <p className="wpk-problem">{problem}</p>}
        </div>
      )}
    </Panel>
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
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const found = needle ? list.filter((b) => `${b.address} ${b.city ?? ""} ${b.landlord}`.toLowerCase().includes(needle)) : list;
  return (
    <Panel flat
      id="wls-homes"
      title="Homes Sarah offers"
      count={homes}
      hint={
        <>
          In <span className="w-num">{fmt(buildings)}</span> {buildings === 1 ? "building" : "buildings"}.{" "}
          {movingIn > 0 && (
            <>
              <span className="w-num">{fmt(movingIn)}</span> more {movingIn === 1 ? "has" : "have"} someone moving in.
            </>
          )}
        </>
      }
      tools={list.length > 6 ? <Search value={q} onChange={setQ} label="Find a building" placeholder="Address, city or landlord" /> : undefined}
    >
      {found.length === 0 ? (
        <Empty>{list.length ? "No building matches that." : "No home is for rent right now."}</Empty>
      ) : (
        <div className="wlr-grid">
          {found.slice(0, shown).map((b) => (
            <div key={b.buildingId} className="wlr">
              <div className="wlr-top">
                <div>
                  <h3 className="wlr-name">{b.address}</h3>
                  <p className="wlr-sub">
                    {b.city ?? "City missing"} · {b.landlord}
                  </p>
                </div>
                <button type="button" className="wpk-btn" aria-label={`Open ${b.address}`} onClick={() => openBuilding(b.buildingId)}>
                  Open
                </button>
              </div>
              <ul className="wlr-list">
                {b.homes.slice(0, 6).map((h, i) => (
                  <li key={i} className="wlr-home">
                    <div className="wlr-what">
                      <b>{h.label ?? "The home"}</b>
                      <span>
                        {h.beds === null ? "Bedrooms not entered yet" : h.beds === 0 ? "Studio" : `${h.beds} bed`}
                        {h.showings > 0 && (
                          <>
                            {" "}
                            · <span className="w-num">{h.showings}</span> {h.showings === 1 ? "showing" : "showings"}
                          </>
                        )}
                      </span>
                    </div>
                    <div className="wlr-price">
                      {h.rent === null ? <span>Rent not entered yet</span> : <><b className="w-num">{money(h.rent)}</b> <span>a month</span></>}
                    </div>
                  </li>
                ))}
              </ul>
              {b.homes.length > 6 && <p className="wpk-hint">And {fmt(b.homes.length - 6)} more</p>}
            </div>
          ))}
        </div>
      )}
      <More left={found.length - shown} onMore={() => setShown(shown + PAGE)} />
    </Panel>
  );
}
