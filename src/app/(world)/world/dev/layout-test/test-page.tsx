import { notFound } from "next/navigation";
import { MapScreen } from "@/components/world/map/MapScreen";
import type { OfficeView, WorldView } from "@/components/world/TownHeader";
import { TownScreen } from "@/components/world/TownScreen";
import { TEST_MANAGERS, testTown } from "@/lib/world/dev/synthetic";
import { portfolioMap } from "@/lib/world/geo/us-map";
import { ALL_MANAGERS, companyTown, screenLinks, themeChoice } from "@/lib/world/screen";

// Dev only: the board engine at full size with generated test shapes, for layout and frame budget checks.
const NOTICE = "Layout test with generated shapes. Not portfolio data.";

export async function TestPage({ pm, n, view }: { pm?: string; n?: string; view: Exclude<WorldView, "leasing" | OfficeView> }) {
  if (process.env.NODE_ENV === "production" && process.env.WORLD_DEV_PAGES !== "1") notFound();
  const count = Math.min(5000, Math.max(1, Number(n) || 760));
  const theme = await themeChoice();
  const base = "/world/dev/layout-test";
  if (view === "map" && pm === ALL_MANAGERS) {
    const towns = TEST_MANAGERS.map((m) => testTown(m.id, count));
    return <MapScreen town={companyTown(towns, "test")} map={portfolioMap(towns)} links={screenLinks(base, TEST_MANAGERS, ALL_MANAGERS, "map")} theme={theme} notice={NOTICE} company />;
  }
  const m = TEST_MANAGERS.find((x) => x.id === pm) ?? TEST_MANAGERS[0];
  const town = testTown(m.id, count);
  const links = screenLinks(base, TEST_MANAGERS, m.id, view);
  if (view === "map") return <MapScreen town={town} map={portfolioMap([town])} links={links} theme={theme} notice={NOTICE} company={false} />;
  return <TownScreen town={town} view={view} links={links} theme={theme} notice={NOTICE} />;
}
