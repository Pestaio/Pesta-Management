import { notFound } from "next/navigation";
import { TownScreen } from "@/components/world/TownScreen";
import { TEST_MANAGERS, testTown } from "@/lib/world/dev/synthetic";
import { screenLinks, themeChoice } from "@/lib/world/screen";

// Dev only: the board engine at full size with generated test shapes, for layout and frame budget checks.
export async function TestPage({ pm, n, view }: { pm?: string; n?: string; view: "board" | "list" }) {
  if (process.env.NODE_ENV === "production" && process.env.WORLD_DEV_PAGES !== "1") notFound();
  const m = TEST_MANAGERS.find((x) => x.id === pm) ?? TEST_MANAGERS[0];
  const count = Math.min(5000, Math.max(1, Number(n) || 760));
  const town = testTown(m.id, count);
  return (
    <TownScreen
      town={town}
      view={view}
      links={screenLinks("/world/dev/layout-test", TEST_MANAGERS, m.id, view)}
      theme={await themeChoice()}
      notice="Layout test with generated shapes. Not portfolio data."
    />
  );
}
