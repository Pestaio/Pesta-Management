import Link from "next/link";
import { fmt } from "../board/words";
import { Face, PageHead } from "../kit/Kit";
import { Busy } from "./Busy";

// The pieces every office list shares: a search box, big chips that filter, a pager, and the address of each list.
// All plain links and a plain form, so the lists work before any JavaScript loads, on any phone.

export interface ListPlace {
  /** The page's own path, for example /world/residents. */
  path: string;
  pm: string;
  find: string | null;
  show: string;
  page: number;
}

/** The list's address with some parts changed. Changing the search or the chip starts again at page 1. */
export function listHref(at: ListPlace, change: Partial<Omit<ListPlace, "path" | "pm">> & { b?: string } = {}): string {
  const find = "find" in change ? change.find : at.find;
  const show = change.show ?? at.show;
  const page = change.page ?? ("find" in change || "show" in change ? 1 : at.page);
  const q = new URLSearchParams({ pm: at.pm });
  if (find) q.set("find", find);
  if (show !== "all") q.set("show", show);
  if (page > 1) q.set("page", String(page));
  if (change.b) q.set("b", change.b);
  return `${at.path}?${q.toString()}`;
}

/** Search words from the address: trimmed and short, or null. */
export function readFind(v: string | undefined): string | null {
  const t = (v ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  return t || null;
}

export function readPage(v: string | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

export function OfficeTop({ title, lede, kicker, children }: { title: string; lede: string; kicker?: string; children?: React.ReactNode }) {
  return <PageHead kicker={kicker} title={title} lede={lede} tools={children} />;
}

export function SearchBox({ at, label, hint }: { at: ListPlace; label: string; hint: string }) {
  return (
    <form className="wof-search" action={at.path} method="get" role="search">
      <input type="hidden" name="pm" value={at.pm} />
      {at.show !== "all" && <input type="hidden" name="show" value={at.show} />}
      <label className="wof-search-box">
        <span className="w-sr">{label}</span>
        <svg viewBox="0 0 24 24" aria-hidden width="18" height="18">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M16.5 16.5L21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input type="search" name="find" defaultValue={at.find ?? ""} placeholder={hint} autoComplete="off" enterKeyHint="search" />
      </label>
      <button type="submit" className="wof-go">Search</button>
      {at.find && (
        <Link className="wof-clear" href={listHref(at, { find: null })}>
          Clear
          <Busy />
        </Link>
      )}
    </form>
  );
}

export interface ChipDef {
  key: string;
  label: string;
  count: number;
  tone?: "crit" | "gold" | "navy" | "good";
}

const CHIP_TONE = { crit: " is-crit", gold: " is-hot", good: " is-good", navy: "" } as const;

/** The numbers at the top of a list, as in the page kit: the label and how many, one tap to see only those. */
export function Chips({ at, chips, label, small }: { at: ListPlace; chips: ChipDef[]; label: string; small?: boolean }) {
  return (
    <nav className={`wpk-stats wof-stats${small ? " is-small" : ""}`} aria-label={label}>
      {chips.map((c) => (
        <Link key={c.key} href={listHref(at, { show: c.key })} className={`wpk-stat${c.tone && c.count ? CHIP_TONE[c.tone] : ""}`} aria-current={at.show === c.key ? "page" : undefined} scroll={false}>
          <span className="w-num wpk-stat-n">{fmt(c.count)}</span>
          <span className="wpk-stat-k">{c.label}</span>
          <Busy />
        </Link>
      ))}
    </nav>
  );
}

export function Pager({ at, page, pages, matching, noun }: { at: ListPlace; page: number; pages: number; matching: number; noun: [string, string] }) {
  const from = matching === 0 ? 0 : (page - 1) * 25 + 1;
  const to = Math.min(matching, page * 25);
  return (
    <nav className="wof-pager" aria-label="Pages">
      <p className="wof-count">
        {matching === 0 ? `No ${noun[1]}` : <>Showing <span className="w-num">{fmt(from)}</span> to <span className="w-num">{fmt(to)}</span> of <span className="w-num">{fmt(matching)}</span> {matching === 1 ? noun[0] : noun[1]}</>}
      </p>
      {pages > 1 && (
        <div className="wof-pages">
          {page > 1 ? <Link className="wof-go" href={listHref(at, { page: page - 1 })}>Back<Busy /></Link> : <span className="wof-go is-off" aria-hidden>Back</span>}
          <span className="wof-pg">
            Page <span className="w-num">{fmt(page)}</span> of <span className="w-num">{fmt(pages)}</span>
          </span>
          {page < pages ? <Link className="wof-go" href={listHref(at, { page: page + 1 })}>Next<Busy /></Link> : <span className="wof-go is-off" aria-hidden>Next</span>}
        </div>
      )}
    </nav>
  );
}

/** "Unit 302" or nothing, after an address. */
export const unitOf = (home: string | null) => (home ? `, Unit ${home}` : "");

export function Avatar({ name }: { name: string }) {
  return <Face name={name} />;
}
