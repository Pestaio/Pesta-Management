"use client";

/** Loads the page again, so World asks the voice console afresh. */
export function TryAgain() {
  return (
    <button type="button" className="wm-btn" onClick={() => window.location.reload()}>
      Try again
    </button>
  );
}
