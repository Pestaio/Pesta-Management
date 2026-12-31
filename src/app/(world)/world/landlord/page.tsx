import { redirect } from "next/navigation";
import { isConsoleOrg } from "@/lib/world/console/world";
import Link from "next/link";
import { LandlordScreen, PortalHead } from "@/components/world/landlord/LandlordScreen";
import { withPm } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { getCurrentUser } from "@/lib/world/current-user";
import { countWindows } from "@/lib/world/model";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { portalClosed, landlordViewer, portalGone } from "@/lib/world/viewer";
import { fmt } from "@/components/world/board/words";

// The landlord portal (docs/portals.md). A signed-in landlord lands on their own. On demo data, which has no sign-ins,
// this page first lists the demo landlords to look at the portal as one of them.

export const dynamic = "force-dynamic";
export const metadata = { title: "Landlord portal · Pesta World", robots: { index: false } };

export default async function LandlordPage({ searchParams }: { searchParams: Promise<{ as?: string; pm?: string | string[] }> }) {
  const { as, pm: asked } = await searchParams;
  const pm = typeof asked === "string" ? asked : undefined;
  const theme = await themeChoice();
  const source = await getSource();
  // The portals of a real client's World come when its data does; the office there sees its own board.
  const office = await getCurrentUser();
  if (!office.portal && isConsoleOrg(office.orgId)) redirect("/world");
  const viewer = await landlordViewer(as);

  if (viewer) {
    const off = await portalClosed(viewer.orgId, "landlord", viewer.ownerId);
    if (off) return <Missing title="Landlord portal" detail={off} />;
    const portal = await source.ownerPortal(viewer.orgId, viewer.ownerId);
    if (!portal.ok) return <Missing title="Landlord portal" detail={portal.missing} />;
    return <LandlordScreen portal={portal.value} theme={theme} demo={viewer.demo ? { notice: source.notice, asOwner: viewer.ownerId, pm } : null} />;
  }
  const gone = await portalGone();
  if (gone) return <Missing title="Landlord portal" detail={gone} />;
  if (source.name !== "demo") return <Missing title="Landlord portal" detail="Sign in with the link your property manager sent you." />;

  // Demo only: pick a landlord to see the portal as them.
  const user = await getCurrentUser();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="Landlord portal" detail={managers.missing} />;
  const towns = [];
  for (const m of managers.value) {
    const t = await source.town(user.orgId, m.id);
    if (!t.ok) continue;
    const homes = new Map(t.value.buildings.map((b) => [b.id, countWindows(b.windows).total]));
    towns.push({
      id: m.id,
      manager: m.name,
      landlords: [...t.value.districts]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((d) => ({ id: d.id, name: d.name, buildings: d.buildingIds.length, homes: d.buildingIds.reduce((a, id) => a + (homes.get(id) ?? 0), 0) })),
    });
  }
  return (
    <div className="wo">
      <PortalHead role="Landlord" theme={theme} />
      <p className="ws-notice">
        {source.notice} Pick a landlord to see the portal the way they will. A real landlord signs in with their own link and only ever sees theirs.{" "}
        <Link href={withPm("/world", pm)}>Back to the property manager</Link>
      </p>
      <main className="wo-main">
        <section className="wo-hero">
          <p className="wo-kicker">Demo</p>
          <h1 className="w-play">See the landlord portal</h1>
        </section>
        {towns.map((t) => (
          <section key={t.manager} className="wo-sec" aria-label={`Landlords of ${t.manager}`}>
            <h2 className="w-head">Landlords of {t.manager}</h2>
            <ul className="wo-pick">
              {t.landlords.map((l) => (
                <li key={l.id}>
                  <Link href={withPm(`/world/landlord?as=${encodeURIComponent(l.id)}`, t.id)}>
                    <b>{l.name}</b>
                    <span>
                      <span className="w-num">{fmt(l.buildings)}</span> {l.buildings === 1 ? "building" : "buildings"}, <span className="w-num">{fmt(l.homes)}</span> {l.homes === 1 ? "home" : "homes"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}
