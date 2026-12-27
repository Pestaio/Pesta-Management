import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { menuLinks } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { ReportsScreen } from "@/components/world/reports/ReportsScreen";
import { TownHeader } from "@/components/world/TownHeader";
import { WorldShell } from "@/components/world/WorldShell";
import { getCurrentUser } from "@/lib/world/current-user";
import { officeCompany } from "@/lib/world/office-company";
import { readReports } from "@/lib/world/report-read";
import { periodOf, REPORT_KINDS } from "@/lib/world/reports";
import { screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";

// Reports (docs/competitors.md, "Reports in one tap"): every home and its rent, who owes, empty homes, open repairs and
// the hours the agents saved, for one manager's town. Each one opens here and downloads as a spreadsheet. Only the office.

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports · Pesta World", robots: { index: false } };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ pm?: string; see?: string; p?: string }> }) {
  const { pm, see, p } = await searchParams;
  const period = periodOf(p);
  const user = await getCurrentUser();
  if (user.portal) return <Missing title="Reports" detail="This is for the office only." />;
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Reports" detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return <Missing title="Reports" detail="The data has no staff with the property manager role." />;
  const company = await officeCompany(user.orgId);
  const [town, reports] = await Promise.all([source.town(user.orgId, current.id), readReports(source, user.orgId, current.id, undefined, period)]);
  if (!town.ok) return <Missing title="Reports" detail={town.missing} />;
  const theme = await themeChoice();
  const links = screenLinks("/world", managers.value, current.id, "reports");
  const open = REPORT_KINDS.find((k) => k === see) ?? null;
  return (
    <WorldShell
      links={menuLinks(current.id)}
      theme={theme}
      company={company}
      add={source.canWrite && !company ? { managerId: current.id, landlords: [...town.value.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name })) } : undefined}
    >
      <div className="ws ws-office">
        <TownHeader town={town.value} view="reports" links={links} theme={theme} menu />
        {source.notice && !company && <p className="ws-notice">{source.notice}</p>}
        <main className="ws-main">
          <ReportsScreen reports={reports} see={open} pm={current.id} period={period} demo={!company} />
          <Suspense fallback={null}>
            <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} />
          </Suspense>
        </main>
      </div>
    </WorldShell>
  );
}
