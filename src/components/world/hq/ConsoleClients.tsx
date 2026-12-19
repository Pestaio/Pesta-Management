import Link from "next/link";
import { Suspense } from "react";
import { ClientCompany, ClientCompanyWaiting } from "./ClientCompany";
import type { ConsoleClientCard, ConsoleClientPage } from "@/lib/world/model";
import { fmt } from "../board/words";

// Pesta HQ: the company list. Every client company, read live from the voice console as the page loads, each in full
// (ClientCompany) and each streamed in on its own, so one slow company never holds the others. Nothing is kept in World
// but who manages each company.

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
      <h2 id="whc-h" className="w-head">Companies</h2>
      <p className="wre-s" role="status">Reading the companies from the voice console…</p>
    </section>
  );
}

export function ConsoleClients({ list, on, canSave }: { list: ConsoleClientPage | null; on: boolean; canSave: boolean }) {
  const clients: ConsoleClientCard[] = list?.cards ?? [];
  const query = list?.query ?? "";
  return (
    <>
    <section className={`wo-sec whc${on && clients.length > 0 && !(list && (list.total > CARDS_SEARCH_FROM || query)) ? " is-bare" : ""}`} aria-labelledby="whc-h">
      <h2 id="whc-h" className="w-head">
        Companies {list && list.total > 0 && <span className="wls-count w-num">{fmt(list.total)}</span>}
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
      ) : null}
    </section>
    {clients.map((c) => (
      <Suspense key={c.slug} fallback={<ClientCompanyWaiting card={c} />}>
        <ClientCompany slug={c.slug} canSave={canSave} />
      </Suspense>
    ))}
      {on && list && list.pages > 1 && (
        <nav className="whc-pages wo-sec" aria-label="Pages of companies">
          {list.page > 1 ? <Link className="wk-more" href={pageHref(query, list.page - 1)}>Back</Link> : <span />}
          <span className="w-num">
            Page {fmt(list.page)} of {fmt(list.pages)}
          </span>
          {list.page < list.pages ? <Link className="wk-more" href={pageHref(query, list.page + 1)}>Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}

/** Below this many clients the whole list fits on one page and needs no search box. */
const CARDS_SEARCH_FROM = 24;
