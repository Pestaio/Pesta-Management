import Link from "next/link";
import { Importer } from "@/components/world/hq/Importer";
import { PortalHead } from "@/components/world/landlord/LandlordScreen";
import { Missing } from "@/components/world/Missing";
import { signInOn } from "@/lib/world/sign-in";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { hqViewer, teamSession } from "@/lib/world/viewer";

// Pesta HQ's importer (docs/importer.md): a client's whole portfolio from any export or Google Sheet, read and checked
// on the team member's own computer. Team only. Saves nothing until the console can keep it (console ask 31).

export const dynamic = "force-dynamic";
export const metadata = { title: "Bring in a portfolio · Pesta HQ", robots: { index: false } };

export default async function HqImportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await hqViewer();
  if (!viewer || !signInOn() || !(await teamSession())) return <Missing title="Pesta HQ" detail="Bringing in a portfolio is for the Pesta team only." />;
  const c = await (await getSource()).consoleClient(slug);
  if (!c.ok) return <Missing title="Pesta HQ" detail={c.missing} />;
  const theme = await themeChoice();
  return (
    <div className="wo">
      <PortalHead role="Pesta HQ" theme={theme} />
      <main className="wo-main wh-main">
        <section className="wo-hero">
          <p className="wo-kicker">
            <Link className="wre-link" href={`/world/hq/client/${encodeURIComponent(c.value.slug)}`}>
              {c.value.name}
            </Link>
          </p>
          <h1 className="w-play">Bring in their portfolio</h1>
          <p className="wh-lede">Buildings, homes, residents, leases, landlords and vendors, from any system or sheet.</p>
        </section>
        <Importer client={c.value.name} slug={c.value.slug} />
      </main>
    </div>
  );
}
