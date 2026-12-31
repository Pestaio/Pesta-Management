import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { ClientLeasingScreen } from "@/components/world/leasing/ClientLeasingScreen";
import { LeasingScreen } from "@/components/world/leasing/LeasingScreen";
import { menuLinks } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { TownHeader } from "@/components/world/TownHeader";
import { WorldShell } from "@/components/world/WorldShell";
import { getCurrentUser } from "@/lib/world/current-user";
import { screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { officeCompany } from "@/lib/world/office-company";

// Leasing (docs/plan.md, "Prospects and showings"): people looking for a home call or write to Sarah, who answers and
// books showings in the calendar of whoever shows the home. The office sees it all here and decides what only a person
// can: who shows a home Sarah could not book, whether a visitor came, who still has to connect a calendar, and what Sarah
// tells callers it takes to rent. Only the office.

export const dynamic = "force-dynamic";
export const metadata = { title: "Leasing · Pesta World", robots: { index: false } };

export default async function LeasingPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  const user = await getCurrentUser();
  if (user.portal) return <Missing title="Leasing" detail="This is for the office only." />;
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Leasing" detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return <Missing title="Leasing" detail="The data has no staff with the property manager role." />;
  // A real client's Leasing comes live from its voice console; only the client itself writes down what happened.
  const company = await officeCompany(user.orgId);
  const [town, leasing, clientLeasing] = await Promise.all([
    source.town(user.orgId, current.id),
    company ? null : source.leasing(user.orgId, current.id),
    // Everyone from the first call on, so the people and the tours count the same calls as the tours list.
    company ? source.clientLeasing(user.orgId, current.id, "all") : null,
  ]);
  if (!town.ok) return <Missing title="Leasing" detail={town.missing} />;
  const theme = await themeChoice();
  const links = screenLinks("/world", managers.value, current.id, "leasing");
  return (
    <WorldShell
      links={menuLinks(current.id)}
      theme={theme}
      company={company}
      add={source.canWrite && !company ? { managerId: current.id, landlords: [...town.value.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name })) } : undefined}
    >
      <div className="ws ws-leasing">
        <TownHeader town={town.value} view="leasing" links={links} theme={theme} menu help={clientLeasing ? "clientLeasing" : "leasing"} />
        {source.notice && !company && <p className="ws-notice">{source.notice} Nobody is called, texted or booked from here: Sarah does that in the console.</p>}
        <main className="ws-main">
          {clientLeasing ? (
            clientLeasing.ok ? <ClientLeasingScreen key={current.id} data={clientLeasing.value} canChange={company?.own ?? false} /> : <Missing title="Leasing" detail={clientLeasing.missing} />
          ) : leasing?.ok ? (
            <LeasingScreen key={current.id} data={leasing.value} canAct={source.canWrite} />
          ) : (
            <Missing title="Leasing" detail={leasing?.missing ?? "Leasing is not in the data yet."} />
          )}
          <Suspense fallback={null}>
            <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} />
          </Suspense>
        </main>
      </div>
    </WorldShell>
  );
}
