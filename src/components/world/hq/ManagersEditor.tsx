"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCompanyManagers } from "@/lib/world/actions";

// Pesta HQ: the Pesta team says once who manages a client company, a name and a title each. Saved in World, never in the
// code. Same steps as the showing team on the Leasing page: add one person, or take one off.

type Manager = { name: string; title: string | null };

export function ManagersEditor({ slug, company, managers }: { slug: string; company: string; managers: Manager[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [said, setSaid] = useState("");
  const [busy, start] = useTransition();
  const save = (next: Manager[], done: string, after?: () => void) =>
    start(async () => {
      setSaid("Saving…");
      const r = await saveCompanyManagers(slug, next).catch(() => null);
      if (!r) return setSaid("That did not save. Check your internet and try again.");
      if (!r.ok) return setSaid(r.problem);
      after?.();
      setSaid(done);
      router.refresh();
    });
  const ids = { name: `whm-n-${slug}`, title: `whm-t-${slug}` };
  return (
    <details className="wls-else wlt-edit whm">
      <summary>{managers.length ? "Change who manages" : "Add who manages"}</summary>
      {managers.length > 0 && (
        <ul className="wlt-edit-list">
          {managers.map((m) => (
            <li key={m.name}>
              <b>{m.name}</b>
              {m.title && <span>{m.title}</span>}
              <button type="button" className="wls-step is-quiet" disabled={busy} onClick={() => save(managers.filter((x) => x.name !== m.name), `Saved: ${m.name} taken off.`)}>
                Take off
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="whm-add"
        onSubmit={(e) => {
          e.preventDefault();
          const who = name.trim();
          if (!who) return setSaid("Write the name first.");
          save([...managers, { name: who, title: title.trim() || null }], `Saved: ${who} manages ${company}.`, () => {
            setName("");
            setTitle("");
          });
        }}
      >
        <label htmlFor={ids.name}>Name</label>
        <input id={ids.name} className="wls-in" value={name} maxLength={80} autoComplete="off" placeholder="Their name" onChange={(e) => setName(e.target.value)} />
        <label htmlFor={ids.title}>Title</label>
        <input id={ids.title} className="wls-in" value={title} maxLength={40} autoComplete="off" placeholder="Broker, CEO" onChange={(e) => setTitle(e.target.value)} />
        <button type="submit" className="wls-save" disabled={busy}>Add</button>
      </form>
      <p className="wls-up-said" role="status">{said}</p>
    </details>
  );
}
