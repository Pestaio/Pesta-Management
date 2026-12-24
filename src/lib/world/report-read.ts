import "server-only";
import { buildReport, REPORT_KINDS, savedReport, type ReportKind, type ReportResult } from "./reports";
import type { OpsSource } from "./source";

// The office's reports for one manager's town, read through the source: the homes and repairs once, the agents' week once.

export async function readReports(source: OpsSource, orgId: string, managerId: string, only?: ReportKind): Promise<Record<ReportKind, ReportResult>> {
  const want = (k: ReportKind) => !only || only === k;
  const [data, results] = await Promise.all([
    REPORT_KINDS.some((k) => k !== "saved" && want(k)) ? source.reportData(orgId, managerId) : null,
    want("saved") ? source.agentResults(orgId, managerId) : null,
  ]);
  const out = {} as Record<ReportKind, ReportResult>;
  for (const k of REPORT_KINDS) {
    if (!want(k)) out[k] = { ok: false, missing: "Not read." };
    else if (k === "saved") out[k] = results?.ok ? savedReport(results.value) : { ok: false, missing: results && !results.ok ? results.missing : "Not read." };
    else out[k] = data?.ok ? { ok: true, table: buildReport(k, data.value) } : { ok: false, missing: data && !data.ok ? data.missing : "Not read." };
  }
  return out;
}
