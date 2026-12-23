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
import { realPositions, realShapes } from "@/lib/world/geo/positions";
import { topOf } from "@/lib/world/geo/find-building";
import { OPEN_STYLES, satelliteConfig, streetMapConfig } from "@/lib/world/geo/street-map";
import type { RealPoint } from "@/components/world/map/RealMap";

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
  const real = view === "real" ? await realMap(user.orgId, town.value) : undefined;
  // A real client's board draws each building in its real shape and height, when the map has its outline.
  const shown = view === "board" ? await withRealShapes(user.orgId, town.value) : town.value;
  return <TownScreen town={shown} view={view} real={real} links={links} theme={theme} notice={notice} canAdd={source.canWrite && !company} want={want} realClients={realClients} company={company} />;
}

/** What the real map needs: where each building is, from its address, and a plain word for those not on it. */
async function realMap(orgId: string, town: WorldTown) {
  const [found, shapes] = await Promise.all([realPositions(orgId, town.buildings), realShapes(orgId, town.buildings, { waitMs: 1500 })]);
  const points: RealPoint[] = [];
  // Real buildings whose address the map could not find: the office can still tap them on the map.
  const unplaced: { id: string; name: string | null; address: string }[] = [];
  let missing = 0;
  let later = 0;
  let made = 0;
  for (const b of town.buildings) {
    const a = found[b.id];
    const shape = shapes[b.id];
    // The floors World knows, from the map or from the office: the gold building stands that tall.
    const tall = shape ? { shaped: true, roof: shape.roofShape ?? ("flat" as const), ...(shape.floors ? { floors: shape.floors, top: topOf(shape) } : {}) } : {};
    if (a?.at) points.push({ id: b.id, name: b.name ?? null, address: b.address, lat: a.at.lat, lng: a.at.lng, on: a.at.on, ...tall });
    else if (a?.why === "later") later++;
    else if (orgId === "demo-org") made++;
    else {
      missing++;
      unplaced.push({ id: b.id, name: b.name ?? null, address: b.address });
    }
  }
  const words: string[] = [];
  if (made) words.push("The demo company's addresses are made up, so its buildings are not on the real map. A real client's buildings stand here at their own address.");
  if (missing) words.push(`${missing === 1 ? "1 building is" : `${missing} buildings are`} not on the map: the address could not be found. Check the street, city and ZIP code in the property system, or tap the building on the map.`);
  if (later) words.push(`Still finding ${later === 1 ? "1 address" : `${later} addresses`}. Open this again in a minute.`);
  // The street map's own styles when Pesta set open ones; Mapbox styles do not open in this map, so the open ones then.
  const street = streetMapConfig();
  const styles = street?.kind === "open" ? street.styles : OPEN_STYLES;
  return { settings: { styles: { light: styles.light, dark: styles.dark }, satellite: satelliteConfig() }, points, unplaced, missing: words.length ? words.join(" ") : null, canPick: orgId.startsWith("console-") };
}

async function withRealShapes(orgId: string, town: WorldTown): Promise<WorldTown> {
  const shapes = await realShapes(orgId, town.buildings);
  if (Object.keys(shapes).length === 0) return town;
  return { ...town, buildings: town.buildings.map((b) => (shapes[b.id] ? { ...b, realShape: shapes[b.id] } : b)) };
}
