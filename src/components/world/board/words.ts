const nf = new Intl.NumberFormat("en-US");
export const fmt = (n: number) => nf.format(n);
export const homes = (n: number) => `${fmt(n)} ${n === 1 ? "home" : "homes"}`;
/** The word that goes with a count, when the number has its own look: one(3, "building") is "buildings". */
export const one = (n: number, word: string, many = `${word}s`) => (n === 1 ? word : many);
type Homes = { total: number; unsure: number };
/** True when no building counted in gives its homes (HOMES_NOT_KNOWN): then there is no number to show. */
export const noHomes = (c: Homes) => c.unsure > 0 && c.total === 0;
/** "1 building not known", when the homes shown leave out buildings that do not give theirs. Empty when nothing is left out. */
export const homesGap = (c: Homes) => (c.unsure > 0 && c.total > 0 ? `${fmt(c.unsure)} ${one(c.unsure, "building")} not known` : "");
/** The same as a sentence of its own, for a line that already counts every building. */
export const homesGapLine = (c: Homes) => (homesGap(c) ? `The homes of ${fmt(c.unsure)} ${one(c.unsure, "building")} are not known.` : "");
/** "12 homes", "12 homes, 1 building not known", or that the number is not known at all. */
export const homesIn = (c: Homes) => (noHomes(c) ? "homes not known" : [homes(c.total), homesGap(c)].filter(Boolean).join(", "));
/** The same where there is no room for the words: "12+ homes" when some buildings are left out. */
export const homesShort = (c: Homes) => (noHomes(c) ? "homes not known" : `${fmt(c.total)}${c.unsure ? "+" : ""} ${c.total === 1 && !c.unsure ? "home" : "homes"}`);
/** One count of homes for a stat or a table cell: the number from the buildings that give their homes, or "Not known" when none does. */
export const homeCount = (c: Homes, n: number) => (noHomes(c) ? "Not known" : fmt(n));
/** The class for that cell: numbers in Plex Mono, words in the text face. */
export const homeCls = (c: Homes) => (noHomes(c) ? undefined : "w-num");
