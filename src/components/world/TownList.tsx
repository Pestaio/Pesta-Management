"use client";

import { useState } from "react";
import { addCounts, countWindows, EMPTY_COUNTS, type WindowCounts, type WorldTown } from "@/lib/world/model";
import { buildingLabel } from "@/lib/world/building-name";
import { fmt, homeCls, homeCount } from "./board/words";
import { openBuilding } from "./card/url";
import { Empty, PageHead } from "./kit/Kit";
import { Search, Seg } from "./kit/Tabs";

// Properties: the plain list of every building, by landlord, with the same numbers as the board. Built from the page
// kit: a summary on top, one search box, and one clean table per landlord. Tapping a building opens its card. For power
// users, screen readers and very large portfolios.

type Show = "all" | "forRent" | "down" | "unknown";

/** How full a building is, as a short bar and the share. Nothing when its number of homes is not known. */
export function Occupancy({ c }: { c: Pick<WindowCounts, "occupied" | "total" | "unsure"> }) {
  if (c.unsure || c.total === 0) return <span className="wpk-occ is-none">Not known</span>;
  const p = Math.round((c.occupied / c.total) * 100);
  return (
    <span className="wpk-occ" title={`${fmt(c.occupied)} of ${fmt(c.total)} homes occupied`}>
      <span className="wpk-occ-bar" aria-hidden>
        <span style={{ width: `${p}%` }} />
      </span>
      <span className="w-num">{fmt(c.occupied)}</span>
      <span className="wpk-occ-p w-num">{p}%</span>
    </span>
  );
}

export function TownList({ town }: { town: WorldTown }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const byId = new Map(town.buildings.map((b) => [b.id, b]));
  const districts = [...town.districts].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const groups = districts.map((d) => ({
    d,
    rows: d.buildingIds
      .map((id) => byId.get(id))
      .filter((b) => b !== undefined)
      .map((b) => ({ b, label: buildingLabel(b), c: countWindows(b.windows) }))
      .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true })),
  }));
  const all = groups.flatMap((g) => g.rows);
  const sum = all.reduce((t, r) => addCounts(t, r.c), EMPTY_COUNTS);
  const needle = q.trim().toLowerCase();
  const keep = (r: (typeof all)[number], landlord: string) =>
    (!needle || `${r.label} ${landlord}`.toLowerCase().includes(needle)) && (show === "all" || (!r.c.unsure && r.c[show] > 0));
  const shown = groups.map((g) => ({ ...g, rows: g.rows.filter((r) => keep(r, g.d.name)) })).filter((g) => g.rows.length > 0);
  const count = (k: Exclude<Show, "all">) => all.filter((r) => !r.c.unsure && r.c[k] > 0).length;
  const stat = (label: string, n: number, tone?: string) => (
    <li className={`wpk-stat is-static${tone ? ` ${tone}` : ""}`}>
      <span className={`wpk-stat-n ${homeCls(sum) ?? "is-word"}`}>{homeCount(sum, n)}</span>
      <span className="wpk-stat-k">{label}</span>
    </li>
  );
  return (
    <div className="wpk">
      <PageHead
        kicker={`Town of ${town.manager.name}`}
        title="Properties"
        lede={
          <>
            <span className="w-num">{fmt(all.length)}</span> {all.length === 1 ? "building" : "buildings"} of <span className="w-num">{fmt(districts.length)}</span>{" "}
            {districts.length === 1 ? "landlord" : "landlords"}, the same as on the board. Tap a building to open its card.
          </>
        }
      />
      <ul className="wpk-stats" aria-label="All your buildings">
        <li className="wpk-stat is-static">
          <span className="wpk-stat-n w-num">{fmt(all.length)}</span>
          <span className="wpk-stat-k">Buildings</span>
        </li>
        {stat("Homes", sum.total)}
        {stat("Occupied", sum.occupied)}
        {stat("For rent", sum.forRent, sum.forRent ? "is-hot" : undefined)}
        {stat("Moving in", sum.movingIn)}
        {stat("Down", sum.down, sum.down ? "is-crit" : undefined)}
      </ul>
      <section className="wpk-panel" aria-label="Buildings">
        <div className="wpk-tools">
          <Search value={q} onChange={setQ} label="Find a building" placeholder="Address or landlord" />
          <Seg
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { key: "all", label: "All", n: all.length },
              { key: "forRent", label: "With homes for rent", n: count("forRent") },
              { key: "down", label: "With homes down", n: count("down") },
              { key: "unknown", label: "Status missing", n: count("unknown") },
            ]}
          />
        </div>
        {shown.length === 0 && <Empty>No building matches that.</Empty>}
        {shown.map(({ d, rows }) => {
          const t = rows.reduce((s, r) => addCounts(s, r.c), EMPTY_COUNTS);
          return (
            <section key={d.id} id={`landlord-${encodeURIComponent(d.id)}`} className="wpk-group" aria-labelledby={`h-${d.id}`}>
              <h2 id={`h-${d.id}`} className="wpk-gh">
                {d.name}
                <span>
                  <span className="w-num">{fmt(rows.length)}</span> {rows.length === 1 ? "building" : "buildings"} · {homeCount(t, t.total)} homes
                </span>
              </h2>
              <div className="wpk-scroll">
                <table className="wpk-table">
                  <thead>
                    <tr>
                      <th scope="col">Building</th>
                      <th scope="col" className="is-n">Homes</th>
                      <th scope="col">Occupied</th>
                      <th scope="col" className="is-n">For rent</th>
                      <th scope="col" className="is-n">Moving in</th>
                      <th scope="col" className="is-n">Down</th>
                      <th scope="col" className="is-n">No status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ b, label, c }) => (
                      <tr key={b.id}>
                        <th scope="row">
                          <button type="button" className="wpk-tlink" onClick={() => openBuilding(b.id)}>
                            {label}
                          </button>
                        </th>
                        <td className={`is-n ${homeCls(c) ?? ""}`}>{homeCount(c, c.total)}</td>
                        <td>
                          <Occupancy c={c} />
                        </td>
                        <td className={`is-n ${homeCls(c) ?? ""}${!c.unsure && c.forRent ? " is-hot" : ""}`}>{homeCount(c, c.forRent)}</td>
                        <td className={`is-n ${homeCls(c) ?? ""}`}>{homeCount(c, c.movingIn)}</td>
                        <td className={`is-n ${homeCls(c) ?? ""}${!c.unsure && c.down ? " is-crit" : ""}`}>{homeCount(c, c.down)}</td>
                        <td className={`is-n ${homeCls(c) ?? ""}`}>{homeCount(c, c.unknown)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </section>
    </div>
  );
}
