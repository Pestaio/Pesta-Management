import Link from "next/link";
import type { ConsoleClientCard } from "@/lib/world/model";
import { fmt } from "../board/words";

// Pesta HQ: the real client companies, read live from the voice console as the page loads. Nothing is kept in World.

export function ConsoleClients({ clients, on }: { clients: ConsoleClientCard[]; on: boolean }) {
  return (
    <section className="wo-sec whc" aria-labelledby="whc-h">
      <h2 id="whc-h" className="w-head">Clients in the voice console</h2>
      {!on ? (
        <p className="wre-s">
          Turned off. Pesta turns it on in World&apos;s settings, with the team sign-in and a read only key for the console. Then each client shows here, live from the
          console, with their agents, phone lines and calls.
        </p>
      ) : clients.length === 0 ? (
        <p className="wre-s">No clients picked yet. Pesta picks which clients show here in World&apos;s settings.</p>
      ) : (
        <ul className="whc-list">
          {clients.map((c) => (
            <li key={c.slug}>
              <Link className="whc-card" href={`/world/hq/client/${encodeURIComponent(c.slug)}`}>
                <span className="whc-name">{c.name}</span>
                {c.problem ? (
                  <span className="whc-bad">{c.problem}</span>
                ) : (
                  <span className="whc-facts">
                    <span className="whc-chip">{c.status}</span>
                    {c.agents !== null && c.agentsLive !== null && (
                      <span>
                        <span className="w-num">{fmt(c.agentsLive)}</span> of <span className="w-num">{fmt(c.agents)}</span> agents live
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
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
