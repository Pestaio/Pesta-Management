"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { saveFactFix, saveHandoff } from "@/lib/world/actions";
import { FIX_MAX, fixProblem, wrongWords, type FactFix } from "@/lib/world/fact-fix";
import { holderWords, type Conversation, type ConversationsView } from "@/lib/world/handoff";
import { Chip, Empty, Face, Facts, PageHead, Panel } from "../kit/Kit";
import { Row, Rows } from "../kit/Row";
import { CallPanel } from "../leasing/CallPanel";

// Conversations (handoff.ts): everyone who talked with the agents lately, and who has each conversation. One tap takes
// a caller from the agent ("I'll take it"); one tap gives them back. The agent stops answering a caller a person holds.
// Nothing here calls or texts anyone: the person calls from their own phone, and the console pauses the agent.

const failed = () => ({ ok: false as const, problem: "That did not go through. Try again in a moment." });

export function ConversationsScreen({ view, managerId, canChange, readOnlyWhy }: { view: ConversationsView; managerId: string; canChange: boolean; readOnlyWhy: string | null }) {
  const [list, setList] = useState(view.list);
  const [said, setSaid] = useState<{ caller: string; words: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [fixes, setFixes] = useState(view.fixes);
  const can = canChange && view.canSave;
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

  const mine = list.filter((c) => c.heldBy);
  const agents = list.filter((c) => !c.heldBy);
  const one = (c: Conversation) => (
    <Talk key={c.caller} c={c} can={can} busy={busy === c.caller} said={said?.caller === c.caller ? said : null} onFlip={() => flip(c)}>
      {can && <FixBox c={c} managerId={managerId} onFixed={(f, done) => fixed(c, f, done)} />}
    </Talk>
  );
  const nameOf = new Map(list.map((c) => [c.caller, c.name]));

  return (
    <div className="wpk">
      <PageHead
        kicker="Office"
        title="Conversations"
        lede="Everyone who talked with your agents lately, and who has each one. Tap I'll take it to answer someone yourself: the agent stops answering them until you give it back. Did an agent say something wrong? Open the talk and fix it."
      />
      {!can && (readOnlyWhy || !view.canSave) && <p className="wpk-hint wcv-note">{readOnlyWhy ?? "Taking conversations is not switched on yet. Ask the Pesta team."}</p>}
      <Panel id="wcv-mine" title="A person has these" count={mine.length} tone={mine.length ? "hot" : undefined} hint="The agent is not answering these people. Call them back, then give them back.">
        {mine.length ? <Rows label="Conversations a person has">{mine.map(one)}</Rows> : <Empty>Nobody from the office has a conversation right now. The agents are answering everyone.</Empty>}
      </Panel>
      <Panel id="wcv-agents" title="The agents have these" count={agents.length} hint={`From ${view.reach}. Newest first.`}>
        {agents.length ? <Rows label="Conversations the agents have">{agents.map(one)}</Rows> : <Empty>Nobody has talked with the agents in this time.</Empty>}
      </Panel>
      <Panel id="wcv-fixes" title="Fixes you made" count={fixes.length} hint="The agents answer with these from the next call, once the voice console picks them up. If two fixes say different things, the newest one wins.">
        {fixes.length ? (
          <Rows label="Fixes you made">
            {fixes.map((f) => (
              <Row
                key={f.id}
                face={<Face name={f.agent ?? "Agents"} />}
                title={`Fix for ${f.agent ?? "the agents"}`}
                meta={
                  <>
                    {f.by} · <time dateTime={f.at} suppressHydrationWarning className="w-num">{shortWhen(f.at)}</time>
                  </>
                }
                snippet={f.right}
              >
                <Facts
                  items={[
                    { k: "Now they say", v: f.right },
                    { k: "Before, the fact said", v: f.fact ? `${f.fact.line} (${f.fact.sheet})` : "The voice console did not say" },
                    { k: "From a talk with", v: nameOf.get(f.caller) ?? "Someone who called earlier" },
                    { k: "It was about", v: f.about },
                  ]}
                />
              </Row>
            ))}
          </Rows>
        ) : (
          <Empty>No fixes yet. When an agent says something wrong, open the talk and tap the button that says they got it wrong.</Empty>
        )}
      </Panel>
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
      <div className="wpk-btns">
        <button type="button" className="wpk-btn" onClick={() => setOpen(true)} aria-label={`${wrongWords(c.agent)} in the talk with ${c.name}`}>
          {wrongWords(c.agent)}
        </button>
      </div>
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
  const held = c.heldBy !== null;
  const button = can && (
    <button type="button" className={`wpk-btn${held ? "" : " is-main"}`} disabled={busy} onClick={onFlip} aria-label={held ? `Give ${c.name} back to ${c.agent ?? "the agent"}` : `Take the conversation with ${c.name}`}>
      {busy ? "Saving" : held ? `Give back to ${c.agent ?? "the agent"}` : "I'll take it"}
    </button>
  );
  return (
    <Row
      face={<Face name={c.name} />}
      title={c.name}
      chips={<Chip tone={held ? "hot" : "navy"}>{holderWords(c)}</Chip>}
      meta={
        <>
          <span className="w-num">{c.when}</span>
          {c.agent ? ` · talked to ${c.agent}` : ""}
          {c.times > 1 ? ` · ${c.times} times` : ""}
        </>
      }
      snippet={c.asked}
      side={button || undefined}
      startOpen={said !== null}
    >
      <p className="wcv-asked">{c.asked}</p>
      <Facts items={[{ k: "Phone", v: <span className="w-num">{c.phone}</span> }, ...(c.heldBy ? [{ k: "Since", v: <time dateTime={c.heldBy.since} suppressHydrationWarning>{new Date(c.heldBy.since).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time> }] : [])]} />
      <div className="wpk-btns">
        <a className="wpk-btn is-main" href={c.callBack} aria-label={`Call ${c.name} on ${c.phone}`}>
          Call <span className="w-num">{c.phone}</span>
        </a>
        {c.callId && <CallPanel callId={c.callId} who={c.name} />}
      </div>
      {children}
      {said && (
        <p className={said.bad ? "wpk-problem" : "wcv-said"} role={said.bad ? "alert" : "status"}>
          {said.words}
        </p>
      )}
    </Row>
  );
}
