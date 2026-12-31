import { MEDIA_LIMITS } from "@/lib/world/media";
import { reply } from "@/lib/world/requests/console-auth";
import { fromWorld } from "@/lib/world/same-site";
import { getSource } from "@/lib/world/source";
import { clientViewer, portalClosed, vendorViewer } from "@/lib/world/viewer";

// A photo of a vendor's bill: POST the photo's bytes here (?as=<vendor> on demo data only). Which vendor it is comes
// from their sign-in, never from the request. The id that comes back goes with the bill (stepAsVendor's photo).

export const dynamic = "force-dynamic";

const TOO_BIG = "That photo is too big. Take a new one.";

export async function POST(request: Request): Promise<Response> {
  if (!fromWorld(request)) return reply(403, { ok: false, problem: "Send it from the vendor portal." });
  if (await clientViewer()) return reply(403, { ok: false, problem: "This is for vendors." });
  const v = await vendorViewer(new URL(request.url).searchParams.get("as"));
  if (!v) return reply(401, { ok: false, problem: "Sign in with the link your property manager sent you." });
  const off = await portalClosed(v.orgId, "vendor", v.vendorId);
  if (off) return reply(403, { ok: false, problem: off });
  const said = Number(request.headers.get("content-length") ?? "0");
  if (said > MEDIA_LIMITS.photoBytes) return reply(413, { ok: false, problem: TOO_BIG });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MEDIA_LIMITS.photoBytes) return reply(413, { ok: false, problem: TOO_BIG });
  if (said > 0 && bytes.length !== said) return reply(400, { ok: false, problem: "That did not go through. Try again." });
  const source = await getSource();
  const saved = await source.saveVendorMedia(v.orgId, { vendorId: v.vendorId, bytes });
  if (!saved.ok) return reply(400, { ok: false, problem: saved.problem });
  return reply(200, { ok: true, id: saved.value.id });
}
