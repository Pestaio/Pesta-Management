"use client";

import { useSyncExternalStore, type ReactNode } from "react";

// The numbers at the top of a page are its tabs: each one shows how many there are and opens that part of the page.
// The open part is kept in the address (#tours), so the browser's back button and a shared link land on it.

export interface StatTab<K extends string> {
  key: K;
  label: string;
  n?: number | null;
  /** Words under the number when there is no count, such as "3 people". */
  sub?: string;
  tone?: "hot" | "crit" | "good";
  /** A small link under the big tiles, for the parts looked at less often. */
  small?: boolean;
}

const listen = (on: () => void) => {
  window.addEventListener("hashchange", on);
  return () => window.removeEventListener("hashchange", on);
};

/** Which part of the page is open, read from the address. */
export function useTab<K extends string>(keys: readonly K[], first: K): [K, (k: K) => void] {
  const hash = useSyncExternalStore(listen, () => window.location.hash.slice(1), () => "");
  const tab = (keys as readonly string[]).includes(hash) ? (hash as K) : first;
  const set = (k: K) => {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${k}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  return [tab, set];
}

export function StatTabs<K extends string>({ tabs, open, onOpen, label }: { tabs: StatTab<K>[]; open: K; onOpen: (k: K) => void; label: string }) {
  const big = tabs.filter((t) => !t.small);
  const small = tabs.filter((t) => t.small);
  return (
    <div className="wpk-tabs" role="tablist" aria-label={label}>
      <div className="wpk-stats">
        {big.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`wpk-tab-${t.key}`}
            aria-selected={open === t.key}
            aria-controls={`wpk-pane-${t.key}`}
            className={`wpk-stat${t.tone && t.n ? ` is-${t.tone}` : ""}`}
            onClick={() => onOpen(t.key)}
          >
            {t.n === undefined || t.n === null ? <span className="wpk-stat-n is-word">{t.sub ?? "Not known"}</span> : <span className="wpk-stat-n w-num">{t.n.toLocaleString("en-US")}</span>}
            <span className="wpk-stat-k">{t.label}</span>
          </button>
        ))}
      </div>
      {small.length > 0 && (
        <div className="wpk-stats-more">
          {small.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`wpk-tab-${t.key}`}
              aria-selected={open === t.key}
              aria-controls={`wpk-pane-${t.key}`}
              className={`wpk-pill${t.tone && t.n ? ` is-${t.tone}` : ""}`}
              onClick={() => onOpen(t.key)}
            >
              {t.label} {t.n === undefined || t.n === null ? <span className="wpk-pill-n">{t.sub ?? "Not known"}</span> : <span className="wpk-pill-n w-num">{t.n.toLocaleString("en-US")}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TabPane({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`wpk-pane-${k}`} aria-labelledby={`wpk-tab-${k}`} className="wpk-pane">
      {children}
    </div>
  );
}

/** A small row of choices where one is on, such as 7 days, 1 month, All time. */
export function Seg<K extends string>({ options, value, onChange, label }: { options: { key: K; label: string; n?: number }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div className="wpk-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
          {o.label}
          {o.n !== undefined && <span className="w-num">{o.n.toLocaleString("en-US")}</span>}
        </button>
      ))}
    </div>
  );
}

/** A search box. Filtering happens as the person types; nothing is sent anywhere. */
export function Search({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder: string }) {
  return (
    <label className="wpk-search">
      <span className="w-sr">{label}</span>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4" />
      </svg>
      <input type="search" value={value} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
