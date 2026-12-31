import Link from "next/link";
import { countWindows, NO_LANDLORD, whose, type WorldTown } from "@/lib/world/model";
import { pickPart, splitTown, townOf } from "@/lib/world/towns";
import { Suspense } from "react";
import { Board } from "./board/Board";
import { boardPoints } from "@/lib/world/geo/board-points";
import { BuildingCardHost } from "./card/BuildingCardHost";
import { RealView } from "./map/RealView";
import type { RealPoint, RealSettings } from "./map/RealMap";
import { LandlordsTable, type LandlordRow } from "./LandlordsTable";
import { menuLinks } from "./menu-links";
import { TownHeader, type ScreenLinks } from "./TownHeader";
import { TownList } from "./TownList";
import { TownBar } from "./TownBar";
import type { ThemeChoice } from "./ThemeToggle";
import { WorldShell } from "./WorldShell";
import { signOut } from "@/lib/world/sign-in-actions";
import { SignOutForm } from "./sign-in/SignOutForm";

/** hq: Pesta HQ is looking at this company's World as its PM sees it, read only. A banner says so, and nothing changes data.
 *  hq.own: the client company itself, signed in with their Pesta login, looking at their own World (/world/mine).
 *  want: what the address asks for on the board (a town number, a landlord or a building), to pick the town to show. */
export function TownScreen({ town, view, links, theme, notice, canAdd = false, hq, want = {}, realClients = false, company = null, real }: { town: WorldTown; view: "board" | "real" | "list" | "landlords"; links: ScreenLinks; theme: ThemeChoice; notice?: string; canAdd?: boolean; hq?: { orgId: string; company: string; demo: boolean; own?: boolean }; want?: { t?: string; landlord?: string; b?: string }; realClients?: boolean; company?: { id: string; name: string; own: boolean } | null; real?: { settings: RealSettings; points: RealPoint[]; unplaced: { id: string; name: string | null; address: string }[]; missing: string | null; canPick: boolean } }) {
  const menu = !hq;
  const leasing = hq?.own ? "/world/mine/leasing" : hq?.orgId.startsWith("console-") ? `/world/hq/leasing?org=${encodeURIComponent(hq.orgId)}` : undefined;
  // A big portfolio is more than one town, so each board stays readable. A landlord is never split.
  const parts = splitTown(town);
  const part = pickPart(parts, town, want);
  const shown = view === "board" && parts.length > 1 ? townOf(town, part) : town;
  // Board and Real are two looks at the same town: one switch above both.
  const looks = (
    <nav className="wr-looks" aria-label="How to see the town">
      <Link href={links.board} aria-current={view === "board" ? "page" : undefined}>Game board</Link>
      <Link href={links.real} aria-current={view === "real" ? "page" : undefined}>Real map</Link>
    </nav>
  );
  // The towns of a big portfolio, in the same slim bar as the two looks.
  const towns =
    view === "board" && parts.length > 1 ? (
      <nav className="wtn" aria-label="Towns" title={`${whose(town.manager.name)} buildings are in ${parts.length} towns, so each board stays easy to read.`}>
        <span className="w-sr">
          {whose(town.manager.name)} buildings are in {parts.length} towns, so each board stays easy to read.
        </span>
        <ul>
          {parts.map((p) => (
            <li key={p.no}>
              <Link href={`${links.board}&t=${p.no}`} aria-current={p.no === part.no ? "page" : undefined} title={p.first === p.last ? p.first : `${p.first} to ${p.last}`}>
                <b>Town {p.no}</b>
                <span>{p.first === p.last ? p.first : `${p.first} to ${p.last}`}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    ) : null;
  const bar = (
    <TownBar summary={`${view === "real" ? "Real map" : "Game board"}${towns ? ` · Town ${part.no}` : ""}`}>
      {looks}
      {towns}
    </TownBar>
  );
  const screen = (
    <div className={`ws ws-${view}`}>
      <TownHeader town={town} view={view === "landlords" ? "list" : view === "real" ? "board" : view} links={links} theme={theme} canAdd={canAdd && !hq} hqOrg={hq?.orgId} people={hq || company ? undefined : `/world/people?pm=${encodeURIComponent(town.manager.id)}`} menu={menu} help={view === "landlords" ? "landlords" : undefined} />
      {hq?.own ? (
        <div className="ws-notice wh-banner wmine-bar" role="note">
          <span>
            <b>Your World.</b> Live from your Pesta voice console.
          </span>
          <Link className="wmine-go" href="/world/mine/leasing">Leasing</Link>
          <SignOutForm action={signOut} button="wmine-out" label="Sign out" />
        </div>
      ) : hq ? (
        <p className="ws-notice wh-banner" role="note">
          <b>Pesta HQ, read only.</b> You are looking at {whose(hq.company)} World the way {town.manager.name} sees it. Nothing here can be changed from
          HQ.{hq.demo && " Demo data."}{" "}
          {leasing && (
            <>
              <Link href={leasing}>Their Leasing</Link> ·{" "}
            </>
          )}
          <Link href="/world/hq">Back to Pesta HQ</Link>
        </p>
      ) : null}
      {notice && !hq && (
        <p className="ws-notice">
          {realClients && (
            <>
              <Link href="/world/hq">Your real clients are in Pesta HQ</Link>.{" "}
            </>
          )}
          {notice}
        </p>
      )}
      <main className="ws-main">
        {(view === "board" || view === "real") && <h1 className="w-sr">{view === "real" ? "Real map" : "Town board"} of {town.manager.name}</h1>}
        {view === "real" && real ? (
          <>
            {bar}
            <RealView key={town.manager.id} settings={real.settings} points={real.points} title={`Town of ${town.manager.name}`} missing={real.missing} unplaced={real.unplaced} canPick={real.canPick} />
          </>
        ) : view === "board" ? (
          <>
            {bar}
            <Board key={`${town.manager.id}-${part.no}`} town={{ districts: shown.districts, buildings: shown.buildings }} label={parts.length > 1 ? `Town ${part.no} of ${town.manager.name}` : `Town of ${town.manager.name}`} managerId={town.manager.id} hqOrg={hq?.orgId} rentKnown={!company} at={boardPoints(shown.buildings)} />
          </>
        ) : view === "landlords" ? (
          <LandlordsTable rows={landlordRows(town, parts)} pm={town.manager.id} />
        ) : (
          <TownList town={town} />
        )}
        <Suspense fallback={null}>
          <BuildingCardHost town={{ districts: town.districts, buildings: town.buildings, manager: town.manager }} hqOrg={hq?.orgId} />
        </Suspense>
      </main>
    </div>
  );
  if (!menu) return screen;
  return (
    <WorldShell
      links={menuLinks(town.manager.id)}
      theme={theme}
      company={company}
      add={canAdd ? { managerId: town.manager.id, landlords: [...town.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name })) } : undefined}
    >
      {screen}
    </WorldShell>
  );
}

function landlordRows(town: WorldTown, parts: ReturnType<typeof splitTown>): LandlordRow[] {
  const byId = new Map(town.buildings.map((b) => [b.id, b]));
  return [...town.districts]
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map((d) => {
      const row: LandlordRow = { id: d.id, name: d.name, buildings: 0, homes: 0, occupied: 0, forRent: 0, down: 0, unknown: 0, unsure: 0, notYet: d.id === NO_LANDLORD, town: parts.length > 1 ? (parts.find((p) => p.districtIds.includes(d.id))?.no ?? null) : null };
      for (const id of d.buildingIds) {
        const b = byId.get(id);
        if (!b) continue;
        const c = countWindows(b.windows);
        row.buildings += 1;
        row.homes += c.total;
        row.occupied += c.occupied;
        row.forRent += c.forRent;
        row.down += c.down;
        row.unknown += c.unknown;
        row.unsure += c.unsure;
      }
      return row;
    });
}
