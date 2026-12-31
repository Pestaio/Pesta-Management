"use client";

import { useId, useState, type ReactNode } from "react";

// One row of a list: a face, a name with its status, one line of facts and one line of what it is about. One tap
// opens the rest in place: the full words, the call, and the buttons. A quick action (call back) stays on the row.

export function Rows({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul className="wpk-rows" aria-label={label}>
      {children}
    </ul>
  );
}

export function Row({
  face,
  title,
  chips,
  meta,
  snippet,
  aside,
  side,
  alert,
  children,
  startOpen = false,
}: {
  face?: ReactNode;
  title: ReactNode;
  chips?: ReactNode;
  meta?: ReactNode;
  snippet?: ReactNode;
  aside?: ReactNode;
  side?: ReactNode;
  /** What went wrong with a button on the row: shown whether the row is open or closed. */
  alert?: ReactNode;
  children?: ReactNode;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  const head = (
    <>
      {face}
      <span className="wpk-row-main">
        <span className="wpk-row-title">
          <b>{title}</b>
          {chips}
        </span>
        {meta && <span className="wpk-row-meta">{meta}</span>}
        {snippet && <span className="wpk-row-snip">{snippet}</span>}
      </span>
      {aside && <span className="wpk-row-aside">{aside}</span>}
    </>
  );
  return (
    <li className={`wpk-row${open ? " is-open" : ""}`}>
      <div className="wpk-row-head">
        {children ? (
          <button type="button" className="wpk-row-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            {head}
          </button>
        ) : (
          <div className="wpk-row-btn is-still">{head}</div>
        )}
        {side && <div className="wpk-row-side">{side}</div>}
      </div>
      {alert && (
        <p className="wpk-problem wpk-row-alert" role="alert">
          {alert}
        </p>
      )}
      {children && open && (
        <div className="wpk-row-body" id={id}>
          {children}
        </div>
      )}
    </li>
  );
}
