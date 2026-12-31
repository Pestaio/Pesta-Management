"use client";

import { useState } from "react";
import { addCounts, countWindows, EMPTY_COUNTS, landlordCount, type WindowCounts, type WorldTown } from "@/lib/world/model";
import { buildingLabel } from "@/lib/world/building-name";
import { fmt, homesGapLine, noHomes } from "./board/words";
import { openBuilding } from "./card/url";
import { Empty, PageHead } from "./kit/Kit";
import { Search } from "./kit/Tabs";

// Properties: the plain list of every building, by landlord, with the same numbers as the board. One short summary,
// one search box, and one simple list per landlord, the same look as the office pages: homes for rent, moving in, down
// and with no status show only when there are some. Tapping a building opens its card.

type Show = "all" | "forRent" | "down" | "unknown";

const pct = (n: number, of: number) => Math.round((n / of) * 100);

/** What needs an eye, only when there is some: homes for rent, moving in, down, and with no status. */
function Pills({ c }: { c: WindowCounts }) {
  return (
    <p className="wrp-state">
      {c.forRent > 0 && (
        <span className="wof-pill is-gold">
          <span className="w-num">{fmt(c.forRent)}</span> for rent
        </span>
      )}
      {c.movingIn > 0 && (
        <span className="wof-pill is-navy">
          <span className="w-num">{fmt(c.movingIn)}</span> moving in
        </span>
      )}
      {c.down > 0 && (
        <span className="wof-pill is-crit">
          <span className="w-num">{fmt(c.down)}</span> down
        </span>
      )}
      {c.unknown > 0 && (
        <span className="wrp-who">
          <span className="w-num">{fmt(c.unknown)}</span> with no status
        </span>
      )}
    </p>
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
  const owners = landlordCount(districts);
  const count = (k: Exclude<Show, "all">) => all.filter((r) => !r.c.unsure && r.c[k] > 0).length;
  return (
    <div className="wpk">
      <PageHead
        kicker={`Town of ${town.manager.name}`}
        title="Properties"
        lede={
          <>
            <span className="w-num">{fmt(all.length)}</span> {all.length === 1 ? "building" : "buildings"}
            {owners > 0 ? (
              <>
                {" "}of <span className="w-num">{fmt(owners)}</span> {owners === 1 ? "landlord" : "landlords"}
              </>
            ) : null}
            , the same as on the board. Tap a building to open its card.
          </>
        }
      />
      <section className="wrv-bills" aria-label="All your buildings">
        <p className="wrv-bills-t">
          {noHomes(sum) ? (
            <>
              <span className="w-num">{fmt(all.length)}</span> {all.length === 1 ? "building" : "buildings"}. Their number of homes is not known yet.
            </>
          ) : (
            <>
              <span className="w-num">{fmt(sum.total)}</span> {sum.total === 1 ? "home" : "homes"} in <span className="w-num">{fmt(all.length)}</span>{" "}
              {all.length === 1 ? "building" : "buildings"}
              {sum.total > 0 && (
                <>
                  , <span className="w-num">{pct(sum.occupied, sum.total)}%</span> occupied
                </>
              )}
              .{homesGapLine(sum) && <> {homesGapLine(sum)}</>}
            </>
          )}
        </p>
        {(sum.forRent > 0 || sum.movingIn > 0 || sum.down > 0) && <Pills c={sum} />}
      </section>
      <section className="wrn-owe" aria-label="Buildings">
        <Search value={q} onChange={setQ} label="Find a building" placeholder="Address or landlord" />
        <div className="wrp-more" role="group" aria-label="Show">
          {(
            [
              ["all", "All", all.length],
              ["forRent", "With homes for rent", count("forRent")],
              ["down", "With homes down", count("down")],
              ["unknown", "Status missing", count("unknown")],
            ] as const
          )
            .filter(([k, , n]) => k === "all" || n > 0)
            .map(([k, label, n]) => (
              <button key={k} type="button" className="wrp-more-link" aria-pressed={show === k} onClick={() => setShow(k)}>
                {label} <span className="w-num">{fmt(n)}</span>
              </button>
            ))}
        </div>
        {shown.length === 0 && <Empty>No building matches that.</Empty>}
        {shown.map(({ d, rows }) => (
          <section key={d.id} id={`landlord-${encodeURIComponent(d.id)}`} className="wrb-group" aria-labelledby={`h-${d.id}`}>
            <h2 id={`h-${d.id}`} className="wrb-gh">
              {d.name}{" "}
              <span>
                <span className="w-num">{fmt(rows.length)}</span> {rows.length === 1 ? "building" : "buildings"}
              </span>
            </h2>
            <ul className="wrp-list" aria-label={`Buildings of ${d.name}`}>
              {rows.map(({ b, label, c }) => {
                const sure = !c.unsure && c.total > 0;
                return (
                  <li key={b.id} className="wrp-item wrb-item">
                    <div className="wrp-main">
                      <p className="wrp-top">
                        <button type="button" className="wrp-open" onClick={() => openBuilding(b.id)}>
                          {label}
                        </button>
                      </p>
                      <p className="wrp-where">
                        {sure ? (
                          <>
                            <span className="w-num">{fmt(c.total)}</span> {c.total === 1 ? "home" : "homes"}, <span className="w-num">{pct(c.occupied, c.total)}%</span> occupied
                          </>
                        ) : (
                          "Number of homes not known"
                        )}
                      </p>
                      {sure && (c.forRent > 0 || c.movingIn > 0 || c.down > 0 || c.unknown > 0) && <Pills c={c} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </section>
    </div>
  );
}
