import { consoleClientSlugs } from "@/lib/world/console/clients";
import { consoleOrg, reply } from "@/lib/world/requests/console-auth";
import { fixWire } from "@/lib/world/fact-fix";
import { getSource } from "@/lib/world/source";

// The console collects the fixes the office made to what the agents say (console ask 34): GET /world/api/console/fixes,
// or with ?client=<the client's console slug> for a client company's own. Signed in with the same secret as the outbox.
// Only reads. Newest first; for the same thing, the newest fix wins.

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const who = consoleOrg(request);
  if ("answer" in who) return who.answer;
  const client = new URL(request.url).searchParams.get("client");
  let orgId = who.orgId;
  if (client !== null) {
    if (!/^[a-z0-9-]{1,80}$/.test(client) || !(await consoleClientSlugs()).includes(client)) return reply(404, { ok: false, problem: "That client is not one World shows." });
    orgId = `console-${client}`;
  }
  const fixes = await (await getSource()).factFixes(orgId);
  if (!fixes.ok) return reply(409, { ok: false, problem: fixes.missing });
  return reply(200, { ok: true, fixes: fixes.value.map(fixWire) });
}
