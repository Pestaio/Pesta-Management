import { redirect } from "next/navigation";
import { isConsoleOrg } from "@/lib/world/console/world";
import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { menuLinks } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { ConsolePanel } from "@/components/world/results/ConsolePanel";
import { ResultsScreen } from "@/components/world/results/ResultsScreen";
import { TownHeader } from "@/components/world/TownHeader";
import { WorldShell } from "@/components/world/WorldShell";
import { getCurrentUser } from "@/lib/world/current-user";
import { screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";

// Agent results (docs/plan.md, "Agent results"): the proof page. What Joy, Sarah and Mike did for one manager's town in
// the last seven days, led by what they answered while the office was closed. Only the office.

export const dynamic = "force-dynamic";
export const metadata = { title: "Agent results · Pesta World", robots: { index: false } };

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  const user = await getCurrentUser();
  if (user.portal) return <Missing title="Agent results" detail="This is for the office only." />;
  // A real client's World has no such list yet (its menu does not show it): its board instead.
  if (isConsoleOrg(user.orgId)) redirect("/world");
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Agent results" detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return <Missing title="Agent results" detail="The data has no staff with the property manager role." />;
  const [town, results, live] = await Promise.all([source.town(user.orgId, current.id), source.agentResults(user.orgId, current.id), source.consoleStatus(user.orgId, current.id)]);
  if (!town.ok) return <Missing title="Agent results" detail={town.missing} />;
  const theme = await themeChoice();
  const links = screenLinks("/world", managers.value, current.id, "results");
  const menu = menuLinks(current.id);
  return (
    <WorldShell
      links={menu}
      theme={theme}
      add={source.canWrite ? { managerId: current.id, landlords: [...town.value.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name })) } : undefined}
    >
      <div className="ws ws-office">
        <TownHeader town={town.value} view="results" links={links} theme={theme} menu />
        {source.notice && <p className="ws-notice">{source.notice} The office hours here are made up too.</p>}
        <main className="ws-main">
          {results.ok ? <ResultsScreen data={results.value} leasingHref={menu.leasing} repairsHref={menu.repairs} /> : <Missing title="Agent results" detail={results.missing} />}
          <ConsolePanel status={live.ok ? live.value : null} managerId={current.id} />
          <Suspense fallback={null}>
            <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} />
          </Suspense>
        </main>
      </div>
    </WorldShell>
  );
}
