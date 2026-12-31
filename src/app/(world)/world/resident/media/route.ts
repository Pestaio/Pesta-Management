import { MEDIA_LIMITS } from "@/lib/world/media";
import { reply } from "@/lib/world/requests/console-auth";
import { fromWorld } from "@/lib/world/same-site";
import { getSource } from "@/lib/world/source";
import { clientViewer, portalClosed, residentViewer } from "@/lib/world/viewer";

// A resident's photo or short video for the agent they picked (Joy, Sarah or Mike): POST the file's bytes here (?as=<resident> on demo data only). Whose
// home it is comes from their sign-in, never from the request. The id that comes back goes with their message.

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!fromWorld(request)) return reply(403, { ok: false, problem: "Send it from the resident portal." });
  if (await clientViewer()) return reply(403, { ok: false, problem: "This is for residents." });
  const v = await residentViewer(new URL(request.url).searchParams.get("as"));
  if (!v) return reply(401, { ok: false, problem: "Sign in with the link your property manager sent you." });
  const off = await portalClosed(v.orgId, "resident", v.residentId);
  if (off) return reply(403, { ok: false, problem: off });
  const said = Number(request.headers.get("content-length") ?? "0");
  if (said > MEDIA_LIMITS.videoBytes) return reply(413, { ok: false, problem: `That video is too long. Keep it under ${MEDIA_LIMITS.videoSeconds} seconds.` });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MEDIA_LIMITS.videoBytes) return reply(413, { ok: false, problem: `That video is too long. Keep it under ${MEDIA_LIMITS.videoSeconds} seconds.` });
  // Part of it is missing: never keep a cut file as if it were whole.
  if (said > 0 && bytes.length !== said) return reply(400, { ok: false, problem: "That did not go through. Try again." });
  const source = await getSource();
  const saved = await source.saveResidentMedia(v.orgId, { residentId: v.residentId, bytes });
  if (!saved.ok) return reply(400, { ok: false, problem: saved.problem });
  return reply(200, { ok: true, id: saved.value.id, kind: saved.value.kind });
}
