"use client";

import Link from "next/link";
import { useState } from "react";
import { fmt, homeCls, homeCount } from "./board/words";
import { Empty, Face, PageHead } from "./kit/Kit";
import { Search } from "./kit/Tabs";
import { Occupancy } from "./TownList";

export interface LandlordRow {
  id: string;
  name: string;
  buildings: number;
  homes: number;
  occupied: number;
  forRent: number;
  down: number;
  unknown: number;
  /** Buildings of theirs whose number of homes is not known: then no count of homes is shown as a number. */
  unsure: number;
  /** Which town of this manager's board they are in, when there is more than one. */
  town: number | null;
}

// Every landlord on one page, in name order, with what they own. Built from the page kit: one search box and one clean
// table. Tap a name to see their buildings on the board.
export function LandlordsTable({ rows, pm }: { rows: LandlordRow[]; pm: string }) {
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  const p = encodeURIComponent(pm);
  const buildings = rows.reduce((n, r) => n + r.buildings, 0);
  return (
    <div className="wpk">
      <PageHead
        title="Landlords"
        lede={
          <>
            <span className="w-num">{fmt(rows.length)}</span> {rows.length === 1 ? "landlord owns" : "landlords own"} <span className="w-num">{fmt(buildings)}</span>{" "}
            {buildings === 1 ? "building" : "buildings"} in your town. Tap a name to see their buildings on the board.
          </>
        }
      />
      <section className="wpk-panel" aria-label="Landlords">
        <div className="wpk-tools">
          <Search value={find} onChange={setFind} label="Find a landlord" placeholder="Find a landlord by name" />
          <p className="wpk-hint" role="status">
            {q ? `${fmt(shown.length)} of ${fmt(rows.length)} landlords` : `${fmt(rows.length)} landlords`}
          </p>
        </div>
        {shown.length === 0 ? (
          <Empty>No landlord has that in their name.</Empty>
        ) : (
          <div className="wpk-scroll">
            <table className="wpk-table">
              <thead>
                <tr>
                  <th scope="col">Landlord</th>
                  <th scope="col" className="is-n">Buildings</th>
                  <th scope="col" className="is-n">Homes</th>
                  <th scope="col">Occupied</th>
                  <th scope="col" className="is-n">For rent</th>
                  <th scope="col" className="is-n">Down</th>
                  <th scope="col" className="is-n">No status</th>
                  <th scope="col">
                    <span className="w-sr">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">
                      <span className="wpk-tname">
                        <Face name={r.name} small />
                        <Link className="wpk-tlink" href={`/world?pm=${p}&landlord=${encodeURIComponent(r.id)}`}>
                          {r.name}
                        </Link>
                        {r.town !== null && <span className="wpk-chip is-wait">Town {r.town}</span>}
                      </span>
                    </th>
                    <td className="is-n w-num">{fmt(r.buildings)}</td>
                    <td className={`is-n ${homeCls(r) ?? ""}`}>{homeCount(r, r.homes)}</td>
                    <td>
                      <Occupancy c={{ occupied: r.occupied, total: r.homes, unsure: r.unsure }} />
                    </td>
                    <td className={`is-n ${homeCls(r) ?? ""}${!r.unsure && r.forRent ? " is-hot" : ""}`}>{homeCount(r, r.forRent)}</td>
                    <td className={`is-n ${homeCls(r) ?? ""}${!r.unsure && r.down ? " is-crit" : ""}`}>{homeCount(r, r.down)}</td>
                    <td className={`is-n ${homeCls(r) ?? ""}`}>{homeCount(r, r.unknown)}</td>
                    <td className="is-acts">
                      <Link className="wpk-btn is-quiet" href={`/world?pm=${p}&landlord=${encodeURIComponent(r.id)}`}>
                        On the board
                      </Link>
                      <Link className="wpk-btn is-quiet" href={`/world/list?pm=${p}#landlord-${encodeURIComponent(r.id)}`}>
                        Properties
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
