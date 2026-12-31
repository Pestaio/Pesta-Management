"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { saveFactFix, saveHandoff } from "@/lib/world/actions";
import { dateFormat } from "@/lib/world/dates";
import { FIX_MAX, fixProblem, wrongWords, type FactFix } from "@/lib/world/fact-fix";
import { holderWords, type Conversation, type ConversationsView, type Ticket, type TicketsView } from "@/lib/world/handoff";
import { CallIcon, Empty, Face, PageHead } from "../kit/Kit";
import { StatTabs, TabPane, useTab } from "../kit/Tabs";
import { CallPanel } from "../leasing/CallPanel";

// Conversations (handoff.ts): everyone who talked with the agents lately, and who has each conversation. One tap takes
// a caller from the agent ("I'll take it"); one tap gives them back. The agent stops answering a caller a person holds.
// Nothing here calls or texts anyone: the person calls from their own phone, and the console pauses the agent.

const failed = () => ({ ok: false as const, problem: "That did not go through. Try again in a moment." });

type Tab = "agents" | "mine" | "fixes" | "tickets";
const TABS: readonly Tab[] = ["agents", "mine", "fixes", "tickets"];

export function ConversationsScreen({ view, managerId, zone, canChange, readOnlyWhy }: { view: ConversationsView; managerId: string; zone: string | null; canChange: boolean; readOnlyWhy: string | null }) {
  const [list, setList] = useState(view.list);
  const [said, setSaid] = useState<{ caller: string; words: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [fixes, setFixes] = useState(view.fixes);
  // What moved: said above the list, because the conversation itself goes to the other tab.
  const [moved, setMoved] = useState<{ n: number; words: string } | null>(null);
  // Fixes half written: kept here, so taking the conversation or looking at another tab never loses the words.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // The tab to start on is chosen once, so taking the first conversation does not jump the page to another tab.
  const [first] = useState<Tab>(() => (view.list.some((c) => c.heldBy) ? "mine" : "agents"));
  const can = canChange && view.canSave;
  const mine = list.filter((c) => c.heldBy);
  const agents = list.filter((c) => !c.heldBy);
  const [tab, setTab] = useTab(TABS, first);
  const draftOf = (caller: string, t: string | null) =>
    setDrafts((all) => Object.fromEntries([...Object.entries(all).filter(([k]) => k !== caller), ...(t === null ? [] : [[caller, t]])]));
  const fixed = (c: Conversation, f: FactFix, done: string) => {
    setFixes((all) => [f, ...all]);
    setMoved(null);
    setSaid({ caller: c.caller, words: done, bad: false });
  };

  const flip = async (c: Conversation) => {
    setBusy(c.caller);
    setSaid(null);
    setMoved(null);
    const r = await saveHandoff(managerId, c.caller, c.heldBy === null).catch(failed);
    setBusy(null);
    if (!r.ok) return setSaid({ caller: c.caller, words: r.problem, bad: true });
    const m = r.value.move;
    setList((all) => all.map((x) => (x.caller === c.caller ? { ...x, heldBy: m.take ? { name: m.by, since: m.at } : null } : x)));
    setMoved((x) => ({ n: (x?.n ?? 0) + 1, words: r.value.done }));
  };

  const one = (c: Conversation) => (
    <Talk key={c.caller} c={c} can={can} busy={busy === c.caller} said={said?.caller === c.caller ? said : null} onFlip={() => flip(c)}>
      {can && <FixBox c={c} managerId={managerId} draft={drafts[c.caller]} onDraft={(t) => draftOf(c.caller, t)} onFixed={(f, done) => fixed(c, f, done)} />}
    </Talk>
  );
  const nameOf = new Map(list.map((c) => [c.caller, c.name]));

  return (
    <div className="wpk">
      <PageHead kicker="Office" title="Conversations" lede="Everyone who talked with your agents lately. Tap Take it to answer someone yourself; the agent waits until you give it back." />
      {!can && (readOnlyWhy || !view.canSave) && <p className="wpk-hint wcv-note">{readOnlyWhy ?? "Taking conversations is not switched on yet. Ask the Pesta team."}</p>}
      <StatTabs
        label="Conversations"
        open={tab}
        onOpen={setTab}
        tabs={[
          { key: "mine", label: "You are answering", n: mine.length, tone: "hot" },
          { key: "agents", label: "Agents are answering", n: agents.length },
          { key: "fixes", label: "Answers you fixed", n: fixes.length, tone: "good" },
          ...(view.tickets ? [{ key: "tickets" as const, label: `Tickets in ${view.tickets.system}`, n: view.tickets.filed }] : []),
        ]}
      />
      {moved && (
        <p key={moved.n} className="wcv-said wcv-moved" role="status">
          {moved.words}
        </p>
      )}
      <TabPane k={tab}>
        {tab === "tickets" && view.tickets && <Tickets t={view.tickets} />}
        {tab === "mine" &&
          (mine.length ? (
            <ul className="wcv-list" aria-label="Conversations you are answering">
              {mine.map(one)}
            </ul>
          ) : (
            <Empty>Nobody from the office is answering anyone right now. The agents have everyone.</Empty>
          ))}
        {tab === "agents" &&
          (agents.length ? (
            <>
              <p className="wpk-hint wcv-reach">From {view.reach}. Newest first.</p>
              <ul className="wcv-list" aria-label="Conversations the agents are answering">
                {agents.map(one)}
              </ul>
            </>
          ) : (
            <Empty>Nobody has talked with the agents in this time.</Empty>
          ))}
        {tab === "fixes" &&
          (fixes.length ? (
            <>
              <p className="wpk-hint wcv-reach">The agents answer with these from the next call, once the voice console picks them up. The newest fix wins.</p>
              <ul className="wcv-list" aria-label="Answers you fixed">
                {fixes.map((f) => (
                  <li key={f.id} className="wcv-item">
                    <Face name={f.agent ?? "Agents"} />
                    <div className="wcv-main">
                      <p className="wcv-top">
                        <b>{f.agent ?? "The agents"} now says</b>
                        <time dateTime={f.at} className="w-num wcv-time">{shortWhen(f.at, zone)}</time>
                      </p>
                      <p className="wcv-text">{f.right}</p>
                      <p className="wcv-sub">
                        {f.fact ? <>Before: {f.fact.line} · </> : null}
                        From the talk with {nameOf.get(f.caller) ?? "someone who called earlier"} · fixed by {f.by}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty>No fixes yet. When an agent says something wrong, open the talk and tap Fix an answer.</Empty>
          ))}
      </TabPane>
    </div>
  );
}

/** In the company's own time zone. With no zone known, only the day. */
const shortWhen = (iso: string, zone: string | null) => dateFormat(zone ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone } : { month: "short", day: "numeric", timeZone: "UTC" })(Date.parse(iso));

/** "Joy got this wrong": the fact the agent answered from, and a box to write what is right. */
function FixBox({ c, managerId, draft, onDraft, onFixed }: { c: Conversation; managerId: string; draft?: string; onDraft: (t: string | null) => void; onFixed: (f: FactFix, done: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(draft !== undefined);
  const right = draft ?? c.fact?.line ?? "";
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const agent = c.agent ?? "the agent";
  if (!open)
    return (
      <button type="button" className="wcv-act" onClick={() => setOpen(true)} aria-label={`${wrongWords(c.agent)} in the talk with ${c.name}`}>
        Fix an answer
      </button>
    );
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const bad = fixProblem(right);
    if (bad) return setProblem(bad);
    setBusy(true);
    setProblem("");
    const r = await saveFactFix(managerId, c.caller, right).catch(failed);
    setBusy(false);
    if (!r.ok) return setProblem(r.problem);
    setOpen(false);
    onDraft(null);
    onFixed(r.value.fix, r.value.done);
  };
  return (
    <form className="wcv-fix" onSubmit={save}>
      <h3 className="wpk-h3">Fix what {agent} says</h3>
      {c.fact ? (
        <>
          <p className="wpk-hint">
            {c.agent ?? "The agent"} answered from this fact, in {c.fact.sheet}:
          </p>
          <blockquote className="wcv-fact">{c.fact.line}</blockquote>
        </>
      ) : (
        <p className="wpk-hint">The voice console does not say yet which fact this answer came from. Write what is right, and the agents use it.</p>
      )}
      <label htmlFor={`${id}-right`} className="wcv-label">
        What is right?
      </label>
      <textarea id={`${id}-right`} className="wls-in" rows={3} maxLength={FIX_MAX} value={right} placeholder="The pool is closed on Mondays." readOnly={busy} onChange={(e) => onDraft(e.target.value)} />
      <p className="wpk-hint">Never write door codes, passwords or bank numbers here.</p>
      <div className="wpk-btns">
        <button type="submit" className="wpk-btn is-main" disabled={busy}>
          {busy ? "Saving" : "Save the fix"}
        </button>
        <button type="button" className="wpk-btn" disabled={busy} onClick={() => { setOpen(false); onDraft(null); }}>
          Cancel
        </button>
      </div>
      {problem && (
        <p className="wpk-problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}

function Talk({ c, can, busy, said, onFlip, children }: { c: Conversation; can: boolean; busy: boolean; said: { words: string; bad: boolean } | null; onFlip: () => void; children?: ReactNode }) {
  const [open, setOpen] = useState(said !== null);
  const id = useId();
  const held = c.heldBy !== null;
  const agent = c.agent ?? "the agent";
  return (
    <li className={`wcv-item${held ? " is-held" : ""}${open ? " is-open" : ""}`}>
      <Face name={c.name} />
      <div className="wcv-main">
        <button type="button" className="wcv-open" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <span className="wcv-top">
            <b>{c.name}</b>
            <span className="w-num wcv-time">{c.when}</span>
          </span>
          <span className="wcv-text">{c.asked}</span>
          <span className="wcv-sub">
            {held ? (
              <span className="wcv-who is-held">{holderWords(c)}</span>
            ) : (
              <span className="wcv-who">{c.agent ? `${c.agent} is answering` : holderWords(c)}</span>
            )}
            {c.times > 1 ? ` · talked ${c.times} times` : ""}
          </span>
        </button>
        {open && (
          <div className="wcv-more" id={id}>
            {c.callId && <CallPanel callId={c.callId} who={c.name} />}
            {children}
          </div>
        )}
        {said && (
          <p className={said.bad ? "wpk-problem" : "wcv-said"} role={said.bad ? "alert" : "status"}>
            {said.words}
          </p>
        )}
      </div>
      <div className="wcv-side">
        <CallIcon tel={c.callBack} label={`Call ${c.name} on ${c.phone}`} />
        {can && (
          <button type="button" className={`wcv-take${held ? "" : " is-main"}`} disabled={busy} onClick={onFlip} aria-label={held ? `Give ${c.name} back to ${agent}` : `Take the conversation with ${c.name}`}>
            {busy ? "Saving" : held ? "Give back" : "Take it"}
          </button>
        )}
      </div>
    </li>
  );
}

const STATE_WORDS: Record<Ticket["state"], string> = { new: "New", working: "In progress", done: "Done" };

/**
 * The requests filed in the client's property system: each one waited for someone in the office. Beside the agents,
 * who answer as the call or chat comes in, the difference shows by itself. Every time is from the ticket's own history.
 */
function Tickets({ t }: { t: TicketsView }) {
  return (
    <>
      <section className="wcv-vs" aria-label="Agents and tickets side by side">
        <div className="wcv-vs-box is-agents">
          <p className="wcv-vs-h">Your agents</p>
          <p className="wcv-vs-big">Right away</p>
          <p>They answer each call and chat as it comes in.</p>
        </div>
        <div className="wcv-vs-box">
          <p className="wcv-vs-h">
            Tickets in {t.system}, last <span className="w-num">{t.days}</span> {t.days === 1 ? "day" : "days"}
          </p>
          <p className="wcv-vs-big w-num">{t.medianAnswer ?? (t.times === "reading" ? "Reading" : "Not known")}</p>
          <p>
            {t.medianAnswer
              ? "the middle wait before the office first wrote back"
              : t.times === "reading"
                ? "World is reading each ticket's history the first time. Open this page again in a minute"
                : "The copy does not say when the office answered"}
            {t.medianDone && (
              <>
                , and <span className="w-num">{t.medianDone}</span> to done
              </>
            )}
            .
          </p>
        </div>
      </section>
      <p className="wpk-hint wcv-reach">
        <span className="w-num">{t.filed.toLocaleString("en-US")}</span> filed.{" "}
        <span className="w-num">{t.open.toLocaleString("en-US")}</span> still open
        {t.unanswered > 0 && (
          <>
            , <span className="w-num">{t.unanswered.toLocaleString("en-US")}</span> with no answer from the office
          </>
        )}
        . From your {t.system}
        {t.copied ? ` as copied on ${t.copied}` : ""}; open tickets are counted up to that day. Newest first.
      </p>
      <p className="wpk-hint wcv-reach">Your agents can take these over too, so no ticket waits in a queue. Ask the Pesta team to switch it on.</p>
      {t.list.length ? (
        <ul className="wcv-list" aria-label={`Tickets in ${t.system}`}>
          {t.list.map((k) => (
            <li key={k.id} className="wcv-item">
              <Face name={k.name} />
              <div className="wcv-main">
                <p className="wcv-top">
                  <b>
                    {k.name}
                    {k.from === "owner" ? ", owner" : ""}
                  </b>
                  <span className="w-num wcv-time">{k.filed}</span>
                </p>
                <p className="wcv-text">{k.asked}</p>
                {k.place && <p className="wcv-sub">{k.place}</p>}
                <p className="wcv-tk">
                  <span className={`wcv-tk-state is-${k.state}`}>{STATE_WORDS[k.state]}</span>
                  <span className={k.slow ? "wcv-tk-wait is-slow" : "wcv-tk-wait"}>{k.wait}</span>
                  {k.doneAfter && <span className="wcv-tk-wait">{k.doneAfter}</span>}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No tickets were filed in this time.</Empty>
      )}
    </>
  );
}
