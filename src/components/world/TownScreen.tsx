import Link from "next/link";
import type { WorldTown } from "@/lib/world/model";
import { Suspense } from "react";
import { Board } from "./board/Board";
import { BuildingCardHost } from "./card/BuildingCardHost";
import { TownHeader, type ScreenLinks } from "./TownHeader";
import { TownList } from "./TownList";
import type { ThemeChoice } from "./ThemeToggle";

/** hq: Pesta HQ is looking at this company's World as its PM sees it, read only. A banner says so, and nothing changes data. */
export function TownScreen({ town, view, links, theme, notice, canAdd = false, hq }: { town: WorldTown; view: "board" | "list"; links: ScreenLinks; theme: ThemeChoice; notice?: string; canAdd?: boolean; hq?: { orgId: string; company: string; demo: boolean } }) {
  return (
    <div className={`ws ws-${view}`}>
      <TownHeader town={town} view={view} links={links} theme={theme} canAdd={canAdd && !hq} hqOrg={hq?.orgId} people={hq ? undefined : `/world/people?pm=${encodeURIComponent(town.manager.id)}`} />
      {hq && (
        <p className="ws-notice wh-banner" role="note">
          <b>Pesta HQ, read only.</b> You are looking at {hq.company}&apos;s World the way {town.manager.name} sees it. Nothing here can be changed from
          HQ.{hq.demo && " Demo data."} <Link href="/world/hq">Back to Pesta HQ</Link>
        </p>
      )}
      {notice && !hq && (
        <p className="ws-notice">
          {notice} See the <Link href="/world/landlord">landlord portal</Link>, the <Link href="/world/vendor">vendor portal</Link> or the{" "}
          <Link href="/world/resident">resident portal</Link>, or <Link href="/world/hq">Pesta HQ</Link>.
        </p>
      )}
      <main className="ws-main">
        {view === "board" ? (
          <Board town={{ districts: town.districts, buildings: town.buildings }} label={`Town of ${town.manager.name}`} />
        ) : (
          <TownList town={town} />
        )}
        <Suspense fallback={null}>
          <BuildingCardHost town={{ districts: town.districts, buildings: town.buildings, manager: town.manager }} hqOrg={hq?.orgId} />
        </Suspense>
      </main>
    </div>
  );
}
