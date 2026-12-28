import Link from "next/link";
import { ClientLeasingScreen } from "@/components/world/leasing/ClientLeasingScreen";
import { Missing } from "@/components/world/Missing";
import { TownHeader } from "@/components/world/TownHeader";
import { themeChoice } from "@/lib/world/screen";
import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { whose } from "@/lib/world/model";
import { getSource } from "@/lib/world/source";
import { hqViewer } from "@/lib/world/viewer";
import { consoleSlugOf } from "@/lib/world/console/world";

// Pesta HQ looks at a client's Leasing (docs/plan.md, "Leasing in a client's World"), read live from the voice
// console. Read only: nothing is booked, called or changed from here.

export const dynamic = "force-dynamic";
export const metadata = { title: "Leasing, Pesta HQ · Pesta World", robots: { index: false } };

export default async function HqLeasingPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { org } = await searchParams;
  const viewer = await hqViewer();
  if (!viewer) return <Missing title="Pesta HQ" detail="Pesta HQ is for the Pesta team only." />;
  if (!org || !(await consoleSlugOf(org))) return <Missing title="Leasing" detail="Leasing opens here for a client's World from the voice console." />;
  const source = await getSource();
  const managers = await source.managers(org);
  if (!managers.ok) return <Missing title="Leasing" detail={managers.missing} />;
  const office = managers.value[0];
  if (!office) return <Missing title="Leasing" detail="This client has no office yet." />;
  const [town, leasing] = await Promise.all([source.town(org, office.id), source.clientLeasing(org, office.id, "all")]);
  if (!town.ok) return <Missing title="Leasing" detail={town.missing} />;
  const back = `/world/hq/look?org=${encodeURIComponent(org)}`;
  const links = { board: back, real: "", list: `${back}&view=list`, map: "", managers: managers.value.map((m) => ({ id: m.id, name: m.name, href: back })) };
  const theme = await themeChoice();
  return (
    <div className="ws ws-leasing">
      <TownHeader town={town.value} view="leasing" links={links} theme={theme} hqOrg={org} menu={false} help="clientLeasing" />
      <p className="ws-notice wh-banner" role="note">
        <b>Pesta HQ, read only.</b> You are looking at {whose(office.name)} Leasing the way they see it. Nothing here can be changed from HQ.{" "}
        <Link href={back}>Back to their World</Link> · <Link href="/world/hq">Back to Pesta HQ</Link>
      </p>
      <main className="ws-main">
        {leasing.ok ? <ClientLeasingScreen data={leasing.value} /> : <Missing title="Leasing" detail={leasing.missing} />}
        <Suspense fallback={null}>
          <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} hqOrg={org} />
        </Suspense>
      </main>
    </div>
  );
}
