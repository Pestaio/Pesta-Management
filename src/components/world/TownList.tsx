import { countWindows, type WorldTown } from "@/lib/world/model";
import { homeCls, homeCount } from "./board/words";
import { OpenBuilding } from "./card/OpenBuilding";
import { buildingLabel } from "@/lib/world/building-name";

// The plain list: same town, same numbers as the board. For power users, screen readers and very large portfolios.
export function TownList({ town }: { town: WorldTown }) {
  const byId = new Map(town.buildings.map((b) => [b.id, b]));
  const districts = [...town.districts].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return (
    <div className="wl">
      <nav className="wl-jump" aria-label="Jump to a landlord">
        {districts.map((d) => (
          <a key={d.id} href={`#landlord-${encodeURIComponent(d.id)}`}>{d.name}</a>
        ))}
      </nav>
      {districts.map((d) => {
        const rows = d.buildingIds
          .map((id) => byId.get(id))
          .filter((b) => b !== undefined)
          .sort((a, b) => buildingLabel(a).localeCompare(buildingLabel(b), "en", { numeric: true }));
        return (
          <section key={d.id} id={`landlord-${encodeURIComponent(d.id)}`} className="wl-section" aria-labelledby={`h-${d.id}`}>
            <h2 id={`h-${d.id}`} className="w-head">{d.name}</h2>
            <div className="wl-scroll">
              <table className="wl-table">
                <thead>
                  <tr>
                    <th scope="col">Building</th>
                    <th scope="col">Homes</th>
                    <th scope="col">Occupied</th>
                    <th scope="col">For rent</th>
                    <th scope="col">Moving in</th>
                    <th scope="col">Down</th>
                    <th scope="col">No status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b) => {
                    const c = countWindows(b.windows);
                    return (
                      <tr key={b.id}>
                        <th scope="row"><OpenBuilding id={b.id} address={buildingLabel(b)} /></th>
                        <td className={homeCls(c)}>{homeCount(c, c.total)}</td>
                        <td className={homeCls(c)}>{homeCount(c, c.occupied)}</td>
                        <td className={homeCls(c)}>{homeCount(c, c.forRent)}</td>
                        <td className={homeCls(c)}>{homeCount(c, c.movingIn)}</td>
                        <td className={homeCls(c)}>{homeCount(c, c.down)}</td>
                        <td className={homeCls(c)}>{homeCount(c, c.unknown)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
