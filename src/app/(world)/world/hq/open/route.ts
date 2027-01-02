import type { NextRequest } from "next/server";
import { goTo } from "@/lib/world/go-to";
import { consoleClientSlugs } from "@/lib/world/console/clients";
import { consoleWorld } from "@/lib/world/console/world";
import { WORLD_ORG_COOKIE } from "@/lib/world/current-user";
import { hqViewer } from "@/lib/world/viewer";

// Pesta HQ opens one company's World, the same World with the same menu its property managers use. The Pesta team
// only: a client signed in with their Pesta login always gets their own company, whatever this says.

export const dynamic = "force-dynamic";

const PLAIN = /^[A-Za-z0-9_-]{1,80}$/;

export async function GET(request: NextRequest) {
  if (!(await hqViewer())) return goTo("/world");
  const org = request.nextUrl.searchParams.get("org") ?? "";
  const pm = request.nextUrl.searchParams.get("pm") ?? "";
  const list = request.nextUrl.searchParams.get("view") === "list";
  const slug = /^console-([a-z0-9-]{1,80})$/.exec(org)?.[1] ?? null;
  if (org !== "demo-org" && !(slug && (await consoleClientSlugs()).includes(slug))) return goTo("/world/hq");
  const res = goTo(`/world${list ? "/list" : ""}`, PLAIN.test(pm) ? { pm } : undefined);
  // The company is read while the browser follows to its board.
  if (slug) void consoleWorld(org).catch(() => undefined);
  res.cookies.set(WORLD_ORG_COOKIE, org, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 86_400 });
  return res;
}
