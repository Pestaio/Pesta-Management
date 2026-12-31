"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addToResidentRequest } from "@/lib/world/actions";
import { ShowMike, type MikeFile } from "./ShowMike";

// Add more to a request already sent, like writing back to a person: one tap opens the box, Send adds the words and
// photos to the same request, and the story above shows them at once. The agent who has it sees them in the console.

export function AddMore({ refKey, asResident, textOnly = false }: { refKey: string; asResident: string; textOnly?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<MikeFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const sending = useRef(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const ready = files.filter((f) => f.state === "ready" && f.id);
  const getting = files.some((f) => f.state === "getting");

  const send = async () => {
    // One tap sends once: a second tap while it is on its way does nothing.
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const r = await addToResidentRequest(asResident, refKey, text, ready.map((f) => f.id!)).catch(() => ({ ok: false as const, problem: "That did not go through. Try again in a moment." }));
    setBusy(false);
    sending.current = false;
    if (!r.ok) {
      setProblem(r.problem);
      boxRef.current?.focus();
      return;
    }
    for (const f of files) URL.revokeObjectURL(f.preview);
    setFiles([]);
    setText("");
    setOpen(false);
    setSaid(r.value.done);
    router.refresh();
  };

  if (!open)
    return (
      <div className="wr-more">
        {said && (
          <p className="wn-done wr-said" role="status">
            {said}
          </p>
        )}
        <button
          type="button"
          className="wr-more-btn"
          onClick={() => {
            setSaid(null);
            setOpen(true);
            requestAnimationFrame(() => boxRef.current?.focus());
          }}
        >
          Add more
        </button>
      </div>
    );

  return (
    <form
      className="wr-more wr-write"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label className="wr-text">
        <span>What do you want to add?</span>
        <textarea ref={boxRef} rows={2} maxLength={600} value={text} readOnly={busy} placeholder="Write here" onChange={(e) => setText(e.target.value)} aria-invalid={problem ? true : undefined} />
      </label>
      {!textOnly && <ShowMike asResident={asResident} files={files} setFiles={setFiles} disabled={busy} to={null} />}
      {problem && <p className="wa-problem">{problem}</p>}
      <div className="wr-btns">
        <button type="submit" className="wn-give wr-send" disabled={busy || getting || (text.trim().length === 0 && ready.length === 0)}>
          {busy ? "Sending..." : getting ? "Getting the photo ready..." : "Send"}
        </button>
        <button type="button" className="wr-callbtn" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}
