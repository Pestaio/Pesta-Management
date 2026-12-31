import { homesIn, noHomes } from "../board/words";
import type { WorldTown } from "@/lib/world/model";
import { streetMapConfig } from "@/lib/world/geo/street-map";
import { packPoints, type PortfolioMap } from "@/lib/world/geo/us-map";
import { TownHeader, type ScreenLinks } from "../TownHeader";
import type { ThemeChoice } from "../ThemeToggle";
import { UsMap } from "./UsMap";
import { whose } from "@/lib/world/model";

/** The Map view: every building on a real map of the United States. State shapes render here, on the server. */
export function MapScreen({ town, map, links, theme, notice, company, menu = false }: { town: WorldTown; map: PortfolioMap; links: ScreenLinks; theme: ThemeChoice; notice?: string; company: boolean; menu?: boolean }) {
  const active = new Set(map.states.filter((s) => s.buildings > 0).map((s) => s.code));
  // Latitude and longitude only travel to the page when the street map can use them.
  const street = streetMapConfig();
  return (
    <div className="ws ws-map">
      <TownHeader town={town} view="map" links={links} theme={theme} menu={menu} />
      {notice && <p className="ws-notice">{notice}</p>}
      <main className="ws-main">
        <h1 className="w-sr">{company ? "Map of the whole company" : `Map of ${whose(town.manager.name)} buildings`}</h1>
        <UsMap
          points={packPoints(map.points, { geo: street !== null })}
          street={street}
          label={company ? "Map of the whole company" : `Map of ${whose(town.manager.name)} buildings`}
          side={{ states: map.states.map(({ code, name, at, box, buildings, homes, unsure }) => ({ code, name, at, box, buildings, homes, unsure })), noLocation: map.noLocation, outside: map.outside, company }}
        >
          <defs>
            <path id="wg-nation" d={map.nation} vectorEffect="non-scaling-stroke" />
          </defs>
          <use href="#wg-nation" className="wg-nation-shadow" />
          <g className="wg-states-g">
            {map.states.map((s) => (
              <path key={s.code} d={s.d} data-state={s.code} className={active.has(s.code) ? "wg-state is-active" : "wg-state"}>
                <title>{s.buildings > 0 ? `${s.name}: ${s.buildings} ${s.buildings === 1 ? "building" : "buildings"}${noHomes({ total: s.homes, unsure: s.unsure }) ? "" : `, ${homesIn({ total: s.homes, unsure: s.unsure })}`}` : s.name}</title>
              </path>
            ))}
          </g>
          <path d={map.borders} className="wg-borders" />
          <use href="#wg-nation" className="wg-nation" />
          <g className="wg-labels" aria-hidden>
            {map.states
              .filter((s) => s.box[2] - s.box[0] > 34)
              .map((s) => (
                <text key={s.code} x={s.at[0]} y={s.at[1]} textAnchor="middle" className={active.has(s.code) ? "wg-label is-active" : "wg-label"}>
                  {s.code}
                </text>
              ))}
          </g>
        </UsMap>
      </main>
    </div>
  );
}
