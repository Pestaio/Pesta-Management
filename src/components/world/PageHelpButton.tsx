"use client";

import { useId, useRef } from "react";
import type { PageHelp } from "@/lib/world/page-help";

// "How does this work?" (page-help.ts): the same round button in the same place on every page. It opens a short card
// with what the page is for and three or four steps. A real dialog, so Escape closes it and the keyboard stays inside.

export function PageHelpButton({ help }: { help: PageHelp }) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <button type="button" className="wt-btn wt-help" onClick={() => box.current?.showModal()} aria-haspopup="dialog" aria-label={`How does ${help.title.replace(/^The /, "the ")} work?`}>
        <span className="wt-help-q" aria-hidden>
          ?
        </span>
        <span className="wt-btn-word">How does this work?</span>
      </button>
      <dialog
        ref={box}
        className="wt-help-box"
        aria-labelledby={`${id}-h`}
        onClick={(e) => {
          // A tap on the dimmed backdrop closes it.
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="wt-help-in">
          <p className="wt-help-kick">How it works</p>
          <h2 id={`${id}-h`} className="wt-help-h w-head">
            {help.title}
          </h2>
          <p className="wt-help-what">{help.what}</p>
          <ol className="wt-help-steps">
            {help.steps.map((s, i) => (
              <li key={i}>
                <span className="wt-help-n w-num" aria-hidden>
                  {i + 1}
                </span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <form method="dialog">
            <button type="submit" className="wpk-btn is-main wt-help-ok" autoFocus>
              Got it
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
