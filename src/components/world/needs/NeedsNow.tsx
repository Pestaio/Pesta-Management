"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { actOnBill, actOnShowing, approveBills, assignJob, loadNeeds, loadNeedsAsHq, nudgeVendor } from "@/lib/world/actions";
import { amount } from "@/lib/world/dates";
import { NEED_ORDER, type Assignee, type NeedItem, type NeedKind } from "@/lib/world/model";
import type { Loaded } from "@/lib/world/source";
import { fmt } from "../board/words";
import { openBuilding } from "../card/url";
import { useSaving } from "../kit/use-saving";

// Needs you now: a whole portfolio boiled down to what a person has to do, so even a kid can run it.
// Big numbered tiles, one group at a time, one sentence per item, one button to go there.

export const NEED_GROUP: Record<NeedKind, { label: string; hint: string }> = {
  emergency: { label: "Emergencies", hint: "The agents are handling these. Keep an eye on them." },
  nobodyOnIt: { label: "Jobs nobody has", hint: "Pick who fixes each one." },
  noNews: { label: "No news from the vendor", hint: "Nobody has moved these jobs in days. Ask for an update, and the agents send it by text and email." },
  showing: { label: "Showings nobody can do", hint: "Sarah could not book these. Pick who shows each home, and Sarah books it in their calendar." },
  landlordOk: { label: "Waiting for a landlord", hint: "A landlord has to say yes to the cost. Tap once they have." },
  billToOk: { label: "Bills to OK", hint: "Vendors finished these jobs and sent a bill. OK the ones that look right." },
  billToPay: { label: "Bills to pay", hint: "Pay these from your bank or PMS, then tap It's paid. The agents tell the vendor." },
  rentOwed: { label: "Rent not paid", hint: "Buildings with homes that still owe this month." },
  noBuilding: { label: "No building found", hint: "Requests we could not match to a building." },
};
const PAGE = 8;

/** boardHref: on a screen without building cards (the map), Open goes to the board with the card open. */
/** hqOrg: Pesta HQ is looking, read only. Everything shows; nothing can be given, OKed or marked paid. */
export function NeedsNow({ managerId, managerName, boardHref, hqOrg }: { managerId: string; managerName: string; boardHref?: string; hqOrg?: string }) {
  const readOnly = hqOrg !== undefined;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ managerId: string; value: Loaded<NeedItem[]> } | null>(null);
  const [group, setGroup] = useState<NeedKind | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [done, setDone] = useState("");
  const doneRef = useRef<HTMLParagraphElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);

  const refresh = useCallback(() => {
    return (hqOrg !== undefined ? loadNeedsAsHq(hqOrg, managerId) : loadNeeds(managerId)).then(
      (value) => {
        setData({ managerId, value });
        // The board's pins and health read the same list: tell it to look again, so an action shows at once.
        window.dispatchEvent(new Event("w-needs"));
      },
      () => setData({ managerId, value: { ok: false, missing: "The list could not be loaded. Try again in a moment." } }),
    );
  }, [managerId, hqOrg]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Anything that asks for "Needs you now" (the w-open-needs event) opens this list where it is, at the top of the screen.
  useEffect(() => {
    const f = () => {
      refresh();
      setOpen(true);
    };
    window.addEventListener("w-open-needs", f);
    return () => window.removeEventListener("w-open-needs", f);
  }, [refresh]);

  // Another screen (Leasing) acted on something that may be in this list: read it again.
  useEffect(() => {
    const f = (e: Event) => (e as CustomEvent).detail !== "needs" && refresh();
    window.addEventListener("w-acted", f);
    return () => window.removeEventListener("w-acted", f);
  }, [refresh]);

  useEffect(() => {
    if (open) headRef.current?.focus();
  }, [open]);

  const d = data?.managerId === managerId ? data.value : null;
  const items = d?.ok ? d.value : [];
  const count = (k: NeedKind) => items.filter((n) => n.kind === k).length;
  const groups = NEED_ORDER.filter((k) => k !== "noBuilding" || count(k) > 0);
  const active = group && count(group) > 0 ? group : (groups.find((k) => count(k) > 0) ?? null);
  const list = active ? items.filter((n) => n.kind === active) : [];

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="wt-btn wn-button"
        aria-expanded={open}
        aria-controls="wn-panel"
        onClick={() => {
          if (!open) refresh();
          setOpen(!open);
        }}
      >
        Needs you now
        {d?.ok && <span className={`wn-badge w-num${count("emergency") > 0 ? " is-alarm" : ""}`}>{fmt(items.length)}</span>}
      </button>

      <section
        id="wn-panel"
        className="wn"
        hidden={!open}
        aria-labelledby="wn-title"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            close();
          }
        }}
      >
        <header className="wn-head">
          <div>
            <h2 id="wn-title" ref={headRef} tabIndex={-1} className="w-head">
              Needs you now
            </h2>
            <p className="wn-for">{managerName}</p>
          </div>
          <button type="button" className="wk-x" onClick={close} aria-label="Close Needs you now">
            ×
          </button>
        </header>

        {!d && (
          <p className="wk-note" role="status">
            Looking through the town
          </p>
        )}
        {d && !d.ok && <p className="wk-note">{d.missing}</p>}
        {d?.ok && items.length === 0 && (
          <p className="wn-clear">
            <b>All clear.</b> Nothing needs you right now.
          </p>
        )}

        {d?.ok && items.length > 0 && (
          <>
            <div className="wn-tiles" role="group" aria-label="Pick what to look at">
              {groups.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`wn-tile wn-${k}`}
                  aria-pressed={active === k}
                  disabled={count(k) === 0}
                  onClick={() => {
                    setGroup(k);
                    setShown(PAGE);
                  }}
                >
                  <span className="wn-num w-num">{fmt(count(k))}</span>
                  <span className="wn-label">{NEED_GROUP[k].label}</span>
                </button>
              ))}
            </div>

            {active && (
              <div className="wn-list" aria-live="polite">
                <p className="wn-hint">{NEED_GROUP[active].hint}</p>
                {active === "billToOk" && list.length >= 2 && !readOnly && (
                  <BulkOk
                    key={list.length}
                    managerId={managerId}
                    bills={list}
                    onDone={(words) => {
                      // The bills went to Bills to pay: go there with them, and say what happened once the list is back.
                      setDone(words);
                      setGroup("billToPay");
                      setShown(PAGE);
                      refresh().then(() => requestAnimationFrame(() => doneRef.current?.focus()));
                    }}
                  />
                )}
                {done && (
                  <p ref={doneRef} tabIndex={-1} className="wn-done" role="status">
                    {done}
                  </p>
                )}
                <ul>
                  {list.slice(0, shown).map((n) => (
                    <NeedRow
                      key={n.id}
                      need={n}
                      managerId={managerId}
                      readOnly={readOnly}
                      onOpen={() => {
                        // One thing at a time: the list steps aside for the building, and comes back as it was.
                        setOpen(false);
                        if (boardHref) router.push(`${boardHref}${boardHref.includes("?") ? "&" : "?"}b=${encodeURIComponent(n.buildingId!)}`);
                        else openBuilding(n.buildingId!);
                      }}
                      onDone={(words) => {
                        setData((cur) => (cur && cur.value.ok ? { ...cur, value: { ok: true, value: cur.value.value.filter((x) => x.id !== n.id) } } : cur));
                        setDone(words);
                        requestAnimationFrame(() => doneRef.current?.focus());
                        window.dispatchEvent(new CustomEvent("w-acted", { detail: "needs" }));
                        // A bill the office OKed moves on to Bills to pay: read the list again so the tiles count it.
                        if (n.act?.action !== "paid") refresh().then(() => requestAnimationFrame(() => doneRef.current?.focus()));
                      }}
                    />
                  ))}
                </ul>
                {list.length > shown && (
                  <button type="button" className="wk-more" onClick={() => setShown(shown + PAGE * 2)}>
                    Show more ({fmt(list.length - shown)} left)
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}

/**
 * OK every bill in Bills to OK at once. Two taps, never one: the first says how many and how much, the second does it.
 * Every bill here is already within its landlord's limit; bills over a limit are in Waiting for a landlord.
 */
function BulkOk({ managerId, bills, onDone }: { managerId: string; bills: NeedItem[]; onDone: (words: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const askRef = useRef<HTMLParagraphElement>(null);
  const total = bills.reduce((a, n) => a + (n.act?.amount ?? 0), 0);
  const n = bills.length;

  useEffect(() => {
    if (asking) askRef.current?.focus();
  }, [asking]);

  const go = async () => {
    setBusy(true);
    setProblem("");
    const r = await approveBills(managerId, bills.map((b) => b.id)).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(false);
    if (!r.ok) return setProblem(r.problem);
    const { approved, skipped } = r.value;
    const moved = skipped === 0 ? "" : ` ${fmt(skipped)} ${skipped === 1 ? "bill had" : "bills had"} already moved on.`;
    onDone(approved === 0 ? `Nothing to OK.${moved}` : `OK. ${fmt(approved)} ${approved === 1 ? "bill" : "bills"} for ${amount(r.value.amount)} ${approved === 1 ? "is" : "are"} ready to pay.${moved}`);
    setAsking(false);
  };

  if (!asking) {
    return (
      <button type="button" className="wn-bulk" onClick={() => setAsking(true)}>
        OK all {fmt(n)} bills
        <small>
          <span className="w-num">{amount(total)}</span> in all. Each one is within its landlord&apos;s limit.
        </small>
      </button>
    );
  }
  return (
    <div className="wn-confirm" role="group" aria-labelledby="wn-ask">
      <p id="wn-ask" ref={askRef} tabIndex={-1}>
        OK {fmt(n)} bills for <span className="w-num">{amount(total)}</span>? They move to Bills to pay.
      </p>
      <div className="wn-confirm-row">
        <button type="button" className="wn-give" disabled={busy} onClick={go}>
          {busy ? "Working on it" : `Yes, OK all ${fmt(n)}`}
        </button>
        <button type="button" className="wn-other" disabled={busy} onClick={() => setAsking(false)}>
          Not now
        </button>
      </div>
      {problem && <p className="wa-problem">{problem}</p>}
    </div>
  );
}

/** One item: what is wrong, and the one thing to do. A job nobody has gets its best choice as one big button; a bill, its next step. */
function NeedRow({ need: n, managerId, readOnly, onOpen, onDone }: { need: NeedItem; managerId: string; readOnly: boolean; onOpen: () => void; onDone: (words: string) => void }) {
  const [more, setMore] = useState(false);
  const save = useSaving(n);
  const busy = save.busy;
  const [problem, setProblem] = useState("");
  const choices = (n.kind === "nobodyOnIt" || n.kind === "showing") && !readOnly ? (n.choices ?? []) : [];
  const can = readOnly ? null : n.act;

  const give = async (c: Assignee) => {
    save.begin();
    setProblem("");
    const failed = () => ({ ok: false as const, problem: "That did not go through. Try again in a moment." });
    if (n.kind === "showing") {
      const r = await actOnShowing(managerId, n.id, "give", c.name).catch(failed);
      if (!r.ok) {
        save.failed();
        return setProblem(r.problem);
      }
      save.saved();
      return onDone(r.value.done);
    }
    const r = await assignJob(managerId, n.id, { name: c.name, role: c.role }).catch(failed);
    if (!r.ok) {
      save.failed();
      return setProblem(r.problem);
    }
    save.saved();
    onDone(`${r.value.name} will fix it. The agents send them the job.`);
  };

  const act = async () => {
    if (!n.act) return;
    save.begin();
    setProblem("");
    const action = n.act.action;
    const failed = () => ({ ok: false as const, problem: "That did not go through. Try again in a moment." });
    const r = action === "nudge" ? await nudgeVendor(managerId, n.id).catch(failed) : await actOnBill(managerId, n.id, action).catch(failed);
    if (!r.ok) {
      save.failed();
      return setProblem(r.problem);
    }
    save.saved();
    onDone(r.value.done);
  };

  return (
    <li className={`wn-item wn-${n.kind}${choices.length || can ? " has-pick" : ""}`}>
      <div className="wn-row">
        <div className="wn-text">
          <b>{n.address ?? "No building yet"}</b>
          <span>{n.what}</span>
          <span className="wn-since w-num">{n.since}</span>
        </div>
        {n.buildingId && (
          <button type="button" className={choices.length || can ? "wn-open" : "wn-go"} aria-label={`Open ${n.address}`} onClick={onOpen}>
            Open
          </button>
        )}
      </div>
      {choices.length > 0 && (
        <div className="wn-pick">
          <button type="button" className="wn-give" disabled={busy} onClick={() => give(choices[0])}>
            {choices[0].label ?? `Give it to ${choices[0].name}`}
            <small>{choices[0].note}</small>
          </button>
          {choices.length > 1 && (
            <button type="button" className="wn-other" aria-expanded={more} disabled={busy} onClick={() => setMore(!more)}>
              {more ? "Fewer choices" : "Someone else"}
            </button>
          )}
          {more &&
            choices.slice(1).map((c) => (
              <button key={c.name} type="button" className="wn-give is-second" disabled={busy} onClick={() => give(c)}>
                {c.label ?? `Give it to ${c.name}`}
                <small>{c.note}</small>
              </button>
            ))}
          {problem && <p className="wa-problem">{problem}</p>}
        </div>
      )}
      {can && (
        <div className="wn-pick">
          <button type="button" className={`wn-give wn-act-${can.action}`} disabled={busy} onClick={act}>
            {can.label}
            <small>{can.note}</small>
          </button>
          {problem && <p className="wa-problem">{problem}</p>}
        </div>
      )}
    </li>
  );
}
