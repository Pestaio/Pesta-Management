import Link from "next/link";
import type { WorldTown } from "@/lib/world/model";
import { Suspense } from "react";
import { Board } from "./board/Board";
import { BuildingCardHost } from "./card/BuildingCardHost";
import { TownHeader, type ScreenLinks } from "./TownHeader";
import { TownList } from "./TownList";
import type { ThemeChoice } from "./ThemeToggle";

export function TownScreen({ town, view, links, theme, notice, canAdd = false }: { town: WorldTown; view: "board" | "list"; links: ScreenLinks; theme: ThemeChoice; notice?: string; canAdd?: boolean }) {
  return (
    <div className={`ws ws-${view}`}>
      <TownHeader town={town} view={view} links={links} theme={theme} canAdd={canAdd} />
      {notice && (
        <p className="ws-notice">
          {notice} See the <Link href="/world/landlord">landlord portal</Link>, the <Link href="/world/vendor">vendor portal</Link> or the{" "}
          <Link href="/world/resident">resident portal</Link>.
        </p>
      )}
      <main className="ws-main">
        {view === "board" ? (
          <Board town={{ districts: town.districts, buildings: town.buildings }} label={`Town of ${town.manager.name}`} />
        ) : (
          <TownList town={town} />
        )}
        <Suspense fallback={null}>
          <BuildingCardHost town={{ districts: town.districts, buildings: town.buildings, manager: town.manager }} />
        </Suspense>
      </main>
    </div>
  );
}
