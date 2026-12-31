"use client";

import Link from "next/link";
import { useState } from "react";
import { fmt, homesGap } from "./board/words";
import { Empty, Face, PageHead } from "./kit/Kit";
import { Search } from "./kit/Tabs";

export interface LandlordRow {
  id: string;
  name: string;
  buildings: number;
  homes: number;
  occupied: number;
  forRent: number;
  down: number;
  unknown: number;
  /** Buildings of theirs whose number of homes is not known: the row says how many it leaves out. */
  unsure: number;
  /** Which town of this manager's board they are in, when there is more than one. */
  town: number | null;
  /** True for the group of buildings whose landlord is not in the voice console yet. */
  notYet?: boolean;
}

// Every landlord on one page, in name order, with what they own: one search box and one simple list, the same as the
// office pages. Homes for rent, homes down and homes with no status show only when there are some. Tap a name to see
// their buildings on the board; Properties lists them.
export function LandlordsTable({ rows, pm }: { rows: LandlordRow[]; pm: string }) {
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  const p = encodeURIComponent(pm);
  const buildings = rows.reduce((n, r) => n + r.buildings, 0);
  // The group of buildings whose landlord is not in the console yet is listed, but it is no landlord.
  const owners = rows.filter((r) => !r.notYet).length;
  return (
    <div className="wpk">
      <PageHead
        title="Landlords"
        lede={
          <>
            {owners === 0 && buildings > 0 ? (
              <>
                Your landlords are not in your voice console yet, so your <span className="w-num">{fmt(buildings)}</span> {buildings === 1 ? "building is" : "buildings are"} listed together for now. Tap the list to see them on the board.
              </>
            ) : (
              <>
                <span className="w-num">{fmt(owners)}</span> {owners === 1 ? "landlord owns" : "landlords own"} <span className="w-num">{fmt(buildings)}</span>{" "}
                {buildings === 1 ? "building" : "buildings"} in your town. Tap a name to see their buildings on the board.
              </>
            )}
          </>
        }
      />
      <section className="wrn-owe" aria-label="Landlords">
        {owners > 0 && (
          <div className="wpk-tools">
            <Search value={find} onChange={setFind} label="Find a landlord" placeholder="Find a landlord by name" />
            <p className="wpk-hint" role="status">
              {q ? `${fmt(shown.filter((r) => !r.notYet).length)} of ${fmt(owners)} landlords` : `${fmt(owners)} ${owners === 1 ? "landlord" : "landlords"}`}
            </p>
          </div>
        )}
        {shown.length === 0 ? (
          <Empty>No landlord has that in their name.</Empty>
        ) : (
          <ul className="wrp-list wrn-list" aria-label="Landlords">
            {shown.map((r) => {
              const sure = r.homes > 0;
              const gap = homesGap({ total: r.homes, unsure: r.unsure });
              const occ = sure ? Math.round((r.occupied / r.homes) * 100) : null;
              const notes = sure && (r.forRent > 0 || r.down > 0 || r.unknown > 0);
              return (
                <li key={r.id} className="wrp-item">
                  <Face name={r.name} />
                  <div className="wrp-main">
                    <p className="wrp-top">
                      <Link className="wrp-open" href={`/world?pm=${p}&landlord=${encodeURIComponent(r.id)}`}>
                        {r.name}
                      </Link>
                    </p>
                    <p className="wrp-where">
                      <span className="w-num">{fmt(r.buildings)}</span> {r.buildings === 1 ? "building" : "buildings"} ·{" "}
                      {sure ? (
                        <>
                          <span className="w-num">{fmt(r.homes)}</span> {r.homes === 1 ? "home" : "homes"}, <span className="w-num">{occ}%</span> occupied{gap && <> · {gap}</>}
                        </>
                      ) : (
                        "number of homes not known"
                      )}
                      {r.town !== null && <> · Town <span className="w-num">{r.town}</span></>}
                    </p>
                    {notes && (
                      <p className="wrp-state">
                        {r.forRent > 0 && (
                          <span className="wof-pill is-gold">
                            <span className="w-num">{fmt(r.forRent)}</span> for rent
                          </span>
                        )}
                        {r.down > 0 && (
                          <span className="wof-pill is-crit">
                            <span className="w-num">{fmt(r.down)}</span> down
                          </span>
                        )}
                        {r.unknown > 0 && (
                          <span className="wrp-who">
                            <span className="w-num">{fmt(r.unknown)}</span> with no status
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="wrp-side wrn-side">
                    <Link className="wof-btn wrs-portal" href={`/world/list?pm=${p}#landlord-${encodeURIComponent(r.id)}`}>
                      Properties
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
