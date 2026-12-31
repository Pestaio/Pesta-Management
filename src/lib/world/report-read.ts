import "server-only";
import { isConsoleOrg } from "./console/world";
import type { ClientLeasingView, LeasingView } from "./model";
import { daysBackIn } from "./dates";
import { buildReport, PERIOD_DAYS, peopleReport, PORTFOLIO_KINDS, REPORT_KINDS, savedReport, talksReport, toursReport, type LeasingRows, type ReportKind, type ReportPeriod, type ReportResult } from "./reports";
import type { OpsSource } from "./source";

// The office's reports for one manager's town, read through the source, each source read at most once: the homes and
// repairs, the agents' week, the conversations, and leasing (a client's voice console, or the demo's showings).

const NOT_READ: ReportResult = { ok: false, missing: "Not read." };

/**
 * A client's tours and people, as the voice console gave them to Leasing. With a period, only the tours booked in it;
 * the people already come from the period's calls.
 */
export function clientLeasingRows(v: ClientLeasingView, period?: ReportPeriod): LeasingRows {
  const days = period ? PERIOD_DAYS[period] : null;
  const since = days === null ? -Infinity : daysBackIn(v.zone)(v.now, days - 1);
  return {
    tours: v.bookings
      .filter((b) => b.at >= since)
      .sort((a, b) => b.at - a.at)
      .map((b) => ({ asked: b.came, who: b.who, what: b.what, when: b.when, place: b.address, phone: b.phone, by: b.agent, afterHours: b.afterHours })),
    people: [...v.prospects]
      .sort((a, b) => b.at - a.at)
      .map((p) => ({ last: p.when, name: p.name, phone: p.phone, asked: p.asked, place: p.address, stage: p.office.stage ?? p.stage, calls: p.calls })),
    toursSince: days !== null ? `in the last ${days} days` : v.bookingsSince ? `since ${v.bookingsSince}` : null,
    peopleSpan: v.span,
    // The newest calls are read first: tours can be missing only while the reading has not reached back to the period's start.
    toursSoFar: !v.bookingsComplete && (v.bookingsReadFrom == null || v.bookingsReadFrom > since),
    peopleSoFar: v.callsCovered === false,
  };
}

/** The demo's showings and leads. */
export function demoLeasingRows(v: LeasingView): LeasingRows {
  // Showings nobody can take yet are not booked: they are said apart, never counted as tours.
  const shows = [...v.today, ...v.later].sort((a, b) => a.at - b.at);
  return {
    tours: shows.map((s) => ({
      asked: null,
      who: s.prospect,
      what: s.beds === null ? null : s.beds === 0 ? "Studio" : `${s.beds} bedroom`,
      when: `${s.dayWord}, ${s.time}`,
      place: s.home ? `${s.address}, ${s.home}` : s.address,
      phone: null,
      by: s.agent?.name ?? "Nobody yet",
      afterHours: null,
    })),
    people: v.leads.map((l) => ({ last: l.when, name: l.name, phone: null, asked: l.asked, place: l.address, stage: "Contacted", calls: null })),
    toursSince: "for the next 7 days",
    toursWaiting: v.needs.length,
    peopleSpan: "with no tour yet",
    toursSoFar: false,
  };
}

async function leasingRows(source: OpsSource, orgId: string, managerId: string, period: ReportPeriod): Promise<{ ok: true; value: LeasingRows } | { ok: false; missing: string }> {
  if (isConsoleOrg(orgId)) {
    const v = await source.clientLeasing(orgId, managerId, period);
    return v.ok ? { ok: true, value: clientLeasingRows(v.value, period) } : v;
  }
  const v = await source.leasing(orgId, managerId);
  return v.ok ? { ok: true, value: demoLeasingRows(v.value) } : v;
}

/** Every report (or only one), the agents' ones over a period: the last 7 days, 30 days, or from the first call. */
export async function readReports(source: OpsSource, orgId: string, managerId: string, only?: ReportKind, period: ReportPeriod = "week"): Promise<Record<ReportKind, ReportResult>> {
  const want = (k: ReportKind) => !only || only === k;
  const [data, results, talks, leasing] = await Promise.all([
    PORTFOLIO_KINDS.some(want) ? source.reportData(orgId, managerId) : null,
    want("saved") ? source.agentResults(orgId, managerId, period) : null,
    want("talks") ? source.conversations(orgId, managerId, period) : null,
    want("tours") || want("people") ? leasingRows(source, orgId, managerId, period) : null,
  ]);
  const why = (r: { ok: boolean; missing?: string } | null) => (r && !r.ok && r.missing ? r.missing : "Not read.");
  const out = {} as Record<ReportKind, ReportResult>;
  for (const k of REPORT_KINDS) {
    if (!want(k)) out[k] = NOT_READ;
    else if (k === "saved") out[k] = results?.ok ? savedReport(results.value) : { ok: false, missing: why(results) };
    else if (k === "talks") out[k] = talks?.ok ? { ok: true, table: talksReport(talks.value) } : { ok: false, missing: why(talks) };
    else if (k === "tours" || k === "people") out[k] = leasing?.ok ? { ok: true, table: k === "tours" ? toursReport(leasing.value) : peopleReport(leasing.value) } : { ok: false, missing: why(leasing) };
    else out[k] = data?.ok ? { ok: true, table: buildReport(k, data.value) } : { ok: false, missing: why(data) };
  }
  return out;
}
