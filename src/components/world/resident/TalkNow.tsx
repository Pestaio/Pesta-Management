"use client";

import { useEffect, useRef, useState } from "react";
import { namesOf } from "./names";

// Talk to an agent right now. Joy, Sarah and Mike live in the Pesta voice console: "Talk now" opens the console's
// own live conversation in this page, and "Call" dials them from the resident's own phone. World never places the
// call and never hears it. The console answers, and the request it makes shows under My requests.

export interface TalkAgent {
  name: string;
  helps: string;
  talkUrl: string | null;
  phone: string | null;
  tel: string | null;
  urgent: boolean;
}

export function TalkNow({ agents, company }: { agents: TalkAgent[]; company: string }) {
  const [live, setLive] = useState<TalkAgent | null>(null);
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
      if (a) return setLive(a);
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

  const none = agents.every((a) => !a.talkUrl && !a.tel);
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
      </section>
    );
  return (
    <section ref={sectionRef} tabIndex={-1} id="wr-talk" className="wo-sec wr-talk" aria-labelledby="wr-talk-h">
      <h2 id="wr-talk-h" className="w-head">Talk to us now</h2>
      <p className="wr-talk-sub">Our agents answer right away, any time. Pick who you need.</p>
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
                    setLive(a);
                  }}
                >
                  Talk now
                </button>
              )}
              {a.tel && (
                <a className={`wr-act${a.talkUrl ? "" : " is-main"}`} href={a.tel}>
                  Call {a.name}
                </a>
              )}
              {!a.talkUrl && !a.tel && <span className="wr-off">Answers messages below</span>}
            </span>
          </li>
        ))}
      </ul>
      <dialog ref={dialog} className="wa wr-live" aria-label={live ? `Talking with ${live.name}` : "Talk"} onClose={() => live && close()} onCancel={close}>
        {live?.talkUrl && (
          <>
            <div className="wr-live-head">
              <span className="wr-face" aria-hidden>
                {live.name[0]}
              </span>
              <span className="wr-who">
                <b>{live.name}</b>
                <span>Say your name and your address so {live.name} finds your home.</span>
              </span>
              <button type="button" className="wr-live-x" onClick={close}>
                End and close
              </button>
            </div>
            <iframe className="wr-live-frame" src={live.talkUrl} title={`Live conversation with ${live.name}`} allow="microphone; autoplay; clipboard-write" referrerPolicy="strict-origin-when-cross-origin" />
            <p className="wr-live-foot">
              Uses your microphone. {company}&apos;s agents may record the conversation for quality. What you agree shows under My requests.
            </p>
          </>
        )}
      </dialog>
    </section>
  );
}
