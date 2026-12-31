import { guessSeparator, parseCsv } from "../csv";
import { FIELDS, neverKept, norm } from "./fields";

// Files to tables. Pure but for readFile, which runs in the browser: the client's file never leaves their computer
// in step 1 (docs/importer.md).

/** One sheet of one file, as a grid of cell text. */
export interface Sheet {
  /** The file's name, as the person gave it. */
  file: string;
  /** The sheet's name in a workbook; empty for a CSV. */
  sheet: string;
  grid: string[][];
}

/** A sheet with its header row found. */
export interface Table {
  file: string;
  sheet: string;
  headers: string[];
  rows: string[][];
  /** The line number in the file of the first row under the header, counted from 1, for "Row 12 in rent roll.xlsx". */
  firstLine: number;
  /** Each row's own line in the file: empty lines are skipped, so it is not always the first line plus its place. */
  lines?: number[];
}

/** A cell as text: dates as YYYY-MM-DD, whole numbers without ".0", Yes and No for checkboxes. */
export function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return "";
    // Workbook dates have no time zone: read them as UTC so a date never moves a day.
    const y = v.getUTCFullYear();
    const m = String(v.getUTCMonth() + 1).padStart(2, "0");
    const d = String(v.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : "";
  return String(v).replace(/\u00a0/g, " ").trim();
}

const KNOWN = new Set(FIELDS.flatMap((f) => [...f.words, ...(f.plain ?? [])]));

function headerScore(row: string[]): number {
  let known = 0;
  let filled = 0;
  for (const c of row) {
    const t = c.trim();
    if (!t) continue;
    filled++;
    const n = norm(t);
    if (KNOWN.has(n) || KNOWN.has(n.replace(/ \d+$/, "")) || neverKept(t)) known++;
  }
  return filled < 2 ? -1 : known * 10 + Math.min(filled, 9);
}

/** The header row: of the first 20 rows, the one with the most known column words, so a title banner is skipped. */
export function findHeader(grid: string[][]): number {
  let best = -1;
  let bestScore = -1;
  for (let i = 0; i < Math.min(grid.length, 20); i++) {
    const s = headerScore(grid[i]);
    if (s > bestScore) {
      best = i;
      bestScore = s;
    }
  }
  return bestScore < 0 ? -1 : best;
}

/** A sheet as a table: the header row, then every row under it that has anything in it. */
export function toTable(s: Sheet): Table | null {
  const h = findHeader(s.grid);
  if (h === -1) return null;
  const width = s.grid[h].length;
  const headers = s.grid[h].map((c, i) => c.trim() || `Column ${i + 1}`);
  const rows: string[][] = [];
  const lines: number[] = [];
  for (let i = h + 1; i < s.grid.length; i++) {
    const r = s.grid[i];
    if (!r.some((c) => c.trim())) continue;
    rows.push(Array.from({ length: width }, (_, j) => (r[j] ?? "").trim()));
    lines.push(i + 1);
  }
  return { file: s.file, sheet: s.sheet, headers, rows, firstLine: h + 2, lines };
}

/** Text from a CSV, a semicolon file or a tab file, including what a Google Sheet link returns. */
export function sheetFromText(text: string, file: string, sheet = ""): Sheet {
  return { file, sheet, grid: parseCsv(text, guessSeparator(text), true) };
}

/** Kinds of file the importer reads. */
export const READS = ".xlsx,.csv,.tsv,.txt";

export class ImportFileError extends Error {
  constructor(public readonly reason: "kind" | "unreadable" | "empty") {
    super(reason);
  }
}

/** Every sheet in a file the person picked: each tab of an Excel workbook, or the one table of a CSV. Browser only. */
export async function readFile(file: File): Promise<Sheet[]> {
  const name = file.name;
  const lower = name.toLowerCase();
  if (lower.endsWith(".xls") || lower.endsWith(".numbers") || lower.endsWith(".ods")) throw new ImportFileError("kind");
  if (lower.endsWith(".xlsx") || file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
    let sheets: { sheet: string; data: unknown[][] }[];
    try {
      const { default: readXlsx } = await import("read-excel-file/browser");
      sheets = await readXlsx(file);
    } catch {
      throw new ImportFileError("unreadable");
    }
    const out = sheets.map((s) => ({ file: name, sheet: s.sheet, grid: s.data.map((r) => r.map(cellText)) })).filter((s) => s.grid.length);
    if (!out.length) throw new ImportFileError("empty");
    return out;
  }
  if (/\.(csv|tsv|txt)$/.test(lower) || file.type.startsWith("text/")) {
    const text = await file.text();
    if (!text.trim()) throw new ImportFileError("empty");
    return [sheetFromText(text, name)];
  }
  throw new ImportFileError("kind");
}
