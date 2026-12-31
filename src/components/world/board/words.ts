const nf = new Intl.NumberFormat("en-US");
export const fmt = (n: number) => nf.format(n);
export const homes = (n: number) => `${fmt(n)} ${n === 1 ? "home" : "homes"}`;
/** The word that goes with a count, when the number has its own look: one(3, "building") is "buildings". */
export const one = (n: number, word: string, many = `${word}s`) => (n === 1 ? word : many);
/** "12 homes", or that the number is not known, when a building counted in does not give its homes (HOMES_NOT_KNOWN). */
export const homesIn = (c: { total: number; unsure: number }) => (c.unsure ? "homes not known" : homes(c.total));
/** One count of homes for a stat or a table cell: the number, or "Not known" when a building counted in has no number. */
export const homeCount = (c: { unsure: number }, n: number) => (c.unsure ? "Not known" : fmt(n));
/** The class for that cell: numbers in Plex Mono, words in the text face. */
export const homeCls = (c: { unsure: number }) => (c.unsure ? undefined : "w-num");
