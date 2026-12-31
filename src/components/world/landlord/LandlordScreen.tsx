import Link from "next/link";
import { withPm } from "../menu-links";
import type { OwnerPortal } from "@/lib/world/model";
import { amount } from "@/lib/world/dates";
import { fmt } from "../board/words";
import { ThemeToggle, type ThemeChoice } from "../ThemeToggle";
import { Ring, SkylineArt } from "../portal-art";
import { AskList } from "./AskList";
import { LandlordBody } from "./LandlordBody";
import { LeavePortal } from "../join/LeavePortal";

// The landlord portal. Made for one landlord on a phone or a laptop: what needs their OK first, then this month's money,
// then their buildings, repairs and bills. Only their own; the server builds it for them alone (src/lib/world/viewer.ts).


export function PortalHead({ role, theme }: { role: string; theme: ThemeChoice }) {
  return (
    <header className="wo-head">
      <span className="wt-brand">
        {/* The official Pesta logo, unchanged (public/brand/README.md). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size static brand files */}
        <img className="wt-logo wt-logo-std" src="/brand/pesta-logo-trimmed.png" alt="Pesta" width={91} height={32} />
        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
        <img className="wt-logo wt-logo-rev" src="/brand/pesta-logo-reversed.png" alt="Pesta" width={91} height={32} />
        <span className="w-play wt-brand-word">World</span>
      </span>
      <span className="wo-role">{role}</span>
      <ThemeToggle initial={theme} />
    </header>
  );
}

export function LandlordScreen({ portal: o, theme, demo }: { portal: OwnerPortal; theme: ThemeChoice; demo: { notice?: string; asOwner: string; pm?: string } | null }) {
  const pct = o.rent.due > 0 ? (o.rent.collected / o.rent.due) * 100 : null;
  const lived = o.homes.total > 0 ? (o.homes.occupied / o.homes.total) * 100 : null;
  const open = o.repairs.filter((r) => r.status !== "Completed");
  const done = o.repairs.filter((r) => r.status === "Completed");
  const billsAll = o.bills.paid + o.bills.toPay;
  const asks = o.asks.length;
  const said = [
    asks > 0 ? `${fmt(asks)} ${asks === 1 ? "thing needs" : "things need"} your OK` : "Nothing needs your OK",
    pct !== null ? `${Math.round(pct)}% of ${o.month} rent is in` : null,
  ]
    .filter(Boolean)
    .join(". ");
  return (
    <div className="wo wx-own">
      <PortalHead role="Landlord" theme={theme} />
      {demo && (
        <p className="ws-notice">
          {demo.notice} This is the landlord portal as {o.owner.name} sees it. <Link href={withPm("/world/landlord", demo.pm)}>Pick another landlord</Link>{" "}
          or <Link href={withPm("/world", demo.pm)}>go back to the property manager</Link>.
        </p>
      )}
      <main className="wo-main wx-omain">
        <section className="wx-band" aria-labelledby="wx-owner">
          <div className="wx-band-text">
            <p className="wx-band-kicker">Managed by {o.manager}</p>
            <h1 id="wx-owner" className="w-play">{o.owner.name}</h1>
            <p className="wx-band-lede">{said}.</p>
          </div>
          <SkylineArt sizes={o.buildings.map((b) => b.homes)} />
        </section>

        <ul className="wx-kpis" aria-label={`${o.month} so far`}>
          <li>
            <Ring pct={pct} tone="good" label={pct === null ? "Rent collected is missing" : `${Math.round(pct)}% of the rent is collected`} />
            <span>
              <small>Rent collected</small>
              <b className="w-num">{amount(o.rent.collected)}</b>
              <em>
                {o.rent.due === 0 ? "No rent entered yet" : o.rent.homesOwing === 0 ? "Everyone has paid" : <><span className="w-num">{amount(o.rent.owed)}</span> still owed</>}
              </em>
            </span>
          </li>
          <li>
            <Ring pct={lived} tone="navy" label={lived === null ? "Homes lived in is missing" : `${Math.round(lived)}% of homes are lived in`} />
            <span>
              <small>Homes lived in</small>
              <b className="w-num">
                {fmt(o.homes.occupied)} <i>of {fmt(o.homes.total)}</i>
              </b>
              <em>{[o.homes.forRent && `${fmt(o.homes.forRent)} for rent`, o.homes.movingIn && `${fmt(o.homes.movingIn)} moving in`].filter(Boolean).join(", ") || (o.homes.occupied === o.homes.total ? "Every home is lived in" : `${fmt(o.homes.total - o.homes.occupied)} empty`)}</em>
            </span>
          </li>
          <li>
            <span className="wx-kpi-ic" aria-hidden>
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></svg>
            </span>
            <span>
              <small>Repairs open</small>
              <b className="w-num">{fmt(open.length)}</b>
              <em>
                <span className="w-num">{fmt(done.length)}</span> finished lately
              </em>
            </span>
          </li>
          <li>
            <Ring pct={billsAll > 0 ? (o.bills.paid / billsAll) * 100 : null} tone="gold" label="Share of vendor bills paid" />
            <span>
              <small>Vendor bills paid</small>
              <b className="w-num">{amount(o.bills.paid)}</b>
              <em>
                <span className="w-num">{amount(o.bills.toPay)}</span> still to pay
              </em>
            </span>
          </li>
        </ul>

        <AskList asks={o.asks} manager={o.manager} asOwner={demo?.asOwner ?? ""} />

        <LandlordBody buildings={o.buildings} repairs={o.repairs} bills={o.bills} />

        <p className="wo-foot">
          {o.limit !== null ? (
            <>
              Your approval limit is <span className="w-num">{amount(o.limit)}</span>. Repairs and bills above it wait for your OK. To change it, ask {o.manager}.
            </>
          ) : (
            <>Every repair and bill waits for your OK. To set an approval limit, ask {o.manager}.</>
          )}
        </p>
      </main>
      {!demo && <LeavePortal />}
    </div>
  );
}
