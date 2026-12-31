import Link from "next/link";
import type { ReactNode } from "react";
import { CHANNEL_LABEL, type AgentResults } from "@/lib/world/model";
import { fmt } from "../board/words";
import { AgentCards, HoursSaved } from "./AgentReport";

// Performance (Agent results): the proof page. What the agents did for this town in the last seven days, counted from
// each request's own times. It leads with the one thing an office cannot do alone: answer when it is closed. data.live:
// a real client's World, counted from the voice console's own calls, by the agents' own names.

/** "3 sec", "2 min", "1 hour 5 min". */
export function replyWords(sec: number): string {
  if (sec < 60) return `${Math.max(1, Math.round(sec))} sec`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h} ${h === 1 ? "hour" : "hours"}${m ? ` ${m} min` : ""}`;
}

const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

function DayChart({ days, narrow = false, hours = true }: { days: AgentResults["byDay"]; narrow?: boolean; hours?: boolean }) {
  // A phone gets its own narrow drawing, so the labels stay readable instead of shrinking with the picture.
  const W = narrow ? 340 : 640;
  const H = narrow ? 230 : 220;
  const top = 22;
  const base = H - (narrow ? 22 : 34);
  const max = Math.max(1, ...days.map((d) => d.office + d.after));
  const step = W / days.length;
  const bar = Math.min(56, step * 0.56);
  const y = (n: number) => (n / max) * (base - top);
  return (
    <svg className={`wre-chart ${narrow ? "is-narrow" : "is-wide"}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Requests each day, in office hours and after hours. The table below has the same numbers.">
      <line x1="0" x2={W} y1={base} y2={base} className="wre-axis" />
      {days.map((d, i) => {
        const x = i * step + (step - bar) / 2;
        const ho = y(d.office);
        const ha = y(d.after);
        const gap = ho > 0 && ha > 0 ? 2 : 0;
        const total = d.office + d.after;
        return (
          <g key={d.date} className="wre-day">
            <title>{hours ? `${d.label}, ${d.date}: ${total} ${total === 1 ? "request" : "requests"}. ${d.office} in office hours, ${d.after} after hours.` : `${d.label}, ${d.date}: ${total} ${total === 1 ? "call or message" : "calls and messages"}.`}</title>
            <rect x={i * step} y={top - 20} width={step} height={H - top + 20} className="wre-hit" />
            {d.office > 0 && <rect x={x} y={base - ho} width={bar} height={ho} rx="4" className="wre-in" />}
            {d.after > 0 && <rect x={x} y={base - ho - gap - ha} width={bar} height={ha} rx="4" className="wre-out" />}
            <text x={x + bar / 2} y={base - ho - gap - ha - 6} textAnchor="middle" className="wre-total">
              {total}
            </text>
            <text x={x + bar / 2} y={base + 16} textAnchor="middle" className="wre-lab">
              {d.label}
            </text>
            {!narrow && (
              <text x={x + bar / 2} y={base + 29} textAnchor="middle" className="wre-lab is-soft">
                {d.date}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

const FACE: Record<string, string> = { Joy: "is-joy", Sarah: "is-sarah", Mike: "is-mike" };

export function ResultsScreen({ data, leasingHref, repairsHref, funnel }: { data: AgentResults; leasingHref: string; repairsHref: string; funnel?: ReactNode }) {
  const afterShare = share(data.afterHoursAnswered, data.afterHours);
  const chMax = Math.max(1, ...data.channels.map((c) => c.count));
  const live = !!data.live;
  const talk = data.medianReplySec === null && typeof data.talkMinutes === "number";
  // Without office hours nothing can be called after hours: the page then counts every answer, never a made-up zero.
  const hoursKnown = data.hours.days.length > 0;
  const answeredShare = share(data.answered, data.requests);
  return (
    <div className="wre">
      <section className="wre-band">
        <p className="wre-kicker">Last 7 days · {data.span}</p>
        <h1 className="w-play wre-h1">
          {data.afterHours > 0 ? (
            <>
              While your office was closed, your agents answered <span className="w-num">{fmt(data.afterHoursAnswered)}</span> {data.afterHoursAnswered === 1 ? "call or message" : "calls and messages"}.
            </>
          ) : (
            <>Your agents answered <span className="w-num">{fmt(data.answered)}</span> {data.answered === 1 ? "call or message" : "calls and messages"}.</>
          )}
        </h1>
        <p className="wre-lede">
          <span className="w-num">{fmt(data.requests)}</span> {live ? (data.requests === 1 ? "call or message in all" : "calls and messages in all") : data.requests === 1 ? "request in all" : "requests in all, by phone, text, email, chat and the resident portal"}. Office hours: {data.hours.words}.
        </p>
      </section>

      {data.report && <HoursSaved report={data.report} span={data.span} />}

      <ul className="wre-tiles" aria-label="Results at a glance">
        {hoursKnown ? (
          <li className="wre-tile is-gold">
            <span className="wre-k">Answered after hours</span>
            <span className="w-num wre-n">{fmt(data.afterHoursAnswered)}</span>
            <span className="wre-s">{afterShare === null ? "Nothing came in after hours" : <><span className="w-num">{afterShare}%</span> of what came in while you were closed</>}</span>
          </li>
        ) : (
          <li className="wre-tile is-gold">
            <span className="wre-k">Answered</span>
            <span className="w-num wre-n">{fmt(data.answered)}</span>
            <span className="wre-s">{answeredShare === null ? "Nothing came in this week" : <><span className="w-num">{answeredShare}%</span> of every call and message, day and night</>}</span>
          </li>
        )}
        {talk ? (
          <li className="wre-tile">
            <span className="wre-k">Time on the phone</span>
            <span className="w-num wre-n">{fmt(data.talkMinutes!)} min</span>
            <span className="wre-s">Your agents talked with callers this long</span>
          </li>
        ) : (
          <li className="wre-tile">
            <span className="wre-k">Answered in</span>
            <span className="w-num wre-n">{data.medianReplySec === null ? "Missing" : replyWords(data.medianReplySec)}</span>
            <span className="wre-s">Half of all answers came faster than this</span>
          </li>
        )}
        <li className="wre-tile">
          <span className="wre-k">{live ? "Tours booked in 7 days" : "Tours booked by Sarah"}</span>
          <span className="w-num wre-n">{fmt(data.tours.booked)}</span>
          <span className="wre-s">
            {data.tours.couldNotBook === null ? (
              "Visits waiting could not be read just now"
            ) : data.tours.couldNotBook > 0 ? (
              <Link href={leasingHref} className="wre-link">
                <span className="w-num">{fmt(data.tours.couldNotBook)}</span> {live ? (data.tours.couldNotBook === 1 ? "visit to schedule waits" : "visits to schedule wait") : data.tours.couldNotBook === 1 ? "she could not book waits" : "she could not book wait"} in Leasing
              </Link>
            ) : (
              live ? "No visit waits to be scheduled" : "Every tour asked for was booked"
            )}
          </span>
        </li>
        <li className={`wre-tile${data.emergencies.count ? " is-crit" : ""}`}>
          <span className="wre-k">{live ? "Emergencies" : "Emergencies sent to help by Mike"}</span>
          <span className="w-num wre-n">{fmt(data.emergencies.count)}</span>
          <span className="wre-s">
            {data.emergencies.count === 0 ? "None this week" : data.emergencies.medianHelpMin === null ? "Each one is in the voice console" : <>Help answered in <span className="w-num">{fmt(data.emergencies.medianHelpMin)}</span> min, half the time faster</>}
          </span>
        </li>
      </ul>

      {funnel ?? (!data.report && <section className="wo-sec wre-sec" aria-labelledby="wre-sarah">
        <h2 id="wre-sarah" className="w-head">{live ? "Leasing" : <>Sarah&apos;s leasing</>}</h2>
        <p className="wre-s">From the first question to an application{live ? ". Came and applied count what your office marks in Leasing." : ", every step logged here."}</p>
        <ol className="wre-funnel">
          {[
            { label: "Asked about a home", n: data.leasingAsked },
            { label: "Tour booked", n: data.tours.booked },
            { label: "Came to the tour", n: data.tours.came },
            { label: "Applied", n: data.tours.applied },
          ].map((s, i) => (
            <li key={s.label} className="wre-step">
              <span className="wre-step-i" aria-hidden>{i + 1}</span>
              {s.n === null ? <span className="wre-step-n is-word">Not marked yet</span> : <span className="w-num wre-step-n">{fmt(s.n)}</span>}
              <span className="wre-s">{s.label}</span>
            </li>
          ))}
        </ol>
        <p className="wre-s wre-note">
          Tours booked counts the ones asked for this week; came and applied count tours held this week.{" "}
          <Link href={leasingHref} className="wre-link">Open Leasing</Link>
        </p>
      </section>)}

      <section className="wo-sec wre-sec" aria-labelledby="wre-days">
        <div className="wre-sec-top">
          <h2 id="wre-days" className="w-head">Every day</h2>
          {hoursKnown ? (
            <ul className="wre-legend" aria-label="Legend">
              <li><span className="wre-key is-in" aria-hidden /> In office hours</li>
              <li><span className="wre-key is-out" aria-hidden /> After hours and weekends</li>
            </ul>
          ) : (
            <ul className="wre-legend" aria-label="Legend">
              <li><span className="wre-key is-in" aria-hidden /> Calls and messages</li>
            </ul>
          )}
        </div>
        <DayChart days={data.byDay} hours={hoursKnown} />
        <DayChart days={data.byDay} narrow hours={hoursKnown} />
        <details className="wre-table">
          <summary>See as a table</summary>
          <table>
            <thead>
              <tr><th scope="col">Day</th>{hoursKnown && <><th scope="col">In office hours</th><th scope="col">After hours</th></>}<th scope="col">All</th></tr>
            </thead>
            <tbody>
              {data.byDay.map((d) => (
                <tr key={d.date}>
                  <th scope="row">{d.label}, {d.date}</th>
                  {hoursKnown && (
                    <>
                      <td className="w-num">{fmt(d.office)}</td>
                      <td className="w-num">{fmt(d.after)}</td>
                    </>
                  )}
                  <td className="w-num">{fmt(d.office + d.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      {data.report && <AgentCards report={data.report} hoursKnown={hoursKnown} />}

      <div className={`wre-cols${data.report ? " is-one" : ""}`}>
        {!data.report && <section className="wo-sec wre-sec" aria-labelledby="wre-agents">
          <h2 id="wre-agents" className="w-head">Who did it</h2>
          <ul className="wre-agents">
            {data.agents.map((a) => (
              <li key={a.name} className="wre-agent">
                <span className={`wre-face ${FACE[a.name] ?? "is-joy"}`} aria-hidden>{a.name[0]}</span>
                <div className="wre-agent-t">
                  <p className="wre-agent-n">
                    {a.name} <span className="wre-tag">Virtual assistant</span>
                  </p>
                  <p className="wre-s">{a.role}</p>
                </div>
                <div className="wre-agent-v">
                  <span className="w-num wre-agent-big">{fmt(a.requests)}</span>
                  {hoursKnown && <span className="wre-s"><span className="w-num">{fmt(a.afterHours)}</span> after hours</span>}
                </div>
              </li>
            ))}
          </ul>
          <p className="wre-s wre-note">
            {live ? (
              data.workOrders > 0 && <>The agents also filed <span className="w-num">{fmt(data.workOrders)}</span> {data.workOrders === 1 ? "work order" : "work orders"}.</>
            ) : (
              <>Mike also opened <Link href={repairsHref} className="wre-link"><span className="w-num">{fmt(data.workOrders)}</span> {data.workOrders === 1 ? "work order" : "work orders"}</Link> and sent each one to a vendor or your tech.</>
            )}{" "}
            Every agent tells people they are a virtual assistant.
          </p>
        </section>}

        <section className="wo-sec wre-sec" aria-labelledby="wre-ch">
          <h2 id="wre-ch" className="w-head">How people reached them</h2>
          <ul className="wre-ch">
            {data.channels.map((c) => (
              <li key={c.channel}>
                <span className="wre-ch-l">{CHANNEL_LABEL[c.channel]}</span>
                <span className="wre-ch-bar" aria-hidden><span style={{ width: `${(c.count / chMax) * 100}%` }} /></span>
                <span className="w-num wre-ch-n">{fmt(c.count)}</span>
              </li>
            ))}
          </ul>
          {data.waiting > 0 && (
            <p className="wre-s wre-note">
              <span className="w-num">{fmt(data.waiting)}</span> {data.waiting === 1 ? "request is" : "requests are"} still waiting for an agent.
            </p>
          )}
        </section>
      </div>

      <p className="wre-foot">{live ? "Counted from the voice console's own calls, read live." : "Counted from each request's own times, as the voice console logged them."} Nothing here is typed in by hand.</p>
    </div>
  );
}
