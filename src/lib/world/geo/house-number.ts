// House numbers, to find a building on the real map by the number on its door (RealMap.tsx).

/**
 * The first house number of an address: "1500 Maple Way" is 1500, "12-14 Bay St" is 12, "12B Oak St" is 12B.
 * A letter is part of the number only when it touches it: in "1500 S Maple Way" the S is South.
 */
export function houseNumber(address: string): string | null {
  const m = /^\s*(\d+)([a-z])?\b/i.exec(address);
  return m ? `${m[1]}${m[2] ? m[2].toUpperCase() : ""}` : null;
}

/** Whether a number on the map ("1500", "1498-1502", "1500;1502") stands for this house number. */
export function numberMatches(onMap: string, ours: string): boolean {
  for (const part of onMap.split(/[;,]/).map((s) => s.trim().toUpperCase())) {
    if (part === ours) return true;
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    const n = Number(/^\d+/.exec(ours)?.[0]);
    if (range && Number.isFinite(n) && n >= Number(range[1]) && n <= Number(range[2]) && (Number(range[1]) - n) % 2 === 0) return true;
  }
  return false;
}
