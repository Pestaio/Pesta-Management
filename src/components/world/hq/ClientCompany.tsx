import Link from "next/link";
import type { ConsoleClientCard, HqClientCompany, NeedKind } from "@/lib/world/model";
import { getSource } from "@/lib/world/source";
import { fmt } from "../board/words";
import { ManagersEditor } from "./ManagersEditor";

// One client company in Pesta HQ's company list: who manages it, its buildings and homes, what needs someone now and
// what the agents did this week. All of it read live from the voice console. What a full portfolio has and this company
// does not have in World yet (landlords, rent, bills) is drawn as a faint ghost, with no words about it.

/** What needs someone, as the company's World counts it from the calls. */
const NEEDS: { kind: NeedKind; word: string }[] = [
  { kind: "emergency", word: "Emergencies open" },
  { kind: "nobodyOnIt", word: "Jobs nobody has" },
  { kind: "noNews", word: "Jobs with no news" },
  { kind: "showing", word: "Showings nobody can do" },
  { kind: "noBuilding", word: "Calls with no building" },
];
/** What a full portfolio counts and a client's World does not have yet: ghosts. */
const GHOST_NEEDS = ["Waiting for a landlord", "Bills to OK", "Bills to pay", "Buildings owing rent"];

const openHref = (slug: string) => `/world/hq/open?org=${encodeURIComponent(`console-${slug}`)}`;
const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;

/** While the company is read from the console: its name and a quiet line. */
export function ClientCompanyWaiting({ card }: { card: Pick<ConsoleClientCard, "slug" | "name"> }) {
  return (
    <section className="wo-sec wh-company" aria-labelledby={`wh-c-${card.slug}`}>
      <h2 id={`wh-c-${card.slug}`} className="w-head wh-cname">{card.name}</h2>
      <p className="wre-s" role="status">Reading this company from the voice console…</p>
    </section>
  );
}

export async function ClientCompany({ slug, canSave }: { slug: string; canSave: boolean }) {
  const c = await (await getSource()).consoleCompany(slug);
  return <ClientCompanyView c={c} canSave={canSave} />;
}

export function ClientCompanyView({ c, canSave }: { c: HqClientCompany; canSave: boolean }) {
  const { card } = c;
  const id = `wh-c-${card.slug}`;
  if (card.problem) {
    return (
      <section className="wo-sec wh-company" aria-labelledby={id}>
        <h2 id={id} className="w-head wh-cname">{card.name}</h2>
        <p className="whc-bad">{card.problem}</p>
      </section>
    );
  }
  const emergencies = c.needs?.emergency ?? 0;
  const week = c.week;
  const calls = week ? week.byAgent.reduce((a, x) => a + x.calls, 0) : card.callsWeek;
  const atLeast = week && !week.complete ? "+" : "";
  return (
    <section className={`wo-sec wh-company${emergencies ? " is-alarm" : ""}`} aria-labelledby={id}>
      <div className="wh-top">
        <ClientIsland buildings={c.buildings} alarm={emergencies > 0} />
        <div className="wh-name">
          <h2 id={id} className="w-head wh-cname">
            {card.name} <span className="whc-chip">{card.status}</span>
          </h2>
          <div className="wh-who">
            {c.managers.length ? (
              <p className="wh-mgr">
                <span className="wh-mgr-k">{c.managers.length === 1 ? "Property manager" : "Property managers"}</span>
                <span className="wh-people">
                  {c.managers.map((m) => (
                    <span key={m.name} className="wh-person">
                      <span className="wlt-face" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
                      <span>
                        <b>{m.name}</b>
                        {m.title && <small>{m.title}</small>}
                      </span>
                    </span>
                  ))}
                </span>
              </p>
            ) : (
              <p className="wh-mgr is-none">No property manager saved yet.</p>
            )}
            {c.managersFrom === "system" && <p className="wo-hint wh-from">From the company&apos;s property system.</p>}
            {canSave && <ManagersEditor slug={card.slug} company={card.name} managers={c.managers} />}
          </div>
          <dl className="wt-stats wh-stats">
            <div><dt>Managers</dt><dd className="w-num">{fmt(c.managers.length)}</dd></div>
            <Stat label="Buildings" value={c.buildings === null ? null : fmt(c.buildings)} />
            <Stat label="Homes" value={c.homes === null ? null : fmt(c.homes)} />
            <Stat label="Occupied" value={c.homes && c.occupied !== null ? pct(c.occupied, c.homes) : null} />
            <Stat label="Landlords" value={null} />
          </dl>
        </div>
        <div className="wh-acts">
          <a className="wn-give wh-go" href={openHref(card.slug)}>Open {card.name}</a>
          <Link className="whc-more" href={`/world/hq/client/${encodeURIComponent(card.slug)}`}>Agents and details</Link>
        </div>
      </div>

      <h3 className="wr-sub">Needs someone now</h3>
      {c.needs === null && <p className="wre-s">The latest calls could not be read from the voice console just now. Reload in a minute.</p>}
      <ul className="wh-needs">
        {c.needs &&
          NEEDS.filter((n) => n.kind !== "noBuilding" || c.needs![n.kind] > 0).map((n) => (
            <li key={n.kind} className={`wh-need wn-${n.kind}${c.needs![n.kind] === 0 ? " is-zero" : ""}`}>
              <span className="wh-n w-num">{fmt(c.needs![n.kind])}</span>
              <span>{n.word}</span>
            </li>
          ))}
        {card.messagesWaiting !== null && (
          <li className={`wh-need wn-messages${card.messagesWaiting === 0 ? " is-zero" : ""}`}>
            <span className="wh-n w-num">{fmt(card.messagesWaiting)}</span>
            <span>{card.messagesWaiting === 1 ? "Message waiting" : "Messages waiting"}</span>
          </li>
        )}
        {GHOST_NEEDS.map((w) => (
          <li key={w} className="wh-need is-ghost" aria-hidden="true">
            <span className="wh-n wh-ghost-n" />
            <span>{w}</span>
          </li>
        ))}
      </ul>

      <div className="wh-two">
        <div className="wo-tile is-ghost" aria-hidden="true">
          <span className="wo-label">Rent this month</span>
          <span className="wo-big wh-ghost-n" />
          <span className="wo-bar"><span style={{ width: "0%" }} /></span>
        </div>
        <div className="wo-tile">
          <span className="wo-label">The agents, last 7 days</span>
          {calls === null ? (
            <span className="wo-sub">The calls could not be read from the voice console just now.</span>
          ) : (
            <>
              <span className="wo-big w-num">
                {fmt(calls)}
                {atLeast} <small className="wh-big-word">{calls === 1 ? "call" : "calls"}</small>
              </span>
              {week && week.byAgent.length > 0 && (
                <ul className="wh-agents">
                  {week.byAgent.slice(0, 6).map((a) => (
                    <li key={a.name}>
                      <b>{a.name}</b> <span className="w-num">{fmt(a.calls)}{atLeast}</span> <span>{a.job ?? ""}</span>
                    </li>
                  ))}
                </ul>
              )}
              {week && (
                <span className="wo-sub">
                  <span className="w-num">{fmt(week.tours)}{atLeast}</span> {week.tours === 1 ? "tour" : "tours"} booked, <span className="w-num">{fmt(week.urgent)}{atLeast}</span> urgent
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** A number, or a ghost when the company's World does not have it yet. */
function Stat({ label, value }: { label: string; value: string | null }) {
  if (value === null)
    return (
      <div className="is-ghost" aria-hidden="true">
        <dt>{label}</dt>
        <dd className="wh-ghost-n" />
      </div>
    );
  return (
    <div>
      <dt>{label}</dt>
      <dd className="w-num">{value}</dd>
    </div>
  );
}

/** The company as a small island: one house per building (up to 12), a red flag with an emergency open. Faint when its
 *  buildings are not in World yet. */
function ClientIsland({ buildings, alarm }: { buildings: number | null; alarm: boolean }) {
  const n = Math.min(12, buildings ?? 3);
  return (
    <svg className={`wh-island${buildings === null ? " is-ghost" : ""}`} width="170" height="106" viewBox="0 0 240 150" aria-hidden="true">
      <ellipse cx="120" cy="88" rx="116" ry="56" className="wh-sea" />
      <ellipse cx="120" cy="82" rx="104" ry="48" className="wh-sand" />
      <ellipse cx="120" cy="78" rx="94" ry="42" className="wh-grass" />
      {Array.from({ length: n }, (_, i) => {
        const row = i % 2;
        const x = 44 + (152 * (i + 0.5)) / n;
        const y = 70 + (row ? 16 : -4);
        return <rect key={i} x={x - 7} y={y - 8} width="14" height="14" rx="2" className="wh-house" />;
      })}
      {alarm && (
        <g>
          <line x1="190" y1="62" x2="190" y2="36" className="wh-pole" />
          <path d="M190 36 l14 5 l-14 5 z" className="wh-flag" />
        </g>
      )}
    </svg>
  );
}
