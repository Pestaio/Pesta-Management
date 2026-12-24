import { getCurrentUser } from "@/lib/world/current-user";
import { dateFormat } from "@/lib/world/dates";
import { xlsx } from "@/lib/world/import/xlsx";
import { officeCompany } from "@/lib/world/office-company";
import { readReports } from "@/lib/world/report-read";
import { REPORT_KINDS, REPORT_WORDS, reportFileName, reportSheet } from "@/lib/world/reports";
import { getSource } from "@/lib/world/source";

// One report as a spreadsheet (src/lib/world/reports.ts). Only the office, and only its own company's towns: the
// manager comes from the company's own list, never from the link alone.

export const dynamic = "force-dynamic";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const today = dateFormat({ month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function plain(status: number, words: string): Response {
  return new Response(words, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const kind = REPORT_KINDS.find((k) => k === url.searchParams.get("r"));
  if (!kind) return plain(404, "There is no such report.");
  const user = await getCurrentUser();
  if (user.portal) return plain(404, "This is for the office only.");
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return plain(404, managers.missing);
  const pm = url.searchParams.get("pm");
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return plain(404, "The data has no staff with the property manager role.");
  const got = (await readReports(source, user.orgId, current.id, kind))[kind];
  if (!got.ok) return plain(404, got.missing);
  const company = await officeCompany(user.orgId);
  const now = Date.now();
  const firm = company ? company.name : "Pesta Property Management";
  const whose = current.name === firm ? "" : `, ${current.name}'s buildings`;
  const about = `${firm}${whose}. Made ${today(now)}.${company ? "" : " Demo data: everything here is made up."}`;
  const bytes = xlsx([{ name: REPORT_WORDS[kind].file, rows: reportSheet(got.table, about) }]);
  const name = reportFileName(kind, new Date(now).toISOString().slice(0, 10));
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
