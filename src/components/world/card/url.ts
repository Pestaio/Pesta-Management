"use client";

// The open building lives in the address (?b=...), so a card can be linked and the back button closes it.
// Native history calls keep Next's useSearchParams in step without a trip to the server.

export function openBuilding(id: string) {
  const p = new URLSearchParams(window.location.search);
  if (p.get("b") === id) return;
  p.set("b", id);
  window.history.pushState(null, "", `?${p.toString()}`);
}

export function closeBuilding() {
  const p = new URLSearchParams(window.location.search);
  if (!p.has("b")) return;
  p.delete("b");
  const q = p.toString();
  // Replace, so Back after closing goes where you were before the card, not into it again.
  window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
}
