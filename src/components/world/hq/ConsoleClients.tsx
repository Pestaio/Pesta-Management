import Link from "next/link";
import type { ConsoleClientCard, ConsoleClientPage } from "@/lib/world/model";
import { fmt } from "../board/words";

// Pesta HQ: the real client companies, read live from the voice console as the page loads. Nothing is kept in World.

/** Where a search or a page of HQ's client list lives: in the address, so Back and a shared link work. */
const pageHref = (query: string, page: number) => {
  const p = new URLSearchParams();
  if (query) p.set("q", query);
  if (page > 1) p.set("page", String(page));
  const qs = p.toString();
  return `/world/hq${qs ? `?${qs}` : ""}#whc-h`;
};

/** While a page of clients is read from the console. */
export function ConsoleClientsWaiting() {
  return (
    <section className="wo-sec whc" aria-labelledby="whc-h">
      <h2 id="whc-h" className="w-head">Clients in the voice console</h2>
      <p className="wre-s" role="status">Reading your clients from the voice console…</p>
    </section>
  );
}

export function ConsoleClients({ list, on }: { list: ConsoleClientPage | null; on: boolean }) {
  const clients: ConsoleClientCard[] = list?.cards ?? [];
  const query = list?.query ?? "";
  return (
    <section className="wo-sec whc" aria-labelledby="whc-h">
      <h2 id="whc-h" className="w-head">
        Clients in the voice console {list && list.total > 0 && <span className="wls-count w-num">{fmt(list.total)}</span>}
      </h2>
      {on && list && (list.total > CARDS_SEARCH_FROM || query) && (
        <form className="whc-find" action="/world/hq" role="search">
          <label htmlFor="whc-q">Find a client</label>
          <input id="whc-q" name="q" className="wls-in" defaultValue={query} maxLength={80} autoComplete="off" placeholder="A name" />
          <button type="submit" className="wls-save">Find</button>
          {query && (
            <Link className="whc-clear" href={pageHref("", 1)}>
              Show all
            </Link>
          )}
        </form>
      )}
      {!on ? (
        <p className="wre-s">
          Turned off. Pesta turns it on in World&apos;s settings, with the team sign-in and a read only key for the console. Then each client shows here, live from the
          console, with their agents, phone lines and calls.
        </p>
      ) : query && clients.length === 0 ? (
        <p className="wre-s">No client matches &ldquo;{query}&rdquo;.</p>
      ) : clients.length === 0 ? (
        <p className="wre-s">No clients picked yet. Pesta picks which clients show here in World&apos;s settings.</p>
      ) : (
        <ul className="whc-list">
          {clients.map((c) => (
            <li key={c.slug}>
              {/* A plain link: opening a World picks the company (hq/open), so it must never be prefetched. */}
              <a className="whc-card" href={`/world/hq/open?org=${encodeURIComponent(`console-${c.slug}`)}`}>
                <span className="whc-name">{c.name}</span>
                {c.problem ? (
                  <span className="whc-bad">{c.problem}</span>
                ) : (
                  <span className="whc-facts">
                    <span className="whc-chip">{c.status}</span>
                    {c.agents !== null && c.agentsLive !== null && (
                      <span>
                        <span className="w-num">{fmt(c.agentsLive)}</span> of <span className="w-num">{fmt(c.agents)}</span> agents answering calls
                      </span>
                    )}
                    {c.callsWeek !== null && (
                      <span>
                        <span className="w-num">{fmt(c.callsWeek)}</span> calls in 7 days
                      </span>
                    )}
                    {c.messagesWaiting !== null && (
                      <span>
                        <span className="w-num">{fmt(c.messagesWaiting)}</span> {c.messagesWaiting === 1 ? "message" : "messages"} waiting
                      </span>
                    )}
                  </span>
                )}
              </a>
              <Link className="whc-more" href={`/world/hq/client/${encodeURIComponent(c.slug)}`}>
                Agents and details
              </Link>
            </li>
          ))}
        </ul>
      )}
      {on && list && list.pages > 1 && (
        <nav className="whc-pages" aria-label="Pages of clients">
          {list.page > 1 ? <Link className="wk-more" href={pageHref(query, list.page - 1)}>Back</Link> : <span />}
          <span className="w-num">
            Page {fmt(list.page)} of {fmt(list.pages)}
          </span>
          {list.page < list.pages ? <Link className="wk-more" href={pageHref(query, list.page + 1)}>Next</Link> : <span />}
        </nav>
      )}
    </section>
  );
}

/** Below this many clients the whole list fits on one page and needs no search box. */
const CARDS_SEARCH_FROM = 24;
