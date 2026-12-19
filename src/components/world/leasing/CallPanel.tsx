"use client";

import { useState } from "react";
import { callWords } from "@/lib/world/actions";
import type { CallWords } from "@/lib/world/model";

// One call, opened in place: the recording to listen to and what was said (line by line when the console keeps the lines,
// else its short account of the call). Read from the voice console
// only when someone taps it, so the page stays fast however many calls there are.

export function CallPanel({ callId, who }: { callId: string; who: string }) {
  const [open, setOpen] = useState(false);
  const [got, setGot] = useState<{ ok: true; value: CallWords } | { ok: false; missing: string } | null>(null);
  const id = `wcp-${callId}`;
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && (!got || !got.ok)) {
      setGot(null);
      setGot(await callWords(callId).catch(() => ({ ok: false as const, missing: "The call could not be read just now. Check your internet and try again." })));
    }
  };
  return (
    <>
      <button type="button" className="wcp-btn" aria-expanded={open} aria-controls={id} onClick={toggle}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {open ? <path d="M6 15l6-6 6 6" /> : <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />}
        </svg>
        {open ? "Close the call" : "Hear and read the call"}
      </button>
      {open && (
        <div className="wcp" id={id} role="region" aria-label={`The call with ${who}`}>
          {!got ? (
            <p className="wcp-wait" role="status">Getting the call from the voice console...</p>
          ) : !got.ok ? (
            <p className="wcp-wait" role="status">{got.missing}</p>
          ) : (
            <>
              <div className="wcp-top">
                {got.value.recording ? (
                  <audio className="wcp-audio" controls preload="none" src={got.value.recording}>
                    <a href={got.value.recording} target="_blank" rel="noreferrer">Listen to the call</a>
                  </audio>
                ) : (
                  <p className="wcp-wait">No recording of this call.</p>
                )}
                <span className="wcp-len">{got.value.length ? <span className="w-num">{got.value.length}</span> : null}</span>
                {got.value.consoleUrl && (
                  <a className="wcp-link" href={got.value.consoleUrl} target="_blank" rel="noreferrer">
                    Open in the voice console
                  </a>
                )}
              </div>
              {got.value.lines.length === 0 ? (
                <p className="wcp-wait">The voice console has no words for this call yet.</p>
              ) : got.value.lines.every((l) => !l.who) ? (
                // The console keeps a short account of the call, not every line said: shown as that, never as a dialogue.
                <div className="wcp-short">
                  <b>The call in short</b>
                  <p>{got.value.lines.map((l) => l.text).join(" ")}</p>
                  {got.value.recording && <p className="wcp-len">Play the recording to hear every word.</p>}
                </div>
              ) : (
                <ol className="wcp-lines" tabIndex={0} aria-label="What was said">
                  {got.value.lines.map((l, i) => (
                    <li key={i} className={l.who === "agent" ? "is-agent" : l.who === "caller" ? "is-caller" : ""}>
                      <b>{l.who === "agent" ? (got.value.agent ?? "Agent") : l.who === "caller" ? who : ""}</b>
                      <span>{l.text}</span>
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
