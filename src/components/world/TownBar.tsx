"use client";

import { useSyncExternalStore, type ReactNode } from "react";

// The slim bar over the board and the real map: Game board or Real map, and the towns of a big portfolio, in one row.
// It folds away to a small tab over the board, so the town gets the whole screen. The choice is kept on this device.

const KEY = "w-townbar";

function onChange(cb: () => void) {
  window.addEventListener("w-townbar", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("w-townbar", cb);
    window.removeEventListener("storage", cb);
  };
}

function folded(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "folded";
  } catch {
    return false; // Storage is off (some private windows): the bar stays open.
  }
}

function setFolded(v: boolean) {
  try {
    window.localStorage.setItem(KEY, v ? "folded" : "open");
  } catch {
    // Storage is off: nothing to keep.
  }
  window.dispatchEvent(new Event("w-townbar"));
}

/** summary: what the folded tab says, for example "Game board · Town 1". */
export function TownBar({ summary, children }: { summary: string; children: ReactNode }) {
  const isFolded = useSyncExternalStore(onChange, folded, () => false);
  if (isFolded)
    return (
      <div className="wtb-tab">
        <button type="button" onClick={() => setFolded(false)} aria-expanded={false} title="Show the bar">
          <span>{summary}</span>
          <span aria-hidden>▾</span>
        </button>
      </div>
    );
  return (
    <div className="wtb">
      {children}
      <button type="button" className="wtb-fold" onClick={() => setFolded(true)} aria-expanded={true} aria-label="Fold this bar away" title="Fold this bar away">
        <span aria-hidden>▴</span>
      </button>
    </div>
  );
}
