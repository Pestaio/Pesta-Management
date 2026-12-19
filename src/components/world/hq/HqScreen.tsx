import Link from "next/link";
import { NEED_ORDER, type HqCompany, type HqTown, type NeedKind } from "@/lib/world/model";
import { amount } from "@/lib/world/dates";
import { fmt } from "../board/words";
import type { ThemeChoice } from "../ThemeToggle";
import { PortalHead } from "../landlord/LandlordScreen";
import { PortalSwitches } from "./PortalSwitches";
import { SignOutEveryone } from "./SignOutEveryone";
import { signOut as signOutAction } from "@/lib/world/sign-in-actions";

// Pesta HQ: Pesta's own team, looking after every property management company on the platform. Each company is an
// island sized by its homes. What needs attention comes first. Every number is counted from the company's data;
// nothing is scored or guessed, and no Pesta or plan price is ever shown.

const NEED_WORD: Record<NeedKind, string> = {
  emergency: "Emergencies open",
  nobodyOnIt: "Jobs nobody has",
  showing: "Showings nobody can do",
  landlordOk: "Waiting for a landlord",
  billToOk: "Bills to OK",
  billToPay: "Bills to pay",
  rentOwed: "Buildings owing rent",
  noBuilding: "Requests with no building",
};

interface Totals {
  homes: number;
  occupied: number;
  buildings: number;
  landlords: number;
  needs: Record<NeedKind, number>;
  billsLate: number;
  rentDue: number;
  rentPaid: number;
  week: HqTown["week"];
}

function totals(c: HqCompany): Totals {
  const needs = Object.fromEntries(NEED_ORDER.map((k) => [k, c.towns.reduce((a, t) => a + t.needs[k], 0)])) as Record<NeedKind, number>;
  needs.noBuilding = c.unmatched;
  const sum = (f: (t: HqTown) => number) => c.towns.reduce((a, t) => a + f(t), 0);
  return {
    homes: sum((t) => t.homes.total),
    occupied: sum((t) => t.homes.occupied),
    buildings: sum((t) => t.buildings),
    landlords: sum((t) => t.landlords),
    needs,
    billsLate: sum((t) => t.billsLate),
    rentDue: sum((t) => t.rent.due),
    rentPaid: sum((t) => t.rent.paid),
    week: { requests: sum((t) => t.week.requests), joy: sum((t) => t.week.joy), sarah: sum((t) => t.week.sarah), mike: sum((t) => t.week.mike) },
  };
}

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "None yet");
const look = (c: HqCompany, managerId: string, view?: "list") => `/world/hq/look?org=${encodeURIComponent(c.orgId)}&pm=${encodeURIComponent(managerId)}${view ? "&view=list" : ""}`;

export function HqScreen({ companies, theme, demo, clients, signOut }: { companies: HqCompany[]; theme: ThemeChoice; demo: { notice?: string } | null; clients?: React.ReactNode; signOut?: boolean }) {
  const all = companies.map((c) => ({ c, t: totals(c) }));
  // What needs someone first: companies with emergencies, then the most open needs.
  all.sort((a, b) => b.t.needs.emergency - a.t.needs.emergency || b.t.needs.nobodyOnIt - a.t.needs.nobodyOnIt || b.t.homes - a.t.homes);
  const biggest = Math.max(1, ...all.map((x) => x.t.homes));
  const homes = all.reduce((a, x) => a + x.t.homes, 0);
  const managers = all.reduce((a, x) => a + x.c.towns.length, 0);
  const alarms = all.filter((x) => x.t.needs.emergency > 0);
  return (
    <div className="wo">
      <PortalHead role="Pesta HQ" theme={theme} />
      {demo && (
        <p className="ws-notice">
          {demo.notice} This is Pesta HQ, for Pesta&apos;s own team. On real data only a platform admin can open it. <Link href="/world">Back to the property manager</Link>
        </p>
      )}
      <main className="wo-main wh-main">
        <section className="wo-hero">
          <p className="wo-kicker">Pesta HQ</p>
          <h1 className="w-play">Every company</h1>
          <p className="wh-lede">
            <span className="w-num">{fmt(all.length)}</span> {all.length === 1 ? "company" : "companies"}, <span className="w-num">{fmt(managers)}</span> property{" "}
            {managers === 1 ? "manager" : "managers"}, <span className="w-num">{fmt(homes)}</span> homes.
          </p>
        </section>

        {/* The real clients come first: they are what the Pesta team opens HQ for. */}
        {clients}

        <section className={`wo-sec wh-first${alarms.length ? " is-alarm" : ""}`} aria-labelledby="wh-first">
          <h2 id="wh-first" className="w-head">First things first</h2>
          {alarms.length === 0 ? (
            <p className="wn-clear">No emergencies open in any company.</p>
          ) : (
            <ul className="wh-alarms">
              {alarms.map(({ c, t }) => {
                const town = [...c.towns].sort((a, b) => b.needs.emergency - a.needs.emergency)[0];
                return (
                  <li key={c.orgId}>
                    <span>
                      <b>{c.name}</b> has <span className="w-num">{fmt(t.needs.emergency)}</span> {t.needs.emergency === 1 ? "emergency" : "emergencies"} open. Mike is on
                      them; the most are in {town.manager}&apos;s town.
                    </span>
                    <Link className="wn-give wh-go" href={look(c, town.managerId)}>
                      Look at {town.manager}&apos;s town
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {all.map(({ c, t }) => (
          <Company key={c.orgId} c={c} t={t} size={Math.sqrt(t.homes / biggest)} />
        ))}
        {signOut && <SignOutEveryone />}
        {signOut && (
          <form action={signOutAction} className="whc-out">
            <button type="submit" className="wof-btn">Sign out</button>
          </form>
        )}
      </main>
    </div>
  );
}

function Company({ c, t, size }: { c: HqCompany; t: Totals; size: number }) {
  const towns = [...c.towns].sort((a, b) => b.needs.emergency - a.needs.emergency || b.needs.nobodyOnIt - a.needs.nobodyOnIt);
  const maxTown = Math.max(1, ...c.towns.map((x) => x.homes.total));
  const invites = c.people.landlord.invited + c.people.vendor.invited + c.people.resident.invited;
  return (
    <section className="wo-sec wh-company" aria-labelledby={`wh-c-${c.orgId}`}>
      <div className="wh-top">
        <Island towns={c.towns} size={size} maxTown={maxTown} />
        <div className="wh-name">
          <h2 id={`wh-c-${c.orgId}`} className="w-head">
            {c.name}
          </h2>
          <dl className="wt-stats wh-stats">
            <div><dt>Managers</dt><dd className="w-num">{fmt(c.towns.length)}</dd></div>
            <div><dt>Landlords</dt><dd className="w-num">{fmt(t.landlords)}</dd></div>
            <div><dt>Buildings</dt><dd className="w-num">{fmt(t.buildings)}</dd></div>
            <div><dt>Homes</dt><dd className="w-num">{fmt(t.homes)}</dd></div>
            <div><dt>Occupied</dt><dd className="w-num">{pct(t.occupied, t.homes)}</dd></div>
          </dl>
          <p className="wh-feed">
            {c.lastHeard ? (
              <>Pesta voice console: last heard <b>{c.lastHeard}</b>.</>
            ) : (
              <>The Pesta voice console has not sent anything yet.</>
            )}
          </p>
        </div>
      </div>

      <h3 className="wr-sub">Needs someone now</h3>
      <ul className="wh-needs">
        {NEED_ORDER.filter((k) => k !== "noBuilding" || t.needs.noBuilding > 0).map((k) => (
          <li key={k} className={`wh-need wn-${k}${t.needs[k] === 0 ? " is-zero" : ""}`}>
            <span className="wh-n w-num">{fmt(t.needs[k])}</span>
            <span>{NEED_WORD[k]}</span>
          </li>
        ))}
        <li className={`wh-need${t.billsLate === 0 ? " is-zero" : " is-late"}`}>
          <span className="wh-n w-num">{fmt(t.billsLate)}</span>
          <span>Bills past due</span>
        </li>
      </ul>

      <div className="wh-two">
        <div className="wo-tile">
          <span className="wo-label">Rent this month</span>
          <span className="wo-big w-num">{pct(t.rentPaid, t.rentDue)}</span>
          <span className="wo-sub">
            <span className="w-num">{amount(t.rentPaid)}</span> of <span className="w-num">{amount(t.rentDue)}</span> collected
          </span>
          <span className="wo-bar" aria-hidden="true">
            <span style={{ width: t.rentDue > 0 ? `${Math.min(100, (t.rentPaid / t.rentDue) * 100)}%` : "0%" }} />
          </span>
        </div>
        <div className="wo-tile">
          <span className="wo-label">The agents, last 7 days</span>
          <span className="wo-big w-num">{fmt(t.week.requests)} <small className="wh-big-word">requests</small></span>
          <ul className="wh-agents">
            <li><b>Joy</b> <span className="w-num">{fmt(t.week.joy)}</span> <span>front desk and repairs</span></li>
            <li><b>Sarah</b> <span className="w-num">{fmt(t.week.sarah)}</span> <span>leasing</span></li>
            <li><b>Mike</b> <span className="w-num">{fmt(t.week.mike)}</span> <span>emergencies</span></li>
          </ul>
        </div>
      </div>

      <h3 className="wr-sub">Each property manager</h3>
      <div className="wh-tablewrap">
        <table className="wh-table">
          <caption className="w-sr">Health of each property manager&apos;s town at {c.name}</caption>
          <thead>
            <tr>
              <th scope="col">Property manager</th>
              <th scope="col" className="is-num">Homes</th>
              <th scope="col" className="is-num">Occupied</th>
              <th scope="col" className="is-num">Emergencies</th>
              <th scope="col" className="is-num">Nobody on it</th>
              <th scope="col" className="is-num">Bills past due</th>
              <th scope="col" className="is-num">Rent in</th>
              <th scope="col" className="is-num">Requests, 7 days</th>
              <th scope="col"><span className="w-sr">Look</span></th>
            </tr>
          </thead>
          <tbody>
            {towns.map((x) => (
              <tr key={x.managerId}>
                <th scope="row">{x.manager}</th>
                <td className="w-num is-num">{fmt(x.homes.total)}</td>
                <td className="w-num is-num">{pct(x.homes.occupied, x.homes.total)}</td>
                <td className={`w-num is-num${x.needs.emergency ? " is-bad" : ""}`}>{fmt(x.needs.emergency)}</td>
                <td className={`w-num is-num${x.needs.nobodyOnIt ? " is-warn" : ""}`}>{fmt(x.needs.nobodyOnIt)}</td>
                <td className={`w-num is-num${x.billsLate ? " is-warn" : ""}`}>{fmt(x.billsLate)}</td>
                <td className="w-num is-num">{pct(x.rent.paid, x.rent.due)}</td>
                <td className="w-num is-num">{fmt(x.week.requests)}</td>
                <td>
                  <Link className="wh-look" href={look(c, x.managerId)} aria-label={`Look at ${x.manager}'s town, read only`}>
                    Look
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="wo-hint wh-tmax">
        Biggest town: <span className="w-num">{fmt(maxTown)}</span> homes. Look opens the town the way its property manager sees it, read only.
      </p>

      <h3 className="wr-sub">Portals</h3>
      <p className="wo-hint">
        People with a portal: <span className="w-num">{fmt(c.people.landlord.active)}</span> {c.people.landlord.active === 1 ? "landlord" : "landlords"},{" "}
        <span className="w-num">{fmt(c.people.vendor.active)}</span> {c.people.vendor.active === 1 ? "vendor" : "vendors"} and{" "}
        <span className="w-num">{fmt(c.people.resident.active)}</span> {c.people.resident.active === 1 ? "resident" : "residents"}.
        {invites > 0 && (
          <>
            {" "}
            <span className="w-num">{fmt(invites)}</span> {invites === 1 ? "invite is" : "invites are"} on the way.
          </>
        )}{" "}
        Each property manager gives and takes back access in People with access.
      </p>
      <PortalSwitches orgId={c.orgId} company={c.name} portals={c.portals} />
      {c.log.length > 0 && (
        <ol className="wq-log wh-log" aria-label="Portal changes">
          {c.log.map((e, i) => (
            <li key={i}>
              <span className="wq-when w-num">{e.when}</span>
              <span>
                <b>{e.who}</b> {e.what}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** The company as an island: wider for more homes, one hill per town, a red flag on a town with an emergency open. */
function Island({ towns, size, maxTown }: { towns: HqTown[]; size: number; maxTown: number }) {
  const w = Math.round(150 + 90 * size);
  const h = Math.round(w * 0.62);
  const n = Math.max(1, towns.length);
  return (
    <svg className="wh-island" width={w} height={h} viewBox="0 0 240 150" aria-hidden="true">
      <ellipse cx="120" cy="88" rx="116" ry="56" className="wh-sea" />
      <ellipse cx="120" cy="82" rx="104" ry="48" className="wh-sand" />
      <ellipse cx="120" cy="78" rx="94" ry="42" className="wh-grass" />
      {towns.map((t, i) => {
        const x = 40 + (160 * (i + 0.5)) / n;
        const y = 78 + (i % 2 === 0 ? -8 : 10);
        const r = 7 + 13 * Math.sqrt(t.homes.total / maxTown);
        return (
          <g key={t.managerId}>
            <circle cx={x} cy={y} r={r} className="wh-hill" />
            <rect x={x - r * 0.45} y={y - r * 0.55} width={r * 0.9} height={r * 0.75} rx="1.5" className="wh-house" />
            {t.needs.emergency > 0 && (
              <g>
                <line x1={x + r * 0.6} y1={y - r} x2={x + r * 0.6} y2={y - r - 16} className="wh-pole" />
                <path d={`M${x + r * 0.6} ${y - r - 16} l10 4 l-10 4 z`} className="wh-flag" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
