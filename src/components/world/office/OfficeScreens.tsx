import Link from "next/link";
import { amount, money } from "@/lib/world/dates";
import type { ListCopy, RentReminded, RentRoll, RentView, RepairList, RepairRow, ResidentList, ResidentRow, VendorList } from "@/lib/world/model";
import { fmt, one } from "../board/words";
import { Ring } from "../portal-art";
import { Busy } from "./Busy";
import { withPm } from "../menu-links";
import { NudgeButton, RemindButton } from "./RemindButton";
import { Avatar, Chips, listHref, OfficeTop, Pager, SearchBox, unitOf, type ListPlace } from "./OfficeParts";

// The office's lists: Residents, Repairs, Rent and Vendors. The same shape on every page, so it is learned once:
// a title and one plain sentence, a search box, big chips, the rows, and Back and Next.
// Tapping a building opens its card right here, with every home, lease, repair and bill.

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

/**
 * One resident as one line of the list: their name, where they live, and only what needs an eye (owes rent, moving
 * in, lease ending within 60 days, repairs open). Paid rent, a lease far off and no repairs say nothing. Tapping the
 * line opens their building, with their home and lease; Their portal shows what they see.
 */
function ResidentLine({ r, at, copy }: { r: ResidentRow; at: ListPlace; copy: boolean }) {
  const owes = (r.balance ?? 0) > 0;
  const ending = !r.movesIn && r.daysLeft <= 60;
  const notes = owes || ending || r.movesIn || r.openRequests > 0;
  return (
    <li className="wrp-item">
      <Avatar name={r.name} />
      <div className="wrp-main">
        <p className="wrp-top">
          <Link className="wrp-open" href={listHref(at, { b: r.buildingId })} scroll={false}>
            {r.name}
          </Link>
        </p>
        <p className="wrp-where">
          {r.address}
          {unitOf(r.home)}
          {r.landlord && <> · {r.landlord}</>}
        </p>
        {notes && (
          <p className="wrp-state">
            {r.movesIn && <span className="wof-pill is-navy">{r.movesIn}</span>}
            {owes && (
              <span className="wof-pill is-crit">
                Owes <span className="w-num">{money(r.balance ?? 0)}</span>
              </span>
            )}
            {ending && (
              <span className="wof-pill is-gold">
                {r.daysLeft < 0 ? `Lease ended ${r.leaseEnd}` : "Lease ends "}
                {r.daysLeft < 0 ? null : r.daysLeft === 0 ? "today" : <>in <span className="w-num">{fmt(r.daysLeft)}</span> {r.daysLeft === 1 ? "day" : "days"}</>}
              </span>
            )}
            {r.openRequests > 0 && (
              <span className="wof-pill is-gold">
                <span className="w-num">{fmt(r.openRequests)}</span> {r.openRequests === 1 ? "repair" : "repairs"} open
              </span>
            )}
          </p>
        )}
      </div>
      {copy ? (
        r.rent !== null && (
          <div className="wrp-side wrn-side">
            <span className="wrn-amt">
              <span className="w-num">{money(r.rent)}</span>
              <span className="wrn-of"> a month</span>
            </span>
          </div>
        )
      ) : (
        <div className="wrp-side wrn-side">
        <Link className="wof-btn wrs-portal" href={withPm(`/world/resident?as=${encodeURIComponent(r.id)}`, at.pm)}>
          Their portal
        </Link>
      </div>
      )}
    </li>
  );
}

export function ResidentsScreen({ data, at }: { data: ResidentList; at: ListPlace }) {
  const c = data.counts;
  const copy = data.copy ?? null;
  return (
    <div className="wof wpk">
      <OfficeTop
        title="Residents"
        lede={copy ? `${fmt(c.all)} ${c.all === 1 ? "lease is" : "leases are"} current or about to start. Find anyone by name, address or unit.` : `${fmt(c.all)} ${c.all === 1 ? "person lives in your buildings or is" : "people live in your buildings or are"} about to move in. Find anyone by name, address or unit.`}
      />
      {copy && <CopyNote copy={copy} what="Residents and leases" />}
      <Chips
        at={at}
        label="Show only"
        chips={[
          { key: "all", label: "Everyone", count: c.all, tone: "navy" },
          ...(copy ? [] : [{ key: "owing", label: "Owe rent", count: c.owing, tone: "crit" as const }]),
          { key: "ending", label: "Lease ends soon", count: c.ending, tone: "gold" },
          { key: "repairs", label: "Repair open", count: c.repairs, tone: "gold" },
          { key: "movingIn", label: "Moving in", count: c.movingIn, tone: "good" },
        ]}
      />
      <section className="wrn-owe" aria-label="Residents">
      <SearchBox at={at} label="Find a resident" hint="Name, address or unit" />
      {at.show === "ending" && <p className="wof-hint">Leases that end in the next 60 days, soonest first. Sarah asks each resident if they are staying.</p>}
      {at.show === "owing" && <p className="wof-hint">Biggest balance first. Joy reminds residents about rent when they call or write.</p>}
      {data.rows.length > 0 && (
        <ul className="wrp-list wrn-list" aria-label="Residents">
          {data.rows.map((r) => <ResidentLine key={r.id} r={r} at={at} copy={!!copy} />)}
        </ul>
      )}
      {data.rows.length > 0 && <p className="wpk-hint wrp-tip">{copy ? "Tap a name to see their building, with every home and lease. Who paid and who owes is not in the copy yet." : "Tap a name to see their building, home and lease. Their portal shows what they see."}</p>}
      <Pager at={at} page={data.page} pages={data.pages} matching={data.matching} noun={["resident", "residents"]} />
      </section>
    </div>
  );
}

/** A round mark for a repair: an alarm for emergencies, a wrench for the rest, tinted by where the job stands. */
function RepairFace({ group }: { group: RepairRow["group"] }) {
  const sos = group === "emergency";
  return (
    <span className={`wpk-face wof-rface is-${REPAIR_TONE[group]}`} aria-hidden>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {sos ? <path d="M12 3l9 16H3zM12 10v4M12 17h.01" /> : group === "done" ? <path d="M5 12l5 5 9-10" /> : <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />}
      </svg>
    </span>
  );
}

const REPAIR_TONE: Record<RepairRow["group"], string> = { emergency: "crit", nobody: "crit", landlord: "gold", on: "navy", parts: "gold", done: "good" };

/** Where the job stands, in one short line: who has it and since when. */
const ago = (r: RepairRow) => (r.group !== "emergency" && r.group !== "done" && r.days > 0 ? `${fmt(r.days)} ${r.days === 1 ? "day" : "days"} ago` : r.opened);

/**
 * Where a real client's list comes from, and how new it is. A copy more than two days old says so plainly, so the office
 * never takes an old list for today's.
 */
function CopyNote({ copy, what }: { copy: ListCopy; what: string }) {
  const old = copy.days !== null && copy.days > 2;
  return (
    <p className={`wof-hint wof-copy${old ? " is-old" : ""}`}>
      {copy.copied ? (
        <>
          {what} from your {copy.system}, as the voice console last copied it on <span className="w-num">{copy.copied}</span>.
          {old && <> Anything newer shows once Pesta copies your {copy.system} again.</>}
        </>
      ) : (
        <>{what} from your {copy.system}, as the voice console copied it.</>
      )}{" "}
      Change them in your {copy.system}.
    </p>
  );
}

// The four views a manager needs most sit on top as big tiles. The rest are small links under them, so the page
// opens with four choices, not eight.
export function RepairsScreen({ data, at }: { data: RepairList; at: ListPlace }) {
  const c = data.counts;
  const copy = data.copy;
  // A client's own property system has no emergency, landlord or parts steps: only the views its data fills.
  const more: { key: string; label: string; count: number }[] = [
    ...(copy ? [] : [{ key: "landlord", label: "Waiting for landlord", count: c.landlord }]),
    { key: "on", label: "Being fixed", count: c.on },
    ...(copy ? [] : [{ key: "parts", label: "Waiting on parts", count: c.parts }]),
    { key: "done", label: "Done", count: c.done },
  ];
  const picked = more.find((m) => m.key === at.show);
  return (
    <div className="wof wpk">
      <OfficeTop title="Repairs" lede={copy ? `${fmt(c.all)} ${c.all === 1 ? "repair is" : "repairs are"} open. ${fmt(c.nobody)} ${c.nobody === 1 ? "has" : "have"} nobody on ${c.nobody === 1 ? "it" : "them"} yet.` : c.emergency ? `${fmt(c.all)} ${c.all === 1 ? "repair is" : "repairs are"} open. ${fmt(c.emergency)} ${c.emergency === 1 ? "is an emergency" : "are emergencies"}, and Mike is on ${c.emergency === 1 ? "it" : "each one"}.` : `${fmt(c.all)} ${c.all === 1 ? "repair is" : "repairs are"} open. Joy opens one for every request and sends it to the right person.`} />
      <Chips
        at={at}
        label="Show only"
        chips={[
          { key: "all", label: "All open", count: c.all, tone: "navy" },
          ...(copy ? [] : [{ key: "emergency", label: "Emergencies", count: c.emergency, tone: "crit" as const }]),
          { key: "nobody", label: "Nobody on it", count: c.nobody, tone: "crit" },
          { key: "nonews", label: "No news in days", count: c.nonews, tone: "gold" },
        ]}
      />
      {copy && <CopyNote copy={copy} what="Your requests and work orders" />}
      <nav className="wrp-more" aria-label="More ways to look">
        {more.map((m) => (
          <Link key={m.key} href={listHref(at, { show: m.key })} className="wrp-more-link" aria-current={at.show === m.key ? "page" : undefined} scroll={false}>
            {m.label} <span className="w-num">{fmt(m.count)}</span>
            <Busy />
          </Link>
        ))}
      </nav>
      <SearchBox at={at} label="Find a repair" hint="Problem, address or vendor" />
      {picked && <p className="wof-hint">Showing only: {picked.label.toLowerCase()}.</p>}
      {at.show === "nobody" && !copy && <p className="wof-hint">Give each one to someone with one tap in Needs you now, at the top of the page.</p>}
      {at.show === "nonews" && <p className="wof-hint">{copy ? "Nobody has changed these in your Buildium for a week or more, longest first." : "Nobody has moved these jobs in days. Ask for an update, and the agents send it by text and email."}</p>}
      <ul className="wrp-list" aria-label="Repairs">
        {data.rows.map((r) => (
          <li key={r.key} className={`wrp-item${r.group === "emergency" ? " is-sos" : ""}`}>
            <RepairFace group={r.group} />
            <div className="wrp-main">
              <p className="wrp-top">
                <Link className="wrp-open" href={listHref(at, { b: r.buildingId })} scroll={false}>
                  {r.problem}
                </Link>
                <span className="w-num wrp-time">{ago(r)}</span>
              </p>
              <p className="wrp-where">
                {r.address}
                {unitOf(r.home)}
                {r.landlord && <> · {r.landlord}</>}
              </p>
              <p className="wrp-state">
                <span className={`wof-pill is-${REPAIR_TONE[r.group]}`}>{r.status}</span>
                <span className="wrp-who">{r.who}</span>
                {r.noNews && (
                  <span className="wq-nonews">
                    No news <span className="w-num">{fmt(r.noNews.days)}</span> {r.noNews.days === 1 ? "day" : "days"}
                  </span>
                )}
              </p>
            </div>
            {r.noNews && (r.noNews.canAsk || r.noNews.asked) && <div className="wrp-side">{r.noNews.canAsk ? <NudgeButton managerId={at.pm} jobKey={r.key} vendor={r.noNews.vendor} /> : <span className="wof-pill is-navy wof-asked">Asked {r.noNews.asked}</span>}</div>}
          </li>
        ))}
      </ul>
      {data.rows.length > 0 && <p className="wpk-hint wrp-tip">{copy ? "Tap a repair to see its building and its homes." : "Tap a repair to see its building, with every home, lease and job."}</p>}
      <Pager at={at} page={data.page} pages={data.pages} matching={data.matching} noun={["repair", "repairs"]} />
    </div>
  );
}

/**
 * One person who owes, as one line of the list: their name and what they owe on top, where they live under it, and
 * where the reminder stands only once there is one. Not reminded yet is the usual case, so it shows as the Remind
 * button alone. Tapping the line opens their building, with their home and lease.
 */
function OweLine({ r, at, reminded }: { r: ResidentRow; at: ListPlace; reminded: RentReminded | null }) {
  const owes = r.balance ?? 0;
  const first = r.name.split(" ")[0]!;
  return (
    <li className="wrp-item">
      <Avatar name={r.name} />
      <div className="wrp-main">
        <p className="wrp-top">
          <Link className="wrp-open" href={listHref(at, { b: r.buildingId })} scroll={false}>
            {r.name}
          </Link>
        </p>
        <p className="wrp-where">
          {r.address}
          {unitOf(r.home)} · {r.landlord}
        </p>
        {reminded && (
          <p className="wrp-state">
            {reminded.stage === "sent" ? (
              <>
                <span className="wof-pill is-good">
                  Reminded <span className="w-num">{reminded.sent}</span>
                </span>
                <span className="wrp-who">{reminded.how ? `${cap(reminded.how)}. ` : ""}Asked by {reminded.by}.</span>
              </>
            ) : (
              <>
                <span className="wof-pill is-gold">Waiting to go out</span>
                <span className="wrp-who">
                  Asked <span className="w-num">{reminded.asked}</span> by {reminded.by}.
                </span>
              </>
            )}
          </p>
        )}
      </div>
      <div className="wrp-side wrn-side">
        <span className="wrn-amt">
          <span className="w-num wrn-owes">
            <span className="w-sr">Owes </span>
            {money(owes)}
          </span>
          {r.rent !== null && owes !== r.rent && (
            <span className="wrn-of">
              of <span className="w-num">{money(r.rent)}</span>
            </span>
          )}
        </span>
        {!reminded && <RemindButton compact managerId={at.pm} who={{ kind: "resident", id: r.id }} label="Remind" aria={`Remind ${first}`} />}
      </div>
    </li>
  );
}

const cap = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);

/** The rent collection agent: who reminds residents who owe. Made in the Pesta console; World only maps it. */
function RentAgentCard({ name }: { name: string | null }) {
  return (
    <section className={`wof-agent${name ? " is-ready" : ""}`} aria-label="Rent collection agent">
      <span className="wof-agent-ic" aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zM9.5 19a2.5 2.5 0 0 0 5 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      </span>
      <div className="wof-agent-t">
        <p className="wof-agent-h">
          {name ?? "Rent collection agent"} <span className={`wof-pill ${name ? "is-good" : "is-gold"}`}>{name ? "Ready" : "Not set up yet"}</span>
        </p>
        <p className="wof-sub">
          {name
            ? `${name} reminds the people you pick by text and call, and can set up a payment plan.`
            : "Tap Remind and the reminder waits here. The agent texts and calls each one once it is set up in the Pesta console."}
        </p>
      </div>
    </section>
  );
}

export function RentScreen({ data, at }: { data: RentView; at: ListPlace }) {
  const share = pct(data.paid, data.due);
  const left = data.due - data.paid;
  const f = data.focus;
  const c = data.remindCounts;
  const agentName = data.agent.name ?? "the rent collection agent";
  const allOwe = c.notYet + c.waiting + c.sent;
  return (
    <div className="wof wpk">
      <OfficeTop title="Rent" lede={`${data.month} rent. Pesta World shows what came in. Payments happen on your own payment page, never here.`} />
      <section className="wof-rent" aria-label={`${data.month} rent`}>
        <Ring pct={share} label={share === null ? "Rent collected is missing" : `${share}% of ${data.month} rent collected`} tone="good" />
        <div className="wof-rent-t">
          <p className="wof-big w-num">{money(data.paid)}</p>
          <p>
            in of <span className="w-num">{money(data.due)}</span> due in {data.month}
          </p>
          <p className="wof-rent-owe">
            <span className="w-num">{fmt(data.homesOwing)}</span> {data.homesOwing === 1 ? "home still owes" : "homes still owe"} <span className="w-num">{money(left)}</span>
          </p>
        </div>
      </section>
      <RentAgentCard name={data.agent.name} />
      <details className="wpk-panel wrn-ll" open={!!f}>
        <summary className="wrn-ll-sum">
          <span className="w-head wrn-ll-h">Each landlord</span>
          <span className="wpk-hint">
            <span className="w-num">{fmt(data.landlords.length)}</span> {data.landlords.length === 1 ? "landlord" : "landlords"}. See how much came in for each.
          </span>
        </summary>
        <ul className="wof-ll">
          {data.landlords.map((l) => {
            const p = pct(l.paid, l.due);
            const on = f?.id === l.id;
            return (
              <li key={l.id}>
                <Link className={`wof-ll-row${on ? " is-on" : ""}`} href={`${listHref(at, { show: on ? "all" : l.id, find: null })}#owe`} aria-current={on ? "true" : undefined}>
                  <span className="wof-ll-name">{l.name}</span>
                  <span className="wof-bar" aria-hidden>
                    <span style={{ width: `${p ?? 0}%` }} />
                  </span>
                  <span className="wof-ll-n">
                    <span className="w-num">{p === null ? "?" : `${p}%`}</span>
                    {l.due - l.paid > 0 && <span className="wof-faint"> <span className="w-num">{money(l.due - l.paid)}</span> owed</span>}
                  </span>
                  <Busy />
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="wof-hint">Tap a landlord to see who still owes and remind them.</p>
      </details>
      <section className="wrn-owe" aria-labelledby="owe">
      <h2 id="owe" className="wpk-h2 w-head">{f ? `${f.name}: still owe rent` : "Still owe rent"}</h2>
      {f && (
        <section className="wof-focus" aria-label={`${f.name} rent`}>
          <p className="wof-focus-t">
            <span className="w-num">{fmt(f.homesOwing)}</span> {f.homesOwing === 1 ? "home owes" : "homes owe"} <span className="w-num">{money(f.due - f.paid)}</span>
          </p>
          {f.homesOwing > 0 && (
            <RemindButton
              key={f.id}
              managerId={at.pm}
              who={{ kind: "landlord", id: f.id }}
              label={f.homesOwing === 1 ? "Remind them" : `Remind all ${fmt(f.homesOwing)}`}
              sure={f.homesOwing === 1 ? undefined : `Remind ${fmt(f.homesOwing)} residents of ${f.name}?`}
            />
          )}
          <Link className="wof-clear" href={`${listHref(at, { show: "all", find: null })}#owe`}>
            Show every landlord
            <Busy />
          </Link>
        </section>
      )}
      <Chips
        small
        at={at}
        label="Reminders"
        chips={[
          { key: "all", label: "Everyone who owes", count: allOwe, tone: "navy" },
          { key: "notYet", label: "Not reminded yet", count: c.notYet, tone: "crit" },
          { key: "waiting", label: "Waiting to go out", count: c.waiting, tone: "gold" },
          { key: "sent", label: "Reminded", count: c.sent, tone: "good" },
        ]}
      />
      <SearchBox at={at} label="Find someone who owes" hint="Name, address or unit" />
      {at.show === "waiting" && <p className="wof-hint">{cap(agentName)} sends these once it is set up in the Pesta console.</p>}
      {data.rows.length > 0 && (
        <ul className="wrp-list wrn-list" aria-label="Residents who still owe rent">
          {data.rows.map((r) => <OweLine key={r.id} r={r} at={at} reminded={data.reminded[r.id] ?? null} />)}
        </ul>
      )}
      {data.rows.length > 0 && <p className="wpk-hint wrp-tip">Tap a name to see their building, home and lease.</p>}
      <Pager at={at} page={data.page} pages={data.pages} matching={data.matching} noun={["home", "homes"]} />
      </section>
    </div>
  );
}

export function VendorsScreen({ data, at }: { data: VendorList; at: ListPlace }) {
  const b = data.bills;
  const copy = data.copy;
  const trades = data.trades.filter((t) => t !== "all");
  return (
    <div className="wof wpk">
      <OfficeTop title="Vendors" lede={copy ? "Every active vendor in your Buildium, the ones with jobs open now first." : "Each vendor covers every building in their city for their trade, whoever the landlord is. Joy sends them the jobs."} />
      {copy && <CopyNote copy={copy} what="Your vendors and their work orders" />}
      {!b ? (
        <p className="wof-hint">Vendor bills are not in the voice console&apos;s copy yet, so what you owe vendors shows in your Buildium.</p>
      ) : (
      <section className="wrv-bills" aria-label="Vendor bills">
        <p className="wrv-bills-t">
          <span className="w-num">{fmt(b.unpaid)}</span> {b.unpaid === 1 ? "bill" : "bills"} not paid, <span className="w-num">{amount(b.amount)}</span> in all.
        </p>
        <p className="wrp-state">
          {b.toOk > 0 && (
            <span className="wof-pill is-gold">
              <span className="w-num">{fmt(b.toOk)}</span> {b.toOk === 1 ? "waits" : "wait"} for your OK
            </span>
          )}
          {b.late > 0 ? (
            <span className="wof-pill is-crit">
              <span className="w-num">{fmt(b.late)}</span> late
            </span>
          ) : (
            <span className="wof-pill is-good">None late</span>
          )}
          {b.toOk > 0 && <span className="wrp-who">OK them in Needs you now, at the top of the page.</span>}
        </p>
      </section>
      )}
      <section className="wrn-owe" aria-label="Vendors">
        <SearchBox at={at} label="Find a vendor" hint="Name, trade or city" />
        {trades.length > 0 && (
          <nav className="wrp-more" aria-label="Show only one trade">
            <Link href={listHref(at, { show: "all" })} className="wrp-more-link" aria-current={!at.show || at.show === "all" ? "page" : undefined} scroll={false}>
              Every trade <span className="w-num">{fmt(data.counts.all ?? 0)}</span>
              <Busy />
            </Link>
            {trades.map((t) => (
              <Link key={t} href={listHref(at, { show: t })} className="wrp-more-link" aria-current={at.show === t ? "page" : undefined} scroll={false}>
                {t} <span className="w-num">{fmt(data.counts[t] ?? 0)}</span>
                <Busy />
              </Link>
            ))}
          </nav>
        )}
        {data.rows.length > 0 && (
          <ul className="wrp-list wrn-list" aria-label="Vendors">
            {data.rows.map((v) => (
              <li key={v.id} className="wrp-item">
                <Avatar name={v.name} />
                <div className="wrp-main">
                  <p className="wrp-top">
                    {copy ? (
                      <span className="wrp-open">{v.name}</span>
                    ) : (
                      <Link className="wrp-open" href={withPm(`/world/vendor?as=${encodeURIComponent(v.id)}`, at.pm)}>
                        {v.name}
                      </Link>
                    )}
                  </p>
                  <p className="wrp-where">
                    {v.trade}
                    {v.city && <> in {v.city}</>}
                    {copy ? (
                      v.jobsInAll ? (
                        <>
                          {" "}
                          · <span className="w-num">{fmt(v.jobsInAll)}</span> {v.jobsInAll === 1 ? "job" : "jobs"} in all
                        </>
                      ) : null
                    ) : (
                      <>
                        {" "}
                        · <span className="w-num">{fmt(v.buildings)}</span> {v.buildings === 1 ? "building" : "buildings"}
                      </>
                    )}
                  </p>
                  {(v.openJobs > 0 || v.unpaid > 0) && (
                    <p className="wrp-state">
                      {v.openJobs > 0 && (
                        <span className="wrp-who">
                          <span className="w-num">{fmt(v.openJobs)}</span> {v.openJobs === 1 ? "job" : "jobs"} now
                        </span>
                      )}
                      {v.unpaid > 0 && (
                        <span className="wrp-who">
                          <span className="w-num">{fmt(v.unpaid)}</span> {v.unpaid === 1 ? "bill" : "bills"} not paid, <span className="w-num">{amount(v.unpaidAmount)}</span>
                        </span>
                      )}
                      {v.late > 0 && (
                        <span className="wof-pill is-crit">
                          <span className="w-num">{fmt(v.late)}</span> late
                        </span>
                      )}
                    </p>
                  )}
                </div>
                {!copy && (
                  <div className="wrp-side wrn-side">
                    <Link className="wof-btn wrs-portal" href={withPm(`/world/vendor?as=${encodeURIComponent(v.id)}`, at.pm)} tabIndex={-1} aria-hidden>
                      Their portal
                    </Link>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {data.rows.length > 0 && !copy && <p className="wpk-hint wrp-tip">Tap a vendor to open their portal: their jobs, bills and photos, as they see them.</p>}
        <Pager at={at} page={data.page} pages={data.pages} matching={data.matching} noun={["vendor", "vendors"]} />
      </section>
    </div>
  );
}

/**
 * Rent in a real client's World: what the current leases are set to pay, from the client's property system copy. The
 * copy keeps no payments, so who paid and who owes says it is missing. Biggest buildings first.
 */
export function RentRollScreen({ data, at }: { data: RentRoll; at: ListPlace }) {
  const share = data.homes ? pct(data.rented, data.homes) : null;
  return (
    <div className="wof wpk">
      <OfficeTop title="Rent" lede="What every current lease is set to pay each month. Payments happen on your own payment page, never here." />
      <CopyNote copy={data.copy} what="Leases and rent" />
      <section className="wof-rent" aria-label="Monthly rent">
        <Ring pct={share} label={share === null ? "Homes rented is missing" : `${share}% of homes rented`} tone="good" />
        <div className="wof-rent-t">
          <p className="wof-big w-num">{money(data.monthly)}</p>
          <p>
            a month from <span className="w-num">{fmt(data.withRent)}</span> {data.withRent === 1 ? "lease" : "leases"}
            {data.withRent < data.leases && <> (<span className="w-num">{fmt(data.leases - data.withRent)}</span> more {data.leases - data.withRent === 1 ? "has" : "have"} no rent in the copy)</>}
          </p>
          <p>
            {data.homes === null ? (
              <>Homes rented is missing</>
            ) : (
              <>
                <span className="w-num">{fmt(data.rented)}</span> of <span className="w-num">{fmt(data.homes)}</span> {one(data.homes, "home")} rented{data.unsure > 0 && <>, <span className="w-num">{fmt(data.unsure)}</span> {one(data.unsure, "building")} not known</>}
              </>
            )}
          </p>
        </div>
      </section>
      <p className="wof-hint">Who paid and who owes this month is not in the copy yet. Pesta has asked the voice console for it.</p>

      {data.ending.length > 0 && (
        <details className="wpk-panel wrn-ll">
          <summary className="wrn-ll-sum">
            <span className="w-head wrn-ll-h">Leases ending soon</span>
            <span className="wpk-hint">
              <span className="w-num">{fmt(data.ending.length)}</span> in the next 60 days, soonest first.
            </span>
          </summary>
          <ul className="wrp-list wrn-list">
            {data.ending.slice(0, 50).map((r) => (
              <ResidentLine key={r.id} r={r} at={at} copy />
            ))}
          </ul>
        </details>
      )}

      <section className="wrn-owe" aria-labelledby="wrr-b">
        <h2 id="wrr-b" className="wpk-h2 w-head">Each building</h2>
        <SearchBox at={at} label="Find a building" hint="Street or building name" />
        {data.rows.length > 0 && (
          <ul className="wof-ll">
            {data.rows.map((b) => (
              <li key={b.id}>
                <Link className="wof-ll-row" href={listHref(at, { b: b.id })} scroll={false}>
                  <span className="wof-ll-name">{b.address}</span>
                  <span className="wof-ll-n">
                    <span className="w-num">{money(b.rent)}</span>
                    <span className="wof-faint">
                      {" "}
                      a month, <span className="w-num">{fmt(b.rented)}</span>
                      {b.homes !== null && <> of <span className="w-num">{fmt(b.homes)}</span></>} {one(b.homes ?? b.rented, "home")} rented
                    </span>
                  </span>
                  <Busy />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pager at={at} page={data.page} pages={data.pages} matching={data.matching} noun={["building", "buildings"]} />
      </section>
    </div>
  );
}
