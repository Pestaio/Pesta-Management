import Link from "next/link";
import { Empty, PageHead, Panel } from "@/components/world/kit/Kit";
import { money } from "@/lib/world/dates";
import { PERIOD_KINDS, PERIOD_WORDS, REPORT_KINDS, REPORT_PERIODS, REPORT_WORDS, type Cell, type ColumnKind, type ReportKind, type ReportPeriod, type ReportResult, type ReportTable } from "@/lib/world/reports";

// Reports in one tap (docs/competitors.md): each report is one card with its one number that matters, "See it" to open
// it right here, and "Download PDF" for a clean PDF in the look of the voice console's call report. What the agents did
// can be seen over 1 week, 1 month or from the beginning. "Download PDF" at the top puts every ready report in one PDF;
// "Spreadsheet" gives them all in one spreadsheet, one sheet each. Plain links: no JavaScript.

/** Rows shown on screen. The download always has every row. */
export const SHOWN_ROWS = 200;

function show(v: Cell, kind: ColumnKind): string {
  if (v === null || v === "") return "";
  if (typeof v === "number") return kind === "money" ? money(v) : v.toLocaleString("en-US");
  return v;
}

export function ReportsScreen({ reports, see, pm, period, demo }: { reports: Record<ReportKind, ReportResult>; see: ReportKind | null; pm: string; period: ReportPeriod; demo: boolean }) {
  const base = `pm=${encodeURIComponent(pm)}`;
  const q = period === "week" ? base : `${base}&p=${period}`;
  const download = (k: ReportKind | "all") => `/world/reports/download?${q}&r=${k}`;
  const pdf = (k: ReportKind | "all") => `${download(k)}&f=pdf`;
  const open = see ? reports[see] : null;
  const ready = REPORT_KINDS.filter((k) => reports[k].ok);
  // The ones the data cannot fill yet, grouped by why, so the same reason is said once.
  const waiting = [...REPORT_KINDS.reduce((m, k) => {
    const r = reports[k];
    if (!r.ok) m.set(r.missing, [...(m.get(r.missing) ?? []), k]);
    return m;
  }, new Map<string, ReportKind[]>())];
  return (
    <div className="wpk">
      <PageHead
        kicker="Office"
        title="Reports"
        lede="Every report in one tap. See it here, download it as a clean PDF, or as a spreadsheet for Excel or Google Sheets."
      />
      <div className="wrp-bar">
        <nav className="wpk-seg wrp-period" aria-label="How far back">
          {REPORT_PERIODS.map((p) => (
            <Link key={p} href={`/world/reports?${base}${p === "week" ? "" : `&p=${p}`}${see ? `&see=${see}#wrp-see` : ""}`} aria-current={p === period ? "page" : undefined}>
              {PERIOD_WORDS[p]}
            </Link>
          ))}
        </nav>
        {ready.length > 0 && (
          <div className="wpk-btns wrp-all">
            <a className="wpk-btn is-main" href={pdf("all")} download>
              Download PDF
            </a>
            <a className="wpk-btn" href={download("all")} download>
              Spreadsheet
            </a>
          </div>
        )}
      </div>
      <p className="wrp-period-hint">
        {demo && period !== "week"
          ? "The demo has one made-up week of calls, so every period shows that week."
          : `${PERIOD_KINDS.filter((k) => reports[k].ok).length ? "The period changes what the agents did." : "The period changes what the agents did, once those reports are ready."} Homes, rent and repairs are always as of today.`}
      </p>
      <ul className="wrp-cards">
        {ready.map((k) => {
          const r = reports[k] as Extract<ReportResult, { ok: true }>;
          const words = REPORT_WORDS[k];
          return (
            <li key={k} className={`wrp-card${see === k ? " is-open" : ""}`}>
              <h2 className="wrp-title w-head">{words.title}</h2>
              <p className="wrp-what">{words.what}</p>
              <p className="wrp-big">
                <span className="wrp-n w-num">{r.table.big}</span>
                <span className="wrp-small">{r.table.small}</span>
              </p>
              <div className="wpk-btns wrp-acts">
                <Link className="wpk-btn" href={`/world/reports?${q}&see=${k}#wrp-see`} aria-current={see === k ? "true" : undefined}>
                  See it
                </Link>
                <a className="wpk-btn is-main" href={pdf(k)} download aria-label={`Download ${words.title} as a PDF`}>
                  Download PDF
                </a>
              </div>
            </li>
          );
        })}
      </ul>
      {waiting.length > 0 && (
        <section className="wrp-later" aria-labelledby="wrp-later-h">
          <h2 id="wrp-later-h" className="wrp-later-h w-head">
            {ready.length ? "Not ready yet" : "No report is ready yet"}
          </h2>
          <ul className="wrp-later-list">
            {waiting.map(([why, kinds]) => (
              <li key={why}>
                <span className="wrp-later-names">{kinds.map((k) => REPORT_WORDS[k].title).join(", ")}.</span> <span className="wrp-later-why">{why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {see && open?.ok && <OpenReport table={open.table} kind={see} close={`/world/reports?${q}`} download={download(see)} pdf={pdf(see)} />}
    </div>
  );
}

function OpenReport({ table, kind, close, download, pdf }: { table: ReportTable; kind: ReportKind; close: string; download: string; pdf: string }) {
  const words = REPORT_WORDS[kind];
  const rows = table.rows.slice(0, SHOWN_ROWS);
  const more = table.rows.length - rows.length;
  return (
    <Panel
      id="wrp-see"
      title={words.title}
      count={table.rows.length}
      hint={more > 0 ? `Showing the first ${SHOWN_ROWS.toLocaleString("en-US")} of ${table.rows.length.toLocaleString("en-US")}. The spreadsheet has all of them.` : words.what}
      tools={
        <div className="wpk-btns">
          <Link className="wpk-btn is-quiet" href={close}>
            Close
          </Link>
          <a className="wpk-btn" href={download} download>
            Spreadsheet
          </a>
          <a className="wpk-btn is-main" href={pdf} download>
            Download PDF
          </a>
        </div>
      }
    >
      {rows.length === 0 ? (
        <Empty>Nothing here right now.</Empty>
      ) : (
        <div className="wpk-scroll" tabIndex={0} role="region" aria-label={words.title}>
          <table className="wpk-table wrp-table">
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <th key={c.label} scope="col" className={c.kind === "text" ? undefined : "is-n"}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => {
                    const c = table.columns[j];
                    const text = show(v, c.kind);
                    const cls = c.kind === "text" ? undefined : "is-n w-num";
                    return j === 0 ? (
                      <th key={j} scope="row" className={cls}>
                        {text}
                      </th>
                    ) : (
                      <td key={j} className={cls}>
                        {text}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            {table.total && more === 0 && (
              <tfoot>
                <tr>
                  {table.total.map((v, j) => {
                    const c = table.columns[j];
                    return j === 0 ? (
                      <th key={j} scope="row">
                        {show(v, c.kind)}
                      </th>
                    ) : (
                      <td key={j} className={c.kind === "text" ? undefined : "is-n w-num"}>
                        {show(v, c.kind)}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </Panel>
  );
}
