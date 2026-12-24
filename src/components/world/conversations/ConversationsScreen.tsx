"use client";

import { useState } from "react";
import { saveHandoff } from "@/lib/world/actions";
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
  const can = canChange && view.canSave;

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
  const one = (c: Conversation) => <Talk key={c.caller} c={c} can={can} busy={busy === c.caller} said={said?.caller === c.caller ? said : null} onFlip={() => flip(c)} />;

  return (
    <div className="wpk">
      <PageHead
        kicker="Office"
        title="Conversations"
        lede="Everyone who talked with your agents lately, and who has each one. Tap I'll take it to answer someone yourself: the agent stops answering them until you give it back."
      />
      {!can && (readOnlyWhy || !view.canSave) && <p className="wpk-hint wcv-note">{readOnlyWhy ?? "Taking conversations is not switched on yet. Ask the Pesta team."}</p>}
      <Panel id="wcv-mine" title="A person has these" count={mine.length} tone={mine.length ? "hot" : undefined} hint="The agent is not answering these people. Call them back, then give them back.">
        {mine.length ? <Rows label="Conversations a person has">{mine.map(one)}</Rows> : <Empty>Nobody from the office has a conversation right now. The agents are answering everyone.</Empty>}
      </Panel>
      <Panel id="wcv-agents" title="The agents have these" count={agents.length} hint={`From ${view.reach}. Newest first.`}>
        {agents.length ? <Rows label="Conversations the agents have">{agents.map(one)}</Rows> : <Empty>Nobody has talked with the agents in this time.</Empty>}
      </Panel>
    </div>
  );
}

function Talk({ c, can, busy, said, onFlip }: { c: Conversation; can: boolean; busy: boolean; said: { words: string; bad: boolean } | null; onFlip: () => void }) {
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
      {said && (
        <p className={said.bad ? "wpk-problem" : "wcv-said"} role={said.bad ? "alert" : "status"}>
          {said.words}
        </p>
      )}
    </Row>
  );
}
