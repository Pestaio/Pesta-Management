import { FIELD, FIELDS, IMPORT_TABS, neverKept, norm, type Field, type FieldKey, type ImportTab } from "./fields";
import type { Table } from "./read";

// Which tab a file is mainly about, and which field each column fills. Pure.

/** How a column got its field: a clear word, a plain word read for the file's main tab, the person's choice. */
export type BoundBy = "word" | "plain" | "chosen";

export interface Binding {
  header: string;
  index: number;
  field: FieldKey | null;
  by: BoundBy | null;
  /** A column that is never read: Social Security, bank, card, passwords, door and gate codes. */
  never: boolean;
}

export interface Match {
  main: ImportTab;
  /** False when nothing in the columns or the name said what the file is about: the screen asks. */
  sure: boolean;
  bindings: Binding[];
}

/** The person's answers, by header in normal form: a field, or "skip" for a column to leave out. */
export type Choices = Record<string, FieldKey | "skip">;

/** Fields whose columns may come more than once ("Phone", "Mobile"): the first one filled wins on each row. */
const MANY = new Set<Field["kind"]>(["phone", "email"]);

const HINTS: [RegExp, ImportTab][] = [
  [/\b(tenant|tenants|resident|residents|rent roll|occupant|occupants|tenancy)\b/, "Residents"],
  [/\b(lease|leases|leasing)\b/, "Leases"],
  [/\b(owner|owners|landlord|landlords|rental owners?)\b/, "Owners"],
  [/\b(vendor|vendors|contractor|contractors|suppliers?)\b/, "Vendors"],
  [/\b(unit|units|unit directory|apartments)\b/, "Units"],
  [/\b(property|properties|building|buildings|rentals|portfolio|communities)\b/, "Properties"],
];

const keyWords = (h: string) => {
  const n = norm(h);
  const bare = n.replace(/ \d+$/, "");
  return bare === n ? [n] : [n, bare];
};

/** The tab a table is mainly about, from its clear column words and its file and sheet names. */
export function mainTab(t: Pick<Table, "headers" | "file" | "sheet">): { tab: ImportTab; sure: boolean } {
  const score = new Map<ImportTab, number>(IMPORT_TABS.map((x) => [x, 0]));
  let clear = 0;
  for (const h of t.headers) {
    if (neverKept(h)) continue;
    const ws = keyWords(h);
    for (const f of FIELDS) {
      const tab = f.tab ?? (f.key === "link.fullName" ? "Residents" : null);
      if (!tab) continue;
      if (ws.some((w) => f.words.includes(w))) {
        score.set(tab, score.get(tab)! + 1);
        clear++;
      } else if (ws.some((w) => f.plain?.includes(w))) score.set(tab, score.get(tab)! + 0.25);
    }
  }
  const name = norm(`${t.sheet} ${t.file.replace(/\.[a-z0-9]+$/i, "")}`);
  let hinted = false;
  for (const [re, tab] of HINTS) {
    if (re.test(name)) {
      score.set(tab, score.get(tab)! + 2);
      hinted = true;
      break;
    }
  }
  let tab: ImportTab = "Residents";
  let best = -1;
  for (const x of IMPORT_TABS) {
    if (score.get(x)! > best) {
      tab = x;
      best = score.get(x)!;
    }
  }
  // A rent roll has more lease words than resident words, but it is about the people: leases come from their rows.
  const named = t.headers.some((h) => keyWords(h).some((w) => FIELD.get("link.fullName")!.words.includes(w) || FIELD.get("Residents.First name")!.words.includes(w)));
  if (tab === "Leases" && named) tab = "Residents";
  return { tab, sure: clear > 0 || hinted };
}

function find(ws: string[], main: ImportTab, taken: Set<FieldKey>): { field: FieldKey; by: BoundBy } | null {
  const free = (f: Field) => !taken.has(f.key) || MANY.has(f.kind);
  const fits = (list: string[] | undefined) => !!list && ws.some((w) => list.includes(w));
  // A clear word of the main tab, a plain word of the main tab, then a clear word of anything else.
  for (const f of FIELDS) if (f.tab === main && free(f) && fits(f.words)) return { field: f.key, by: "word" };
  for (const f of FIELDS) if ((f.tab === main || f.plainFor === main) && free(f) && fits(f.plain)) return { field: f.key, by: "plain" };
  for (const f of FIELDS) if (free(f) && fits(f.words)) return { field: f.key, by: "word" };
  return null;
}

/** Which field each column fills. The person's choices win; a never-kept column stays out whatever they choose. */
export function bind(headers: string[], main: ImportTab, choices: Choices = {}): Binding[] {
  const taken = new Set<FieldKey>();
  const out: Binding[] = headers.map((header, index) => ({ header, index, field: null, by: null, never: neverKept(header) }));
  // Choices first, so a word match never takes a field the person gave to another column.
  for (const b of out) {
    const c = choices[norm(b.header)];
    if (b.never || !c || c === "skip" || !FIELD.has(c)) continue;
    b.field = c;
    b.by = "chosen";
    taken.add(c);
  }
  for (const b of out) {
    if (b.never || b.by || choices[norm(b.header)] === "skip") continue;
    const hit = find(keyWords(b.header), main, taken);
    if (!hit) continue;
    b.field = hit.field;
    b.by = hit.by;
    taken.add(hit.field);
  }
  return out;
}

export function match(t: Table, choices: Choices = {}, main?: ImportTab): Match {
  const guess = mainTab(t);
  const tab = main ?? guess.tab;
  return { main: tab, sure: !!main || guess.sure, bindings: bind(t.headers, tab, choices) };
}

/** The fields a column can be given on screen, for the file's main tab first. */
export function fieldChoices(main: ImportTab): Field[] {
  const mine = FIELDS.filter((f) => f.tab === main || f.tab === null);
  const rest = FIELDS.filter((f) => f.tab !== main && f.tab !== null);
  return [...mine, ...rest];
}
