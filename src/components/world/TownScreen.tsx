import type { WorldTown } from "@/lib/world/model";
import { Board } from "./board/Board";
import { TownHeader, type ScreenLinks } from "./TownHeader";
import { TownList } from "./TownList";
import type { ThemeChoice } from "./ThemeToggle";

export function TownScreen({ town, view, links, theme, notice }: { town: WorldTown; view: "board" | "list"; links: ScreenLinks; theme: ThemeChoice; notice?: string }) {
  return (
    <div className={`ws ws-${view}`}>
      <TownHeader town={town} view={view} links={links} theme={theme} />
      {notice && <p className="ws-notice">{notice}</p>}
      <main className="ws-main">
        {view === "board" ? (
          <Board town={{ districts: town.districts, buildings: town.buildings }} label={`Town of ${town.manager.name}`} />
        ) : (
          <TownList town={town} />
        )}
      </main>
    </div>
  );
}
