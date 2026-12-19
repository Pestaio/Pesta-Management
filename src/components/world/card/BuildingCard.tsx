"use client";

import { useEffect, useRef, useState } from "react";
import { loadBuilding, loadBuildingAsHq } from "@/lib/world/actions";
import { countWindows, KIND_LABEL, type BuildingDetail, type WorldBuilding } from "@/lib/world/model";
import type { Loaded } from "@/lib/world/source";
import { fmt } from "../board/words";
import { buildingName } from "@/lib/world/building-name";
import { Requests, Team } from "./Requests";
import { hazardOf, HAZARD_WORD } from "../board/alerts";

// A building's card. The top half is what the town already knows (where, whose, what kind, homes by status).
// The details below come from the source: units and residents, leases, work orders, emergencies, rent and activity.

const STATES = [
  { key: "occupied", label: "Occupied", cls: "wk-occ" },
  { key: "forRent", label: "For rent", cls: "wk-rent" },
  { key: "movingIn", label: "Moving in", cls: "wk-move" },
  { key: "down", label: "Down", cls: "wk-down" },
  { key: "unknown", label: "No status in the data", cls: "wk-unk" },
] as const;

const COMING = "Requests and their steps, the team, units and residents, leases, work orders, emergencies, the rent ledger and recent activity";

function where(b: WorldBuilding) {
  const p = b.place;
  const cityState = [p.city, p.state].filter(Boolean).join(", ");
  return [cityState, p.zip].filter(Boolean).join(" ");
}

/** hqOrg: Pesta HQ is looking at this company's World, read only. */
export function BuildingCard({ building: b, landlord, manager, onClose, hqOrg }: { building: WorldBuilding; landlord: string; manager: string; onClose: () => void; hqOrg?: string }) {
  const [detail, setDetail] = useState<{ id: string; value: Loaded<BuildingDetail> } | null>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const c = countWindows(b.windows);

  useEffect(() => {
    let live = true;
    (hqOrg ? loadBuildingAsHq(hqOrg, b.id) : loadBuilding(b.id)).then(
      (value) => live && setDetail({ id: b.id, value }),
      () => live && setDetail({ id: b.id, value: { ok: false, missing: "The details could not be loaded. Try again in a moment." } }),
    );
    return () => {
      live = false;
    };
  }, [b.id, hqOrg]);

  useEffect(() => {
    headRef.current?.focus();
  }, [b.id]);

  const d = detail?.id === b.id ? detail.value : null;
  const place = where(b);
  const name = buildingName(b);

  return (
    <aside
      className="wk"
      aria-labelledby="wk-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="wk-head">
        <div>
          <p className="wk-kicker">Building</p>
          <h2 id="wk-title" ref={headRef} tabIndex={-1} className="w-head wk-title">
            {name ?? b.address}
          </h2>
          {name && <p className="wk-addr">{b.address}</p>}
          <p className="wk-where">{place || "No city or ZIP code in the data"}</p>
        </div>
        <button type="button" className="wk-x" onClick={onClose} aria-label="Close the building card">
          ×
        </button>
      </header>

      {d?.ok &&
        (d.value.requests ?? [])
          .filter((q) => q.kind === "emergency" && q.status !== "done" && !q.quiet)
          .map((q) => {
            const h = hazardOf(q.title);
            const last = q.log[q.log.length - 1];
            return (
              <section key={q.id} className={`wk-sos is-${h ?? "emergency"}`} role="alert" aria-label={h ? HAZARD_WORD[h] : "Emergency"}>
                <p className="wk-sos-h">
                  {h ? HAZARD_WORD[h] : "Emergency"}
                  {q.home ? `, ${q.home}` : ""}
                </p>
                <p className="wk-sos-what">{q.title}</p>
                {last && (
                  <p className="wk-sos-last">
                    {last.who}: {last.what} <span className="w-num">{last.when}</span>
                  </p>
                )}
                <p className="wk-sos-note">Every step is in the log under Requests.</p>
              </section>
            );
          })}

      <dl className="wk-facts">
        <div>
          <dt>Landlord</dt>
          <dd>{landlord || "Not in the data"}</dd>
        </div>
        <div>
          <dt>Type</dt>
          <dd>{b.kind ? KIND_LABEL[b.kind] : "Not in the data"}</dd>
        </div>
        <div>
          <dt>Built</dt>
          <dd>{b.yearBuilt ? <span className="w-num">{b.yearBuilt}</span> : "Not in the data"}</dd>
        </div>
        <div>
          <dt>Manager</dt>
          <dd>{manager}</dd>
        </div>
      </dl>

      {c.unsure ? (
        <p className="wk-note">How many homes it has is not in the data yet, so the board draws the smallest building.</p>
      ) : (
      <section className="wk-homes" aria-label="Homes">
        <p className="wk-big">
          <span className="w-num">{fmt(c.total)}</span> {c.total === 1 ? "home" : "homes"}
          <span className="wk-big-sub">
            <span className="w-num">{fmt(c.occupied)}</span> occupied
          </span>
        </p>
        {c.total > 0 && (
          <div className="wk-bar" role="img" aria-label={STATES.filter((s) => c[s.key] > 0).map((s) => `${s.label}: ${c[s.key]}`).join(", ")}>
            {STATES.filter((s) => c[s.key] > 0).map((s) => (
              <span key={s.key} className={s.cls} style={{ flexGrow: c[s.key] }} />
            ))}
          </div>
        )}
        <ul className="wk-states">
          {STATES.filter((s) => c[s.key] > 0).map((s) => (
            <li key={s.key}>
              <i className={s.cls} aria-hidden /> {s.label} <span className="w-num">{fmt(c[s.key])}</span>
            </li>
          ))}
        </ul>
      </section>
      )}

      {!d && (
        <p className="wk-note" role="status">
          Loading the details
        </p>
      )}
      {d && !d.ok && (
        <div className="wk-note">
          <p>{d.missing}</p>
          <p className="wk-note-sub">{COMING} show here once it is.</p>
        </div>
      )}
      {d?.ok && d.value.requests && <Requests requests={d.value.requests} />}
      {d?.ok && d.value.notes && d.value.notes.length > 0 && (
        <section className="wk-sec" aria-labelledby="wk-notes">
          <h3 id="wk-notes" className="w-head">What the agents know about it</h3>
          <ul className="wk-notes">
            {d.value.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
          <p className="wk-sum">From the fact sheets the agents answer from, in the voice console.</p>
        </section>
      )}
      {d?.ok &&
        d.value.sections.map((s) => (
          <section key={s.key} className="wk-sec" aria-labelledby={`wk-${s.key}`}>
            <h3 id={`wk-${s.key}`} className="w-head">
              {s.title} {s.rows.length > 0 && <span className="w-num wk-count">{fmt(s.rows.length)}</span>}
            </h3>
            {s.summary && s.rows.length > 0 && <p className="wk-sum">{s.summary}</p>}
            {s.rows.length === 0 ? (
              <p className="wk-empty">{s.empty}</p>
            ) : (
              <div className="wk-scroll">
                <table className="wk-table">
                  <thead>
                    <tr>
                      {s.columns.map((col) => (
                        <th key={col.label} scope="col" className={col.numeric ? "is-num" : undefined}>
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.rows.map((r) => (
                      <tr key={r.id}>
                        {r.cells.map((v, i) => (
                          <td key={i} className={s.columns[i]?.numeric ? "is-num w-num" : undefined}>
                            {v ?? <span className="wk-miss">Not in the data</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      {d?.ok && d.value.team && <Team team={d.value.team} />}
    </aside>
  );
}
