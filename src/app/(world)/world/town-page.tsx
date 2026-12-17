import { MapScreen } from "@/components/world/map/MapScreen";
import { Missing } from "@/components/world/Missing";
import type { WorldView } from "@/components/world/TownHeader";
import { TownScreen } from "@/components/world/TownScreen";
import { getCurrentUser } from "@/lib/world/current-user";
import { portfolioMap } from "@/lib/world/geo/us-map";
import type { WorldTown } from "@/lib/world/model";
import { ALL_MANAGERS, companyTown, screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";

export async function TownPage({ pm, view }: { pm: string | undefined; view: WorldView }) {
  const user = await getCurrentUser();
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Pesta World" detail={managers.missing} />;
  if (managers.value.length === 0) return <Missing title="No property managers yet" detail="The data has no staff with the property manager role." />;
  const theme = await themeChoice();

  if (view === "map" && pm === ALL_MANAGERS) {
    const towns: WorldTown[] = [];
    for (const m of managers.value) {
      const t = await source.town(user.orgId, m.id);
      if (!t.ok) return <Missing title={`Town of ${m.name}`} detail={t.missing} />;
      towns.push(t.value);
    }
    const all = companyTown(towns, user.orgId);
    return <MapScreen town={all} map={portfolioMap(towns)} links={screenLinks("/world", managers.value, ALL_MANAGERS, "map")} theme={theme} company notice={source.notice} />;
  }

  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  const town = await source.town(user.orgId, current.id);
  if (!town.ok) return <Missing title={`Town of ${current.name}`} detail={town.missing} />;
  const links = screenLinks("/world", managers.value, current.id, view);
  if (view === "map") return <MapScreen town={town.value} map={portfolioMap([town.value])} links={links} theme={theme} company={false} notice={source.notice} />;
  return <TownScreen town={town.value} view={view} links={links} theme={theme} notice={source.notice} canAdd={source.canWrite} />;
}
