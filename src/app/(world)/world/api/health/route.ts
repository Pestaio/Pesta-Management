// For the host's health check (render.yaml): the server is up. Reads no data and says nothing about it.

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
