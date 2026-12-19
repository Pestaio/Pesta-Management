import { MEDIA_ID, mediaResponse, noMedia } from "@/lib/world/media";
import { consoleOrg } from "@/lib/world/requests/console-auth";
import { getSource } from "@/lib/world/source";

// The console fetches a resident's photo or video here, with its key, for Mike to read (console ask 26):
// GET /world/api/media/<id>, the url in the resident_request's media list.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const who = consoleOrg(request);
  if ("answer" in who) return who.answer;
  const { id } = await params;
  if (!MEDIA_ID.test(id)) return noMedia();
  const source = await getSource();
  const m = await source.media(who.orgId, id);
  if (!m.ok) return noMedia();
  return mediaResponse(m.value, request.headers.get("range"));
}
