"use client";

import { useLinkStatus } from "next/link";
import { useEffect } from "react";

/**
 * Put inside a list link. The moment it is tapped, the link shows a small turning ring and the list fades a little, so a
 * slow answer from the server never looks like a dead tap. Gone again when the new list is on screen.
 */
export function Busy() {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (!pending) return;
    const root = document.documentElement;
    root.classList.add("w-busy");
    return () => root.classList.remove("w-busy");
  }, [pending]);
  return <span className={`wof-busy${pending ? " is-on" : ""}`} aria-hidden />;
}
