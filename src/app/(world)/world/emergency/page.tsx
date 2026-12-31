import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { menuLinks } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { OnCallScreen } from "@/components/world/oncall/OnCallScreen";
import { TownHeader } from "@/components/world/TownHeader";
import { WorldShell } from "@/components/world/WorldShell";
import { isConsoleOrg } from "@/lib/world/console/world";
import { getCurrentUser } from "@/lib/world/current-user";
import { officeCompany } from "@/lib/world/office-company";
import { screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { clientViewer } from "@/lib/world/viewer";

// Emergency Calls (on-call.ts, docs/competitors.md): who gets the emergency call, in order, for one manager's town. The
// demo's office and a client's own office change it; the Pesta team visiting a client's World from Pesta HQ only reads
// it. Only the office.

export const dynamic = "force-dynamic";
export const metadata = { title: "Emergency Calls · Pesta World", robots: { index: false } };

export default async function EmergencyPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  const user = await getCurrentUser();
  if (user.portal) return <Missing title="Emergency Calls" detail="This is for the office only." />;
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Emergency Calls" detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return <Missing title="Emergency Calls" detail="The data has no staff with the property manager role." />;
  const company = await officeCompany(user.orgId);
  const [town, onCall, client] = await Promise.all([source.town(user.orgId, current.id), source.onCall(user.orgId, current.id), clientViewer()]);
  if (!town.ok) return <Missing title="Emergency Calls" detail={town.missing} />;
  if (!onCall.ok) return <Missing title="Emergency Calls" detail={onCall.missing} />;
  const console = isConsoleOrg(user.orgId);
  const canEdit = console ? client?.orgId === user.orgId : source.canWrite;
  const readOnlyWhy = canEdit ? null : console ? "Only the company's own office can change this list." : "Changing this list is not open for this data.";
  const theme = await themeChoice();
  const links = screenLinks("/world", managers.value, current.id, "emergency");
  return (
    <WorldShell
      links={menuLinks(current.id)}
      theme={theme}
      company={company}
      add={source.canWrite && !company ? { managerId: current.id, landlords: [...town.value.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name })) } : undefined}
    >
      <div className="ws ws-office">
        <TownHeader town={town.value} view="emergency" links={links} theme={theme} menu />
        {source.notice && !company && <p className="ws-notice">{source.notice}</p>}
        <main className="ws-main">
          <OnCallScreen key={current.id} view={onCall.value} managerId={current.id} zone={town.value.timeZone} canEdit={canEdit} readOnlyWhy={readOnlyWhy} />
          <Suspense fallback={null}>
            <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} />
          </Suspense>
        </main>
      </div>
    </WorldShell>
  );
}
