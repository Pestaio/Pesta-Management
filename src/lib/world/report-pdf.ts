import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { money } from "./dates";
import { REPORT_WORDS, type Cell, type ColumnKind, type ReportKind, type ReportTable } from "./reports";

// The reports as one clean PDF, in the look of the voice console's own call report (navy cover with the logo, key
// numbers in a row, then each report as a table with a gold mark, a running header and page numbers on every page).
// Drawn on the server, so it never depends on a browser's print dialog. Only what the reports hold: no prices, no plan.

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const NAVY = hex("#134294");
const GOLD = hex("#FDAC0F");
const INK = hex("#0B1B3F");
const MUTED = hex("#55617E");
const LINE = hex("#E3E9F4");
const WASH = hex("#F6F8FC");
const ON_NAVY = hex("#C9D6F0");
const WHITE = rgb(1, 1, 1);

const PAGE_W = 612, PAGE_H = 792; // US Letter, in points
const M = 48;
const CONTENT_W = PAGE_W - 2 * M;
const FOOTER_TOP = 58;
/** Rows drawn for one report. The spreadsheet always has every row. */
export const PDF_MOST_ROWS = 1500;
/** Lines a long cell may take before it is cut. */
const CELL_LINES = 3;
/** A report with more columns than this goes on landscape pages. */
const WIDE_FROM = 7;

export interface ReportPdfInput {
  /** The company the reports are for. */
  company: string;
  /** "Last 30 days". */
  periodWords: string;
  /** "Made Dec 27, 2026". */
  made: string;
  /** A line under the title, such as the demo label. */
  note?: string | null;
  /** Ready reports, in the order the page shows them. */
  reports: { kind: ReportKind; table: ReportTable; asOfToday: boolean }[];
  /** The Pesta logo for the navy cover (PNG bytes). Without it the wordmark is drawn. */
  logoPng?: Uint8Array | null;
  /** The Pesta logo for a white page's running header (PNG bytes). */
  logoLightPng?: Uint8Array | null;
}

const ODD_SPACES = /[\u2000-\u200A\u202F\u205F\u3000]/g;
const charsets = new WeakMap<PDFFont, Set<number>>();
const known = (f: PDFFont) => {
  let s = charsets.get(f);
  if (!s) charsets.set(f, (s = new Set(f.getCharacterSet())));
  return s;
};

/** Text Helvetica can draw: accents folded when the letter is unknown, odd spaces made plain, anything else left out. */
export function pdfSafe(text: string, font: PDFFont): string {
  const ok = known(font);
  let out = "";
  for (const ch of String(text ?? "").replace(/[\r\n\t]+/g, " ").replace(ODD_SPACES, " ").normalize("NFC")) {
    const cp = ch.codePointAt(0)!;
    if (ok.has(cp)) out += ch;
    else {
      const base = ch.normalize("NFD")[0];
      if (base && ok.has(base.codePointAt(0)!)) out += base;
    }
  }
  return out;
}

function fit(text: string, font: PDFFont, size: number, maxW: number): string {
  const t = pdfSafe(text, font);
  if (font.widthOfTextAtSize(t, size) <= maxW) return t;
  let lo = 0, hi = t.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (font.widthOfTextAtSize(t.slice(0, mid).trimEnd() + "…", size) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? t.slice(0, lo).trimEnd() + "…" : "";
}

/** Words wrapped to lines no wider than `maxW`, at most `most` lines; the last one cut with an ellipsis. */
function wrap(text: string, font: PDFFont, size: number, maxW: number, most = Infinity): string[] {
  const lines: string[] = [];
  let line = "";
  const words = pdfSafe(text, font).split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = line ? `${line} ${w}` : w;
    if (line && font.widthOfTextAtSize(next, size) > maxW) {
      lines.push(line);
      line = w;
      if (lines.length === most) {
        lines[most - 1] = fit(`${lines[most - 1]} ${words.slice(i).join(" ")}`, font, size, maxW);
        return lines;
      }
    } else line = next;
  }
  if (line) lines.push(lines.length < most ? fit(line, font, size, maxW) : line);
  return lines;
}

function show(v: Cell, kind: ColumnKind): string {
  if (v === null || v === "") return "";
  if (typeof v === "number") return kind === "money" ? money(v) : v.toLocaleString("en-US");
  return v;
}

/** Column widths that fill the page: each column as wide as most of its cells, the long ones sharing what is left. Pure. */
export function columnWidths(widths: number[], total: number, least = 38): number[] {
  const want = widths.map((w) => Math.max(least, w));
  const order = want.map((w, i) => [w, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(want.length).fill(0);
  let left = total;
  order.forEach(([w, i], k) => {
    const share = left / (order.length - k);
    out[i] = Math.min(w, share);
    left -= out[i];
  });
  // Room left over goes to every column, in proportion.
  const used = out.reduce((a, b) => a + b, 0);
  return used < total ? out.map((w) => (w * total) / used) : out;
}

export async function renderReportPdf(input: ReportPdfInput, now = new Date()): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const image = async (png: Uint8Array | null | undefined): Promise<PDFImage | null> => {
    if (!png) return null;
    try {
      return await doc.embedPng(png);
    } catch {
      return null;
    }
  };
  const logo = await image(input.logoPng);
  const logoLight = await image(input.logoLightPng);
  doc.setTitle(pdfSafe(`Pesta World report, ${input.company}, ${input.periodWords}`, regular));
  doc.setAuthor("Pesta");
  doc.setCreator("Pesta World");
  doc.setProducer("Pesta");
  doc.setCreationDate(now);
  doc.setModificationDate(now);

  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;
  let section = "Summary";

  const text = (s: string, x: number, y0: number, size: number, font: PDFFont = regular, color: RGB = INK) =>
    page.drawText(pdfSafe(s, font), { x, y: y0, size, font, color });
  const textFit = (s: string, x: number, y0: number, size: number, maxW: number, font: PDFFont = regular, color: RGB = INK) =>
    page.drawText(fit(s, font, size, maxW), { x, y: y0, size, font, color });
  const textRight = (s: string, xRight: number, y0: number, size: number, font: PDFFont = regular, color: RGB = INK) => {
    const t = pdfSafe(s, font);
    page.drawText(t, { x: xRight - font.widthOfTextAtSize(t, size), y: y0, size, font, color });
  };
  const rule = (x: number, y0: number, w: number, thickness = 0.5, color: RGB = LINE) =>
    page.drawLine({ start: { x, y: y0 }, end: { x: x + w, y: y0 }, thickness, color });
  const drawLogo = (x: number, yTop: number, h: number, onNavy: boolean) => {
    const img = onNavy ? logo : logoLight;
    if (img) {
      const w = (img.width / img.height) * h;
      page.drawImage(img, { x, y: yTop - h, width: w, height: h });
      return w;
    }
    // The wordmark: a gold ring and "pesta", so every page says who made it.
    page.drawCircle({ x: x + h * 0.35, y: yTop - h * 0.45, size: h * 0.32, borderColor: GOLD, borderWidth: h * 0.08 });
    page.drawText("pesta", { x: x + h * 0.8, y: yTop - h * 0.72, size: h * 0.75, font: bold, color: onNavy ? WHITE : NAVY });
    return h * 0.8 + bold.widthOfTextAtSize("pesta", h * 0.75);
  };

  /** Every later page: a slim running header, so a loose page still says what it is. */
  /** The size of the pages a report is drawn on: portrait, or landscape for a wide table. */
  let pw = PAGE_W, ph = PAGE_H;
  const cw = () => pw - 2 * M;
  const newPage = () => {
    page = doc.addPage([pw, ph]);
    pages.push(page);
    const top = ph - M + 8;
    const lw = drawLogo(M, top, 20, false);
    const maxW = cw() - lw - 24;
    textRight(fit(`Pesta World report  ·  ${input.company}  ·  ${input.periodWords}`, regular, 8, maxW), pw - M, top - 8, 8, regular, MUTED);
    textRight(fit(section, bold, 8, maxW), pw - M, top - 19, 8, bold, NAVY);
    page.drawRectangle({ x: M, y: top - 27, width: cw(), height: 1.2, color: GOLD });
    y = top - 44;
  };
  const room = (h: number) => y - h >= FOOTER_TOP;

  // --- page 1: the cover and the key numbers --------------------------------------------------------------------
  page = doc.addPage([PAGE_W, PAGE_H]);
  pages.push(page);
  const PANEL = 214;
  page.drawRectangle({ x: 0, y: PAGE_H - PANEL, width: PAGE_W, height: PANEL, color: NAVY });
  page.drawRectangle({ x: 0, y: PAGE_H - PANEL - 4, width: PAGE_W, height: 4, color: GOLD });
  drawLogo(M, PAGE_H - 40, 26, true);
  text("PESTA WORLD REPORT", M, PAGE_H - 98, 9, bold, GOLD);
  const name = wrap(input.company, bold, 26, CONTENT_W, 2);
  name.forEach((l, i) => text(l, M, PAGE_H - 128 - i * 30, 26, bold, WHITE));
  const below = PAGE_H - 128 - (name.length - 1) * 30;
  textFit(input.periodWords, M, below - 26, 12, CONTENT_W, regular, WHITE);
  textFit(input.made, M, below - 44, 9, CONTENT_W, regular, ON_NAVY);
  y = PAGE_H - PANEL - 30;
  if (input.note) {
    textFit(input.note, M, y - 2, 9, CONTENT_W, bold, hex("#A86F00"));
    y -= 20;
  }

  // Key numbers, four to a row: what each report is about, its number, and what the number is.
  text("At a glance", M, y - 12, 13, bold, NAVY);
  y -= 26;
  const per = 4, cellW = CONTENT_W / per, cellH = 78;
  input.reports.forEach((r, i) => {
    const col = i % per;
    if (col === 0) {
      if (i) y -= cellH;
      rule(M, y, CONTENT_W, 0.6);
    }
    const x = M + col * cellW + (col ? 10 : 0);
    const w = cellW - 14;
    if (col) page.drawLine({ start: { x: M + col * cellW, y: y - 8 }, end: { x: M + col * cellW, y: y - cellH + 8 }, thickness: 0.5, color: LINE });
    textFit(REPORT_WORDS[r.kind].title.toUpperCase(), x, y - 14, 6.5, w, bold, MUTED);
    textFit(r.table.big, x, y - 38, 19, w, bold, NAVY);
    wrap(r.table.small, regular, 7, w, 3).forEach((l, k) => text(l, x, y - 52 - k * 9, 7, regular, MUTED));
  });
  if (input.reports.length) {
    y -= cellH;
    rule(M, y, CONTENT_W, 0.6);
  }
  y -= 26;
  if (input.reports.some((r) => r.asOfToday) && input.reports.some((r) => !r.asOfToday)) {
    for (const l of wrap(`What the agents did covers: ${input.periodWords.toLowerCase()}. Homes, rent and repairs are as of today.`, regular, 8.5, CONTENT_W)) {
      text(l, M, y, 8.5, regular, MUTED);
      y -= 12;
    }
    y -= 10;
  }

  // What is inside, with where each report starts (filled in once the pages exist).
  text("Inside", M, y - 12, 13, bold, NAVY);
  y -= 30;
  const contentsTop = y;
  const contentsPage = page;
  const starts: number[] = [];

  // --- one part per report ----------------------------------------------------------------------------------------
  for (const r of input.reports) {
    const words = REPORT_WORDS[r.kind];
    const t = r.table;
    section = words.title;
    [pw, ph] = t.columns.length >= WIDE_FROM ? [PAGE_H, PAGE_W] : [PAGE_W, PAGE_H];
    newPage();
    starts.push(pages.length);
    page.drawRectangle({ x: M, y: y - 17, width: 3, height: 17, color: GOLD });
    text(words.title, M + 10, y - 15, 17, bold, NAVY);
    y -= 25;
    for (const l of wrap(`${words.what} ${t.big} ${t.small}.`, regular, 8.5, cw())) {
      text(l, M, y - 6, 8.5, regular, MUTED);
      y -= 12;
    }
    const rows = t.rows.slice(0, PDF_MOST_ROWS);
    if (t.rows.length > rows.length) {
      text(`The first ${PDF_MOST_ROWS.toLocaleString("en-US")} of ${t.rows.length.toLocaleString("en-US")} are here. The spreadsheet has all of them.`, M, y - 6, 8.5, bold, MUTED);
      y -= 12;
    }
    y -= 12;

    // Columns: as wide as most of their cells, numbers to the right.
    const size = 7.6;
    const natural = t.columns.map((c, k) => {
      // A title may wrap onto two lines, so a column needs only its longest word of it.
      const head = Math.max(...pdfSafe(c.label.toUpperCase(), bold).split(/\s+/).map((w) => bold.widthOfTextAtSize(w, 6.6)));
      const cells = rows.slice(0, 300).map((row) => regular.widthOfTextAtSize(pdfSafe(show(row[k] ?? null, c.kind), regular), size)).sort((a, b) => a - b);
      const usual = cells.length ? cells[Math.floor(cells.length * 0.9)] : 0;
      return Math.min(Math.max(head, usual) + 12, c.kind === "text" ? 230 : 90);
    });
    const widths = columnWidths(natural, cw());
    const right = t.columns.map((c) => c.kind !== "text");

    const head = () => {
      // Titles wrap onto two lines rather than be cut.
      const lines = t.columns.map((c, k) => wrap(c.label.toUpperCase(), bold, 6.6, widths[k] - 10, 2));
      const h = Math.max(...lines.map((l) => l.length)) * 8.2 + 7;
      let x = M;
      lines.forEach((ls, k) => {
        ls.forEach((l, i) => {
          const tx = right[k] ? x + widths[k] - 5 - bold.widthOfTextAtSize(l, 6.6) : x + 5;
          page.drawText(l, { x: tx, y: y - h + 5 + (ls.length - 1 - i) * 8.2, size: 6.6, font: bold, color: MUTED });
        });
        x += widths[k];
      });
      rule(M, y - h, cw(), 0.8, NAVY);
      y -= h;
    };
    const drawRow = (cells: Cell[], font: PDFFont, zebra: boolean) => {
      const lines = t.columns.map((c, k) => {
        const s = show(cells[k] ?? null, c.kind);
        return right[k] ? [fit(s, font, size, widths[k] - 10)] : wrap(s, font, size, widths[k] - 10, CELL_LINES);
      });
      const h = Math.max(1, ...lines.map((l) => l.length)) * 9.6 + 6;
      if (!room(h)) {
        newPage();
        text(`${words.title} (continued)`, M, y - 10, 11, bold, NAVY);
        y -= 20;
        head();
      }
      if (zebra) page.drawRectangle({ x: M, y: y - h, width: cw(), height: h, color: WASH });
      let x = M;
      lines.forEach((ls, k) => {
        ls.forEach((l, i) => {
          const tx = right[k] ? x + widths[k] - 5 - font.widthOfTextAtSize(l, size) : x + 5;
          page.drawText(l, { x: tx, y: y - 10.5 - i * 9.6, size, font, color: INK });
        });
        x += widths[k];
      });
      y -= h;
    };

    head();
    if (!rows.length) {
      text("Nothing here for this period.", M + 5, y - 12, size, regular, MUTED);
      y -= 18;
    }
    rows.forEach((row, i) => drawRow(row, regular, i % 2 === 1));
    if (t.total && t.rows.length === rows.length) {
      if (!room(18)) newPage();
      rule(M, y, cw(), 0.8, INK);
      drawRow(t.total, bold, false);
    }
  }

  // --- the contents on page 1, and a footer on every page -----------------------------------------------------------
  page = contentsPage;
  let cy = contentsTop;
  input.reports.forEach((r, i) => {
    const title = REPORT_WORDS[r.kind].title;
    text(title, M, cy, 10, regular, INK);
    textRight(`Page ${starts[i]}`, PAGE_W - M, cy, 10, regular, MUTED);
    const dotsFrom = M + regular.widthOfTextAtSize(pdfSafe(title, regular), 10) + 8;
    const dotsTo = PAGE_W - M - regular.widthOfTextAtSize(`Page ${starts[i]}`, 10) - 8;
    if (dotsTo > dotsFrom) page.drawLine({ start: { x: dotsFrom, y: cy + 2 }, end: { x: dotsTo, y: cy + 2 }, thickness: 0.6, color: LINE, dashArray: [1, 3] });
    cy -= 18;
  });
  if (!input.reports.length) text("No report is ready yet.", M, cy, 10, regular, MUTED);

  pages.forEach((p, i) => {
    page = p;
    const w = p.getWidth();
    rule(M, 40, w - 2 * M, 0.5);
    textFit(`Pesta World  ·  ${input.company}  ·  ${input.made}`, M, 28, 7.5, w - 2 * M - 80, regular, MUTED);
    textRight(`Page ${i + 1} of ${pages.length}`, w - M, 28, 7.5, regular, MUTED);
  });

  return doc.save();
}
