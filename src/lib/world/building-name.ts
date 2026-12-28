// A building's own name ("The Harbor"), as the client's property system or fact sheets give it, shown with its address
// everywhere a building is named. Many companies call their buildings by name, so the name leads and the address
// follows. A name that only repeats the address is no name.

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The building's name when it has one that says more than its address. */
export function buildingName(b: { name?: string | null; address: string }): string | null {
  const n = b.name?.replace(/\s+/g, " ").trim();
  if (!n) return null;
  const a = flat(b.address);
  const f = flat(n);
  if (!f || f === a || a.startsWith(f) || f.startsWith(a)) return null;
  return n.slice(0, 80);
}

/** "The Harbor, 12 Bay Street", or the address alone when the building has no name. */
export function buildingLabel(b: { name?: string | null; address: string }): string {
  const n = buildingName(b);
  return n ? `${n}, ${b.address}` : b.address;
}

/**
 * The short tag over a building on the board: its own name when it has one, otherwise its street address without the
 * city and state ("12 Bay Street"), so every building can be told apart at a glance. null when there is neither.
 */
export function buildingTag(b: { name?: string | null; address: string }): string | null {
  const n = buildingName(b);
  if (n) return n.length > 28 ? `${n.slice(0, 27).trimEnd()}…` : n;
  const street = (b.address ?? "").split(",")[0]!.replace(/\s+/g, " ").trim();
  if (!street) return null;
  return street.length > 28 ? `${street.slice(0, 27).trimEnd()}…` : street;
}
