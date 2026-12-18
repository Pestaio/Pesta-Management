import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { signInOn } from "../sign-in";

// The Pesta voice console signs in to World's console endpoints with one shared secret from the server environment.
// The organization comes from the server too, never from the request.

export const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Same answer time whether the secret is close or far off. */
function sameSecret(given: string, secret: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/** The organization for a signed-in console request, or the answer to send back. */
export function consoleOrg(request: Request): { orgId: string } | { answer: Response } {
  const secret = process.env.PESTA_WORLD_INTAKE_SECRET ?? "";
  const orgId = process.env.PESTA_WORLD_INTAKE_ORG ?? "";
  // Real requests never land in a World anyone can open: the team sign-in must be on too.
  if (secret.length < 32 || !orgId || !signInOn()) return { answer: reply(503, { ok: false, problem: "The console intake is not set up on this server." }) };
  const auth = request.headers.get("authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!given || !sameSecret(given, secret)) return { answer: reply(401, { ok: false, problem: "Not signed in." }) };
  return { orgId };
}
