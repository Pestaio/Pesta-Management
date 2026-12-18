import { Missing } from "@/components/world/Missing";
import { TownScreen } from "@/components/world/TownScreen";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { clientViewer } from "@/lib/world/viewer";

// A client company's own World, after "Sign in with Pesta" (src/lib/world/pesta-login.ts). Which company comes only
// from their signed session, never from the address. Read live from their voice console; nothing is changed here yet.

export const dynamic = "force-dynamic";
export const metadata = { title: "Your World · Pesta World", robots: { index: false } };

export default async function MyWorldPage({ searchParams }: { searchParams: Promise<{ pm?: string; view?: string; t?: string }> }) {
  const { pm, view, t } = await searchParams;
  const me = await clientViewer();
  if (!me) return <Missing title="Your World" detail="Sign in with Pesta to see your World." />;
  const source = await getSource();
  const managers = await source.managers(me.orgId);
  if (!managers.ok) return <Missing title="Your World" detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value[0];
  if (!current) return <Missing title="Your World" detail="Your World has no office yet. Ask the Pesta team." />;
  const town = await source.town(me.orgId, current.id);
  if (!town.ok) return <Missing title="Your World" detail={town.missing} />;

  const shown = view === "list" ? "list" : "board";
  const at = (m: string, v: "board" | "list") => `/world/mine?pm=${encodeURIComponent(m)}${v === "list" ? "&view=list" : ""}`;
  const links = {
    board: at(current.id, "board"),
    list: at(current.id, "list"),
    map: "",
    managers: managers.value.map((m) => ({ id: m.id, name: m.name, href: at(m.id, shown) })),
  };
  const theme = await themeChoice();
  return <TownScreen town={town.value} view={shown} links={links} theme={theme} hq={{ orgId: me.orgId, company: current.name, demo: false, own: true }} want={{ t }} />;
}
