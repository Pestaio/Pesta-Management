import { consoleClientSlugs } from "@/lib/world/console/clients";
import { consoleOrg, reply } from "@/lib/world/requests/console-auth";
import { handoffWire } from "@/lib/world/handoff";
import { getSource } from "@/lib/world/source";

// The console collects who holds each conversation (console ask 36): GET /world/api/console/handoffs, or with
// ?client=<the client's console slug> for a client company's own. Signed in with the same secret as the outbox. Only
// reads. held_by "person": the agent does not answer that caller until it turns back to "agent".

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
  const steps = await (await getSource()).handoffs(orgId);
  if (!steps.ok) return reply(409, { ok: false, problem: steps.missing });
  return reply(200, { ok: true, callers: steps.value.map(handoffWire) });
}
