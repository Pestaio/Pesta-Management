"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { nudgeVendor } from "@/lib/world/actions";
import { CHANNEL_LABEL, REQUEST_KIND_LABEL, REQUEST_STATUS_LABEL, type RequestView, type TeamView } from "@/lib/world/model";
import { fmt } from "../board/words";
import { Files } from "./Files";

// Requests: everything people asked for at this building, however they asked (a call, a text, an email, the website chat,
// the resident portal chat, a voice note or photos), and every step taken about it, from the first word to the close.
// They come in through the Pesta voice console, where the agents answer.

const FIRST = 6;

export function Requests({ requests }: { requests: RequestView[] }) {
  const [all, setAll] = useState(false);
  // Still open first, then the rest; newest first within each.
  const sorted = [...requests.filter((q) => q.status !== "done"), ...requests.filter((q) => q.status === "done")];
  const shown = all ? sorted : sorted.slice(0, FIRST);
  const open = requests.length - requests.filter((q) => q.status === "done").length;

  return (
    <section className="wk-sec" aria-labelledby="wk-requests">
      <h3 id="wk-requests" className="w-head">
        Requests {requests.length > 0 && <span className="w-num wk-count">{fmt(requests.length)}</span>}
        {open > 0 && <span className="wk-sub">{fmt(open)} still open</span>}
      </h3>
      {requests.length === 0 ? (
        <p className="wk-empty">No requests yet. Calls, texts, emails, chats, voice notes and photos show here as the agents answer them.</p>
      ) : (
        <ul className="wq">
          {shown.map((q) => (
            <li key={q.id} className={`wq-item wq-${q.kind} wq-is-${q.status}`}>
              <details>
                <summary>
                  <span className="wq-top">
                    <span className="wq-kind">{REQUEST_KIND_LABEL[q.kind]}</span>
                    <span className="wq-title">{q.title}</span>
                    <span className="wq-status">{REQUEST_STATUS_LABEL[q.status]}</span>
                    {q.nudge && <span className="wq-nonews">No news <span className="w-num">{fmt(q.nudge.days)}</span> {q.nudge.days === 1 ? "day" : "days"}</span>}
                  </span>
                  <span className="wq-meta">
                    {q.channel ? CHANNEL_LABEL[q.channel] : "Channel not given"} · {q.from ?? "Did not say who"} · {q.home && q.home !== "Home" ? `Unit ${q.home} · ` : ""}
                    <span className="w-num">{q.opened}</span>
                  </span>
                </summary>
                {q.media.length > 0 && (
                  <p className="wq-media">
                    {q.media.map((m) => (
                      <span key={m}>{m}</span>
                    ))}
                  </p>
                )}
                {q.files && <Files files={q.files} />}
                {q.billPhoto && (
                  <figure className="wq-files wq-billphoto">
                    <a href={q.billPhoto} target="_blank" rel="noopener" aria-label="Open the photo of the bill full size">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={q.billPhoto} alt="Photo of the vendor's bill" loading="lazy" />
                    </a>
                    <figcaption>Photo of the bill</figcaption>
                  </figure>
                )}
                {q.nudge && <AskForUpdate n={q.nudge} />}
                <ol className="wq-log" aria-label={`Every step of ${q.title}`}>
                  {q.log.map((e, i) => (
                    <li key={i}>
                      <span className="wq-when w-num">{e.when}</span>
                      <span>
                        <b>{e.who}</b> {e.what}
                      </span>
                    </li>
                  ))}
                </ol>
              </details>
            </li>
          ))}
        </ul>
      )}
      {sorted.length > FIRST && (
        <button type="button" className="wk-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${fmt(sorted.length)}`}
        </button>
      )}
    </section>
  );
}

/** A job nobody has moved in days: one tap asks whoever has it for an update. The agents send it by text and email. */
function AskForUpdate({ n }: { n: NonNullable<RequestView["nudge"]> }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const go = () =>
    start(async () => {
      const r = await nudgeVendor(n.managerId, n.jobKey).catch(() => ({ ok: false as const, problem: "That did not go through. Try again." }));
      setSaid(r.ok ? { ok: true, text: r.value.done } : { ok: false, text: r.problem });
      if (r.ok) router.refresh();
    });
  return (
    <div className="wq-nudge">
      <p>
        No news from <b>{n.vendor}</b> in <span className="w-num">{fmt(n.days)}</span> {n.days === 1 ? "day" : "days"}.
        {n.asked && <> You asked on <span className="w-num">{n.asked}</span>.</>}
      </p>
      {said?.ok ? (
        <p className="wof-said" role="status">{said.text}</p>
      ) : n.canAsk ? (
        <button type="button" className="wof-go" onClick={go} disabled={busy} aria-busy={busy}>
          {busy ? "Sending to the agents" : `Ask ${n.vendor} for an update`}
        </button>
      ) : (
        <p className="wq-nudge-wait">Asked today. The agents follow up if there is still no news tomorrow.</p>
      )}
      {said && !said.ok && <p className="wof-said is-bad" role="alert">{said.text}</p>}
    </div>
  );
}

export function Team({ team }: { team: TeamView }) {
  return (
    <section className="wk-sec" aria-labelledby="wk-team">
      <h3 id="wk-team" className="w-head">
        Team
      </h3>
      <div className="wt-grid">
        <div>
          <h4>In house</h4>
          <ul>
            {team.staff.map((s) => (
              <li key={s.role}>
                <b>{s.name}</b>
                <span>{s.role}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4>Agents</h4>
          <ul>
            {team.agents.map((a) => (
              <li key={a.name}>
                <b>{a.name}</b>
                <span>{a.role}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <h4 className="wt-vh">Vendors for this area</h4>
      {team.vendors.length === 0 ? (
        <p className="wk-empty">No vendors for this area yet</p>
      ) : (
        <ul className="wt-vendors">
          {team.vendors.map((v) => (
            <li key={v.trade}>
              <span className="wt-trade">{v.trade}</span>
              <b>{v.name}</b>
              <span className="wt-reach">
                Covers <span className="w-num">{fmt(v.buildings)}</span> {v.buildings === 1 ? "building" : "buildings"} for{" "}
                <span className="w-num">{fmt(v.landlords)}</span> {v.landlords === 1 ? "landlord" : "landlords"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
