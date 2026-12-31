import type { AgentReport as Report } from "@/lib/world/model";
import { fmt } from "../board/words";
import { whose } from "@/lib/world/model";

// The agents' report on Performance: first the work hours they saved the office (Pesta's value, counted in the open),
// then each agent from A to Z: how much they handled, what it was about, what came of it, and their own pipeline.

/** "12.5" under ten hours, "38" above. */
const hoursOf = (min: number) => {
  const h = min / 60;
  return h < 10 ? (Math.round(h * 10) / 10).toLocaleString("en-US") : Math.round(h).toLocaleString("en-US");
};

const FACE: Record<string, string> = { Joy: "is-joy", Sarah: "is-sarah", Mike: "is-mike" };

export function HoursSaved({ report, span }: { report: Report; span: string }) {
  const tasks = report.lines.reduce((a, l) => a + l.count, 0);
  const days = report.savedMinutes / 60 / 8;
  return (
    <section className="wre-saved" aria-labelledby="wre-saved-h">
      <div className="wre-saved-top">
        <div>
          <p className="wre-kicker">Work hours saved · {span}</p>
          <h2 id="wre-saved-h" className="wre-saved-n">
            <span className="w-num">{hoursOf(report.savedMinutes)}</span> {hoursOf(report.savedMinutes) === "1" ? "hour" : "hours"}
          </h2>
          <p className="wre-saved-s">
            Your agents did <span className="w-num">{fmt(tasks)}</span> {tasks === 1 ? "task" : "tasks"} your team would have done by hand
            {days >= 0.5 && (
              <>
                . That is about <span className="w-num">{(Math.round(days * 10) / 10).toLocaleString("en-US")}</span> {Math.round(days * 10) === 10 ? "work day" : "work days"} of 8 hours
              </>
            )}
            .
          </p>
        </div>
        <ul className="wre-saved-who" aria-label="Hours saved by each agent">
          {report.agents.map((a) => (
            <li key={a.name}>
              <span className={`wre-face ${FACE[a.name] ?? "is-joy"}`} aria-hidden>{a.name[0]}</span>
              <span>
                <b>{a.name}</b> <span className="w-num">{hoursOf(a.savedMinutes)}</span> h
              </span>
            </li>
          ))}
        </ul>
      </div>
      <details className="wre-table wre-how">
        <summary>How we count</summary>
        <p className="wre-s">Each task the agents really did, counted from their own steps, times the minutes it takes a person in the office.</p>
        <table>
          <thead>
            <tr>
              <th scope="col">Task</th>
              <th scope="col">Done</th>
              <th scope="col">Minutes each</th>
              <th scope="col">Minutes</th>
            </tr>
          </thead>
          <tbody>
            {report.lines.map((l) => (
              <tr key={l.task}>
                <th scope="row">{l.what}</th>
                <td className="w-num">{fmt(l.count)}</td>
                <td className="w-num">{fmt(l.each)}</td>
                <td className="w-num">{fmt(l.minutes)}</td>
              </tr>
            ))}
            <tr className="is-sum">
              <th scope="row">All</th>
              <td className="w-num">{fmt(tasks)}</td>
              <td />
              <td className="w-num">{fmt(report.savedMinutes)}</td>
            </tr>
          </tbody>
        </table>
        {report.notCounted.map((t) => (
          <p key={t} className="wre-s wre-note">{t}</p>
        ))}
      </details>
    </section>
  );
}

export function AgentCards({ report, hoursKnown }: { report: Report; hoursKnown: boolean }) {
  return (
    <section className="wo-sec wre-sec" aria-labelledby="wre-az">
      <h2 id="wre-az" className="w-head">Each agent, A to Z</h2>
      <div className="wre-az">
        {report.agents.map((a) => {
          const first = Math.max(1, a.pipeline[0]?.n ?? 1);
          return (
            <article key={a.name} className="wre-card" aria-label={`${a.name}, A to Z`}>
              <header className="wre-card-h">
                <span className={`wre-face ${FACE[a.name] ?? "is-joy"}`} aria-hidden>{a.name[0]}</span>
                <div>
                  <p className="wre-agent-n">{a.name}</p>
                  <p className="wre-s">{a.role}</p>
                </div>
                <p className="wre-card-saved">
                  <span className="w-num">{hoursOf(a.savedMinutes)}</span> h saved
                </p>
              </header>
              <p className="wre-card-line">
                Handled <span className="w-num">{fmt(a.handled)}</span>
                {hoursKnown && (
                  <>
                    , <span className="w-num">{fmt(a.afterHours)}</span> after hours
                  </>
                )}
              </p>
              {a.pipeline.length > 0 && (
                <ol className="wre-pipe" aria-label={`${whose(a.name)} steps`}>
                  {a.pipeline.map((s) => (
                    <li key={s.label}>
                      <span className="wre-pipe-l">{s.label}</span>
                      <span className="wre-pipe-bar" aria-hidden>
                        <span style={{ width: `${s.n === null ? 0 : Math.min(100, (s.n / first) * 100)}%` }} />
                      </span>
                      {s.n === null ? <span className="wre-pipe-n is-word">Not known yet</span> : <span className="w-num wre-pipe-n">{fmt(s.n)}</span>}
                    </li>
                  ))}
                </ol>
              )}
              {a.facts.length > 0 && (
                <dl className="wre-facts">
                  {a.facts.map((f) => (
                    <div key={f.label}>
                      <dt>{f.label}</dt>
                      <dd className="w-num">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="wre-tags">
                <p className="wre-k">What it was about</p>
                <ul>
                  {a.types.length ? a.types.map((t) => <li key={t.word}>{t.word} <span className="w-num">{fmt(t.count)}</span></li>) : <li className="is-none">Nothing yet</li>}
                </ul>
              </div>
              <div className="wre-tags">
                <p className="wre-k">What came of it</p>
                <ul>
                  {a.outcomes.length ? a.outcomes.slice(0, 6).map((t) => <li key={t.word}>{t.word} <span className="w-num">{fmt(t.count)}</span></li>) : <li className="is-none">Nothing yet</li>}
                </ul>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
