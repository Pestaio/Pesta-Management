import { Missing } from "@/components/world/Missing";
import { TownScreen } from "@/components/world/TownScreen";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { hqViewer } from "@/lib/world/viewer";
import { consoleSlugOf } from "@/lib/world/console/world";

// Pesta HQ looks at one company's World the way its property manager sees it: the board or the list, Needs you now
// and the building cards. Read only: nothing here assigns, OKs or adds anything, and a banner says so.

export const dynamic = "force-dynamic";
export const metadata = { title: "Pesta HQ, read only · Pesta World", robots: { index: false } };

export default async function HqLookPage({ searchParams }: { searchParams: Promise<{ org?: string; pm?: string; view?: string; t?: string }> }) {
  const { org, pm, view, t } = await searchParams;
  const viewer = await hqViewer();
  if (!viewer) return <Missing title="Pesta HQ" detail="Pesta HQ is for the Pesta team only." />;
  const source = await getSource();
  const companies = await source.companies();
  if (!companies.ok) return <Missing title="Pesta HQ" detail={companies.missing} />;
  // A real client's World, built live from the voice console (console/world.ts), opens only while the sign-in is on.
  const real = org && (await consoleSlugOf(org)) ? await source.managers(org) : null;
  const company = real?.ok ? { orgId: org!, name: real.value[0]?.name ?? "Client" } : companies.value.find((c) => c.orgId === org);
  if (!company) return <Missing title="Pesta HQ" detail={real && !real.ok ? real.missing : "That company is not on the platform."} />;
  const managers = await source.managers(company.orgId);
  if (!managers.ok) return <Missing title={company.name} detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value[0];
  if (!current) return <Missing title={company.name} detail="This company has no property managers yet." />;
  const town = await source.town(company.orgId, current.id);
  if (!town.ok) return <Missing title={`Town of ${current.name}`} detail={town.missing} />;

  const shown = view === "list" ? "list" : "board";
  const base = `/world/hq/look?org=${encodeURIComponent(company.orgId)}`;
  const at = (m: string, v: "board" | "list") => `${base}&pm=${encodeURIComponent(m)}${v === "list" ? "&view=list" : ""}`;
  const links = {
    board: at(current.id, "board"),
    list: at(current.id, "list"),
    map: "",
    managers: managers.value.map((m) => ({ id: m.id, name: m.name, href: at(m.id, shown) })),
  };
  const theme = await themeChoice();
  return <TownScreen town={town.value} view={shown} links={links} theme={theme} hq={{ orgId: company.orgId, company: company.name, demo: viewer.demo && !real }} want={{ t }} />;
}
