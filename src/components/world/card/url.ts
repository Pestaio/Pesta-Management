"use client";

// The open building lives in the address (?b=...), so a card can be linked and the back button closes it.
// Native history calls keep Next's useSearchParams in step without a trip to the server.

export function openBuilding(id: string) {
  const p = new URLSearchParams(window.location.search);
  if (p.get("b") === id) return;
  p.set("b", id);
  p.delete("hall");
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

// The landlord in focus on the board lives in the address too (?landlord=...): their buildings stay in color,
// every other landlord's fade, and their properties are listed beside the board.

export function openLandlord(id: string) {
  const p = new URLSearchParams(window.location.search);
  if (p.get("landlord") === id) return;
  p.set("landlord", id);
  p.delete("b");
  window.history.pushState(null, "", `?${p.toString()}`);
}

export function closeLandlord() {
  const p = new URLSearchParams(window.location.search);
  if (!p.has("landlord")) return;
  p.delete("landlord");
  const q = p.toString();
  window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
}

// Town Hall's card lives in the address too (?hall=1), so it can be linked and Back closes it. One card at a time.

export function openHall() {
  const p = new URLSearchParams(window.location.search);
  if (p.get("hall") === "1") return;
  p.set("hall", "1");
  p.delete("b");
  window.history.pushState(null, "", `?${p.toString()}`);
}

export function closeHall() {
  const p = new URLSearchParams(window.location.search);
  if (!p.has("hall")) return;
  p.delete("hall");
  const q = p.toString();
  window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
}
