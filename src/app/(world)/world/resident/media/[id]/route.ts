import { MEDIA_ID, mediaResponse, noMedia } from "@/lib/world/media";
import { getSource } from "@/lib/world/source";
import { residentViewer } from "@/lib/world/viewer";

// A resident opens a photo or video they sent: only their own.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!MEDIA_ID.test(id)) return noMedia();
  const v = await residentViewer(new URL(request.url).searchParams.get("as"));
  if (!v) return noMedia();
  const source = await getSource();
  const m = await source.media(v.orgId, id);
  if (!m.ok || m.value.owner.kind !== "resident" || m.value.owner.id !== v.residentId) return noMedia();
  return mediaResponse(m.value, request.headers.get("range"));
}
