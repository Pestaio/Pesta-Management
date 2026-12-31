"use client";

import { useState } from "react";
import { saveOnCall } from "@/lib/world/actions";
import { dateFormat } from "@/lib/world/dates";
import { MOST_PEOPLE, NAME_MAX, NEW_LIST, WAIT_CHOICES, WHEN_CHOICES, WHEN_WORDS, checkPerson, onCallSteps, showPhone, telLink, type OnCallList, type OnCallView, type OnCallWhen, type WaitMin } from "@/lib/world/on-call";
import { Empty, PageHead, Panel } from "../kit/Kit";

// Emergency Calls (on-call.ts): who the maintenance agent calls, in order, when a resident reports an emergency. One
// list per manager's town, in plain words. World keeps the list; the voice console does the calling.

interface Row {
  key: number;
  name: string;
  phone: string;
}

const failed = () => ({ ok: false as const, problem: "That did not go through. Try again in a moment." });

/** In the company's own time zone. With no zone known, only the day. */
function when(iso: string, zone: string | null): string {
  return dateFormat(zone ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone } : { month: "short", day: "numeric", timeZone: "UTC" })(Date.parse(iso));
}

export function OnCallScreen({ view: first, managerId, zone, canEdit, readOnlyWhy }: { view: OnCallView; managerId: string; zone: string | null; canEdit: boolean; readOnlyWhy: string | null }) {
  const [view, setView] = useState(first);
  const [editing, setEditing] = useState(false);
  const [done, setDone] = useState("");
  const agent = view.agent;
  const list = view.list;
  return (
    <div className="wpk">
      <PageHead
        kicker="Office"
        title="Emergency Calls"
        lede={`When a resident calls about an emergency, like a flood, a fire, no heat or being locked out, ${agent === "Mike" ? "Mike" : "the maintenance agent"} calls these people in order until someone answers.`}
      />
      {done && (
        <p className="woc-done" role="status">
          {done}
        </p>
      )}
      {view.inConsole ? (
        <Panel id="woc-list" title="Who the agent calls" count={view.inConsole.people.length}>
          {view.inConsole.people.length ? (
            <ol className="woc-people">
              {view.inConsole.people.map((p, i) => (
                <li key={p.phone}>
                  <span className="woc-n w-num" aria-hidden>
                    {i + 1}
                  </span>
                  <span className="woc-who">
                    <b>{p.name}</b>
                    <a className="w-num" href={telLink(p.phone)}>
                      {showPhone(p.phone)}
                    </a>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Your voice console has nobody set for emergencies yet. Ask the Pesta team to add who gets the call.</Empty>
          )}
          <p className="wpk-hint">
            From your voice console, which does the calling.
            {!view.inConsole.backups && " The backup people it rings next are set there too, and show here once the console shares them."} To change anyone, ask the Pesta team.
          </p>
        </Panel>
      ) : editing ? (
        <Editor
          start={list ?? NEW_LIST}
          agent={agent}
          managerId={managerId}
          onCancel={() => setEditing(false)}
          onSaved={(v, words) => {
            setView(v);
            setEditing(false);
            setDone(words);
          }}
        />
      ) : (
        <Panel id="woc-list" title={`Who ${agent === "Mike" ? "Mike" : "the agent"} calls`} count={list ? list.people.length : null}>
          {list ? (
            <>
              <ol className="woc-people">
                {list.people.map((p, i) => (
                  <li key={p.phone}>
                    <span className="woc-n w-num" aria-hidden>
                      {i + 1}
                    </span>
                    <span className="woc-who">
                      <b>{p.name}</b>
                      <a className="w-num" href={telLink(p.phone)}>
                        {showPhone(p.phone)}
                      </a>
                    </span>
                  </li>
                ))}
              </ol>
              <ul className="woc-steps">
                {onCallSteps(list, agent).map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
              <p className="wpk-hint">
                {WHEN_WORDS[list.when]}.
                {view.saved && (
                  <>
                    {" "}
                    Saved by {view.saved.by},{" "}
                    <time dateTime={view.saved.at}>
                      {when(view.saved.at, zone)}
                    </time>
                    .
                  </>
                )}
              </p>
            </>
          ) : (
            <Empty>Nobody is on the list yet. Add the first person to call when something is on fire, flooding or broken.</Empty>
          )}
          {canEdit ? (
            <div className="wpk-btns woc-go">
              <button type="button" className="wpk-btn is-main" onClick={() => (setDone(""), setEditing(true))}>
                {list ? "Change the list" : "Add people"}
              </button>
            </div>
          ) : (
            readOnlyWhy && <p className="wpk-hint">{readOnlyWhy}</p>
          )}
        </Panel>
      )}
      <Panel id="woc-how" title="How it works">
        <ul className="wpk-list">
          <li>A resident calls or writes about an emergency.</li>
          <li>{agent === "Mike" ? "Mike" : "The maintenance agent"} keeps them safe on the line and opens a repair.</li>
          <li>Then calls the first person here. No answer? The next one.</li>
          <li>Pesta World never calls anyone itself. Your voice console does the calling.</li>
        </ul>
      </Panel>
    </div>
  );
}

function Editor({ start, agent, managerId, onCancel, onSaved }: { start: OnCallList; agent: string; managerId: string; onCancel: () => void; onSaved: (v: OnCallView, words: string) => void }) {
  const [rows, setRows] = useState<Row[]>(() => (start.people.length ? start.people.map((p, i) => ({ key: i, name: p.name, phone: showPhone(p.phone) })) : [{ key: 0, name: "", phone: "" }]));
  const [next, setNext] = useState(rows.length);
  const [waitMin, setWait] = useState<WaitMin>(start.waitMin);
  const [whenUsed, setWhen] = useState<OnCallWhen>(start.when);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [bad, setBad] = useState<number | null>(null);

  const change = (key: number, part: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    const out = [...rows];
    [out[i], out[j]] = [out[j]!, out[i]!];
    setRows(out);
  };
  const save = async () => {
    setProblem("");
    setBad(null);
    const filled = rows.filter((r) => r.name.trim() || r.phone.trim());
    for (const r of filled) {
      const c = checkPerson(r.name, r.phone);
      if (!c.ok) {
        setBad(r.key);
        return setProblem(`${r.name.trim() || "Person " + (rows.indexOf(r) + 1)}: ${c.problem}`);
      }
    }
    if (filled.length === 0) return setProblem("Add at least one person.");
    setBusy(true);
    const r = await saveOnCall(managerId, { people: filled.map((x) => ({ name: x.name, phone: x.phone })), waitMin, when: whenUsed }).catch(failed);
    setBusy(false);
    if (!r.ok) return setProblem(r.problem);
    onSaved(r.value.view, r.value.done);
  };

  return (
    <Panel id="woc-edit" title="Who should we call, in order?" hint={`Put the person who answers fastest first. Up to ${MOST_PEOPLE} people.`}>
      <ol className="woc-rows">
        {rows.map((r, i) => (
          <li key={r.key} className={bad === r.key ? "is-bad" : undefined}>
            <span className="woc-n w-num" aria-hidden>
              {i + 1}
            </span>
            <label className="woc-field">
              <span>Name</span>
              <input value={r.name} maxLength={NAME_MAX} autoComplete="off" onChange={(e) => change(r.key, { name: e.target.value })} aria-invalid={bad === r.key || undefined} placeholder="Ana, maintenance lead" />
            </label>
            <label className="woc-field">
              <span>Phone</span>
              <input className="w-num" value={r.phone} inputMode="tel" autoComplete="off" maxLength={20} onChange={(e) => change(r.key, { phone: e.target.value })} aria-invalid={bad === r.key || undefined} placeholder="(555) 123-4567" />
            </label>
            <span className="woc-move">
              <button type="button" className="wpk-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move person ${i + 1} up`}>
                ↑
              </button>
              <button type="button" className="wpk-btn" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`Move person ${i + 1} down`}>
                ↓
              </button>
              <button type="button" className="wpk-btn is-quiet" onClick={() => {
                  setRows(rows.length > 1 ? rows.filter((x) => x.key !== r.key) : [{ key: next, name: "", phone: "" }]);
                  setNext(next + 1);
                }} aria-label={`Take person ${i + 1} off the list`}>
                Remove
              </button>
            </span>
          </li>
        ))}
      </ol>
      {rows.length < MOST_PEOPLE && (
        <button
          type="button"
          className="wpk-btn woc-add"
          onClick={() => {
            setRows([...rows, { key: next, name: "", phone: "" }]);
            setNext(next + 1);
          }}
        >
          + Add a person
        </button>
      )}
      <fieldset className="wls-choice">
        <legend>No answer? {agent === "Mike" ? "Mike" : "The agent"} calls the next person after</legend>
        <div role="radiogroup" aria-label="Minutes to wait">
          {WAIT_CHOICES.map((w) => (
            <button key={w} type="button" role="radio" aria-checked={w === waitMin} onClick={() => setWait(w)}>
              {w} minutes
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="wls-choice woc-when">
        <legend>Use this list</legend>
        <div role="radiogroup" aria-label="When to use this list">
          {WHEN_CHOICES.map((w) => (
            <button key={w} type="button" role="radio" aria-checked={w === whenUsed} onClick={() => setWhen(w)}>
              {WHEN_WORDS[w]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="wpk-btns woc-go">
        <button type="button" className="wpk-btn is-main" disabled={busy} onClick={save}>
          {busy ? "Saving" : "Save the list"}
        </button>
        <button type="button" className="wpk-btn" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {problem && (
        <p className="wpk-problem" role="alert">
          {problem}
        </p>
      )}
    </Panel>
  );
}
