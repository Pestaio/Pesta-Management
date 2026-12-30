import { MAX_STEP_BODY, parseStep, signedByConsole, stepSecret } from "@/lib/world/requests/console-steps";
import { orgOfClient } from "@/lib/world/requests/live-requests";
import { stepStore } from "@/lib/world/requests/step-store";

// Where the Pesta voice console sends each step of a resident's live chat request (src/lib/world/requests/
// console-steps.ts, and the console's docs/world-requests.md). Server to server only, signed with PESTA_WORLD_SECRET.
// World only listens here: it never calls, texts or emails anyone back.

export const dynamic = "force-dynamic";

const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  const secret = stepSecret();
  if (!secret) return reply(503, { ok: false, error: "not_configured" });
  const raw = await request.text();
  if (raw.length > MAX_STEP_BODY) return reply(413, { ok: false, error: "too_large" });
  // The signature is checked over the exact bytes, before anything is parsed.
  if (!signedByConsole(raw, request.headers.get("pesta-timestamp"), request.headers.get("pesta-signature"), secret)) return reply(401, { ok: false, error: "bad_signature" });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, error: "bad_body" });
  }
  const parsed = parseStep(body);
  if (!parsed.ok) return reply(400, { ok: false, error: "bad_step", problem: parsed.problem });
  const event = request.headers.get("pesta-event");
  if (event && event !== parsed.step.type) return reply(400, { ok: false, error: "bad_step", problem: "Pesta-Event and type differ." });
  const orgId = await orgOfClient(parsed.step.client, parsed.step.residentId);
  if (!orgId) return reply(404, { ok: false, error: "no_such_client" });
  const saved = await stepStore().add(orgId, parsed.step);
  if (!saved.ok) return reply(503, { ok: false, error: "not_saved" });
  return reply(200, { ok: true, duplicate: saved.value.duplicate });
}
