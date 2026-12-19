import { MapScreen } from "@/components/world/map/MapScreen";
import { Missing } from "@/components/world/Missing";
import type { MenuView, WorldView } from "@/components/world/TownHeader";
import { TownScreen } from "@/components/world/TownScreen";
import { menuLinks } from "@/components/world/menu-links";
import { WorldShell } from "@/components/world/WorldShell";
import { getCurrentUser } from "@/lib/world/current-user";
import { portfolioMap } from "@/lib/world/geo/us-map";
import type { WorldTown } from "@/lib/world/model";
import { ALL_MANAGERS, companyTown, screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { clientsSetting } from "@/lib/world/console/clients";
import { hqViewer } from "@/lib/world/viewer";
import { officeCompany } from "@/lib/world/office-company";

export async function TownPage({ pm, view, want }: { pm: string | undefined; view: Exclude<WorldView, MenuView>; want?: { t?: string; landlord?: string; b?: string } }) {
  const user = await getCurrentUser();
  if (user.portal) return <Missing title="Pesta World" detail="This is for the office only." />;
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Pesta World" detail={managers.missing} />;
  if (managers.value.length === 0) return <Missing title="No property managers yet" detail="The data has no staff with the property manager role." />;
  const theme = await themeChoice();
  // A real client's World: no demo notice, nothing added from here, and a menu of only what its data fills.
  const company = await officeCompany(user.orgId);
  const notice = company ? undefined : source.notice;

  if (view === "map" && pm === ALL_MANAGERS) {
    const towns: WorldTown[] = [];
    for (const m of managers.value) {
      const t = await source.town(user.orgId, m.id);
      if (!t.ok) return <Missing title={`Town of ${m.name}`} detail={t.missing} />;
      towns.push(t.value);
    }
    const all = companyTown(towns, user.orgId);
    return (
      <WorldShell links={menuLinks(managers.value[0].id, ALL_MANAGERS)} theme={theme} company={company}>
        <MapScreen town={all} map={portfolioMap(towns)} links={screenLinks("/world", managers.value, ALL_MANAGERS, "map")} theme={theme} company notice={notice} menu />
      </WorldShell>
    );
  }

  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  const town = await source.town(user.orgId, current.id);
  if (!town.ok) return <Missing title={`Town of ${current.name}`} detail={town.missing} />;
  const links = screenLinks("/world", managers.value, current.id, view);
  if (view === "map")
    return (
      <WorldShell links={menuLinks(current.id)} theme={theme} company={company}>
        <MapScreen town={town.value} map={portfolioMap([town.value])} links={links} theme={theme} company={false} notice={notice} menu />
      </WorldShell>
    );
  // The Pesta team on the demo company, with real clients in the console: the way to them is in the notice.
  const set = clientsSetting();
  const realClients = !company && (set === "all" || set.length > 0) && Boolean(source.notice) && Boolean(await hqViewer());
  return <TownScreen town={town.value} view={view} links={links} theme={theme} notice={notice} canAdd={source.canWrite && !company} want={want} realClients={realClients} company={company} />;
}
