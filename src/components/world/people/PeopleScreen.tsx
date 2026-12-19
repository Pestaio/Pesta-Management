import Link from "next/link";
import type { AccessPerson, AccessState, PeopleAccess, PortalKind } from "@/lib/world/model";
import { PortalHead } from "../landlord/LandlordScreen";
import type { ThemeChoice } from "../ThemeToggle";
import { fmt } from "../board/words";
import { AccessButton } from "./AccessButton";

// People with access: the PM gives each landlord, vendor and resident their own portal, and can take it back. One list
// at a time, one button per person, and where each one stands in plain words.

export type PeopleTab = "landlords" | "vendors" | "residents";

const TAB: Record<PeopleTab, { portal: PortalKind; title: string; one: string; what: string }> = {
  landlords: { portal: "landlord", title: "Landlords", one: "landlord", what: "They see their own buildings, money and repairs, and say yes to costs over their limit." },
  vendors: { portal: "vendor", title: "Vendors", one: "vendor", what: "They take jobs, report each step and send their bills, for every building they serve here." },
  residents: { portal: "resident", title: "Residents", one: "resident", what: "They ask for repairs and help, press Emergency, and see their own rent and lease." },
};

const STATE: Record<AccessState, { chip: string; word: string; since: string }> = {
  none: { chip: "is-new", word: "No access", since: "" },
  invited: { chip: "is-wait", word: "Invited, not in yet", since: "Given" },
  active: { chip: "is-done", word: "Has access", since: "Signed in" },
  off: { chip: "is-late", word: "Turned off", since: "Turned off" },
};

export function PeopleScreen({ people: p, tab, find, base, townHref, theme, notice, links }: { people: PeopleAccess; tab: PeopleTab; find: string; base: string; townHref: string; theme: ThemeChoice; notice: string | null; links: boolean }) {
  const t = TAB[tab];
  const closed = !p.portals[t.portal];
  const lists: Record<PeopleTab, AccessPerson[]> = { landlords: p.landlords, vendors: p.vendors, residents: p.residents };
  const has = (l: AccessPerson[]) => l.filter((x) => x.state === "active").length;
  const list = lists[tab];
  // What needs the PM first: invites still on their way, then everyone else by name.
  const order: AccessState[] = ["invited", "off", "active", "none"];
  const sorted = [...list].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.name.localeCompare(b.name));

  return (
    <div className="wo">
      <PortalHead role="Property manager" theme={theme} />
      {notice && <p className="ws-notice">{notice} {links ? "World sends nothing itself: you send each sign-in link from your own phone." : "No invite is sent from here: the agents send them from the console."}</p>}
      <main className="wo-main wp-main">
        <section className="wo-hero">
          <p className="wo-kicker">{p.manager}&apos;s town</p>
          <h1 className="w-play">People with access</h1>
          <p className="wh-lede">Give a landlord, vendor or resident their own portal. {links ? "You get a sign-in link to send them" : "The agents send them an invite"}, and they only ever see what is theirs.</p>
          <p className="wp-back">
            <Link href={townHref}>Back to the town</Link>
          </p>
        </section>

        <nav className="wp-tabs" aria-label="Who">
          {(Object.keys(TAB) as PeopleTab[]).map((k) => {
            const n = has(lists[k]);
            const of = k === "residents" ? p.lived : lists[k].length;
            return (
              <Link key={k} href={`${base}&who=${k}`} aria-current={k === tab ? "page" : undefined} className="wp-tab">
                <b>{TAB[k].title}</b>
                <span>
                  <span className="w-num">{fmt(n)}</span> of <span className="w-num">{fmt(of)}</span>{k === "residents" ? " homes" : ""} have access
                </span>
              </Link>
            );
          })}
        </nav>

        <section className="wo-sec" aria-labelledby="wp-list">
          <h2 id="wp-list" className="w-head">{t.title}</h2>
          <p className="wo-hint">{t.what}</p>
          {closed && <p className="wa-problem wp-closed">Pesta HQ has turned the {t.one} portal off for your company. Nobody can be given it until it is on again.</p>}

          {tab === "residents" && (
            <form className="wp-find" action="/world/people" method="get" role="search">
              <input type="hidden" name="pm" value={p.managerId} />
              <input type="hidden" name="who" value="residents" />
              <label htmlFor="wp-q">Find a resident by name or street</label>
              <span className="wp-find-row">
                <input id="wp-q" name="find" type="search" defaultValue={find} minLength={2} maxLength={60} autoComplete="off" placeholder="Maple St or Ava Chen" />
                <button type="submit" className="wn-give">Find</button>
              </span>
            </form>
          )}

          {tab === "residents" && p.found && (
            <>
              <h3 className="wr-sub">{p.found.length === 0 ? `Nobody found for "${find}".` : `Found for "${find}"`}</h3>
              {p.found.length > 0 && <People list={p.found} managerId={p.managerId} closed={closed} links={links} />}
              {p.found.length === 12 && <p className="wo-hint">Showing the first 12. Type more of the name or street to find fewer.</p>}
              <h3 className="wr-sub">Residents with a portal</h3>
            </>
          )}

          {sorted.length === 0 ? (
            <p className="wo-hint">{tab === "residents" ? "No resident has a portal yet. Find one above to give them access." : `No ${t.one}s in this town yet.`}</p>
          ) : (
            <People list={sorted} managerId={p.managerId} closed={closed} links={links} />
          )}
        </section>

        {p.log.length > 0 && (
          <section className="wo-sec" aria-labelledby="wp-log">
            <h2 id="wp-log" className="w-head">Changes</h2>
            <ol className="wq-log wh-log" aria-label="Who gave or took access">
              {p.log.map((e, i) => (
                <li key={i}>
                  <span className="wq-when w-num">{e.when}</span>
                  <span>
                    <b>{e.who}</b> {e.what}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </main>
    </div>
  );
}

function People({ list, managerId, closed, links }: { list: AccessPerson[]; managerId: string; closed: boolean; links: boolean }) {
  return (
    <ul className="wp-people">
      {list.map((x) => {
        const s = STATE[x.state];
        return (
          <li key={x.id}>
            <span className="wp-who">
              <b>{x.name}</b>
              <span>{x.about}</span>
            </span>
            <span className="wp-state">
              <span className={`wo-chip ${s.chip}`}>{s.word}</span>
              {x.since && s.since && <span className="wp-since">{s.since} {x.since}</span>}
            </span>
            <span className="wp-do">
              <AccessButton managerId={managerId} portal={x.kind} id={x.id} name={x.name} state={x.state} closed={closed} links={links} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
