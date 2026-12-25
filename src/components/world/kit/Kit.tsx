import type { ReactNode } from "react";

// The page kit (docs/plan.md, "One look for every page"): every menu page is built from the same few parts, so a
// person who learns one page knows them all. A title with one plain sentence, the numbers that matter (each one opens
// its part of the page), one panel at a time, and rows that open in place. Plain HTML and CSS, no extra JavaScript.

/** The top of a page: where you are, its name, one plain sentence, and the page's own controls on the right. */
export function PageHead({ kicker, title, lede, tools }: { kicker?: ReactNode; title: ReactNode; lede?: ReactNode; tools?: ReactNode }) {
  return (
    <header className="wpk-head">
      <div className="wpk-head-main">
        {kicker && <p className="wpk-kick">{kicker}</p>}
        <h1 className="wpk-h1 w-play">{title}</h1>
        {lede && <p className="wpk-lede">{lede}</p>}
      </div>
      {tools && <div className="wpk-head-tools">{tools}</div>}
    </header>
  );
}

/** One box of the page: a heading with its count, a hint, its own tools, then what it holds. */
/**
 * A box with a title. flat: no box and no visible title, for a list under a tab that already names it. The title is
 * still read out to screen readers.
 */
export function Panel({ id, title, count, hint, tools, tone, flat, children }: { id?: string; title: ReactNode; count?: number | null; hint?: ReactNode; tools?: ReactNode; tone?: "hot" | "crit"; flat?: boolean; children: ReactNode }) {
  const h = id ? `${id}-h` : undefined;
  return (
    <section className={`wpk-panel${tone ? ` is-${tone}` : ""}${flat ? " is-flat" : ""}`} id={id} aria-labelledby={h}>
      <div className="wpk-panel-top">
        <div className="wpk-panel-name">
          <h2 id={h} className="wpk-h2 w-head">
            {title}
            {count !== undefined && count !== null && <span className="wpk-count w-num">{count.toLocaleString("en-US")}</span>}
          </h2>
          {hint && <p className="wpk-hint">{hint}</p>}
        </div>
        {tools && <div className="wpk-panel-tools">{tools}</div>}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="wpk-empty">{children}</p>;
}

export type Tone = "good" | "wait" | "hot" | "crit" | "navy";

export function Chip({ tone = "wait", title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return (
    <span className={`wpk-chip is-${tone}`} title={title}>
      {children}
    </span>
  );
}

const TINTS = ["navy", "gold", "green", "teal", "slate"] as const;

/** A round face with a person's first letter. Its colour comes from the name, so the same person keeps it. */
export function Face({ name, small }: { name: string; small?: boolean }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const letter = name.trim().slice(0, 1).toUpperCase() || "?";
  return (
    <span className={`wpk-face is-${TINTS[h % TINTS.length]}${small ? " is-small" : ""}`} aria-hidden>
      {letter}
    </span>
  );
}

/** A small date block: the month on top, the day under it. */
export function DateFace({ month, day }: { month: string; day: string }) {
  return (
    <span className="wpk-date" aria-hidden>
      <span>{month}</span>
      <b className="w-num">{day}</b>
    </span>
  );
}

/** A small time block: "9:30" over "AM". */
export function TimeFace({ time }: { time: string }) {
  const m = /^(\d{1,2}:\d{2})\s*([AP]M)?$/i.exec(time.trim());
  return (
    <span className="wpk-date is-time" aria-hidden>
      <b className="w-num">{m ? m[1] : time}</b>
      {m?.[2] && <span>{m[2].toUpperCase()}</span>}
    </span>
  );
}

/** A round button that opens the office's own phone. World itself calls nobody. */
export function CallIcon({ tel, label }: { tel: string | null; label: string }) {
  if (!tel) return null;
  return (
    <a className="wpk-icon" href={tel} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
      </svg>
    </a>
  );
}

/** A row of short facts, each with its own small label on top. */
export function Facts({ items }: { items: { k: string; v: ReactNode }[] }) {
  return (
    <dl className="wpk-facts">
      {items.map((f) => (
        <div key={f.k}>
          <dt>{f.k}</dt>
          <dd>{f.v}</dd>
        </div>
      ))}
    </dl>
  );
}
