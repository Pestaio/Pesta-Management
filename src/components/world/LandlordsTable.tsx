"use client";

import Link from "next/link";
import { useState } from "react";
import { fmt, homeCls, homeCount } from "./board/words";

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

// Every landlord on one page, in name order, with what they own. Find one by typing part of the name.
export function LandlordsTable({ rows, pm }: { rows: LandlordRow[]; pm: string }) {
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  const p = encodeURIComponent(pm);
  return (
    <div className="wl wll">
      <div className="wll-top">
        <h1 className="w-head wll-h">Landlords</h1>
        <label className="wll-find">
          <span className="w-sr">Find a landlord</span>
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a landlord by name" autoComplete="off" />
        </label>
      </div>
      <p className="wll-count" role="status">
        {q ? `${fmt(shown.length)} of ${fmt(rows.length)} landlords` : `${fmt(rows.length)} landlords`}
      </p>
      <div className="wl-scroll">
        <table className="wl-table wll-table">
          <thead>
            <tr>
              <th scope="col">Landlord</th>
              <th scope="col">Buildings</th>
              <th scope="col">Homes</th>
              <th scope="col">Occupied</th>
              <th scope="col">For rent</th>
              <th scope="col">Down</th>
              <th scope="col">No status</th>
              <th scope="col"><span className="w-sr">Open</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  <Link className="wll-name" href={`/world?pm=${p}&landlord=${encodeURIComponent(r.id)}`}>{r.name}</Link>
                  {r.town !== null && <span className="wll-town">Town {r.town}</span>}
                </th>
                <td className="w-num">{fmt(r.buildings)}</td>
                <td className={homeCls(r)}>{homeCount(r, r.homes)}</td>
                <td className={homeCls(r)}>{homeCount(r, r.occupied)}</td>
                <td className={homeCls(r)}>{homeCount(r, r.forRent)}</td>
                <td className={homeCls(r)}>{homeCount(r, r.down)}</td>
                <td className={homeCls(r)}>{homeCount(r, r.unknown)}</td>
                <td className="wll-go">
                  <Link className="wt-btn" href={`/world?pm=${p}&landlord=${encodeURIComponent(r.id)}`}>See on the board</Link>
                  <Link className="wt-btn" href={`/world/list?pm=${p}#landlord-${encodeURIComponent(r.id)}`}>Properties</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="wll-none">No landlord has that in their name.</p>}
      </div>
    </div>
  );
}
