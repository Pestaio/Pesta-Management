import { Suspense } from "react";
import { ConsoleClients, ConsoleClientsWaiting } from "@/components/world/hq/ConsoleClients";
import { HqScreen } from "@/components/world/hq/HqScreen";
import { signInOn } from "@/lib/world/sign-in";
import { Missing } from "@/components/world/Missing";
import { movesStore } from "@/lib/world/moves-store";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { hqViewer, teamSession } from "@/lib/world/viewer";

// Pesta HQ (docs/portals.md): Pesta's own team, looking after every property management company, in one list read live
// from the voice console. Only a platform admin gets in; on demo data, which has no sign-ins, anyone may look, and the
// screen says so. The made-up demo company is not in this list: it is not a client.

export const dynamic = "force-dynamic";
export const metadata = { title: "Pesta HQ · Pesta World", robots: { index: false } };

/** The company list, streamed in after the rest of HQ, so a slow console never holds the page. */
async function ClientList({ query, page }: { query: string; page: number }) {
  const source = await getSource();
  const [clients, team] = await Promise.all([source.consoleClients({ query, page }), teamSession()]);
  return <ConsoleClients list={clients.ok ? clients.value : null} on={signInOn() && clients.ok} canSave={team && movesStore() !== null} />;
}

export default async function HqPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { q, page } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 80) : "";
  const pageNo = Number.parseInt(typeof page === "string" ? page : "1", 10) || 1;
  const viewer = await hqViewer();
  if (!viewer) return <Missing title="Pesta HQ" detail="Pesta HQ is for the Pesta team only." />;
  const theme = await themeChoice();
  const source = await getSource();
  return (
    <HqScreen
      theme={theme}
      // The company list is real clients only; the demo note is for a World running without the sign-in.
      demo={viewer.demo && !signInOn() ? { notice: source.notice } : null}
      clients={
        <Suspense key={`${query}|${pageNo}`} fallback={<ConsoleClientsWaiting />}>
          <ClientList query={query} page={pageNo} />
        </Suspense>
      }
      signOut={signInOn()}
    />
  );
}
