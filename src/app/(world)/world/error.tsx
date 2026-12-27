"use client";

import { useEffect } from "react";

// When a World page breaks, a plain message and one big button, never a blank or technical screen.
export default function WorldError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="wm" role="alert">
      <h1 className="w-play">Something went wrong</h1>
      <p>This page did not load. Your work is safe. Try again, and if it keeps happening, tell the Pesta team.</p>
      <div className="wm-do">
        <button type="button" className="wm-btn" onClick={() => retry()}>
          Try again
        </button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- after an error, a full load starts the page fresh */}
        <a className="wm-link" href="/world">
          Go to the board
        </a>
      </div>
    </div>
  );
}
