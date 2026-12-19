import { redirect } from "next/navigation";

// Older links to HQ's read-only look: the company now opens in its own World, with the same menu as everyone's.

export default async function HqLookPage({ searchParams }: { searchParams: Promise<{ org?: string; pm?: string; view?: string }> }) {
  const { org, pm, view } = await searchParams;
  const q = new URLSearchParams();
  if (typeof org === "string") q.set("org", org);
  if (typeof pm === "string") q.set("pm", pm);
  if (view === "list") q.set("view", "list");
  redirect(`/world/hq/open?${q.toString()}`);
}
