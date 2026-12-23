import { Suspense } from "react";
import { ClientCompany, ClientCompanyWaiting } from "@/components/world/hq/ClientCompany";
import { ClientProfile } from "@/components/world/hq/ClientProfile";
import { movesStore } from "@/lib/world/moves-store";
import { PortalHead } from "@/components/world/landlord/LandlordScreen";
import { Missing } from "@/components/world/Missing";
import { signInOn } from "@/lib/world/sign-in";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { hqViewer, teamSession } from "@/lib/world/viewer";

// Pesta HQ: one real client company, read live from the voice console (src/lib/world/console/clients.ts). Only for the
// Pesta team, and only while the team sign-in is on.

export const dynamic = "force-dynamic";
export const metadata = { title: "Client · Pesta HQ", robots: { index: false } };

export default async function HqClientPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await hqViewer();
  if (!viewer || !signInOn()) return <Missing title="Pesta HQ" detail="Pesta HQ is for the Pesta team only." />;
  const source = await getSource();
  const c = await source.consoleClient(slug);
  if (!c.ok) return <Missing title="Pesta HQ" detail={c.missing} />;
  const [theme, team] = await Promise.all([themeChoice(), teamSession()]);
  return (
    <div className="wo">
      <PortalHead role="Pesta HQ" theme={theme} />
      <main className="wo-main wh-main wpk">
        <ClientProfile c={c.value}>
          {/* The whole company: who manages it, its buildings, what needs someone, the agents' week. */}
          <Suspense fallback={<ClientCompanyWaiting card={{ slug: c.value.slug, name: c.value.name }} />}>
            <ClientCompany slug={c.value.slug} canSave={team && movesStore() !== null} />
          </Suspense>
        </ClientProfile>
      </main>
    </div>
  );
}
