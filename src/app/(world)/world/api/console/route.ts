import { createHash, timingSafeEqual } from "node:crypto";
import { MAX_BODY, parseEvent } from "@/lib/world/requests/intake";
import { getSource } from "@/lib/world/source";

// Where the Pesta voice console posts each step of a request (see src/lib/world/requests/intake.ts and
// docs/console-asks.md). Server to server only: the console signs in with a shared secret from the server
// environment, and the organization comes from the environment too, never from the request.
// World only listens here. It never calls, texts or emails anyone back.

export const dynamic = "force-dynamic";

const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Same answer time whether the secret is close or far off. */
function sameSecret(given: string, secret: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.PESTA_WORLD_INTAKE_SECRET ?? "";
  const orgId = process.env.PESTA_WORLD_INTAKE_ORG ?? "";
  if (secret.length < 32 || !orgId) return reply(503, { ok: false, problem: "The console intake is not set up on this server." });

  const auth = request.headers.get("authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!given || !sameSecret(given, secret)) return reply(401, { ok: false, problem: "Not signed in." });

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
  const saved = await source.recordConsoleEvent(orgId, parsed.event);
  if (!saved.ok) return reply(409, { ok: false, problem: saved.problem });
  return reply(200, { ok: true, ...saved.value });
}
