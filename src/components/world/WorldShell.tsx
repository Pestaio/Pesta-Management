"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AddButtons } from "./add/AddButtons";
import { signOut } from "@/lib/world/sign-in-actions";
import { CLIENT_KEYS, withPm, type MenuLinks } from "./menu-links";
import { SignOutForm } from "./sign-in/SignOutForm";
import { ThemeToggle, type ThemeChoice } from "./ThemeToggle";

// The office's main menu: always on the left on a wide screen, behind a Menu button on a phone.
// Same places, same order, on every office screen, so a property manager always knows where things are.

type Item = { key: keyof MenuLinks; path: string; label: string; icon: React.ReactNode };

const I = (d: string) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

const ITEMS: Item[] = [
  { key: "board", path: "/world", label: "Town board", icon: I("M3 12l9-5 9 5-9 5-9-5zM3 12v3l9 5 9-5v-3") },
  { key: "conversations", path: "/world/conversations", label: "Conversations", icon: I("M4 5h16v11H9l-5 4zM8 9h8M8 12h5") },
  { key: "results", path: "/world/results", label: "Performance", icon: I("M4 20V10M10 20V4M16 20v-7M21 20H3") },
  { key: "reports", path: "/world/reports", label: "Reports", icon: I("M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6M10 9h2") },
  { key: "landlords", path: "/world/landlords", label: "Landlords", icon: I("M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6") },
  { key: "list", path: "/world/list", label: "Properties", icon: I("M4 21V8l8-5 8 5v13M9 21v-6h6v6M4 21h16") },
  { key: "residents", path: "/world/residents", label: "Residents", icon: I("M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.5a3.5 3.5 0 010 6.5M18 14.8c2 .6 3.5 2.3 3.5 5.2") },
  { key: "repairs", path: "/world/repairs", label: "Repairs", icon: I("M14.7 6.3a4 4 0 00-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 005.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z") },
  { key: "emergency", path: "/world/emergency", label: "Emergency calls", icon: I("M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2zM15 3v4M17 5h-4") },
  { key: "rent", path: "/world/rent", label: "Rent", icon: I("M3 7h18v10H3zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6 10v4M18 10v4") },
  { key: "leasing", path: "/world/leasing", label: "Leasing", icon: I("M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4") },
  { key: "vendors", path: "/world/vendors", label: "Vendors", icon: I("M3 9l1.5-5h15L21 9M3 9h18M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0M5 12v8h14v-8M10 20v-5h4v5") },
  { key: "map", path: "/world/map", label: "Map", icon: I("M12 21s-7-6.2-7-11.5A7 7 0 0112 2.5a7 7 0 017 7C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z") },
  { key: "people", path: "/world/people", label: "People with access", icon: I("M15 7a4 4 0 11-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0115 7z") },
];

const SLIM_KEY = "w-menu-slim";
const ORG_KEY = "w-open-company";

function readSlim() {
  try {
    return localStorage.getItem(SLIM_KEY) === "1";
  } catch {
    return false; // Storage is off: the menu starts open.
  }
}

function onSlimChange(cb: () => void) {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

const PORTALS = [
  { href: "/world/landlord", label: "Landlord portal" },
  { href: "/world/vendor", label: "Vendor portal" },
  { href: "/world/resident", label: "Resident portal" },
];

/** company: a real client's World (office-company.ts). Its name sits at the top of the menu, with the way back to Pesta
 *  HQ for the Pesta team, or Sign out for the client itself. */
export function WorldShell({ links, theme, add, company = null, children }: { links: MenuLinks; theme: ThemeChoice; add?: { managerId: string; landlords: { id: string; name: string }[] }; company?: { id: string; name: string; own: boolean } | null; children: React.ReactNode }) {
  const ghost = (it: Item) => !!company && !CLIENT_KEYS.includes(it.key);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const menu = useRef<HTMLElement>(null);
  // The manager whose town this is, from the board's own link: the portals lead back to it.
  const pm = new URLSearchParams(links.board.split("?")[1] ?? "").get("pm");
  // The header's Menu button (phones) asks for the menu with an event, so the header can stay on the server.
  useEffect(() => {
    const toggle = () => setOpen((o) => !o);
    window.addEventListener("w-menu", toggle);
    return () => window.removeEventListener("w-menu", toggle);
  }, []);
  useEffect(() => {
    if (!open) return;
    // Phones: the keyboard goes into the menu, and back to the Menu button when it closes.
    const box = menu.current;
    box?.querySelector<HTMLElement>(".wsh-brand")?.focus({ preventScroll: true });
    // Escape in "Add a building" closes that card, not the menu under it.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const at = document.activeElement;
      if (!at || at === document.body || box?.contains(at)) document.querySelector<HTMLElement>(".wsh-menu-btn")?.focus({ preventScroll: true });
    };
  }, [open]);
  // The company the Pesta team has open is the same for every tab of the browser. When another tab opens a different one,
  // this page would show one company and save to the other, so it moves to the company that is open now.
  const org = company?.id ?? "demo";
  useEffect(() => {
    try {
      localStorage.setItem(ORG_KEY, org);
    } catch {
      return; // Storage is off: nothing to compare.
    }
    const check = () => {
      let now: string | null = null;
      try {
        now = localStorage.getItem(ORG_KEY);
      } catch {}
      if (now && now !== org) window.location.replace("/world");
    };
    window.addEventListener("storage", check);
    window.addEventListener("pageshow", check);
    return () => {
      window.removeEventListener("storage", check);
      window.removeEventListener("pageshow", check);
    };
  }, [org]);
  // Wide screens: the menu can shrink to a slim rail of icons, for more room. Remembered on this device.
  const stored = useSyncExternalStore(onSlimChange, readSlim, () => false);
  const [forced, setForced] = useState<boolean | null>(null);
  const slim = forced ?? stored;
  const toggleSlim = () => {
    const next = !slim;
    setForced(next);
    try {
      localStorage.setItem(SLIM_KEY, next ? "1" : "0");
    } catch {
      // Storage is off: it still works until the page changes.
    }
  };
  const close = () => setOpen(false);
  return (
    <div className={`wsh${open ? " is-open" : ""}${slim ? " is-slim" : ""}`}>
      <nav ref={menu} className="wsh-menu" id="w-main-menu" aria-label="Main menu">
        <div className="wsh-top">
        <button type="button" className="wsh-slim" onClick={toggleSlim} aria-expanded={!slim} aria-controls="w-main-menu" aria-label={slim ? "Show the whole menu" : "Make the menu smaller"} title={slim ? "Show the whole menu" : "Make the menu smaller"}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {slim ? <path d="M9 6l6 6-6 6" /> : <path d="M15 6l-6 6 6 6" />}
          </svg>
        </button>
        <Link href={links.board} className="wsh-brand" onClick={close}>
          {/* The official Pesta logo, unchanged (public/brand/README.md). The theme picks the light or dark version. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size static brand files */}
          <img className="wt-logo wt-logo-std" src="/brand/pesta-logo-trimmed.png" alt="Pesta" width={91} height={32} />
          {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
          <img className="wt-logo wt-logo-rev" src="/brand/pesta-logo-reversed.png" alt="Pesta" width={91} height={32} />
          <span className="w-play wt-brand-word">World</span>
        </Link>
        </div>
        {company && (
          <p className="wsh-co">
            <b>{company.name}</b>
            <span>{company.own ? "Your World, live from your voice console" : "Live from their voice console"}</span>
          </p>
        )}
        <ul className="wsh-list">
          {ITEMS.map((it) =>
            ghost(it) ? (
              <li key={it.key} className="wsh-ghost" aria-hidden>
                <span title={slim ? it.label : undefined}>
                  {it.icon}
                  <span>{it.label}</span>
                </span>
              </li>
            ) : (
            <li key={it.key}>
              <Link href={links[it.key]} aria-current={path === it.path || (it.key === "board" && path === "/world/real") ? "page" : undefined} onClick={close} title={slim ? it.label : undefined}>
                {it.icon}
                <span>{it.label}</span>
              </Link>
            </li>
            ),
          )}
        </ul>
        {add && !company && (
          <div className="wsh-add">
            <p className="wsh-h">Add</p>
            <AddButtons managerId={add.managerId} landlords={add.landlords} />
          </div>
        )}
        {company ? (
          <ul className="wsh-list wsh-small wsh-co-go">
            <li>
              {company.own ? (
                <SignOutForm action={signOut} label="Sign out" />
              ) : (
                <Link href="/world/hq" onClick={close}>
                  <span>Back to Pesta HQ</span>
                </Link>
              )}
            </li>
          </ul>
        ) : (
        <>
        <p className="wsh-h">Portals</p>
        <ul className="wsh-list wsh-small">
          {PORTALS.map((p) => (
            <li key={p.href}>
              <Link href={withPm(p.href, pm)} aria-current={path === p.href ? "page" : undefined} onClick={close}>
                <span>{p.label}</span>
              </Link>
            </li>
          ))}
          <li>
            <Link href="/world/hq" onClick={close}>
              <span>Pesta HQ</span>
            </Link>
          </li>
        </ul>
        </>
        )}
        <div className="wsh-foot">
          <ThemeToggle initial={theme} />
        </div>
      </nav>
      {open && <div className="wsh-scrim" aria-hidden onClick={close} />}
      <div className="wsh-body">{children}</div>
    </div>
  );
}

/** Phones: opens the main menu. Hidden on wide screens, where the menu is always there. */
export function MenuButton() {
  return (
    <button type="button" className="wt-btn wsh-menu-btn" aria-controls="w-main-menu" aria-label="Menu" onClick={() => window.dispatchEvent(new Event("w-menu"))}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M4 7h16M4 12h16M4 17h16" />
      </svg>
      <span className="wsh-menu-word">Menu</span>
    </button>
  );
}
