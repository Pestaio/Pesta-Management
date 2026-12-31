import Link from "next/link";
import { addCounts, countWindows, EMPTY_COUNTS, landlordCount, type WorldTown } from "@/lib/world/model";
import { AddButtons } from "./add/AddButtons";
import { NeedsNow } from "./needs/NeedsNow";
import { PmSwitcher } from "./PmSwitcher";
import { ThemeToggle, type ThemeChoice } from "./ThemeToggle";
import { fmt, homeCls, homeCount, homesGap } from "./board/words";
import { MenuButton } from "./WorldShell";
import { PageHelpButton } from "./PageHelpButton";
import { helpFor, type HelpKey } from "@/lib/world/page-help";

/** The office's lists in the main menu. */
export type OfficeView = "residents" | "repairs" | "rent" | "vendors";
export type WorldView = "board" | "real" | "map" | "list" | "landlords" | "leasing" | "results" | "reports" | "emergency" | "conversations" | OfficeView;
/** Views that are menu pages of their own, not a way of drawing the town. */
export type MenuView = "leasing" | "results" | "reports" | "emergency" | "conversations" | OfficeView;

export interface ScreenLinks {
  board: string;
  /** The same town on the real map: real shapes, satellite photos, the globe. */
  real: string;
  map: string;
  list: string;
  managers: { id: string; name: string; href: string }[];
}

/** menu: the screen sits in the main menu shell, which holds the brand, the views, the add buttons and the theme.
 *  Without it (Pesta HQ looking at a company) the header carries the brand and the views itself. */
export function TownHeader({ town, view, links, theme, canAdd = false, hqOrg, people, menu = false, help }: { town: WorldTown | null; view: WorldView; links: ScreenLinks | null; theme: ThemeChoice; canAdd?: boolean; hqOrg?: string; people?: string; menu?: boolean; help?: HelpKey }) {
  const c = town ? town.buildings.reduce((a, b) => addCounts(a, countWindows(b.windows)), EMPTY_COUNTS) : null;
  return (
    <header className={`wt-head${menu ? " wt-head-menu" : ""}`}>
      {!menu && (
      <div className="wt-row">
        <span className="wt-brand">
          {/* The official Pesta logo, unchanged (public/brand/README.md). The theme picks the light or dark version. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size static brand files */}
          <img className="wt-logo wt-logo-std" src="/brand/pesta-logo-trimmed.png" alt="Pesta" width={91} height={32} />
          {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
          <img className="wt-logo wt-logo-rev" src="/brand/pesta-logo-reversed.png" alt="Pesta" width={91} height={32} />
          <span className="w-play wt-brand-word">World</span>
        </span>
        <div className="wt-actions">
          {links && (
            <nav className="wt-seg" aria-label="Choose a view">
              <Link href={links.board} aria-current={view === "board" ? "page" : undefined}>Board</Link>
              {links.map && <Link href={links.map} aria-current={view === "map" ? "page" : undefined}>Map</Link>}
              <Link href={links.list} aria-current={view === "list" ? "page" : undefined}>List</Link>
            </nav>
          )}
          <ThemeToggle initial={theme} />
        </div>
      </div>
      )}
      {town && links && c && (
        <div className="wt-row wt-row-2">
          <div className="wt-left">
            {menu && <MenuButton />}
            <PmSwitcher options={links.managers} current={town.manager.id} />
            <NeedsNow key={town.manager.id} managerId={town.manager.id} managerName={town.manager.name} boardHref={view === "map" ? links.board : undefined} hqOrg={hqOrg} />
            <PageHelpButton help={helpFor(help ?? view)} />
            {canAdd && !menu && <AddButtons managerId={town.manager.id} landlords={[...town.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name }))} />}
            {people && !menu && (
              <Link className="wt-btn" href={people}>
                People with access
              </Link>
            )}
          </div>
          <dl className="wt-stats">
            <div><dt>Landlords</dt>{landlordCount(town.districts) > 0 || town.buildings.length === 0 ? <dd className="w-num">{fmt(landlordCount(town.districts))}</dd> : <dd>Not known</dd>}</div>
            <div><dt>Buildings</dt><dd className="w-num">{fmt(town.buildings.length)}</dd></div>
            <div><dt>Homes</dt><dd className={homeCls(c)}>{homeCount(c, c.total)}</dd>{homesGap(c) && <dd className="wt-gap">{homesGap(c)}</dd>}</div>
            <div><dt>Occupied</dt><dd className={homeCls(c)}>{homeCount(c, c.occupied)}</dd></div>
          </dl>
        </div>
      )}
    </header>
  );
}
