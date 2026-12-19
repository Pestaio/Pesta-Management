import { getCurrentUser } from "@/lib/world/current-user";
import { MEDIA_ID, mediaResponse, noMedia } from "@/lib/world/media";
import { getSource } from "@/lib/world/source";

// The office opens a photo or video a resident sent Mike. The sign-in in front of every page (src/proxy.ts) lets only
// the team or the company's own office here; the file must be in the company's own World.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!MEDIA_ID.test(id)) return noMedia();
  const user = await getCurrentUser();
  if (user.portal) return noMedia();
  const source = await getSource();
  const m = await source.media(user.orgId, id);
  if (!m.ok) return noMedia();
  return mediaResponse(m.value, request.headers.get("range"));
}
