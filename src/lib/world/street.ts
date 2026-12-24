// Words read from an address, for the resident's own street map.

/** The street part of an address ("3697 Highland Ct, Irvine" gives "Highland Ct"), or null when there is none. */
export function streetOf(address: string): string | null {
  const first = address.split(",")[0]!.trim();
  const street = first.replace(/^\d+[A-Za-z]?(-\d+)?\s+/, "").replace(/\s*(#|Unit\s|Apt\.?\s|Suite\s).*$/i, "").trim();
  return street && !/^\d+$/.test(street) ? street : null;
}
