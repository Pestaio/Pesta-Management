"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { saveFactFix, saveHandoff } from "@/lib/world/actions";
import { FIX_MAX, fixProblem, wrongWords, type FactFix } from "@/lib/world/fact-fix";
import { holderWords, type Conversation, type ConversationsView } from "@/lib/world/handoff";
import { CallIcon, Empty, Face, PageHead } from "../kit/Kit";
import { StatTabs, TabPane, useTab } from "../kit/Tabs";
import { CallPanel } from "../leasing/CallPanel";

// Conversations (handoff.ts): everyone who talked with the agents lately, and who has each conversation. One tap takes
// a caller from the agent ("I'll take it"); one tap gives them back. The agent stops answering a caller a person holds.
// Nothing here calls or texts anyone: the person calls from their own phone, and the console pauses the agent.

const failed = () => ({ ok: false as const, problem: "That did not go through. Try again in a moment." });

type Tab = "agents" | "mine" | "fixes";
const TABS: readonly Tab[] = ["agents", "mine", "fixes"];

export function ConversationsScreen({ view, managerId, canChange, readOnlyWhy }: { view: ConversationsView; managerId: string; canChange: boolean; readOnlyWhy: string | null }) {
  const [list, setList] = useState(view.list);
  const [said, setSaid] = useState<{ caller: string; words: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [fixes, setFixes] = useState(view.fixes);
  const can = canChange && view.canSave;
  const mine = list.filter((c) => c.heldBy);
  const agents = list.filter((c) => !c.heldBy);
  const [tab, setTab] = useTab(TABS, mine.length ? "mine" : "agents");
  const fixed = (c: Conversation, f: FactFix, done: string) => {
    setFixes((all) => [f, ...all]);
    setSaid({ caller: c.caller, words: done, bad: false });
  };

  const flip = async (c: Conversation) => {
    setBusy(c.caller);
    setSaid(null);
    const r = await saveHandoff(managerId, c.caller, c.heldBy === null).catch(failed);
    setBusy(null);
    if (!r.ok) return setSaid({ caller: c.caller, words: r.problem, bad: true });
    const m = r.value.move;
    setList((all) => all.map((x) => (x.caller === c.caller ? { ...x, heldBy: m.take ? { name: m.by, since: m.at } : null } : x)));
    setSaid({ caller: c.caller, words: r.value.done, bad: false });
  };

  const one = (c: Conversation) => (
    <Talk key={c.caller} c={c} can={can} busy={busy === c.caller} said={said?.caller === c.caller ? said : null} onFlip={() => flip(c)}>
      {can && <FixBox c={c} managerId={managerId} onFixed={(f, done) => fixed(c, f, done)} />}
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
        ]}
      />
      <TabPane k={tab}>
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
                        <time dateTime={f.at} suppressHydrationWarning className="w-num wcv-time">{shortWhen(f.at)}</time>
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

const shortWhen = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** "Joy got this wrong": the fact the agent answered from, and a box to write what is right. */
function FixBox({ c, managerId, onFixed }: { c: Conversation; managerId: string; onFixed: (f: FactFix, done: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(c.fact?.line ?? "");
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
      <textarea id={`${id}-right`} className="wls-in" rows={3} maxLength={FIX_MAX} value={right} placeholder="The pool is closed on Mondays." onChange={(e) => setRight(e.target.value)} />
      <p className="wpk-hint">Never write door codes, passwords or bank numbers here.</p>
      <div className="wpk-btns">
        <button type="submit" className="wpk-btn is-main" disabled={busy}>
          {busy ? "Saving" : "Save the fix"}
        </button>
        <button type="button" className="wpk-btn" disabled={busy} onClick={() => setOpen(false)}>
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
