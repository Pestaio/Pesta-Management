"use client";

import type React from "react";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { askAsResident, residentChatNote } from "@/lib/world/actions";
import { FIX_PROBLEMS, type FixProblem, type ResidentAskKind } from "@/lib/world/model";
import { whoAnswers, type AgentNames } from "./names";
import { ShowMike, type MikeFile } from "./ShowMike";
import { whose } from "@/lib/world/model";

// Talk to us now: one card, one place. Pick who you need (Joy, Sarah or Mike), then Chat or Call: either opens the
// console's own live conversation page inside the card. Nothing to fill in first, and never a second box. An agent with
// no live chat yet gets a message box instead, and with no live talk in the page Call dials them from the resident's own phone. World never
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
  const chatRef = useRef<HTMLButtonElement>(null);
  // The chat's and the call's own page, each with the signed note saying who the resident is when World can make one
  // (resident-note.ts), so the agent knows them and their open requests whether they write or call. The note is asked
  // for when Chat or Call is tapped; after 3 seconds without it the page opens as before, and a late note never reloads
  // a chat or call already open.
  const [chatSrc, setChatSrc] = useState<{ key: string; src: string } | null>(null);
  const [callSrc, setCallSrc] = useState<{ key: string; src: string } | null>(null);
  const noteTry = useRef(0);
  const withNote = (key: string, name: string, url: string, set: typeof setChatSrc) => {
    const n = ++noteTry.current;
    const put = (src: string) => set((c) => (noteTry.current === n && !(c && c.key === key) ? { key, src } : c));
    set(null);
    const late = setTimeout(() => put(url), 3000);
    residentChatNote(asResident, name).then(
      (note) => {
        clearTimeout(late);
        put(note ? `${url.split("#")[0]}#pw=${note}` : url);
      },
      () => {
        clearTimeout(late);
        put(url);
      },
    );
  };
  const openChat = (p: { key: string; name: string; chatUrl: string | null }) => {
    if (!p.chatUrl) return;
    setCalling(false);
    setChatting(true);
    withNote(p.key, p.name, p.chatUrl, setChatSrc);
  };
  const openCall = (p: { key: string; name: string; talkUrl: string | null }) => {
    if (!p.talkUrl) return;
    setChatting(false);
    setCalling(true);
    withNote(p.key, p.name, startNow(p.talkUrl), setCallSrc);
  };
  const saidRef = useRef<HTMLParagraphElement>(null);
  // Which live conversation is open right now, for the buttons elsewhere on the page.
  const live = useRef<string | null>(null);
  useEffect(() => {
    live.current = chatting ? `chat ${who}` : calling ? `call ${who}` : null;
  }, [chatting, calling, who]);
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
      // Already writing with them: go to that chat, never start it over.
      if (live.current === `chat ${p.key}`) {
        setSos(k === "emergency" && p.urgent);
        show();
        return;
      }
      setWho(p.key);
      setSos(k === "emergency" && p.urgent);
      setCalling(false);
      setChatting(false);
      setProblem(null);
      setFixWhat(null);
      setSaid(null);
      // With live chat, the button opens it at once: one place to write, never a second box.
      if (p.chatUrl) openChat(p);
      show();
      if (!p.chatUrl) requestAnimationFrame(() => boxRef.current?.focus());
    };
    const onTalk = () => {
      const p = picks.find((x) => x.talkUrl && !x.urgent) ?? picks.find((x) => x.talkUrl);
      if (p) {
        if (live.current === `call ${p.key}`) return show();
        setWho(p.key);
        openCall(p);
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
    if (!p.urgent) setSos(false);
    setProblem(null);
    setFixWhat(null);
  };
  // After End chat or End call, the keyboard goes back to the button that opened it, once it is on screen again.
  const backTo = useRef(false);
  useEffect(() => {
    if (calling || chatting || !backTo.current) return;
    backTo.current = false;
    (chatRef.current ?? callRef.current)?.focus();
  }, [calling, chatting]);
  // While a live chat or call is open, the page stays where the resident left it. The console's chat scrolls its newest
  // message into view, and a browser carries that out to this page too, so every reply made the page jump. A scroll is
  // kept only when the resident moved the page themselves (a touch, the wheel, a key, a tap) or the screen changed size,
  // as when a phone's keyboard opens and lifts the page; any other scroll is put back at once.
  useEffect(() => {
    if (!calling && !chatting) return;
    let at = window.scrollY;
    let moved = Date.now();
    const mark = () => {
      moved = Date.now();
    };
    const onScroll = () => {
      if (Date.now() - moved < 1200) at = window.scrollY;
      else if (Math.abs(window.scrollY - at) > 2) window.scrollTo({ top: at, behavior: "instant" });
    };
    const kinds = ["wheel", "touchstart", "touchmove", "keydown", "pointerdown", "resize"] as const;
    for (const k of kinds) window.addEventListener(k, mark, { passive: true, capture: true });
    window.visualViewport?.addEventListener("resize", mark);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      for (const k of kinds) window.removeEventListener(k, mark, { capture: true });
      window.visualViewport?.removeEventListener("resize", mark);
      window.removeEventListener("scroll", onScroll);
    };
  }, [calling, chatting]);

  const endCall = () => {
    backTo.current = true;
    setCalling(false);
    setChatting(false);
  };
  // The phone's Back button and Escape close the chat or call, and leave the resident on their page: the open
  // conversation is one step in the browser's history. A tap on a link inside the page is not a Back.
  const inTalk = calling || chatting;
  useEffect(() => {
    if (!inTalk) return;
    const mine = () => (window.history.state as { wTalk?: boolean } | null)?.wTalk === true;
    const at = window.location.href;
    if (!mine()) window.history.pushState({ wTalk: true }, "", at);
    let backed = false;
    const onBack = () => {
      if (mine() || window.location.href !== at) return;
      backed = true;
      endCall();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) endCall();
    };
    window.addEventListener("popstate", onBack);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("keydown", onKey);
      if (backed || !mine()) return;
      // Ended with the button: take the step out again, without letting the browser move the page.
      const was = window.history.scrollRestoration;
      window.history.scrollRestoration = "manual";
      window.addEventListener("popstate", () => (window.history.scrollRestoration = was), { once: true });
      window.history.back();
    };
  }, [inTalk]);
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

      {sos && cur.urgent && cur.chatUrl && <SosNote afterHours={afterHours} urgent={names.urgent} live />}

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
          {chatting && (cur.talkUrl || cur.tel) ? (
            cur.talkUrl ? (
              <button type="button" className="wr-call-switch" onClick={() => openCall(cur)}>
                <PhoneIcon />
                {`Call ${cur.name} instead`}
              </button>
            ) : (
              <a className="wr-call-switch" href={cur.tel!}>
                <PhoneIcon />
                {`Call ${cur.name} instead`}
              </a>
            )
          ) : calling && cur.chatUrl ? (
            <button type="button" className="wr-call-switch" onClick={() => { setCalling(false); openChat(cur); }}>
              {`Write to ${cur.name} instead`}
            </button>
          ) : null}
          {(chatting && !(chatSrc && chatSrc.key === cur.key)) || (!chatting && !(callSrc && callSrc.key === cur.key)) ? (
            <p className="wr-call-frame wr-call-wait" role="status">
              {chatting ? `Opening the chat with ${cur.name}...` : `Calling ${cur.name}...`}
            </p>
          ) : (
            <iframe
              className="wr-call-frame"
              src={chatting ? chatSrc!.src : callSrc!.src}
              title={`Live conversation with ${cur.name}`}
              allow="microphone; autoplay; clipboard-write"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          )}
          <p className="wr-call-foot">This {chatting ? "chat" : "call"} is saved for {whose(company)} office.</p>
        </div>
      ) : cur.chatUrl ? (
        // The agent takes live chat: two buttons, and either one opens the agent's own chat or call right here.
        <div className="wr-live">
          <p className="wr-live-hint">
            {cur.talkUrl || cur.tel ? `Write to ${cur.name} or call. ` : `Write to ${cur.name}. `}
            You can send a photo in the chat.
          </p>
          <div className="wr-btns">
            <button ref={chatRef} type="button" className="wn-give wr-send" onClick={() => openChat(cur)}>
              {`Chat with ${cur.name}`}
            </button>
            {cur.talkUrl ? (
              <button ref={callRef} type="button" className="wr-callbtn" onClick={() => openCall(cur)}>
                <PhoneIcon />
                {`Call ${cur.name}`}
              </button>
            ) : cur.tel ? (
              <a className="wr-callbtn" href={cur.tel}>
                <PhoneIcon />
                {`Call ${cur.name}`}
              </a>
            ) : null}
          </div>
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
          {sos && cur.urgent && <SosNote afterHours={afterHours} urgent={names.urgent} live={false} />}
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
              readOnly={busy}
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
            {cur.talkUrl ? (
              <button ref={callRef} type="button" className="wr-callbtn" onClick={() => openCall(cur)}>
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

/** For an emergency: 911 first, then the after-hours line or the agent who sends help. */
function SosNote({ afterHours, urgent, live }: { afterHours: string | null; urgent: string | null; live: boolean }): React.ReactElement {
  return (
    <div className="wr-sosnote">
      <p className="wr-911">
        <b>If anyone is in danger, or you see fire or smell gas, leave and call 911 now.</b>
      </p>
      {afterHours ? (
        <p className="wr-line">
          Then call the after-hours line: <a href={`tel:${afterHours.replace(/[^\d+]/g, "")}`} className="w-num">{afterHours}</a>. {urgent ? `${urgent}, agent,` : "An agent"} answers day or night.
        </p>
      ) : live ? (
        <p className="wr-line">Tell {urgent ?? "us"} what is happening in the chat. A photo helps. Help is sent right away.</p>
      ) : (
        <p className="wr-line">Tap what is happening, add a photo, and send. {urgent ?? "We"} opens an emergency work order and sends help right away.</p>
      )}
    </div>
  );
}

function PhoneIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z" />
    </svg>
  );
}
