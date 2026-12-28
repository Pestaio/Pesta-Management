import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { menuLinks } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { ConsolePanel } from "@/components/world/results/ConsolePanel";
import { LeasingFunnel } from "@/components/world/results/LeasingFunnel";
import { ResultsScreen } from "@/components/world/results/ResultsScreen";
import { TownHeader } from "@/components/world/TownHeader";
import { WorldShell } from "@/components/world/WorldShell";
import { getCurrentUser } from "@/lib/world/current-user";
import { screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { officeCompany } from "@/lib/world/office-company";

// Agent results (docs/plan.md, "Agent results"), called Performance in the menu: the proof page. What the agents did
// for one manager's town in the last seven days, led by what they answered while the office was closed. In a real
// client's World it is counted live from the voice console's calls. Only the office.

export const dynamic = "force-dynamic";
export const metadata = { title: "Agent results · Pesta World", robots: { index: false } };

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  const user = await getCurrentUser();
  if (user.portal) return <Missing title="Agent results" detail="This is for the office only." />;
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Agent results" detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return <Missing title="Agent results" detail="The data has no staff with the property manager role." />;
  const company = await officeCompany(user.orgId);
  // A client's World also reads its Leasing, for the funnel from the first question to a signed lease.
  const [town, results, live, leasing] = await Promise.all([
    source.town(user.orgId, current.id),
    source.agentResults(user.orgId, current.id),
    company ? null : source.consoleStatus(user.orgId, current.id),
    // Everyone from the first call on, so the people and the tours count the same calls as the tours list.
    company ? source.clientLeasing(user.orgId, current.id, "all") : null,
  ]);
  if (!town.ok) return <Missing title="Agent results" detail={town.missing} />;
  const theme = await themeChoice();
  const links = screenLinks("/world", managers.value, current.id, "results");
  const menu = menuLinks(current.id);
  return (
    <WorldShell
      links={menu}
      theme={theme}
      company={company}
      add={source.canWrite && !company ? { managerId: current.id, landlords: [...town.value.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name })) } : undefined}
    >
      <div className="ws ws-office">
        <TownHeader town={town.value} view="results" links={links} theme={theme} menu />
        {source.notice && !company && <p className="ws-notice">{source.notice} The office hours here are made up too.</p>}
        <main className="ws-main">
          {results.ok ? <ResultsScreen
              data={results.value}
              leasingHref={menu.leasing}
              repairsHref={menu.repairs}
              funnel={
                leasing?.ok ? (
                  <LeasingFunnel
                    tours={leasing.value.bookings.map((b) => b.at)}
                    people={leasing.value.prospects.map((x) => ({ firstAt: x.firstAt, tour: x.tour, office: { stage: x.office.stage, reached: x.office.reached } }))}
                    marked={leasing.value.saving.on && !leasing.value.saving.problem}
                    now={leasing.value.now}
                    span={leasing.value.span}
                    leasingHref={menu.leasing}
                  />
                ) : undefined
              }
            /> : <Missing title="Agent results" detail={results.missing} />}
          {live && <ConsolePanel status={live.ok ? live.value : null} managerId={current.id} />}
          <Suspense fallback={null}>
            <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} />
          </Suspense>
        </main>
      </div>
    </WorldShell>
  );
}
