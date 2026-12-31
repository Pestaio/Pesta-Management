import { redirect } from "next/navigation";
import { isConsoleOrg } from "@/lib/world/console/world";
import Link from "next/link";
import { PortalHead } from "@/components/world/landlord/LandlordScreen";
import { ResidentScreen } from "@/components/world/resident/ResidentScreen";
import { withPm } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { getCurrentUser } from "@/lib/world/current-user";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { residentTalkAgents } from "@/lib/world/console/agents";
import { portalClosed, residentViewer, portalGone } from "@/lib/world/viewer";
import { residentLook } from "@/lib/world/geo/resident-look";
import { withLiveRequests } from "@/lib/world/requests/live-requests";

// The resident portal (docs/portals.md). A signed-in resident lands on their own home. On demo data, which has no
// sign-ins, this page first lists a few demo residents to look at the portal as one of them.

export const dynamic = "force-dynamic";
export const metadata = { title: "Resident portal · Pesta World", robots: { index: false } };

export default async function ResidentPage({ searchParams }: { searchParams: Promise<{ as?: string; pm?: string | string[] }> }) {
  const { as, pm: asked } = await searchParams;
  const pm = typeof asked === "string" ? asked : undefined;
  const theme = await themeChoice();
  const source = await getSource();
  // The portals of a real client's World come when its data does; the office there sees its own board.
  const office = await getCurrentUser();
  if (!office.portal && isConsoleOrg(office.orgId)) redirect("/world");
  const viewer = await residentViewer(as);

  if (viewer) {
    const off = await portalClosed(viewer.orgId, "resident", viewer.residentId);
    if (off) return <Missing title="Resident portal" detail={off} />;
    const portal = await source.residentPortal(viewer.orgId, viewer.residentId);
    if (!portal.ok) return <Missing title="Resident portal" detail={portal.missing} />;
    // Their building's real shape and its place on the real map, when the map has them: drawn as the office sees it.
    // What a live chat with an agent turned into shows under My requests too, step by step, as the console sends it.
    const [agents, look, mine] = await Promise.all([residentTalkAgents(viewer.orgId), portal.value.building ? residentLook(viewer.orgId, portal.value.building) : null, withLiveRequests(viewer.orgId, portal.value)]);
    return <ResidentScreen portal={mine} theme={theme} demo={viewer.demo ? { notice: source.notice, asResident: viewer.residentId, pm } : null} agents={agents} look={look} />;
  }
  const gone = await portalGone();
  if (gone) return <Missing title="Resident portal" detail={gone} />;
  if (source.name !== "demo") return <Missing title="Resident portal" detail="Sign in with the link your property manager sent you." />;

  // Demo only: pick a resident to see the portal as them.
  const user = await getCurrentUser();
  const [managers, residents] = await Promise.all([source.managers(user.orgId), source.residents(user.orgId)]);
  if (!managers.ok) return <Missing title="Resident portal" detail={managers.missing} />;
  if (!residents.ok) return <Missing title="Resident portal" detail={residents.missing} />;
  return (
    <div className="wo">
      <PortalHead role="Resident" theme={theme} />
      <p className="ws-notice">
        {source.notice} Pick a resident to see the portal the way they will. A real resident signs in with their own link and only ever sees their own home.{" "}
        <Link href={withPm("/world", pm)}>Back to the property manager</Link>
      </p>
      <main className="wo-main">
        <section className="wo-hero">
          <p className="wo-kicker">Demo</p>
          <h1 className="w-play">See the resident portal</h1>
        </section>
        {managers.value.map((m) => {
          const mine = residents.value.filter((r) => r.managerId === m.id);
          if (mine.length === 0) return null;
          return (
            <section key={m.id} className="wo-sec" aria-label={`Residents for ${m.name}`}>
              <h2 className="w-head">{m.name}</h2>
              <ul className="wo-pick">
                {mine.map((r) => (
                  <li key={r.id}>
                    <Link href={withPm(`/world/resident?as=${encodeURIComponent(r.id)}`, m.id)}>
                      <b>{r.name}</b>
                      <span>
                        {r.home}
                        {r.city && `, ${r.city}`}
                      </span>
                      <span>{r.note}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </main>
    </div>
  );
}
