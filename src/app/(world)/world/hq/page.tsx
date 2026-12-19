import { Suspense } from "react";
import { DemoWorldCard, HubBoard, HubWaiting } from "@/components/world/hq/ControlCenter";
import { HqScreen } from "@/components/world/hq/HqScreen";
import { signInOn } from "@/lib/world/sign-in";
import { Missing } from "@/components/world/Missing";
import { hubFilter, hubSort } from "@/lib/world/console/hub";
import { movesStore } from "@/lib/world/moves-store";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { hqViewer, teamSession } from "@/lib/world/viewer";
import { DEMO_COMPANY, DEMO_ORG } from "@/lib/world/demo/portfolio";

// Pesta HQ (docs/portals.md), the control center: the Demo example World kept apart, then every real client, counted
// and listed, read live from the voice console. Only a platform admin gets in; on demo data, which has no sign-ins,
// anyone may look, and the screen says so.

export const dynamic = "force-dynamic";
export const metadata = { title: "Pesta HQ · Pesta World", robots: { index: false } };

type Q = { query: string; filter: ReturnType<typeof hubFilter>; sort: ReturnType<typeof hubSort>; page: number };

/** The clients, streamed in after the rest of HQ, so a slow console never holds the page. */
async function Clients({ q }: { q: Q }) {
  const source = await getSource();
  const on = signInOn();
  const [hub, team] = await Promise.all([on ? source.consoleHub(q) : Promise.resolve(null), teamSession()]);
  return <HubBoard hub={hub} on={on && hub !== null} canSave={team && movesStore() !== null} />;
}

async function Demo() {
  const source = await getSource();
  const m = await source.managers(DEMO_ORG);
  // The demo's first "manager" is the company itself (its whole company view); the people are the rest.
  return <DemoWorldCard managers={m.ok ? m.value.filter((x) => x.name !== DEMO_COMPANY) : []} />;
}

export default async function HqPage({ searchParams }: { searchParams: Promise<{ q?: string; f?: string; s?: string; page?: string }> }) {
  const sp = await searchParams;
  const q: Q = {
    query: typeof sp.q === "string" ? sp.q.slice(0, 80) : "",
    filter: hubFilter(sp.f),
    sort: hubSort(sp.s),
    page: Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1,
  };
  const viewer = await hqViewer();
  if (!viewer) return <Missing title="Pesta HQ" detail="Pesta HQ is for the Pesta team only." />;
  const theme = await themeChoice();
  const source = await getSource();
  return (
    <HqScreen
      theme={theme}
      // The client list is real clients only; the demo note is for a World running without the sign-in.
      demo={viewer.demo && !signInOn() ? { notice: source.notice } : null}
      demoCard={
        <Suspense fallback={null}>
          <Demo />
        </Suspense>
      }
      clients={
        <Suspense key={`${q.query}|${q.filter}|${q.sort}|${q.page}`} fallback={<HubWaiting />}>
          <Clients q={q} />
        </Suspense>
      }
      signOut={signInOn()}
    />
  );
}
