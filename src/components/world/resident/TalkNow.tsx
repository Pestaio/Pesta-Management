"use client";

import type React from "react";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { askAsResident } from "@/lib/world/actions";
import { FIX_PROBLEMS, type FixProblem, type ResidentAskKind } from "@/lib/world/model";
import { whoAnswers, type AgentNames } from "./names";
import { ShowMike, type MikeFile } from "./ShowMike";

// Talk to us now: one card, one place. Pick who you need (Joy, Sarah or Mike), then write to them right there, which is
// open from the start, or press Call to talk with them live in the same card (the console's own live conversation page,
// shown inside the card). With no live talk in the page, Call dials them from the resident's own phone. World never
// places the call and never hears it: the console answers, and what is agreed shows under My requests. What a resident
// writes goes to the agents through the console; World itself answers nobody, calls nobody and texts nobody.

export interface TalkAgent {
  name: string;
  helps: string;
  talkUrl: string | null;
  chatUrl: string | null;
  sms: string | null;
  phone: string | null;
  tel: string | null;
  urgent: boolean;
}

type Kind = Exclude<ResidentAskKind, "emergency">;

/** Who the resident can pick: the company's agents, or, with none, the jobs in plain words. */
interface Pick {
  key: string;
  name: string;
  helps: string;
  kind: Kind;
  urgent: boolean;
  talkUrl: string | null;
  /** The agent's typing chat page, when the console says the agent takes typed messages (console asks 21 and 39). */
  chatUrl: string | null;
  tel: string | null;
  /** False for a job in words: there is no agent's name to say. */
  agent: boolean;
}

const JOBS: Pick[] = [
  { key: "other", name: "Questions", helps: "Pets, the pool, anything", kind: "other", urgent: false, talkUrl: null, chatUrl: null, tel: null, agent: false },
  { key: "rent", name: "Rent and lease", helps: "Paying, renewing, moving", kind: "rent", urgent: false, talkUrl: null, chatUrl: null, tel: null, agent: false },
  { key: "fix", name: "Repairs", helps: "Repairs, lockouts, emergencies", kind: "fix", urgent: true, talkUrl: null, chatUrl: null, tel: null, agent: false },
];

const HINT: Record<Kind, string> = {
  fix: "What is broken, and where in your home? Locked out? Say which door.",
  rent: "What would you like to know about your rent or lease?",
  other: "How can we help?",
};

/** The kind of ask an agent answers, by their job: the maintenance agent repairs, the leasing agent rent, the rest questions. */
function kindOf(a: TalkAgent, names: AgentNames): Kind {
  if (a.urgent || a.name === names.urgent) return "fix";
  if (a.name === names.leasing && a.name !== names.desk) return "rent";
  return "other";
}

/** The live page, asked to start the call at once: the press on Call is the resident's go-ahead (console ask 23). */
const startNow = (url: string) => `${url}${url.includes("?") ? "&" : "?"}start=1`;

export function TalkNow({ agents, company, asResident, afterHours, names }: { agents: TalkAgent[]; company: string; asResident: string; afterHours: string | null; names: AgentNames }) {
  const router = useRouter();
  const picks: Pick[] = agents.length
    ? agents.map((a) => ({ key: a.name, name: a.name, helps: a.helps, kind: kindOf(a, names), urgent: a.urgent, talkUrl: a.talkUrl, chatUrl: a.chatUrl, tel: a.tel, agent: true }))
    : JOBS;
  const [who, setWho] = useState(picks[0]!.key);
  const [calling, setCalling] = useState(false);
  // Chat is the same live page as a call, in typing mode, shown in the same place in the card.
  const [chatting, setChatting] = useState(false);
  // A live chat or call just ended: one tap puts it under My requests when something still needs doing (a repair, a
  // visit), so the resident follows every step and can add more. The console cannot tell World who was in it yet.
  const [ended, setEnded] = useState<{ agent: string; how: "chat" | "call"; kind: Kind } | null>(null);
  const [afterProblem, setAfterProblem] = useState<string | null>(null);
  const afterRef = useRef<HTMLButtonElement>(null);
  const [sos, setSos] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<{ n: number; text: string } | null>(null);
  const [files, setFiles] = useState<MikeFile[]>([]);
  // What needs fixing, one tap: the work order's name from the first moment, even with only a photo.
  const [fixWhat, setFixWhat] = useState<FixProblem | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const callRef = useRef<HTMLButtonElement>(null);
  const saidRef = useRef<HTMLParagraphElement>(null);
  const sending = useRef(false);
  const cur = picks.find((p) => p.key === who) ?? picks[0]!;
  const kind: ResidentAskKind = cur.urgent && sos ? "emergency" : cur.kind;
  const to = cur.agent ? cur.name : whoAnswers(kind, names);
  // Photos and videos go to whoever is picked. Mike, the repairs agent, also gets the one tap list of what needs fixing.
  const mike = cur.kind === "fix";
  const ready = files.filter((f) => f.state === "ready" && f.id);
  const getting = files.some((f) => f.state === "getting");

  useEffect(() => {
    if (said) saidRef.current?.focus();
  }, [said]);

  const show = () => sectionRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });

  // The big buttons at the top of the portal: Fix something and Emergency open the card on the right agent, ready to
  // write; Talk to us starts a call with the first agent who talks in the page, or dials one.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const k = (e as CustomEvent<ResidentAskKind>).detail;
      const want: Kind = k === "emergency" ? "fix" : k;
      const p = picks.find((x) => x.kind === want) ?? (want === "fix" ? picks.find((x) => x.urgent) : undefined) ?? picks[0]!;
      setWho(p.key);
      setSos(k === "emergency" && p.urgent);
      setCalling(false);
      setChatting(false);
      setProblem(null);
      setFixWhat(null);
      setSaid(null);
      show();
      requestAnimationFrame(() => boxRef.current?.focus());
    };
    const onTalk = () => {
      const p = picks.find((x) => x.talkUrl && !x.urgent) ?? picks.find((x) => x.talkUrl);
      if (p) {
        setWho(p.key);
        setCalling(true);
        show();
        return;
      }
      const t = picks.find((x) => x.tel && !x.urgent) ?? picks.find((x) => x.tel);
      if (t?.tel) return void (window.location.href = t.tel);
      show();
      boxRef.current?.focus();
    };
    window.addEventListener("w-ask", onAsk);
    window.addEventListener("w-talk", onTalk);
    return () => {
      window.removeEventListener("w-ask", onAsk);
      window.removeEventListener("w-talk", onTalk);
    };
    // picks is rebuilt each render from the same props; the agents are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agents]);

  const pick = (p: Pick) => {
    setWho(p.key);
    setCalling(false);
    setChatting(false);
    setEnded(null);
    if (!p.urgent) setSos(false);
    setProblem(null);
    setFixWhat(null);
  };
  const endCall = () => {
    const how = chatting ? "chat" : "call";
    setCalling(false);
    setChatting(false);
    if (cur.agent) {
      setSaid(null);
      setEnded({ agent: cur.name, how, kind: cur.kind });
      requestAnimationFrame(() => afterRef.current?.focus());
    } else requestAnimationFrame(() => callRef.current?.focus());
  };
  const stillNeeded = async () => {
    if (!ended || sending.current) return;
    sending.current = true;
    setBusy(true);
    setAfterProblem(null);
    const r = await askAsResident(asResident, ended.kind, "", [], null, { agent: ended.agent, how: ended.how }).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(false);
    sending.current = false;
    if (!r.ok) {
      setAfterProblem(r.problem);
      return;
    }
    setEnded(null);
    setSaid((c) => ({ n: (c?.n ?? 0) + 1, text: r.value.done }));
    router.refresh();
  };
  const send = async () => {
    // One tap sends once: a second tap while it is on its way does nothing.
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const r = await askAsResident(asResident, kind, text, ready.map((f) => f.id!), mike ? fixWhat : null).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(false);
    sending.current = false;
    if (!r.ok) {
      setProblem(r.problem);
      boxRef.current?.focus();
      return;
    }
    setText("");
    setSos(false);
    setEnded(null);
    for (const f of files) URL.revokeObjectURL(f.preview);
    setFiles([]);
    setFixWhat(null);
    setSaid((c) => ({ n: (c?.n ?? 0) + 1, text: r.value.done }));
    router.refresh();
  };

  const callName = cur.agent ? cur.name : null;

  return (
    <section ref={sectionRef} tabIndex={-1} id="wr-talk" className="wo-sec wr-talk" aria-labelledby="wr-talk-h">
      <h2 id="wr-talk-h" className="w-head">Talk to us now</h2>
      <p className="wr-talk-sub">Pick who you need. We answer day or night.</p>

      <fieldset className="wr-pick">
        <legend className="w-sr">Who do you need?</legend>
        {picks.map((p) => (
          <label key={p.key} className={`wr-chip${p.urgent ? " is-sos" : ""}${p.key === cur.key ? " is-on" : ""}`}>
            <input type="radio" name="wr-who" value={p.key} checked={p.key === cur.key} onChange={() => pick(p)} />
            <span className="wr-face" aria-hidden>
              {p.agent ? p.name[0] : p.urgent ? "!" : p.kind === "rent" ? "$" : "?"}
            </span>
            <span className="wr-who">
              <b>{p.name}</b>
              <span>{p.helps}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {said && (
        <p ref={saidRef} key={said.n} tabIndex={-1} className="wn-done wr-said" role="status">
          {said.text}
        </p>
      )}

      {ended && !calling && !chatting && (
        <div className="wr-after" role="region" aria-label={`After your ${ended.how} with ${ended.agent}`}>
          <p>
            <b>Does something still need to happen?</b>
            <span>Like a repair or someone coming over. Tap below to follow every step under My requests, and add more any time.</span>
          </p>
          {afterProblem && <p className="wa-problem">{afterProblem}</p>}
          <button ref={afterRef} type="button" className="wn-give wr-send" onClick={() => void stillNeeded()} disabled={busy}>
            {busy ? "Sending..." : "It still needs doing"}
          </button>
        </div>
      )}

      {(calling && cur.talkUrl) || (chatting && cur.chatUrl) ? (
        <div className="wr-call" role="region" aria-label={`${chatting ? "Chat" : "Call"} with ${cur.name}`}>
          <div className="wr-call-head">
            <span className="wr-call-dot" aria-hidden />
            <span className="wr-call-who">
              <b>{chatting ? "Chat" : "Talk"} with {cur.name}</b>
              <span>{chatting ? "Write" : "Say"} your name and your address so {cur.name} finds your home.</span>
            </span>
            <button type="button" className="wr-call-end" onClick={endCall}>
              {chatting ? "End chat" : "End call"}
            </button>
          </div>
          <iframe
            className="wr-call-frame"
            src={chatting && cur.chatUrl ? cur.chatUrl : startNow(cur.talkUrl!)}
            title={`Live conversation with ${cur.name}`}
            allow="microphone; autoplay; clipboard-write"
            referrerPolicy="strict-origin-when-cross-origin"
          />
          <p className="wr-call-foot">
            Saved for {company}&apos;s office. Needs a repair or a visit? End the {chatting ? "chat" : "call"}, then tap It still needs doing to follow every step.
          </p>
        </div>
      ) : (
        <form
          className="wr-write"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {cur.urgent && (
            <label className={`wr-sos-check${sos ? " is-on" : ""}`}>
              <input type="checkbox" checked={sos} onChange={(e) => setSos(e.target.checked)} />
              It is an emergency
            </label>
          )}
          {sos && cur.urgent && (
            <div className="wr-sosnote">
              <p className="wr-911">
                <b>If anyone is in danger, or you see fire or smell gas, leave and call 911 now.</b>
              </p>
              {afterHours ? (
                <p className="wr-line">
                  Then call the after-hours line: <a href={`tel:${afterHours.replace(/[^\d+]/g, "")}`} className="w-num">{afterHours}</a>. {names.urgent ? `${names.urgent}, agent,` : "An agent"} answers day or night.
                </p>
              ) : (
                <p className="wr-line">Tap what is happening, add a photo, and send. {names.urgent ?? "We"} opens an emergency work order and sends help right away.</p>
              )}
            </div>
          )}
          {mike && (
            <fieldset className="wr-what">
              <legend>{sos && cur.urgent ? "What is happening? Tap one." : "What needs fixing? Tap one."}</legend>
              <div className="wr-what-list">
                {FIX_PROBLEMS.map((f) => (
                  <label key={f.key} className={`wr-what-chip${fixWhat === f.key ? " is-on" : ""}`}>
                    <input type="radio" name="wr-what" value={f.key} checked={fixWhat === f.key} onChange={() => setFixWhat(f.key)} />
                    {f.words}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <label className="wr-text">
            <span>{mike ? "Anything to add? Where in your home?" : HINT[cur.kind]}</span>
            <textarea
              ref={boxRef}
              rows={3}
              maxLength={600}
              value={text}
              placeholder={to ? `Write to ${to}` : "Write to us"}
              onChange={(e) => setText(e.target.value)}
              aria-invalid={problem ? true : undefined}
            />
          </label>
          <ShowMike asResident={asResident} files={files} setFiles={setFiles} disabled={busy} to={to} />
          <p className="wr-note">Never send a card or bank number, a password, a door code or an ID.</p>
          {problem && <p className="wa-problem">{problem}</p>}
          <div className="wr-btns">
            <button type="submit" className={sos && cur.urgent ? "wr-sos" : "wn-give wr-send"} disabled={busy || getting || (text.trim().length === 0 && ready.length === 0 && !(mike && fixWhat))}>
              {busy ? "Sending..." : getting ? "Getting the photo ready..." : to ? `Send to ${to}${sos && cur.urgent ? " now" : ""}` : "Send"}
            </button>
            {cur.chatUrl && (
              <button type="button" className="wr-callbtn" onClick={() => setChatting(true)}>
                {callName ? `Chat with ${callName}` : "Chat"}
              </button>
            )}
            {cur.talkUrl ? (
              <button ref={callRef} type="button" className="wr-callbtn" onClick={() => setCalling(true)}>
                <PhoneIcon />
                {callName ? `Call ${callName}` : "Call"}
              </button>
            ) : cur.tel ? (
              <a className="wr-callbtn" href={cur.tel}>
                <PhoneIcon />
                {callName ? `Call ${callName}` : "Call"}
              </a>
            ) : null}
          </div>
        </form>
      )}
    </section>
  );
}

function PhoneIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z" />
    </svg>
  );
}
