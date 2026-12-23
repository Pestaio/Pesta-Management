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
            <svg className="wpk-chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        ) : (
          <div className="wpk-row-btn is-still">{head}</div>
        )}
        {side && <div className="wpk-row-side">{side}</div>}
      </div>
      {children && open && (
        <div className="wpk-row-body" id={id}>
          {children}
        </div>
      )}
    </li>
  );
}
