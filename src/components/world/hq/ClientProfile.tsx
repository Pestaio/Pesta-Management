import Link from "next/link";
import { PageHead } from "../kit/Kit";
import type { ConsoleClientProfile } from "@/lib/world/model";
import { fmt } from "../board/words";

// One real client company, read live from the voice console for the Pesta team: who they are, their workforce, the
// lines that ring each agent, the week, and the latest calls. Read only. Callers show by name only, never by number.

/** "+14158889860" reads "(415) 888-9860"; other numbers stay as they are. */
export function phoneWords(n: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(n);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : n;
}

const STATE: Record<ConsoleClientProfile["agents"][number]["state"], { word: string; cls: string }> = {
  live: { word: "Live", cls: "is-live" },
  answering: { word: "Answering calls", cls: "is-live" },
  paused: { word: "Paused", cls: "is-paused" },
  notLive: { word: "Not live yet", cls: "is-off" },
};

export function ClientProfile({ c, children }: { c: ConsoleClientProfile; children?: React.ReactNode }) {
  const live = c.agents.filter((a) => a.state === "live" || a.state === "answering").length;
  return (
    <>
      <PageHead
        kicker="Client in the voice console · read live"
        title={c.name}
        lede={
          <>
            {c.status}
            {c.industry ? `, ${c.industry}` : ""}. <span className="w-num">{fmt(live)}</span> of <span className="w-num">{fmt(c.agents.length)}</span>{" "}
            {c.agents.length === 1 ? "agent" : "agents"} answering calls.
          </>
        }
        tools={
          <>
            <a className="wpk-btn is-main" href={`/world/hq/open?org=${encodeURIComponent(`console-${c.slug}`)}`}>
              Open their World
            </a>
            <Link className="wpk-btn" href={`/world/hq/client/${encodeURIComponent(c.slug)}/import`}>
              Bring in their portfolio
            </Link>
            {c.consoleHref && (
              <a className="wpk-btn is-quiet" href={c.consoleHref} target="_blank" rel="noopener noreferrer">
                Open in the voice console
              </a>
            )}
          </>
        }
      />

      {children}

      <section className="wo-sec wre-sec" aria-labelledby="wcp-about">
        <h2 id="wcp-about" className="w-head">About them</h2>
        <dl className="wcp-dl">
          <dt>Office hours</dt>
          <dd>{c.officeHours ?? "Not set in the console"}</dd>
          <dt>Emergency contact</dt>
          <dd>{c.emergencyContact ?? "Not set in the console"}</dd>
          <dt>Website</dt>
          <dd>{c.website ?? "Not set in the console"}</dd>
          <dt>Properties</dt>
          <dd>{c.properties.length ? `${fmt(c.properties.length)} listed` : "None listed in the console yet"}</dd>
        </dl>
        {c.properties.length > 0 && (
          <ul className="wcp-props">
            {c.properties.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="wo-sec wre-sec" aria-labelledby="wcp-team">
        <h2 id="wcp-team" className="w-head">Their workforce</h2>
        {c.agents.length === 0 ? (
          <p className="wre-s">No agents in the console yet.</p>
        ) : (
          <ul className="wre-agents">
            {c.agents.map((a, i) => (
              <li key={`${a.name}-${i}`} className="wre-agent wcp-agent">
                <div className="wre-agent-t">
                  <p className="wre-agent-n">
                    {a.name} <span className="wre-tag">Virtual assistant</span> <span className={`wcp-state ${STATE[a.state].cls}`}>{STATE[a.state].word}</span>
                  </p>
                  <p className="wre-s">
                    {[a.job, a.channels.join(", ") || null].filter(Boolean).join(" · ") || "Job not set"}
                  </p>
                  {a.state === "answering" && <p className="wre-s">Its line rings it, though its profile in the voice console is not marked live.</p>}
                  {a.numbers.length > 0 && <p className="wre-s w-num">{a.numbers.map(phoneWords).join(", ")}</p>}
                  {a.greeting && <p className="wcp-greet">&ldquo;{a.greeting}&rdquo;</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="wo-sec wre-sec" aria-labelledby="wcp-lines">
        <h2 id="wcp-lines" className="w-head">Phone lines</h2>
        {c.lines.length === 0 ? (
          <p className="wre-s">No lines ring an agent yet.</p>
        ) : (
          <ul className="wcp-lines">
            {c.lines.map((l) => (
              <li key={l.number}>
                <span className="w-num">{phoneWords(l.number)}</span> rings <b>{l.rings ?? "no agent"}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="wo-sec wre-sec" aria-labelledby="wcp-week">
        <h2 id="wcp-week" className="w-head">The last 7 days</h2>
        {c.week ? (
          <>
            <ul className="wcl-tiles">
              <li className="wcl-tile">
                <span className="wre-k">Calls and chats</span>
                <span className="wcl-n w-num">{c.week.calls === null ? "Not known" : fmt(c.week.calls)}</span>
              </li>
              <li className="wcl-tile">
                <span className="wre-k">Minutes talked</span>
                <span className="wcl-n w-num">{c.week.minutes === null ? "Not known" : fmt(c.week.minutes)}</span>
              </li>
              <li className="wcl-tile">
                <span className="wre-k">Messages waiting for the office</span>
                <span className="wcl-n w-num">{c.week.waiting === null ? "Not known" : fmt(c.week.waiting)}</span>
              </li>
            </ul>
            {c.week.outcomes.length > 0 && (
              <ul className="wcl-out" aria-label="How the calls ended">
                {c.week.outcomes.map((o) => (
                  <li key={o.word}>
                    {o.word} <span className="w-num">{fmt(o.count)}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="wre-s">The console did not send its numbers this time.</p>
        )}
      </section>

      <section className="wo-sec wre-sec" aria-labelledby="wcp-calls">
        <h2 id="wcp-calls" className="w-head">Latest calls</h2>
        {c.calls.length === 0 ? (
          <p className="wre-s">No calls yet.</p>
        ) : (
          <ul className="wcp-calls">
            {c.calls.map((k, i) => (
              <li key={i} className={k.urgent ? "is-urgent" : undefined}>
                <p className="wcp-call-top">
                  <span className="w-num">{k.at}</span>
                  {k.agent && <span>{k.agent}</span>}
                  {k.channel && <span>{k.channel}</span>}
                  {k.filed && <span className="whc-chip">{k.filed}</span>}
                  {k.urgent && <span className="wcp-urgent">Urgent</span>}
                </p>
                <p className="wcp-call-what">{k.what ?? "No summary in the console."}</p>
                {(k.who || k.where) && <p className="wre-s">{[k.who, k.where].filter(Boolean).join(" · ")}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="wre-foot">
        Read live from the voice console as this page opened. World keeps none of it. <Link href="/world/hq">Back to Pesta HQ</Link>
      </p>
    </>
  );
}
