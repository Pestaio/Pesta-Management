import { redirect } from "next/navigation";
import { isConsoleOrg } from "@/lib/world/console/world";
import Link from "next/link";
import { PortalHead } from "@/components/world/landlord/LandlordScreen";
import { VendorScreen } from "@/components/world/vendor/VendorScreen";
import { withPm } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { getCurrentUser } from "@/lib/world/current-user";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { portalClosed, vendorViewer, portalGone } from "@/lib/world/viewer";

// The vendor portal (docs/portals.md). A signed-in vendor lands on their own. On demo data, which has no sign-ins,
// this page first lists the demo vendors to look at the portal as one of them.

export const dynamic = "force-dynamic";
export const metadata = { title: "Vendor portal · Pesta World", robots: { index: false } };

export default async function VendorPage({ searchParams }: { searchParams: Promise<{ as?: string; pm?: string | string[] }> }) {
  const { as, pm: asked } = await searchParams;
  const pm = typeof asked === "string" ? asked : undefined;
  const theme = await themeChoice();
  const source = await getSource();
  // In a real client's World a vendor signs in with their link (People with access); the office there has no pick list.
  const office = await getCurrentUser();
  if (!office.portal && isConsoleOrg(office.orgId)) redirect("/world");
  const viewer = await vendorViewer(as);

  if (viewer) {
    const off = await portalClosed(viewer.orgId, "vendor", viewer.vendorId);
    if (off) return <Missing title="Vendor portal" detail={off} />;
    const portal = await source.vendorPortal(viewer.orgId, viewer.vendorId);
    if (!portal.ok) return <Missing title="Vendor portal" detail={portal.missing} />;
    return <VendorScreen portal={portal.value} theme={theme} demo={viewer.demo ? { notice: source.notice, asVendor: viewer.vendorId, pm } : null} />;
  }
  const gone = await portalGone();
  if (gone) return <Missing title="Vendor portal" detail={gone} />;
  if (source.name !== "demo") return <Missing title="Vendor portal" detail="Sign in with the link your property manager sent you." />;

  // Demo only: pick a vendor to see the portal as them.
  const user = await getCurrentUser();
  const [managers, vendors] = await Promise.all([source.managers(user.orgId), source.vendors(user.orgId)]);
  if (!managers.ok) return <Missing title="Vendor portal" detail={managers.missing} />;
  if (!vendors.ok) return <Missing title="Vendor portal" detail={vendors.missing} />;
  const towns = managers.value.map((m) => {
    const mine = vendors.value.filter((v) => v.managerId === m.id);
    const cities = [...new Set(mine.map((v) => v.city))];
    return { id: m.id, manager: m.name, cities: cities.map((c) => ({ city: c, vendors: mine.filter((v) => v.city === c) })) };
  });
  return (
    <div className="wo">
      <PortalHead role="Vendor" theme={theme} />
      <p className="ws-notice">
        {source.notice} Pick a vendor to see the portal the way they will. A real vendor signs in with their own link and only ever sees their own jobs.{" "}
        <Link href={withPm("/world", pm)}>Back to the property manager</Link>
      </p>
      <main className="wo-main">
        <section className="wo-hero">
          <p className="wo-kicker">Demo</p>
          <h1 className="w-play">See the vendor portal</h1>
        </section>
        {towns.map((t) =>
          t.cities.map((c) => (
            <section key={`${t.manager}-${c.city}`} className="wo-sec" aria-label={`Vendors in ${c.city}`}>
              <h2 className="w-head">
                {c.city} <span className="wo-hint">for {t.manager}</span>
              </h2>
              <ul className="wo-pick">
                {c.vendors.map((v) => (
                  <li key={v.id}>
                    <Link href={withPm(`/world/vendor?as=${encodeURIComponent(v.id)}`, t.id)}>
                      <b>{v.name}</b>
                      <span>{v.trade}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )),
        )}
      </main>
    </div>
  );
}
