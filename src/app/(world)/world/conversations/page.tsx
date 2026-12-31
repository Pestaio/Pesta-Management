import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { menuLinks } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { ConversationsScreen } from "@/components/world/conversations/ConversationsScreen";
import { TownHeader } from "@/components/world/TownHeader";
import { WorldShell } from "@/components/world/WorldShell";
import { isConsoleOrg } from "@/lib/world/console/world";
import { getCurrentUser } from "@/lib/world/current-user";
import { officeCompany } from "@/lib/world/office-company";
import { screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { clientViewer } from "@/lib/world/viewer";

// Conversations (handoff.ts, docs/competitors.md): everyone who talked with the agents lately, and who has each one. The
// demo's office and a client's own office take a caller or give them back; the Pesta team visiting a client's World
// from Pesta HQ only reads it. Only the office.

export const dynamic = "force-dynamic";
export const metadata = { title: "Conversations · Pesta World", robots: { index: false } };

export default async function ConversationsPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  const user = await getCurrentUser();
  if (user.portal) return <Missing title="Conversations" detail="This is for the office only." />;
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Conversations" detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return <Missing title="Conversations" detail="The data has no staff with the property manager role." />;
  const company = await officeCompany(user.orgId);
  const [town, talks, client] = await Promise.all([source.town(user.orgId, current.id), source.conversations(user.orgId, current.id), clientViewer()]);
  if (!town.ok) return <Missing title="Conversations" detail={town.missing} />;
  if (!talks.ok) return <Missing title="Conversations" detail={talks.missing} />;
  const console = isConsoleOrg(user.orgId);
  const canEdit = console ? client?.orgId === user.orgId : source.canWrite;
  const readOnlyWhy = canEdit ? null : console ? "Only the company's own office can take conversations." : "Taking conversations is not open for this data.";
  const theme = await themeChoice();
  const links = screenLinks("/world", managers.value, current.id, "conversations");
  return (
    <WorldShell
      links={menuLinks(current.id)}
      theme={theme}
      company={company}
      add={source.canWrite && !company ? { managerId: current.id, landlords: [...town.value.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name })) } : undefined}
    >
      <div className="ws ws-office">
        <TownHeader town={town.value} view="conversations" links={links} theme={theme} menu />
        {source.notice && !company && <p className="ws-notice">{source.notice}</p>}
        <main className="ws-main">
          <ConversationsScreen key={current.id} view={talks.value} managerId={current.id} zone={town.value.timeZone} canChange={canEdit} readOnlyWhy={readOnlyWhy} />
          <Suspense fallback={null}>
            <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} />
          </Suspense>
        </main>
      </div>
    </WorldShell>
  );
}
