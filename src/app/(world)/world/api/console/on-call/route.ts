import { consoleClientSlugs } from "@/lib/world/console/clients";
import { consoleOrg, reply } from "@/lib/world/requests/console-auth";
import { onCallWire } from "@/lib/world/on-call";
import { getSource } from "@/lib/world/source";

// The console collects who gets the emergency call (console ask 38): GET /world/api/console/on-call, or with
// ?client=<the client's console slug> for a client company's own lists. Signed in with the same secret as the outbox.
// Only reads: the console rings the people, in order; World never calls.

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
  const lists = await (await getSource()).onCallLists(orgId);
  if (!lists.ok) return reply(409, { ok: false, problem: lists.missing });
  return reply(200, {
    ok: true,
    lists: lists.value.map((t) => ({
      manager_id: t.managerId,
      ...onCallWire(t.list),
      changed_by: t.by,
      changed_at: t.at,
    })),
  });
}
