"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { changeAccess, newPortalLink, type LinkToSend } from "@/lib/world/actions";
import { useSaving } from "../kit/use-saving";
import { whose, type AccessChange, type AccessState, type PortalKind } from "@/lib/world/model";

// The one next step for one person: give access, take back the invite, turn it off, or give it again. Turning off takes
// two taps, because the person loses their portal at once; everything else is one tap. With sign-in links on, giving
// access shows the person's one-time link here, once, to send from the PM's own phone; World sends nothing.

export function AccessButton({ managerId, portal, id, name, state, closed, links }: { managerId: string; portal: PortalKind; id: string; name: string; state: AccessState; closed: boolean; links: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const save = useSaving(state);
  const busy = save.busy;
  const [said, setSaid] = useState<{ n: number; text: string; bad: boolean; link: LinkToSend | null } | null>(null);
  const saidRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (said) saidRef.current?.focus();
  }, [said]);

  const go = async (change: AccessChange | "relink") => {
    save.begin();
    const r = await (change === "relink" ? newPortalLink(managerId, portal, id) : changeAccess(managerId, portal, id, change)).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    if (r.ok && change !== "relink") save.saved();
    else save.failed();
    setAsking(false);
    setSaid((cur) => ({ n: (cur?.n ?? 0) + 1, text: r.ok ? r.value.done : r.problem, bad: !r.ok, link: r.ok ? r.value.link : null }));
    router.refresh();
  };

  let button: React.ReactNode = null;
  if (asking) {
    button = (
      <span className="wp-ask">
        <span>Turn off {whose(name)} access now?</span>
        <button type="button" className="wn-give wh-off" disabled={busy} onClick={() => go("off")}>
          Yes, turn it off
        </button>
        <button type="button" className="wn-other" disabled={busy} onClick={() => setAsking(false)}>
          Keep it on
        </button>
      </span>
    );
  } else if (state === "active") {
    button = (
      <button type="button" className="wp-btn" disabled={busy} onClick={() => setAsking(true)} aria-label={`Turn off ${whose(name)} access`}>
        Turn off
      </button>
    );
  } else if (state === "invited") {
    button = (
      <span className="wp-two">
        {links && !said?.link && (
          <button type="button" className="wp-btn" disabled={busy} onClick={() => go("relink")} aria-label={`Make a new sign-in link for ${name}`}>
            New link
          </button>
        )}
        <button type="button" className="wp-btn" disabled={busy} onClick={() => go("cancel")} aria-label={`Take back the invite for ${name}`}>
          Take back the invite
        </button>
      </span>
    );
  } else if (!closed) {
    button = (
      <button type="button" className="wp-btn is-go" disabled={busy} onClick={() => go("invite")} aria-label={`${state === "off" ? "Give access again to" : "Give access to"} ${name}`}>
        {state === "off" ? "Give access again" : "Give access"}
      </button>
    );
  }

  return (
    <>
      {button}
      {said && (
        <p ref={saidRef} key={said.n} tabIndex={-1} className={`wp-said ${said.bad ? "wa-problem" : "wn-done"}`} role="status">
          {said.text}
        </p>
      )}
      {said?.link && state === "invited" && <SendLink link={said.link} />}
    </>
  );
}

const THEIRS: Record<PortalKind, string> = { landlord: "their own buildings", vendor: "their own jobs and bills", resident: "their own home" };

/** The link, once: one big button to send it from this phone (text, email, chat), and Copy. */
function SendLink({ link }: { link: LinkToSend }) {
  const [copied, setCopied] = useState<string | null>(null);
  const text = `Hi ${link.name}, here is your own Pesta portal link. Tap it to open your portal on your phone. It works once.`;
  const copy = async (then: string) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(then);
    } catch {
      setCopied("Press and hold the link above to copy it.");
    }
  };
  const send = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Your Pesta portal", text, url: link.url });
        setCopied("Sent. When they tap it, their portal opens.");
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await copy(`Copied. Paste it in a text or email to ${link.name}.`);
  };
  return (
    <div className="wp-link" role="group" aria-label={`Sign-in link for ${link.name}`}>
      <p>
        It opens only {THEIRS[link.portal]}, works once, and stops in <span className="w-num">{link.days}</span> days.
      </p>
      <input className="wp-url" readOnly value={link.url} aria-label={`Sign-in link for ${link.name}`} onFocus={(e) => e.currentTarget.select()} />
      <span className="wp-two">
        <button type="button" className="wp-btn is-go" onClick={send}>
          Send the link
        </button>
        <button type="button" className="wp-btn" onClick={() => copy("Copied.")}>
          Copy
        </button>
      </span>
      {copied && (
        <p className="wp-said wn-done" role="status">
          {copied}
        </p>
      )}
    </div>
  );
}
