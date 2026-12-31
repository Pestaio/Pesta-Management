"use client";

import type { ResidentAskKind } from "@/lib/world/model";
import type { AgentNames } from "./names";
import { whose } from "@/lib/world/model";

// The four big buttons at the top of the resident portal: the things residents come for, one tap each.

const ask = (kind: ResidentAskKind) => window.dispatchEvent(new CustomEvent("w-ask", { detail: kind }));

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

export function QuickActions({ payUrl, owe, company, names }: { payUrl: string | null; owe: boolean; company: string; names: AgentNames }) {
  return (
    <nav className="wx-quick" aria-label="What do you need?">
      {payUrl ? (
        <a className={`wx-q is-pay${owe ? " is-due" : ""}`} href={payUrl} rel="noopener noreferrer" target="_blank">
          <Icon d="M3 7h18v10H3zM3 11h18M7 15h3" />
          <b>Pay rent</b>
          <small>On {whose(company)} page</small>
        </a>
      ) : (
        <a className="wx-q is-pay" href="#wr-rent">
          <Icon d="M3 7h18v10H3zM3 11h18M7 15h3" />
          <b>My rent</b>
          <small>What is paid and due</small>
        </a>
      )}
      <button type="button" className="wx-q is-fix" onClick={() => ask("fix")}>
        <Icon d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />
        <b>Fix something</b>
        <small>{names.urgent ? `${names.urgent} sends help` : "We send help"}</small>
      </button>
      <button type="button" className="wx-q is-talk" onClick={() => window.dispatchEvent(new Event("w-talk"))}>
        <Icon d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12zM8 11h.01M12 11h.01M16 11h.01" />
        <b>Talk to us</b>
        <small>Day or night</small>
      </button>
      <button type="button" className="wx-q is-sos" onClick={() => ask("emergency")}>
        <Icon d="M12 3l9 16H3zM12 10v4M12 17h.01" />
        <b>Emergency</b>
        <small>{names.urgent ? `${names.urgent}, right now` : "Right now"}</small>
      </button>
    </nav>
  );
}
