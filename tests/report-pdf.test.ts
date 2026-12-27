import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { PDFDocument } from "pdf-lib";
import { columnWidths, renderReportPdf } from "@/lib/world/report-pdf";
import type { ReportTable } from "@/lib/world/reports";

// The reports as one PDF (report-pdf.ts). Made-up people only.

const talks: ReportTable = {
  kind: "talks",
  columns: [
    { label: "Last talk", kind: "text" },
    { label: "Name", kind: "text" },
    { label: "What they asked", kind: "text" },
    { label: "Times", kind: "count" },
  ],
  rows: Array.from({ length: 140 }, (_, i) => [`Dec ${1 + (i % 27)}`, `Rae Tan ${i}`, "Asked about a studio near the park, whether pets are fine and when a tour could happen on a weekend morning.", 1 + (i % 3)]),
  big: "140",
  small: "people talked with your agents, in the last 30 days",
};
const owing: ReportTable = {
  kind: "owing",
  columns: [
    { label: "Home", kind: "text" },
    { label: "Owes", kind: "money" },
  ],
  rows: [["8 Oak Ct, Unit 2", 1250], ["120 Main St, Unit 3A", 980.5]],
  big: "$2,230.50",
  small: "owed by 2 homes",
  total: ["All together", 2230.5],
};

describe("The reports as a PDF", () => {
  it("fills the page width, giving long columns what short ones leave", () => {
    const w = columnWidths([60, 400, 40, 300], 516);
    expect(Math.round(w.reduce((a, b) => a + b, 0))).toBe(516);
    expect(w[0]).toBe(60);
    expect(w[2]).toBe(40);
    expect(w[1]).toBeCloseTo(208);
    expect(columnWidths([50, 50], 500)).toEqual([250, 250]);
  });

  it("draws a cover and every report, carrying long tables onto more pages", async () => {
    const bytes = await renderReportPdf({
      company: "Maple Homes",
      periodWords: "Last 30 days",
      made: "Made Dec 27, 2026",
      note: "Demo data: everything here is made up.",
      reports: [
        { kind: "talks", table: talks, asOfToday: false },
        { kind: "owing", table: owing, asOfToday: true },
      ],
    });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(4);
    expect(doc.getTitle()).toBe("Pesta World report, Maple Homes, Last 30 days");
  });

  it("still makes a PDF with letters Helvetica lacks and with no report ready", async () => {
    const bytes = await renderReportPdf({ company: "Zoë’s Homes 🏠", periodWords: "Last 7 days", made: "Made Dec 27, 2026", reports: [] });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
