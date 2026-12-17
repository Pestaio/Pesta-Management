import { consoleOrg, reply } from "@/lib/world/requests/console-auth";
import { toWire } from "@/lib/world/requests/outbox";
import { getSource } from "@/lib/world/source";

// The console collects the office's picks here: GET /world/api/console/outbox?since=<ISO time>.
// For each pick (kind "assign"), the agents send the job and post the dispatch step back to /world/api/console.
// For each paid bill (kind "bill_paid"), the agents tell the vendor it is paid.

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const who = consoleOrg(request);
  if ("answer" in who) return who.answer;
  const sinceText = new URL(request.url).searchParams.get("since");
  const since = sinceText ? Date.parse(sinceText) : 0;
  if (!Number.isFinite(since)) return reply(400, { ok: false, problem: "since must be a date and time like 2026-12-17T15:04:05Z." });
  const source = await getSource();
  const out = await source.outbox(who.orgId, since);
  if (!out.ok) return reply(409, { ok: false, problem: out.missing });
  return reply(200, { ok: true, assignments: out.value.map(toWire) });
}
