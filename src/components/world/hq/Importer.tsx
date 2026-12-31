"use client";

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { readImportSheet } from "@/lib/world/actions";
import { build, preview, type Plan, type Problem, type ProblemKind, type Rec } from "@/lib/world/import/build";
import { FIELD, IMPORT_TABS, TAB_WORD, norm, type FieldKey, type ImportTab } from "@/lib/world/import/fields";
import { fieldChoices, match, type Choices } from "@/lib/world/import/match";
import { ImportFileError, READS, readFile, sheetFromText, toTable, type Sheet, type Table } from "@/lib/world/import/read";
import { packageWorkbook, portfolioPackage } from "@/lib/world/import/send";

// Pesta HQ's importer (docs/importer.md): the client's files are read on this computer, matched, checked and packaged.
// Nothing is sent anywhere and nothing is saved: saving opens when the console can keep a portfolio (console ask 31).

interface Picked {
  id: string;
  table: Table;
  /** The tab the person said the file is about, when the guess was not theirs. */
  main?: ImportTab;
}

const fmt = (n: number) => n.toLocaleString("en-US");
const many = (n: number, t: ImportTab) => `${fmt(n)} ${n === 1 ? TAB_WORD[t].one : TAB_WORD[t].many}`;
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The same columns in the same order are the same kind of file: the answers given once are kept for it. */
const signature = (t: Table) => t.headers.map(norm).join("|");
const KEPT = "pesta-import-answers";

function keptAnswers(): Record<string, { main?: ImportTab; choices: Choices }> {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "{}");
  } catch {
    return {};
  }
}

const PROBLEM: Record<ProblemKind, (p: Problem) => string> = {
  noName: (p) => `${title(TAB_WORD[p.tab].many)} with no name`,
  noBuilding: (p) => `${title(TAB_WORD[p.tab].many)} with no building or address`,
  noReach: () => "Residents with no phone and no email: Mike cannot find them when they call or write",
  badPhone: (p) => `${p.field ?? "Phones"} we could not read`,
  badEmail: (p) => `${p.field ?? "Emails"} we could not read`,
  badDate: (p) => `${p.field ?? "Dates"} we could not read as a date`,
  badNumber: (p) => `${p.field ?? "Amounts"} we could not read as a number`,
  unknownWord: (p) => `${p.field ?? "Words"} we do not know`,
  differs: (p) => `${title(TAB_WORD[p.tab].many)} where two rows disagree: the first one is kept`,
  twice: (p) => `${title(TAB_WORD[p.tab].many)} named twice: kept once`,
  noLandlord: () => "Buildings with no landlord: add a landlord column, or a landlords file that lists their buildings",
  twoLandlords: () => "Buildings named with two different landlords: the first one is kept",
  landlordAlone: () => "Landlords with no building",
  landlordNotFound: () => "Landlord ids that are in no landlords file",
};

const READ_FAIL: Record<ImportFileError["reason"], string> = {
  kind: "This kind of file cannot be read. Save it as Excel (.xlsx) or CSV and drop it in again.",
  unreadable: "This file could not be opened. Open it in Excel or Google Sheets, save it again as .xlsx, and drop it in.",
  empty: "This file is empty.",
};

export function Importer({ client, slug }: { client: string; slug: string }) {
  const [picked, setPicked] = useState<Picked[]>([]);
  const [answers, setAnswers] = useState<Record<string, { main?: ImportTab; choices: Choices }>>({});
  const [failed, setFailed] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [over, setOver] = useState(false);
  const fileId = useId();
  const linkId = useId();
  const n = useRef(0);

  useEffect(() => setAnswers(keptAnswers()), []);

  const keep = (sig: string, change: (a: { main?: ImportTab; choices: Choices }) => { main?: ImportTab; choices: Choices }) =>
    setAnswers((all) => {
      const next = { ...all, [sig]: change(all[sig] ?? { choices: {} }) };
      try {
        localStorage.setItem(KEPT, JSON.stringify(next));
      } catch {
        /* A full or closed storage only means the answers are asked again next time. */
      }
      return next;
    });

  const add = (sheets: Sheet[]) => {
    const tables = sheets.map(toTable).filter((t): t is Table => !!t && t.rows.length > 0);
    if (!tables.length) setFailed((f) => [...f, `${sheets[0]?.file ?? "A file"}: no rows with a header were found in it.`]);
    setPicked((p) => [...p, ...tables.map((table) => ({ id: `t${n.current++}`, table }))]);
  };

  const readFiles = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      setBusy(`Reading ${file.name}`);
      try {
        add(await readFile(file));
      } catch (e) {
        setFailed((f) => [...f, `${file.name}: ${e instanceof ImportFileError ? READ_FAIL[e.reason] : READ_FAIL.unreadable}`]);
      }
    }
    setBusy(null);
  };

  const readLink = async () => {
    if (!link.trim()) return;
    setBusy("Reading the Google Sheet");
    try {
      const r = await readImportSheet(link.trim());
      if (!r.ok) return setFailed((f) => [...f, r.missing]);
      if (r.value.kind === "csv") add([sheetFromText(r.value.text, r.value.name)]);
      else {
        const bytes = Uint8Array.from(atob(r.value.base64), (c) => c.charCodeAt(0));
        await readFiles([new File([bytes], r.value.name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })]);
      }
      setLink("");
    } catch {
      setFailed((f) => [...f, "The Google Sheet could not be read. Check your internet and try again."]);
    } finally {
      setBusy(null);
    }
  };

  const plans: (Plan & { id: string; sig: string })[] = useMemo(
    () =>
      picked.map((p) => {
        const sig = signature(p.table);
        const a = answers[sig];
        return { id: p.id, sig, table: p.table, match: match(p.table, a?.choices ?? {}, a?.main) };
      }),
    [picked, answers],
  );
  const later = useDeferredValue(plans);
  const built = useMemo(() => (later.length ? build(later) : null), [later]);
  const found = useMemo(() => (built ? preview(built) : null), [built]);

  /** Hands the browser a file to save. Nothing leaves this computer. */
  const save = (bytes: BlobPart, type: string, name: string) => {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const day = () => new Date().toISOString().slice(0, 10);
  const fileBase = () => `${client.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Client"} portfolio ${day()}`;
  const downloadWorkbook = () => {
    if (!built) return;
    save(packageWorkbook(built) as BlobPart, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${fileBase()}.xlsx`);
  };
  const downloadPackage = () => {
    if (!built) return;
    save(JSON.stringify(portfolioPackage(built, slug, new Date()), null, 1), "application/json", `${fileBase()}.json`);
  };
  const total = found ? IMPORT_TABS.reduce((n, t) => n + found.counts[t], 0) : 0;

  return (
    <>
      <section className="wo-sec wim-note" aria-label="What this page does">
        <p>
          Nothing is saved yet. This shows what we would bring into {client}&rsquo;s World, read on this computer. Saving opens when
          the voice console can keep a whole portfolio.
        </p>
      </section>

      <section className="wo-sec" aria-labelledby="wim-give">
        <h2 id="wim-give" className="w-head">
          <span className="wim-step w-num">1</span> Give us what you have
        </h2>
        <p className="wo-hint">Any export works: a rent roll, a tenant list, a unit list, owners, vendors. Excel or CSV, as many files as you like.</p>
        <div
          className={`wim-drop${over ? " is-over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void readFiles(e.dataTransfer.files);
          }}
        >
          <p className="wim-drop-big">Drop files here</p>
          <label htmlFor={fileId} className="wof-go">
            Choose files
          </label>
          <input
            id={fileId}
            className="w-sr"
            type="file"
            multiple
            accept={READS}
            onChange={(e) => {
              if (e.target.files) void readFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
        <form
          className="wim-link"
          onSubmit={(e) => {
            e.preventDefault();
            void readLink();
          }}
        >
          <label htmlFor={linkId} className="wo-label">
            Or a Google Sheet link
          </label>
          <div className="wim-link-row">
            <input id={linkId} className="wls-in" value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" autoComplete="off" placeholder="https://docs.google.com/spreadsheets/d/..." />
            <button type="submit" className="wls-save" disabled={!!busy}>
              Read the sheet
            </button>
          </div>
        </form>
        <p className="wim-busy" role="status" aria-live="polite">
          {busy ? `${busy}…` : ""}
        </p>
        {failed.length > 0 && (
          <ul className="wim-failed" role="alert">
            {failed.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        )}
      </section>

      {plans.length > 0 && (
        <section className="wo-sec" aria-labelledby="wim-check">
          <h2 id="wim-check" className="w-head">
            <span className="wim-step w-num">2</span> Check each file
          </h2>
          <p className="wo-hint">We matched the columns we know. Tell us what a file is about, or what a column means, and we remember it for files like it.</p>
          <ul className="wim-files">
            {plans.map((p) => (
              <FileCard
                key={p.id}
                plan={p}
                onMain={(main) => keep(p.sig, (a) => ({ ...a, main }))}
                onChoice={(header, field) => keep(p.sig, (a) => ({ ...a, choices: { ...a.choices, [norm(header)]: field } }))}
                onRemove={() => setPicked((all) => all.filter((x) => x.id !== p.id))}
              />
            ))}
          </ul>
        </section>
      )}

      {found && (
        <section className="wo-sec" aria-labelledby="wim-found" aria-busy={later !== plans}>
          <h2 id="wim-found" className="w-head">
            <span className="wim-step w-num">3</span> What we would bring in
          </h2>
          <p className="wo-hint">
            From <span className="w-num">{fmt(found.rows - found.skipped)}</span> {found.rows - found.skipped === 1 ? "row" : "rows"}
            {found.skipped > 0 && (
              <>
                , leaving out <span className="w-num">{fmt(found.skipped)}</span> {found.skipped === 1 ? "total or heading line" : "total and heading lines"}
              </>
            )}
            .
          </p>
          <div className="wo-tiles wim-tiles">
            {IMPORT_TABS.map((t) => (
              <div key={t} className="wo-tile">
                <span className="wo-label">{title(TAB_WORD[t].many)}</span>
                <span className="wo-big w-num">{fmt(found.counts[t])}</span>
                {t === "Properties" && found.counts.Properties > 0 && (
                  <span className={`wo-sub${found.withLandlord < found.counts.Properties ? " wim-short" : ""}`}>
                    <span className="w-num">{fmt(found.withLandlord)}</span> with their landlord
                  </span>
                )}
              </div>
            ))}
          </div>

          <h3 className="wim-h3">{found.problems.length ? "To look at" : "Nothing to fix"}</h3>
          {found.problems.length > 0 ? (
            <ul className="wim-problems">
              {found.problems.map((p) => (
                <li key={`${p.kind}-${p.tab}-${p.field ?? ""}`}>
                  <details>
                    <summary>
                      <span className="w-num wim-count">{fmt(p.count)}</span> {PROBLEM[p.kind](p)}
                    </summary>
                    <ul className="wim-examples">
                      {p.examples.map((x, i) => (
                        <li key={i}>
                          Row <span className="w-num">{fmt(x.where.line)}</span> in {x.where.file}
                          {x.where.sheet ? `, ${x.where.sheet}` : ""}
                          {x.text ? <>: &ldquo;{x.text}&rdquo;</> : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <p className="wo-foot">Every row was read.</p>
          )}

          {found.dropped.length > 0 && (
            <>
              <h3 className="wim-h3">Never kept</h3>
              <p className="wo-foot">
                These columns were left out whole, as Pesta never keeps Social Security, bank or card numbers, passwords, or door and gate codes:{" "}
                {[...new Set(found.dropped.map((d) => d.header))].join(", ")}.
              </p>
            </>
          )}

          <h3 className="wim-h3">A first look</h3>
          {IMPORT_TABS.filter((t) => found.counts[t] > 0).map((t) => (
            <Sample
              key={t}
              tab={t}
              recs={found.samples[t]}
              total={found.counts[t]}
              extra={
                t === "Properties"
                  ? { head: "Landlord", of: (r) => found.landlordOf[r.key] }
                  : t === "Owners"
                    ? { head: "Buildings", of: (r) => (found.buildingsOf[r.key] ? fmt(found.buildingsOf[r.key]) : undefined), num: true }
                    : undefined
              }
            />
          ))}
        </section>
      )}

      {found && total > 0 && (
        <section className="wo-sec wim-go" aria-labelledby="wim-go">
          <h2 id="wim-go" className="w-head">
            <span className="wim-step w-num">4</span> Bring it in
          </h2>
          <p className="wim-ready">
            Ready:{" "}
            {IMPORT_TABS.filter((t) => found.counts[t] > 0)
              .map((t) => many(found.counts[t], t))
              .join(", ")}
            .{found.problems.length > 0 && " What is listed under To look at comes in as it is, and can be fixed later."}
          </p>
          <div className="wim-go-acts">
            <button type="button" className="wpk-btn is-main" onClick={downloadWorkbook}>
              Download the checked portfolio
            </button>
            <button type="button" className="wpk-btn is-quiet" onClick={downloadPackage}>
              Download the file for the voice console
            </button>
          </div>
          <p className="wo-hint">
            The Excel file has one tab for each kind of record, in Pesta&rsquo;s own columns, so anyone can check it. Bringing it straight into{" "}
            {client}&rsquo;s World with one tap opens when the voice console can keep a whole portfolio. Both files are made on this computer
            and are not sent anywhere.
          </p>
        </section>
      )}
    </>
  );
}

function FileCard({
  plan,
  onMain,
  onChoice,
  onRemove,
}: {
  plan: Plan & { id: string };
  onMain: (t: ImportTab) => void;
  onChoice: (header: string, field: FieldKey | "skip") => void;
  onRemove: () => void;
}) {
  const { table, match: m } = plan;
  const used = m.bindings.filter((b) => b.field).length;
  const kinds = fieldChoices(m.main);
  const groups: [string, typeof kinds][] = [["Who and where", kinds.filter((f) => !f.tab)], ...IMPORT_TABS.map((t) => [title(TAB_WORD[t].one), kinds.filter((f) => f.tab === t)] as [string, typeof kinds]).sort((a, b) => (a[0] === title(TAB_WORD[m.main].one) ? -1 : b[0] === title(TAB_WORD[m.main].one) ? 1 : 0))];
  const mainId = useId();
  return (
    <li className={`wim-file${m.sure ? "" : " is-ask"}`}>
      <div className="wim-file-top">
        <p className="wim-file-name">
          {table.file}
          {table.sheet ? <span className="wo-sub"> · {table.sheet}</span> : null}
          <span className="wo-sub">
            {" "}
            · <span className="w-num">{fmt(table.rows.length)}</span> {table.rows.length === 1 ? "row" : "rows"}
          </span>
        </p>
        <button type="button" className="wof-btn" onClick={onRemove}>
          Leave out
        </button>
      </div>
      <label htmlFor={mainId} className="wim-main">
        {m.sure ? "This file is about" : "What is this file about?"}
        <select id={mainId} className="wls-in" value={m.sure ? m.main : ""} onChange={(e) => e.target.value && onMain(e.target.value as ImportTab)}>
          {!m.sure && <option value="">Choose one (it looks like {TAB_WORD[m.main].many})</option>}
          {IMPORT_TABS.map((t) => (
            <option key={t} value={t}>
              {title(TAB_WORD[t].many)}
            </option>
          ))}
        </select>
      </label>
      <details>
        <summary>
          <span className="w-num">{fmt(used)}</span> of <span className="w-num">{fmt(m.bindings.length)}</span> columns used
        </summary>
        <ul className="wim-cols">
          {m.bindings.map((b) => (
            <li key={b.index} className="wim-col">
              <span className="wim-col-h">{b.header}</span>
              {b.never ? (
                <span className="wim-never">Never kept</span>
              ) : (
                <select
                  className="wls-in"
                  aria-label={`What ${b.header} means`}
                  value={b.field ?? "skip"}
                  onChange={(e) => onChoice(b.header, e.target.value as FieldKey | "skip")}
                >
                  <option value="skip">Not used</option>
                  {groups.map(([name, fields]) => (
                    <optgroup key={name} label={name}>
                      {fields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.word}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              )}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

const SHOW: Record<ImportTab, string[]> = {
  Owners: ["Owner name", "Phone", "Email"],
  Properties: ["Property name", "Street address", "City", "Type"],
  Units: ["Unit number", "Bedrooms", "Bathrooms", "Status"],
  Residents: ["First name", "Last name", "Phone", "Email", "Resident status"],
  Leases: ["Residents on lease", "Start date", "End date", "Monthly rent ($)"],
  Vendors: ["Company", "Trade", "Phone", "Email"],
};

const HEAD: Record<string, string> = { "Unit number": "Home", "Residents on lease": "Residents", "Owner name": "Name", "Property name": "Name" };

/** A column made from the links: a building's landlord, a landlord's buildings. */
interface Extra {
  head: string;
  of: (r: Rec) => string | undefined;
  num?: boolean;
}

function Sample({ tab, recs, total, extra }: { tab: ImportTab; recs: Rec[]; total: number; extra?: Extra }) {
  const cols = SHOW[tab];
  const head = (c: string) => HEAD[c] ?? FIELD.get(`${tab}.${c}` as FieldKey)?.word ?? c;
  return (
    <div className="wim-sample">
      <p className="wim-sample-t">
        {title(TAB_WORD[tab].many)} <span className="wo-sub">(first {Math.min(recs.length, total)} of {many(total, tab)})</span>
      </p>
      <div className="wim-scroll" tabIndex={0} role="region" aria-label={`First ${TAB_WORD[tab].many}`}>
        <table className="wim-table">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c} scope="col">
                  {head(c)}
                </th>
              ))}
              {extra && <th scope="col">{extra.head}</th>}
            </tr>
          </thead>
          <tbody>
            {recs.map((r) => (
              <tr key={r.key}>
                {cols.map((c) => {
                  const v = r.values[c];
                  return (
                    <td key={c} className={typeof v === "number" || /date/i.test(c) ? "w-num" : undefined}>
                      {v === undefined ? <span className="wim-gap">Missing</span> : typeof v === "number" && c.includes("$") ? `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : String(v)}
                    </td>
                  );
                })}
                {extra && (
                  <td className={extra.num ? "w-num" : undefined}>
                    {extra.of(r) ?? <span className="wim-gap">Missing</span>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
