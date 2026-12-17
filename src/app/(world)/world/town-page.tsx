import { Missing } from "@/components/world/Missing";
import { TownScreen } from "@/components/world/TownScreen";
import { getCurrentUser } from "@/lib/world/current-user";
import { screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";

export async function TownPage({ pm, view }: { pm: string | undefined; view: "board" | "list" }) {
  const user = await getCurrentUser();
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Pesta World" detail={managers.missing} />;
  if (managers.value.length === 0) return <Missing title="No property managers yet" detail="The data has no staff with the property manager role." />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  const town = await source.town(user.orgId, current.id);
  if (!town.ok) return <Missing title={`Town of ${current.name}`} detail={town.missing} />;
  return <TownScreen town={town.value} view={view} links={screenLinks("/world", managers.value, current.id, view)} theme={await themeChoice()} />;
}
