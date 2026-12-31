"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { addBuilding, addLandlord, type LandlordChoice } from "@/lib/world/actions";
import { KIND_LABEL, type PropertyKind } from "@/lib/world/model";
import { checkBuilding, HOMES_RANGE, STATES, type BuildingForm } from "@/lib/world/validate";
import { openBuilding } from "../card/url";

// "Add a building" and "Add a landlord". A guided card, one question at a time, checked before it is saved.

type Landlord = { id: string; name: string };

const KINDS: { kind: PropertyKind; hint: string }[] = [
  { kind: "singleFamily", hint: "One home" },
  { kind: "smallMultifamily", hint: "2 to 4 homes" },
  { kind: "townhomes", hint: "A row of homes" },
  { kind: "multifamily", hint: "5 or more homes" },
];

const STEPS = ["Where is it?", "Whose is it?", "What is it?", "Check and add"] as const;
const STEP_FIELDS: string[][] = [["address", "city", "state", "zip"], ["landlord"], ["kind", "homes", "rented", "yearBuilt"], []];

/** busy: a save is on its way, so the card stays until it is known how it went. */
function Modal({ open, busy, onClose, label, children }: { open: boolean; busy: boolean; onClose: () => void; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="wa" aria-label={label} onClose={onClose} onCancel={(e) => (busy ? e.preventDefault() : onClose())}>
      {open && children}
    </dialog>
  );
}

export function AddButtons({ managerId, landlords }: { managerId: string; landlords: Landlord[] }) {
  const [open, setOpen] = useState<"building" | "landlord" | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="wa-buttons">
      <button type="button" className="wt-btn" onClick={() => setOpen("building")}>
        <span aria-hidden>+</span> Add a building
      </button>
      <button type="button" className="wt-btn" onClick={() => setOpen("landlord")}>
        Add a landlord
      </button>
      <p className="wa-done" role="status">{done}</p>
      <Modal open={open === "building"} busy={busy} onClose={() => setOpen(null)} label="Add a building">
        <AddBuilding managerId={managerId} landlords={landlords} onDone={(msg) => { setOpen(null); setDone(msg); }} onCancel={() => setOpen(null)} onBusy={setBusy} />
      </Modal>
      <Modal open={open === "landlord"} busy={busy} onClose={() => setOpen(null)} label="Add a landlord">
        <AddLandlord managerId={managerId} onDone={(msg) => { setOpen(null); setDone(msg); }} onCancel={() => setOpen(null)} onBusy={setBusy} />
      </Modal>
    </div>
  );
}

function AddLandlord({ managerId, onDone, onCancel, onBusy }: { managerId: string; onDone: (msg: string) => void; onCancel: () => void; onBusy: (b: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await addLandlord(managerId, name).catch(() => null);
      if (!r) return setProblem("That did not save. Check your internet and try again.");
      if (!r.ok) return setProblem(r.problem);
      router.refresh();
      onDone(`${r.value.name} is now a landlord in this town.`);
    });
  };
  return (
    <form onSubmit={save} className="wa-form">
      <header className="wa-head">
        <h2 className="w-head">Add a landlord</h2>
        <button type="button" className="wk-x" disabled={busy} onClick={onCancel} aria-label="Close">×</button>
      </header>
      <label className="wa-field">
        <span>Landlord name</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-invalid={!!problem} aria-describedby={problem ? "wa-l-problem" : undefined} autoComplete="organization" />
      </label>
      {problem && <p id="wa-l-problem" className="wa-problem" role="alert">{problem}</p>}
      <div className="wa-nav">
        <button type="button" className="wa-ghost" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="submit" className="wa-go" disabled={busy}>{busy ? "Adding" : "Add the landlord"}</button>
      </div>
    </form>
  );
}

function AddBuilding({ managerId, landlords, onDone, onCancel, onBusy }: { managerId: string; landlords: Landlord[]; onDone: (msg: string) => void; onCancel: () => void; onBusy: (b: boolean) => void }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ address: "", city: "", state: "", zip: "", kind: "" as PropertyKind | "", homes: "1", rented: "0", yearBuilt: "" });
  const [who, setWho] = useState<{ mode: "pick"; id: string } | { mode: "new"; name: string }>({ mode: "pick", id: "" });
  const [problem, setProblem] = useState<{ text: string; field: string } | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  const stepRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => stepRef.current?.focus(), [step]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    if (problem?.field === k) setProblem(null);
  };
  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const form = (): BuildingForm => ({
    address: f.address,
    city: f.city,
    state: f.state,
    zip: f.zip.trim(),
    kind: f.kind,
    homes: f.kind === "singleFamily" ? 1 : num(f.homes),
    rented: num(f.rented),
    yearBuilt: f.yearBuilt.trim() === "" ? null : num(f.yearBuilt),
  });
  const landlordName = who.mode === "new" ? who.name.trim() : (landlords.find((l) => l.id === who.id)?.name ?? "");

  // Check only this step's questions before moving on.
  const checkStep = (): boolean => {
    if (step === 1) {
      if (who.mode === "pick" && !who.id) return fail("Pick a landlord, or add a new one.", "landlord");
      if (who.mode === "new" && who.name.trim().length < 2) return fail("Type the new landlord's name.", "landlord");
      return ok();
    }
    const later = step === 0 ? { kind: "singleFamily", homes: 1, rented: 0, yearBuilt: null } : {};
    const r = checkBuilding({ ...form(), ...later });
    if (!r.ok && STEP_FIELDS[step].includes(r.field)) return fail(r.problem, r.field);
    return ok();
  };
  const fail = (text: string, field: string) => {
    setProblem({ text, field });
    window.setTimeout(() => document.getElementById(`wa-${field}`)?.focus(), 0);
    return false;
  };
  const ok = () => {
    setProblem(null);
    return true;
  };

  const next = (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      if (checkStep()) setStep(step + 1);
      return;
    }
    const choice: LandlordChoice = who.mode === "new" ? { newName: who.name } : { id: who.id };
    start(async () => {
      const r = await addBuilding(managerId, choice, form()).catch(() => null);
      if (!r) return setProblem({ text: "That did not save. Check your internet and try again.", field: "" });
      if (!r.ok) {
        const field = "field" in r && r.field ? r.field : "";
        const back = STEP_FIELDS.findIndex((fs) => fs.includes(field));
        if (back >= 0) setStep(back);
        setProblem({ text: r.problem, field });
        return;
      }
      router.refresh();
      onDone(`${f.address.trim()} is now in the town.`);
      openBuilding(r.value.id);
    });
  };

  const err = (field: string) => (problem?.field === field ? { "aria-invalid": true, "aria-describedby": "wa-problem" } : {});
  const range = f.kind ? HOMES_RANGE[f.kind] : null;

  return (
    <form onSubmit={next} className="wa-form" noValidate>
      <header className="wa-head">
        <div>
          <p className="wa-step">Step <span className="w-num">{step + 1}</span> of <span className="w-num">4</span></p>
          <h2 className="w-head" ref={stepRef} tabIndex={-1}>{STEPS[step]}</h2>
        </div>
        <button type="button" className="wk-x" disabled={busy} onClick={onCancel} aria-label="Close">×</button>
      </header>
      <ol className="wa-dots" aria-hidden>
        {STEPS.map((s, i) => <li key={s} className={i <= step ? "on" : undefined} />)}
      </ol>

      {step === 0 && (
        <div className="wa-grid">
          <label className="wa-field wa-wide">
            <span>Street address</span>
            <input id="wa-address" value={f.address} onChange={set("address")} autoComplete="street-address" placeholder="120 Main St" {...err("address")} />
          </label>
          <label className="wa-field">
            <span>City</span>
            <input id="wa-city" value={f.city} onChange={set("city")} autoComplete="address-level2" {...err("city")} />
          </label>
          <label className="wa-field">
            <span>State</span>
            <select id="wa-state" value={f.state} onChange={set("state")} {...err("state")}>
              <option value="">Pick a state</option>
              {Object.entries(STATES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label className="wa-field">
            <span>ZIP code</span>
            <input id="wa-zip" value={f.zip} onChange={set("zip")} inputMode="numeric" autoComplete="postal-code" maxLength={5} {...err("zip")} />
          </label>
        </div>
      )}

      {step === 1 && (
        <fieldset className="wa-fieldset">
          <legend className="wa-legend">The landlord who owns this building</legend>
          <label className="wa-choice">
            <input type="radio" name="who" checked={who.mode === "pick"} onChange={() => setWho({ mode: "pick", id: "" })} />
            <span>A landlord already in this town</span>
          </label>
          {who.mode === "pick" && (
            <select id="wa-landlord" className="wa-indent" value={who.id} onChange={(e) => { setWho({ mode: "pick", id: e.target.value }); setProblem(null); }} aria-label="Landlord" {...err("landlord")}>
              <option value="">Pick a landlord</option>
              {landlords.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          )}
          <label className="wa-choice">
            <input type="radio" name="who" checked={who.mode === "new"} onChange={() => setWho({ mode: "new", name: "" })} />
            <span>A new landlord</span>
          </label>
          {who.mode === "new" && (
            <input id="wa-landlord" className="wa-indent" value={who.name} onChange={(e) => { setWho({ mode: "new", name: e.target.value }); setProblem(null); }} placeholder="Landlord name" aria-label="New landlord name" maxLength={80} {...err("landlord")} />
          )}
        </fieldset>
      )}

      {step === 2 && (
        <>
          <fieldset className="wa-fieldset">
            <legend className="wa-legend">Kind of building</legend>
            <div className="wa-kinds">
              {KINDS.map((k, i) => (
                <label key={k.kind} className="wa-kind">
                  <input id={i === 0 ? "wa-kind" : undefined} type="radio" name="kind" value={k.kind} checked={f.kind === k.kind} onChange={() => setF((x) => ({ ...x, kind: k.kind, homes: k.kind === "singleFamily" ? "1" : x.homes === "1" ? String(HOMES_RANGE[k.kind][0]) : x.homes }))} {...(i === 0 ? err("kind") : {})} />
                  <span className="wa-kind-name">{KIND_LABEL[k.kind]}</span>
                  <span className="wa-kind-hint">{k.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {f.kind && (
            <div className="wa-grid">
              {f.kind !== "singleFamily" && (
                <label className="wa-field">
                  <span>How many homes</span>
                  <input id="wa-homes" className="w-num" value={f.homes} onChange={set("homes")} inputMode="numeric" {...err("homes")} />
                  {range && <small>{range[0]} to {range[1].toLocaleString("en-US")}</small>}
                </label>
              )}
              <label className="wa-field">
                <span>How many are rented now</span>
                <input id="wa-rented" className="w-num" value={f.rented} onChange={set("rented")} inputMode="numeric" {...err("rented")} />
                <small>The rest show as for rent</small>
              </label>
              <label className="wa-field">
                <span>Year built</span>
                <input id="wa-yearBuilt" className="w-num" value={f.yearBuilt} onChange={set("yearBuilt")} inputMode="numeric" maxLength={4} placeholder="Optional" {...err("yearBuilt")} />
              </label>
            </div>
          )}
        </>
      )}

      {step === 3 && (
        <dl className="wa-review">
          <div><dt>Address</dt><dd>{f.address.trim()}, {f.city.trim()}, {f.state} <span className="w-num">{f.zip}</span></dd></div>
          <div><dt>Landlord</dt><dd>{landlordName}{who.mode === "new" ? " (new)" : ""}</dd></div>
          <div><dt>Kind</dt><dd>{f.kind ? KIND_LABEL[f.kind] : ""}</dd></div>
          <div><dt>Homes</dt><dd><span className="w-num">{form().homes}</span>, <span className="w-num">{f.rented}</span> rented</dd></div>
          <div><dt>Year built</dt><dd>{f.yearBuilt.trim() ? <span className="w-num">{f.yearBuilt}</span> : "Not entered"}</dd></div>
        </dl>
      )}

      {problem && <p id="wa-problem" className="wa-problem" role="alert">{problem.text}</p>}

      <div className="wa-nav">
        {step > 0 ? <button type="button" className="wa-ghost" onClick={() => { setProblem(null); setStep(step - 1); }}>Back</button> : <button type="button" className="wa-ghost" disabled={busy} onClick={onCancel}>Cancel</button>}
        <button type="submit" className="wa-go" disabled={busy}>{step < 3 ? "Next" : busy ? "Adding" : "Add the building"}</button>
      </div>
    </form>
  );
}
