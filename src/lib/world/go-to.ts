import { NextResponse } from "next/server";

/**
 * A redirect to a page of this site, by its path alone ("/world"). The browser stays on the address it is on. Never
 * build the address from request.url in a route: behind Render that is the server's own inside address
 * (http://localhost:10000), which no browser can open.
 */
export function goTo(path: string, query?: Record<string, string>): NextResponse {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("goTo takes a path on this site");
  const q = query ? new URLSearchParams(query).toString() : "";
  return new NextResponse(null, { status: 307, headers: { Location: q ? `${path}?${q}` : path } });
}
