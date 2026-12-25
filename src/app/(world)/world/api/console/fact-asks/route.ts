import { consoleClientSlugs } from "@/lib/world/console/clients";
import { factAskStore } from "@/lib/world/fact-ask-store";
import { consoleOrg, reply } from "@/lib/world/requests/console-auth";
import { factAskWire } from "@/lib/world/tour-facts";

// The console collects what a client's office asked the leasing agent to find out before a tour (console ask 37):
// GET /world/api/console/fact-asks?client=<the client's console slug>. Signed in with the same secret as the outbox.
// Only reads. Newest first; each ask names the console's call the tour was booked on and the facts still missing.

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
  const store = factAskStore();
  if (!store) return reply(409, { ok: false, problem: "Saving is not switched on in World yet." });
  const asks = await store.list(orgId);
  if (!asks.ok) return reply(409, { ok: false, problem: asks.missing });
  return reply(200, { ok: true, asks: asks.value.map(factAskWire) });
}
