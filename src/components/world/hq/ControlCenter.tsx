import Link from "next/link";
import { Suspense } from "react";
import type { HqHub, HqHubFilter, HqHubSort, HqReason, WorldManager } from "@/lib/world/model";
import { managersOf } from "@/lib/world/company-managers";
import { movesStore } from "@/lib/world/moves-store";
import { getSource } from "@/lib/world/source";
import { fmt } from "../board/words";
import { Chip, type Tone } from "../kit/Kit";
import { whose } from "@/lib/world/model";

// Pesta HQ's control center (console/hub.ts). Two spaces, kept apart like a demo project and your own projects:
// the Demo example World, made up, for showing and testing; and Your clients, real, read live from the voice console.
// Clients: totals over every client, who needs someone by plain rules, then a list to search, filter and sort, 25 at a
// time. Each row is read on its own, so one slow client never holds the page.

type Q = { query: string; filter: HqHubFilter; sort: HqHubSort; page: number };

/** Where a view of the list lives: in the address, so Back and a shared link work. */
export function hubHref(q: Partial<Q>): string {
  const p = new URLSearchParams();
  if (q.query) p.set("q", q.query);
  if (q.filter && q.filter !== "all") p.set("f", q.filter);
  if (q.sort && q.sort !== "name") p.set("s", q.sort);
  if (q.page && q.page > 1) p.set("page", String(q.page));
  const qs = p.toString();
  return `/world/hq${qs ? `?${qs}` : ""}#whb-list`;
}

const openHref = (slug: string) => `/world/hq/open?org=${encodeURIComponent(`console-${slug}`)}`;
const REASON_WORD: Record<HqReason, string> = { failed: "Could not be read", noAgent: "No agent answering", waiting: "Messages waiting", quiet: "No calls this week" };

/** The made-up company, kept apart from the clients. */
export function DemoWorldCard({ managers }: { managers: WorldManager[] }) {
  return (
    <section className="wo-sec whb-demo" aria-labelledby="whb-demo-h">
      <div className="whb-demo-text">
        <p className="whb-tag">Demo</p>
        <h2 id="whb-demo-h" className="w-head">Demo example World</h2>
        <p className="wre-s">
          Pesta Property Management, a made up company with {managers.length > 1 ? `${fmt(managers.length)} property managers` : "a full portfolio"}. For showing Pesta and for testing.
          Nothing in it is a real client.
        </p>
        {managers.length > 1 && (
          <ul className="wh-people whb-demo-pms" aria-label="Its property managers">
            {managers.slice(0, 8).map((m) => (
              <li key={m.id} className="wh-person">{m.name}</li>
            ))}
            {managers.length > 8 && <li className="wh-person">and {fmt(managers.length - 8)} more</li>}
          </ul>
        )}
      </div>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a server route, not a page: it needs a full load */}
      <a className="wpk-btn whb-demo-go" href="/world/hq/open?org=demo-org">Open the demo</a>
    </section>
  );
}

export function HubWaiting() {
  return (
    <section className="wpk-panel" aria-labelledby="whb-h">
      <h2 id="whb-h" className="wpk-h2 w-head">Your clients</h2>
      <p className="wre-s" role="status">Reading your clients from the voice console…</p>
    </section>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: number | null; sub?: string; tone?: "hot" | "crit" }) {
  return (
    <li className={`wpk-stat is-static${tone && value ? ` is-${tone}` : ""}`}>
      {value === null ? <span className="wpk-stat-n wh-ghost-n" aria-label="Not read yet" /> : <span className="wpk-stat-n w-num">{fmt(value)}</span>}
      <span className="wpk-stat-k">{label}</span>
      {sub && <span className="wpk-stat-sub">{sub}</span>}
    </li>
  );
}

/** A client's status as a soft label: green when live, quiet otherwise. */
function StatusChip({ word }: { word: string | null }) {
  if (!word) return <span className="whb-unknown">Not known</span>;
  const tone: Tone = word === "Live" ? "good" : word === "Paused" ? "hot" : "wait";
  return <Chip tone={tone}>{word}</Chip>;
}

export function HubBoard({ hub, on, canSave }: { hub: HqHub | null; on: boolean; canSave: boolean }) {
  if (!on || !hub) {
    return (
      <section className="wpk-panel" aria-labelledby="whb-h">
        <h2 id="whb-h" className="wpk-h2 w-head">Your clients</h2>
        <p className="wre-s">
          Turned off. Pesta turns it on in World&apos;s settings, with the team sign-in and a read only key for the console. Then every client shows here, live from the
          console.
        </p>
      </section>
    );
  }
  const q: Q = { query: hub.query, filter: hub.filter, sort: hub.sort, page: hub.page };
  const status = (w: string) => hub.byStatus.find((s) => s.word === w)?.count ?? 0;
  const partly = hub.read < hub.total;
  const chips: { f: HqHubFilter; word: string; n: number | null }[] = [
    { f: "all", word: "All", n: hub.total },
    { f: "attention", word: "Needs someone", n: hub.needy },
    { f: "live", word: "Live", n: status("Live") },
    { f: "setup", word: "Getting set up", n: status("Getting set up") + status("On trial") },
    { f: "paused", word: "Paused", n: status("Paused") },
  ];
  const reasonChip = hub.attention.find((a) => a.key === hub.filter);
  return (
    <>
      <section className="wpk-panel" aria-labelledby="whb-h">
        <div className="wpk-panel-top">
          <h2 id="whb-h" className="wpk-h2 w-head">
            Your clients <span className="wpk-count w-num">{fmt(hub.total)}</span>
          </h2>
        </div>
        <ul className="wpk-stats whb-stats" aria-label="All your clients">
          <Stat label="Clients" value={hub.total} sub={hub.byStatus.map((s) => `${fmt(s.count)} ${s.word.toLowerCase()}`).join(", ") || undefined} />
          <Stat label="Live" value={status("Live")} />
          <Stat label="Calls, last 7 days" value={hub.week?.calls ?? null} />
          <Stat label="Messages waiting" value={hub.week?.waiting ?? null} />
          <Stat label="Agents answering" value={hub.week?.agentsLive ?? null} sub={hub.week ? `of ${fmt(hub.week.agents)} ${hub.week.agents === 1 ? "agent" : "agents"}` : undefined} />
          <Stat label="Need someone" value={hub.read > 0 ? hub.needy : null} tone="hot" />
        </ul>
        <p className="wre-s whb-read" role="status">
          {hub.read === 0
            ? "Reading every client from the voice console now, a few at a time. Calls and messages show as they come in."
            : partly
              ? `Calls, messages and agents counted for ${fmt(hub.read)} of ${fmt(hub.total)} clients so far. The rest are being read now.`
              : `Every client counted${hub.readAgoMin !== null && hub.readAgoMin > 1 ? `, read in the last ${fmt(hub.readAgoMin)} minutes` : ""}.`}
        </p>
      </section>

      {hub.read > 0 && (
        <section className="wpk-panel" aria-labelledby="whb-att-h">
          <div className="wpk-panel-top">
            <h2 id="whb-att-h" className="wpk-h2 w-head">Needs someone</h2>
            <p className="wpk-hint">Tap one to see only those clients.</p>
          </div>
          <nav className="wpk-stats is-small" aria-label="Needs someone">
            {hub.attention.map((a) =>
              a.count > 0 ? (
                <Link key={a.key} className={`wpk-stat ${a.key === "failed" || a.key === "noAgent" ? "is-crit" : "is-hot"}`} aria-current={hub.filter === a.key ? "page" : undefined} href={hubHref({ ...q, filter: a.key, page: 1 })}>
                  <span className="wpk-stat-n w-num">{fmt(a.count)}</span>
                  <span className="wpk-stat-k">{a.word}</span>
                </Link>
              ) : (
                <span key={a.key} className="wpk-stat is-static is-zero">
                  <span className="wpk-stat-n w-num">0</span>
                  <span className="wpk-stat-k">{a.word}</span>
                </span>
              ),
            )}
          </nav>
        </section>
      )}

      <section className="wpk-panel whb-list" id="whb-list" aria-labelledby="whb-list-h">
        <div className="wpk-panel-top">
          <h2 id="whb-list-h" className="wpk-h2 w-head">
            {reasonChip ? reasonChip.word : "Every client"} <span className="wpk-count w-num">{fmt(hub.found)}</span>
          </h2>
        </div>
        <form className="whc-find" action="/world/hq" role="search">
          <label htmlFor="whb-q">Find a client</label>
          <input id="whb-q" name="q" className="wls-in" defaultValue={hub.query} maxLength={80} autoComplete="off" placeholder="A name" />
          {hub.filter !== "all" && <input type="hidden" name="f" value={hub.filter} />}
          {hub.sort !== "name" && <input type="hidden" name="s" value={hub.sort} />}
          <button type="submit" className="wls-save">Find</button>
          {hub.query && <Link className="whc-clear" href={hubHref({ ...q, query: "", page: 1 })}>Show all</Link>}
        </form>
        <div className="wpk-tools whb-tools">
        <nav className="wpk-seg" aria-label="Show">
          {chips.map((c) => (
            <Link key={c.f} aria-current={hub.filter === c.f ? "true" : undefined} href={hubHref({ ...q, filter: c.f, page: 1 })}>
              {c.word} {c.n !== null && <span className="w-num">{fmt(c.n)}</span>}
            </Link>
          ))}
          {reasonChip && (
            <span aria-current="true">
              {reasonChip.word} <span className="w-num">{fmt(reasonChip.count)}</span>
            </span>
          )}
        </nav>
        <nav className="wpk-seg whb-sort" aria-label="Sort">
          <span className="whb-sort-k">Sort</span>
          {(
            [
              ["name", "By name"],
              ["calls", "Most calls"],
              ["waiting", "Most messages waiting"],
            ] as [HqHubSort, string][]
          ).map(([s, word]) => (
            <Link key={s} aria-current={hub.sort === s ? "true" : undefined} href={hubHref({ ...q, sort: s, page: 1 })}>
              {word}
            </Link>
          ))}
        </nav>
        </div>

        {hub.rows.length === 0 ? (
          <p className="wre-s">{hub.query ? `No client matches “${hub.query}”.` : hub.filter === "all" ? "No clients yet." : "No client here right now."}</p>
        ) : (
          <div className="wh-tablewrap whb-tablewrap">
            <table className="wh-table whb-table">
              <caption className="w-sr">Clients, page {hub.page} of {hub.pages}</caption>
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="is-num">Agents answering</th>
                  <th scope="col" className="is-num">Calls, 7 days</th>
                  <th scope="col" className="is-num">Messages waiting</th>
                  <th scope="col">Needs someone</th>
                  <th scope="col"><span className="w-sr">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {hub.rows.map((r) => (
                  <Suspense key={r.slug} fallback={<RowWaiting name={r.name} status={r.status} />}>
                    <HubRow slug={r.slug} name={r.name} status={r.status} />
                  </Suspense>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {hub.pages > 1 && (
          <nav className="whc-pages" aria-label="Pages of clients">
            {hub.page > 1 ? <Link className="wk-more" href={hubHref({ ...q, page: hub.page - 1 })}>Back</Link> : <span />}
            <span className="w-num">
              Page {fmt(hub.page)} of {fmt(hub.pages)}
            </span>
            {hub.page < hub.pages ? <Link className="wk-more" href={hubHref({ ...q, page: hub.page + 1 })}>Next</Link> : <span />}
          </nav>
        )}
        {canSave && <p className="wre-s whb-foot">Open a client to see its full company, and to add who manages it.</p>}
      </section>
    </>
  );
}

function RowWaiting({ name, status }: { name: string | null; status: string | null }) {
  return (
    <tr className="whb-row is-waiting">
      <th scope="row" data-label="Company">{name ?? "A client"}</th>
      <td data-label="Status">{status ? <StatusChip word={status} /> : ""}</td>
      <td colSpan={5} className="whb-reading" role="status">Reading…</td>
    </tr>
  );
}

const cell = (n: number | null) => (n === null ? <span className="whb-unknown">Not known</span> : fmt(n));

async function HubRow({ slug, name, status }: { slug: string; name: string | null; status: string | null }) {
  const source = await getSource();
  const store = movesStore();
  const [{ card, reasons }, moves] = await Promise.all([source.consoleCard(slug), store ? store.list(`console-${slug}`) : Promise.resolve(null)]);
  const managers = moves?.ok ? managersOf(moves.value) : [];
  const shown = card.problem ? (name ?? card.name) : card.name;
  return (
    <tr className={`whb-row${reasons.length ? " is-needy" : ""}`}>
      <th scope="row" data-label="Company">
        <Link className="whb-name" href={`/world/hq/client/${encodeURIComponent(slug)}`}>{shown}</Link>
        {managers.length > 0 && <span className="whb-mgrs">{managers.map((m) => (m.title ? `${m.name}, ${m.title}` : m.name)).join(" · ")}</span>}
      </th>
      <td data-label="Status">
        <StatusChip word={card.problem ? status : card.status} />
      </td>
      <td data-label="Agents answering" className={`is-num${!card.problem && card.status === "Live" && card.agentsLive === 0 ? " is-bad" : ""}`}>
        {card.problem ? cell(null) : card.agentsLive === null ? cell(null) : `${fmt(card.agentsLive)}${card.agents !== null ? ` of ${fmt(card.agents)}` : ""}`}
      </td>
      <td data-label="Calls, 7 days" className="is-num">{card.problem ? cell(null) : cell(card.callsWeek)}</td>
      <td data-label="Messages waiting" className={`is-num${(card.messagesWaiting ?? 0) > 0 ? " is-warn" : ""}`}>{card.problem ? cell(null) : cell(card.messagesWaiting)}</td>
      <td data-label="Needs someone">{reasons.length ? reasons.map((w) => REASON_WORD[w]).join(", ") : <span className="whb-ok">Nothing</span>}</td>
      <td className="whb-open">
        <a className="wpk-btn is-quiet whb-go" href={openHref(slug)} aria-label={`Open ${whose(shown)} World`}>Open World</a>
      </td>
    </tr>
  );
}
