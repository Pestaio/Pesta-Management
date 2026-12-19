"use client";

import type React from "react";

import { useEffect, useRef, useState } from "react";
import { namesOf } from "./names";

// Talk to an agent right now, three ways, all live: "Talk here" is a voice call in this page (the console's own live
// conversation page, with what is said written out as it is said), "Chat here" is typing, answered at once (the same
// page in its typing mode, console ask 21), "Text" texts them from the resident's own phone when the console says
// they answer texts, and "Call" dials them from the resident's own phone. World never places
// the call and never hears it. The console answers, and the request it makes shows under My requests.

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

export function TalkNow({ agents, company, children }: { agents: TalkAgent[]; company: string; children?: React.ReactNode }) {
  const [live, setLive] = useState<{ agent: TalkAgent; mode: "talk" | "chat" } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (live && !d.open) d.showModal();
    if (!live && d.open) d.close();
  }, [live]);

  // The Talk to us button at the top opens the first agent who can talk, or this card.
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const f = () => {
      const a = agents.find((x) => x.talkUrl && !x.urgent);
      if (a) return setLive({ agent: a, mode: "talk" });
      const c = agents.find((x) => x.chatUrl && !x.urgent);
      if (c) return setLive({ agent: c, mode: "chat" });
      const t = agents.find((x) => x.tel && !x.urgent);
      if (t?.tel) return void (window.location.href = t.tel);
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      sectionRef.current?.focus();
    };
    window.addEventListener("w-talk", f);
    return () => window.removeEventListener("w-talk", f);
  }, [agents]);

  const close = () => {
    setLive(null);
    opener.current?.focus();
  };

  const none = agents.every((a) => !a.talkUrl && !a.chatUrl && !a.tel);
  if (none)
    return (
      <section ref={sectionRef} tabIndex={-1} id="wr-talk" className="wo-sec wr-talk is-off" aria-labelledby="wr-talk-h">
        <div className="wr-talk-row">
          <span className="wr-faces" aria-hidden>
            {agents.map((a) => (
              <span key={a.name} className={`wr-face${a.urgent ? " is-sos" : ""}`}>
                {a.name[0]}
              </span>
            ))}
          </span>
          <span className="wr-who">
            <b id="wr-talk-h">{namesOf(agents)}</b>
            <span>
              {company}&apos;s agents answer every message below, day or night. Talking with them live turns on here once {company} connects them.
            </span>
          </span>
        </div>
        {children}
      </section>
    );
  return (
    <section ref={sectionRef} tabIndex={-1} id="wr-talk" className="wo-sec wr-talk" aria-labelledby="wr-talk-h">
      <h2 id="wr-talk-h" className="w-head">Talk to us now</h2>
      <p className="wr-talk-sub">Talk, chat or call. Pick who you need.</p>
      <ul className="wr-agents">
        {agents.map((a) => (
          <li key={a.name} className={`wr-agent${a.urgent ? " is-sos" : ""}`}>
            <span className="wr-face" aria-hidden>
              {a.name[0]}
            </span>
            <span className="wr-who">
              <b>{a.name}</b>
              <span>{a.helps}</span>
            </span>
            <span className="wr-acts">
              {a.talkUrl && (
                <button
                  type="button"
                  className="wr-act is-main"
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setLive({ agent: a, mode: "talk" });
                  }}
                >
                  Talk here
                </button>
              )}
              {a.chatUrl && (
                <button
                  type="button"
                  className={`wr-act${a.talkUrl ? "" : " is-main"}`}
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setLive({ agent: a, mode: "chat" });
                  }}
                >
                  Chat here
                </button>
              )}
              {a.sms && !a.chatUrl && (
                <a className="wr-act" href={a.sms}>
                  Text {a.name}
                </a>
              )}
              {a.tel && (
                <a className={`wr-act${a.talkUrl || a.chatUrl ? "" : " is-main"}`} href={a.tel}>
                  Call {a.name}
                </a>
              )}
              {!a.talkUrl && !a.chatUrl && !a.tel && <span className="wr-off">Answers messages below</span>}
            </span>
          </li>
        ))}
      </ul>
      <dialog ref={dialog} className="wa wr-live" aria-label={live ? `${live.mode === "chat" ? "Chatting" : "Talking"} with ${live.agent.name}` : "Talk"} onClose={() => live && close()} onCancel={close}>
        {live && (live.mode === "chat" ? live.agent.chatUrl : live.agent.talkUrl) && (
          <>
            <div className="wr-live-head">
              <span className="wr-face" aria-hidden>
                {live.agent.name[0]}
              </span>
              <span className="wr-who">
                <b>{live.agent.name}</b>
                <span>
                  {live.mode === "chat" ? "Type" : "Say"} your name and your address so {live.agent.name} finds your home.
                </span>
              </span>
              <button type="button" className="wr-live-x" onClick={close}>
                {live.mode === "chat" ? "Close" : "End and close"}
              </button>
            </div>
            <iframe
              className="wr-live-frame"
              src={(live.mode === "chat" ? live.agent.chatUrl : live.agent.talkUrl) ?? undefined}
              title={`Live ${live.mode === "chat" ? "chat" : "conversation"} with ${live.agent.name}`}
              allow={live.mode === "chat" ? "clipboard-write" : "microphone; autoplay; clipboard-write"}
              referrerPolicy="strict-origin-when-cross-origin"
            />
            <p className="wr-live-foot">
              {live.mode === "chat" ? "" : "Uses your microphone. "}
              {company}&apos;s agents may record the conversation for quality. What you agree shows under My requests.
            </p>
          </>
        )}
      </dialog>
      {children}
    </section>
  );
}
