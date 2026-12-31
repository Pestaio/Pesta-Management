import { readFile } from "node:fs/promises";
import path from "node:path";
import { getCurrentUser } from "@/lib/world/current-user";
import { dateFormat, ymdIn } from "@/lib/world/dates";
import { xlsx } from "@/lib/world/import/xlsx";
import { officeCompany } from "@/lib/world/office-company";
import { readReports } from "@/lib/world/report-read";
import { renderReportPdf } from "@/lib/world/report-pdf";
import { allReportsFileName, PERIOD_COVER, PERIOD_KINDS, periodAbout, periodOf, REPORT_KINDS, REPORT_WORDS, reportFileName, reportSheet, type ReportKind } from "@/lib/world/reports";
import { getSource } from "@/lib/world/source";
import { whose as possessive } from "@/lib/world/model";

// One report as a spreadsheet (src/lib/world/reports.ts), or every ready report in one spreadsheet, one sheet each
// (r=all). The agents' reports over the period asked for (p). As a clean PDF with f=pdf (report-pdf.ts), in the look of
// the voice console's own call report. Only the office, and only its own company's towns: the manager comes from the
// company's own list, never from the link alone.

export const dynamic = "force-dynamic";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The logos for the PDF, read once per server: white for the navy cover, colour for the white pages. */
const logos = new Map<string, Promise<Uint8Array | null>>();
const loadLogo = (file: string) => {
  let l = logos.get(file);
  if (!l) logos.set(file, (l = readFile(path.join(process.cwd(), "public", "brand", file)).then((b) => new Uint8Array(b), () => null)));
  return l;
};

function plain(status: number, words: string): Response {
  return new Response(words, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const all = url.searchParams.get("r") === "all";
  const kind = REPORT_KINDS.find((k) => k === url.searchParams.get("r"));
  if (!kind && !all) return plain(404, "There is no such report.");
  const period = periodOf(url.searchParams.get("p"));
  const pdf = url.searchParams.get("f") === "pdf";
  const user = await getCurrentUser();
  if (user.portal) return plain(404, "This is for the office only.");
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return plain(404, managers.missing);
  const pm = url.searchParams.get("pm");
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return plain(404, "The data has no staff with the property manager role.");
  const got = await readReports(source, user.orgId, current.id, kind, period);
  const kinds = (all ? REPORT_KINDS : [kind as ReportKind]).filter((k) => got[k].ok);
  if (!kinds.length) {
    const first = got[kind ?? REPORT_KINDS[0]];
    return plain(404, all ? "No report is ready yet." : !first.ok ? first.missing : "This report is not ready yet.");
  }
  const company = await officeCompany(user.orgId);
  const now = Date.now();
  const firm = company ? company.name : "Pesta Property Management";
  const whose = current.name === firm ? "" : `, ${possessive(current.name)} buildings`;
  // The day where the buildings are, not in London: a report made at 5 PM in California is today's, not tomorrow's.
  const town = await source.town(user.orgId, current.id);
  const zone = (town.ok && town.value.timeZone) || "America/Los_Angeles";
  const today = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: zone });
  const on = ymdIn(zone)(now);
  const day = `${on.year}-${String(on.month).padStart(2, "0")}-${String(on.day).padStart(2, "0")}`;
  if (pdf) {
    const bytes = await renderReportPdf({
      company: current.name === firm ? firm : `${firm}, ${possessive(current.name)} buildings`,
      periodWords: PERIOD_COVER[period],
      made: `Made ${today(now)}`,
      note: company ? null : "Demo data: everything here is made up.",
      reports: kinds.map((k) => {
        const r = got[k];
        return { kind: k, table: (r as Extract<typeof r, { ok: true }>).table, asOfToday: !PERIOD_KINDS.includes(k) };
      }),
      logoPng: await loadLogo("pesta-logo-reversed.png"),
      logoLightPng: await loadLogo("pesta-logo-trimmed.png"),
    });
    const name = all ? allReportsFileName(period, day, "pdf") : reportFileName(kind as ReportKind, day, period, "pdf");
    return file(bytes, "application/pdf", name);
  }
  const about = (k: ReportKind) => `${firm}${whose}. Made ${today(now)}.${PERIOD_KINDS.includes(k) ? ` ${periodAbout(period)}` : " As of today."}${company ? "" : " Demo data: everything here is made up."}`;
  const bytes = xlsx(
    kinds.map((k) => {
      const r = got[k];
      return { name: REPORT_WORDS[k].file, rows: r.ok ? reportSheet(r.table, about(k)) : [] };
    }),
  );
  const name = all ? allReportsFileName(period, day) : reportFileName(kind as ReportKind, day, period);
  return file(bytes, XLSX_TYPE, name);
}

function file(bytes: Uint8Array, type: string, name: string): Response {
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
