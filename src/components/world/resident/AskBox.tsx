"use client";

import type React from "react";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { askAsResident } from "@/lib/world/actions";
import type { ResidentAskKind } from "@/lib/world/model";
import { whoAnswers, type AgentNames } from "./names";

// Under the agents in Talk to us now: a quiet line to write instead, and to report an emergency in writing. What they write goes to the
// agents through the console; World itself answers nobody, calls nobody and texts nobody.

const ABOUT: { kind: Exclude<ResidentAskKind, "emergency">; label: string; hint: string }[] = [
  { kind: "fix", label: "A repair or a lockout", hint: "What is broken, and where in your home? Locked out? Say which door." },
  { kind: "rent", label: "Rent or my lease", hint: "What would you like to know?" },
  { kind: "other", label: "Something else", hint: "How can we help?" },
];

export function AskBox({ asResident, afterHours, names }: { asResident: string; afterHours: string | null; names: AgentNames }) {
  const router = useRouter();
  const [open, setOpen] = useState<"ask" | "emergency" | null>(null);
  const [about, setAbout] = useState<Exclude<ResidentAskKind, "emergency">>("fix");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<{ n: number; text: string } | null>(null);
  const saidRef = useRef<HTMLParagraphElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (said) saidRef.current?.focus();
  }, [said]);
  useEffect(() => {
    if (open) boxRef.current?.focus();
  }, [open]);
  // The big buttons at the top of the portal open this box at the right question.
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const f = (e: Event) => {
      const kind = (e as CustomEvent<ResidentAskKind>).detail;
      if (kind === "emergency") setOpen("emergency");
      else {
        setAbout(kind);
        setOpen("ask");
      }
      setProblem(null);
      setSaid(null);
      sectionRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    };
    window.addEventListener("w-ask", f);
    return () => window.removeEventListener("w-ask", f);
  }, []);

  const start = (which: "ask" | "emergency") => {
    setOpen(which);
    setProblem(null);
    setSaid(null);
  };
  const send = async (kind: ResidentAskKind) => {
    setBusy(true);
    setProblem(null);
    const r = await askAsResident(asResident, kind, text).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(false);
    if (!r.ok) {
      setProblem(r.problem);
      boxRef.current?.focus();
      return;
    }
    setText("");
    setOpen(null);
    setSaid((cur) => ({ n: (cur?.n ?? 0) + 1, text: r.value.done }));
    router.refresh();
  };
  const hint = ABOUT.find((a) => a.kind === about)!.hint;

  return (
    <div ref={sectionRef as React.RefObject<HTMLDivElement>} id="wr-ask" className="wr-ask" role="region" aria-label="Ask for something">
      {said && (
        <p ref={saidRef} key={said.n} tabIndex={-1} className="wn-done wr-said" role="status">
          {said.text}
        </p>
      )}
      {open === null && (
        <p className="wr-quiet-row">
          <span>Rather write?</span>
          <button type="button" className="wr-quiet" onClick={() => start("ask")} aria-expanded={false}>
            Ask for something
          </button>
          <button type="button" className="wr-quiet is-sos" onClick={() => start("emergency")} aria-expanded={false}>
            Emergency
          </button>
        </p>
      )}
      {open === "ask" && (
        <form
          className="wr-form"
          onSubmit={(e) => {
            e.preventDefault();
            void send(about);
          }}
        >
          <fieldset className="wr-about">
            <legend>What is it about?</legend>
            {ABOUT.map((a) => (
              <label key={a.kind} className={about === a.kind ? "is-on" : ""}>
                <input type="radio" name="about" value={a.kind} checked={about === a.kind} onChange={() => setAbout(a.kind)} />
                {a.label}
              </label>
            ))}
          </fieldset>
          <label className="wr-text">
            <span>{hint}</span>
            <textarea ref={boxRef} rows={4} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={problem ? true : undefined} />
          </label>
          <p className="wr-note">Never write a card or bank number, a password or a door code here.</p>
          {problem && <p className="wa-problem">{problem}</p>}
          <button type="submit" className="wn-give wr-send" disabled={busy || text.trim().length === 0}>
            {busy ? "Sending..." : whoAnswers(about, names) ? `Send to ${whoAnswers(about, names)}` : "Send"}
          </button>
          <button type="button" className="wn-other" onClick={() => setOpen(null)} disabled={busy}>
            Not now
          </button>
        </form>
      )}

      {open === "emergency" && (
        <form
          className="wr-form wr-sosform"
          onSubmit={(e) => {
            e.preventDefault();
            void send("emergency");
          }}
        >
          <p className="wr-911">
            <b>If anyone is in danger, or you see fire or smell gas, leave and call 911 now.</b>
          </p>
          {afterHours ? (
            <p className="wr-line">
              Then call the after-hours line: <a href={`tel:${afterHours.replace(/[^\d+]/g, "")}`} className="w-num">{afterHours}</a>. {names.urgent ? `${names.urgent}, agent,` : "An agent"} answers day or night.
            </p>
          ) : (
            <p className="wr-line">The after-hours number is not in this data yet. Tell {names.urgent ?? "us"} here to get a call back.</p>
          )}
          <label className="wr-text">
            <span>What is happening?</span>
            <textarea ref={boxRef} rows={3} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={problem ? true : undefined} />
          </label>
          {problem && <p className="wa-problem">{problem}</p>}
          <button type="submit" className="wr-sos" disabled={busy || text.trim().length === 0}>
            {busy ? "Sending..." : names.urgent ? `Send to ${names.urgent} now` : "Send now"}
          </button>
          <button type="button" className="wn-other" onClick={() => setOpen(null)} disabled={busy}>
            Not an emergency
          </button>
        </form>
      )}
    </div>
  );
}
