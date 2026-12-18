import type { ConsoleStatus } from "@/lib/world/model";
import { PullCalls } from "./PullCalls";

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * World and the Pesta voice console, side by side: the console's own numbers for the week, read live over its MCP
 * server, and the button that brings its calls into World's log. Kept apart from the demo numbers above it.
 */
export function ConsolePanel({ status, managerId }: { status: ConsoleStatus | null; managerId: string }) {
  return (
    <section className="wo-sec wre-sec wcl" aria-labelledby="wcl-h">
      <div className="wre-sec-top">
        <h2 id="wcl-h" className="w-head">Live from your voice console</h2>
        <span className={status?.connected ? "wcl-dot is-on" : "wcl-dot"}>{status?.connected ? "Connected" : "Not connected"}</span>
      </div>
      {!status || !status.connected ? (
        <>
          <p className="wre-s">{status?.why ?? "World could not check the voice console."}</p>
          <ol className="wcl-steps">
            <li>In the voice console, open Settings and make a key in API keys. Tick no extra boxes, so it can only read.</li>
            <li>Pesta puts that key and the console&apos;s address in World&apos;s settings. Never paste a key in a chat or an email.</li>
            <li>Come back here and tap Bring in new calls. Every call Joy, Sarah and Mike took shows up on its building.</li>
          </ol>
        </>
      ) : (
        <>
          <p className="wre-s">
            {status.company ? <>Reading the calls of {status.company}. </> : null}
            World only reads from the console. Nothing there changes.
          </p>
          {status.week ? (
            <ul className="wcl-tiles" aria-label="The voice console, last 7 days">
              <li className="wcl-tile">
                <span className="wre-k">Calls and chats</span>
                <span className="wcl-n w-num">{status.week.calls === null ? "Not known" : fmt(status.week.calls)}</span>
              </li>
              <li className="wcl-tile">
                <span className="wre-k">Minutes talked</span>
                <span className="wcl-n w-num">{status.week.minutes === null ? "Not known" : fmt(status.week.minutes)}</span>
              </li>
              <li className="wcl-tile">
                <span className="wre-k">Messages waiting for the office</span>
                <span className="wcl-n w-num">{status.week.waiting === null ? "Not known" : fmt(status.week.waiting)}</span>
              </li>
            </ul>
          ) : (
            <p className="wre-s">The console did not send its numbers for the week this time.</p>
          )}
          {status.week && status.week.outcomes.length > 0 && (
            <ul className="wcl-out" aria-label="How the calls ended">
              {status.week.outcomes.map((o) => (
                <li key={o.word}>
                  {o.word} <span className="w-num">{fmt(o.count)}</span>
                </li>
              ))}
            </ul>
          )}
          <PullCalls managerId={managerId} />
          <p className="wre-foot">{status.lastPull ? `Last brought in ${status.lastPull}.` : "No calls brought in yet. The first time brings in the last 7 days."}</p>
        </>
      )}
    </section>
  );
}
