import { consoleOrg, reply } from "@/lib/world/requests/console-auth";
import { MAX_BODY, parseEvent } from "@/lib/world/requests/intake";
import { getSource } from "@/lib/world/source";

// Where the Pesta voice console posts each step of a request (see src/lib/world/requests/intake.ts and
// docs/console-asks.md). Server to server only. World only listens here. It never calls, texts or emails anyone back.

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const who = consoleOrg(request);
  if ("answer" in who) return who.answer;

  if (!(request.headers.get("content-type") ?? "").includes("application/json")) return reply(415, { ok: false, problem: "Send JSON." });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return reply(413, { ok: false, problem: "The event is too large." });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, problem: "The body is not valid JSON." });
  }

  const parsed = parseEvent(body);
  if (!parsed.ok) return reply(400, { ok: false, problem: parsed.problem });

  const source = await getSource();
  const saved = await source.recordConsoleEvent(who.orgId, parsed.event);
  if (!saved.ok) return reply(409, { ok: false, problem: saved.problem });
  return reply(200, { ok: true, ...saved.value });
}
