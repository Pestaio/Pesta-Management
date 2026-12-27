import { getCurrentUser } from "@/lib/world/current-user";
import { dateFormat } from "@/lib/world/dates";
import { xlsx } from "@/lib/world/import/xlsx";
import { officeCompany } from "@/lib/world/office-company";
import { readReports } from "@/lib/world/report-read";
import { allReportsFileName, PERIOD_KINDS, periodAbout, periodOf, REPORT_KINDS, REPORT_WORDS, reportFileName, reportSheet, type ReportKind } from "@/lib/world/reports";
import { getSource } from "@/lib/world/source";

// One report as a spreadsheet (src/lib/world/reports.ts), or every ready report in one spreadsheet, one sheet each
// (r=all). The agents' reports over the period asked for (p). Only the office, and only its own company's towns: the
// manager comes from the company's own list, never from the link alone.

export const dynamic = "force-dynamic";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const today = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function plain(status: number, words: string): Response {
  return new Response(words, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const all = url.searchParams.get("r") === "all";
  const kind = REPORT_KINDS.find((k) => k === url.searchParams.get("r"));
  if (!kind && !all) return plain(404, "There is no such report.");
  const period = periodOf(url.searchParams.get("p"));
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
  const whose = current.name === firm ? "" : `, ${current.name}'s buildings`;
  const about = (k: ReportKind) => `${firm}${whose}. Made ${today(now)}.${PERIOD_KINDS.includes(k) ? ` ${periodAbout(period)}` : " As of today."}${company ? "" : " Demo data: everything here is made up."}`;
  const bytes = xlsx(
    kinds.map((k) => {
      const r = got[k];
      return { name: REPORT_WORDS[k].file, rows: r.ok ? reportSheet(r.table, about(k)) : [] };
    }),
  );
  const day = new Date(now).toISOString().slice(0, 10);
  const name = all ? allReportsFileName(period, day) : reportFileName(kind as ReportKind, day, period);
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
