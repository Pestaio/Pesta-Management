import Link from "next/link";
import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { ClientLeasingScreen } from "@/components/world/leasing/ClientLeasingScreen";
import { Missing } from "@/components/world/Missing";
import { TownHeader } from "@/components/world/TownHeader";
import { themeChoice } from "@/lib/world/screen";
import { signOut } from "@/lib/world/sign-in-actions";
import { getSource } from "@/lib/world/source";
import { clientViewer } from "@/lib/world/viewer";

// A client company's own Leasing (docs/plan.md, "Leasing in a client's World"), after "Sign in with Pesta". Which
// company comes only from their signed session. Read live from their voice console.

export const dynamic = "force-dynamic";
export const metadata = { title: "Your Leasing · Pesta World", robots: { index: false } };

export default async function MyLeasingPage() {
  const me = await clientViewer();
  if (!me) return <Missing title="Leasing" detail="Sign in with Pesta to see your Leasing." />;
  const source = await getSource();
  const managers = await source.managers(me.orgId);
  if (!managers.ok) return <Missing title="Leasing" detail={managers.missing} />;
  const office = managers.value[0];
  if (!office) return <Missing title="Leasing" detail="Your World has no office yet. Ask the Pesta team." />;
  const [town, leasing] = await Promise.all([source.town(me.orgId, office.id), source.clientLeasing(me.orgId, office.id)]);
  if (!town.ok) return <Missing title="Leasing" detail={town.missing} />;
  const links = { board: "/world/mine", list: "/world/mine?view=list", map: "", managers: managers.value.map((m) => ({ id: m.id, name: m.name, href: "/world/mine" })) };
  const theme = await themeChoice();
  return (
    <div className="ws ws-leasing">
      <TownHeader town={town.value} view="leasing" links={links} theme={theme} hqOrg={me.orgId} menu={false} />
      <div className="ws-notice wh-banner wmine-bar" role="note">
        <span>
          <b>Your Leasing.</b> Live from your Pesta voice console.
        </span>
        <Link className="wmine-go" href="/world/mine">Back to your World</Link>
        <form action={signOut}>
          <button type="submit" className="wmine-out">Sign out</button>
        </form>
      </div>
      <main className="ws-main">
        {leasing.ok ? <ClientLeasingScreen data={leasing.value} canChange /> : <Missing title="Leasing" detail={leasing.missing} />}
        <Suspense fallback={null}>
          <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} hqOrg={me.orgId} />
        </Suspense>
      </main>
    </div>
  );
}
