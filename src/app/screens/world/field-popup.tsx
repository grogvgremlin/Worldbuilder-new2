// One pop-up for making or changing a field, wherever a field is defined (owner, 8 Dec: "Why don't we
// have a standard 'add a field' pop up with the raft of things asked for. An items field inputs are
// different to a features are different to a features when adding in the instance. Having a single
// component should simplify?" … "Picture plus whatever else is required"):
//   name · hint · also called · words · allowed values (the picture), and, where they apply:
//   each way and measures position (a network type's fields; each way for a connector's own field),
//   and its value here (an item's or connector's own field; a field on one feature here only).
// Used by item templates, features, network types, an item's own fields, a connector's own fields and
// fields added to one feature here. FieldRows lists a template's, feature's or type's fields compactly,
// each opening the pop-up.
// Build log "8 Dec 2026: World — one field pop-up".

import { useState } from "react";
import { asList } from "./text-box";

// Everything a field can say; each place uses the parts it has.
export type FieldShape = { name: string; about?: string; otherNames?: string[]; words?: string[]; choices?: string[]; byDirection?: boolean; measures?: boolean };
// Which extra parts to ask for here.
export type FieldAsks = { names?: boolean; eachWay?: boolean; measures?: boolean; value?: boolean };

const joined = (list?: string[]) => (list ?? []).join(", ");

export function FieldPopup({ title, start, asks, value, onSave, onRemove, onClose }: {
  title: string;
  start?: FieldShape;
  asks: FieldAsks;
  value?: string;
  onSave: (field: FieldShape, value?: string) => string | void | Promise<string | void>; // a problem back keeps it open
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(start?.name ?? "");
  const [about, setAbout] = useState(start?.about ?? "");
  const [otherNames, setOtherNames] = useState(joined(start?.otherNames));
  const [words, setWords] = useState(joined(start?.words));
  const [choices, setChoices] = useState(joined(start?.choices));
  const [byDirection, setByDirection] = useState(!!start?.byDirection);
  const [measures, setMeasures] = useState(!!start?.measures);
  const [val, setVal] = useState(value ?? "");
  const [problem, setProblem] = useState("");
  const allowed = asList(choices);

  const save = async () => {
    if (!name.trim()) return setProblem("It needs a name.");
    const field: FieldShape = { name: name.trim() };
    if (about.trim()) field.about = about.trim();
    if (asks.names !== false) {
      const o = asList(otherNames);
      const w = asList(words);
      if (o) field.otherNames = o;
      if (w) field.words = w;
    }
    if (allowed) field.choices = [...new Set(allowed)];
    if (asks.eachWay && byDirection) field.byDirection = true;
    if (asks.measures && measures && !byDirection) field.measures = true;
    const wrong = await onSave(field, asks.value ? val.trim() : undefined);
    if (wrong) return setProblem(wrong);
    onClose();
  };

  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup field-popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h3>{title}</h3>
        <label className="popup-field"><span className="label">Name</span><input className="field-box" autoFocus={!start} value={name} onChange={(e) => setName(e.target.value)} placeholder="depth" /></label>
        <label className="popup-field"><span className="label">Hint</span><input className="field-box" value={about} onChange={(e) => setAbout(e.target.value)} placeholder="what goes in it (in fathoms)" /></label>
        {asks.names !== false && (
          <>
            <label className="popup-field"><span className="label">Also called</span><input className="field-box" value={otherNames} onChange={(e) => setOtherNames(e.target.value)} placeholder="draught, draft" /></label>
            <label className="popup-field"><span className="label">Words</span><input className="field-box" value={words} onChange={(e) => setWords(e.target.value)} placeholder="shallow, deep (or a number)" /></label>
          </>
        )}
        <label className="popup-field"><span className="label">Allowed values</span><input className="field-box" value={choices} onChange={(e) => setChoices(e.target.value)} placeholder="a, b, c (blank: anything)" /></label>
        {asks.eachWay && <label className="choice"><input type="checkbox" checked={byDirection} onChange={() => setByDirection(!byDirection)} /> each way: a value for each direction (speed uphill and down)</label>}
        {asks.measures && !byDirection && <label className="choice"><input type="checkbox" checked={measures} onChange={() => setMeasures(!measures)} /> measures position: a place along it is measured by this (length, elevation)</label>}
        {asks.value && !byDirection && (
          <label className="popup-field">
            <span className="label">Value here</span>
            {allowed ? (
              <select className="field-box" value={val} onChange={(e) => setVal(e.target.value)}>
                <option value="">(none yet)</option>
                {allowed.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : <input className="field-box" value={val} onChange={(e) => setVal(e.target.value)} placeholder="(none yet)" onKeyDown={(e) => e.key === "Enter" && save()} />}
          </label>
        )}
        {problem && <p className="sub warn">{problem}</p>}
        <div className="buttons">
          <button className="primary" onClick={save}>{start ? "Save" : "Add"}</button>
          <button onClick={onClose}>Cancel</button>
          {onRemove && <button className="link" onClick={() => (onRemove(), onClose())}>Remove the field</button>}
        </div>
      </div>
    </div>
  );
}

// What a field says, in a line under its name: "which day · also fair day · 2 allowed values".
export function fieldSummary(f: FieldShape): string {
  return [
    f.about,
    f.otherNames?.length ? `also ${f.otherNames.join(", ")}` : "",
    f.words?.length ? `words ${f.words.join(", ")}` : "",
    f.choices?.length ? `${f.choices.length} allowed value${f.choices.length === 1 ? "" : "s"}` : "",
    f.byDirection ? "each way" : "",
    f.measures ? "measures position" : "",
  ].filter(Boolean).join(" · ");
}

// A template's, feature's or network type's fields, each a row that opens the pop-up; ↑ ↓ and ✕; and
// "+ Add a field". `set` gets the whole list back.
// `renamed`: called instead of `set` when a field's name changes, so the values filled in under the old
// name can follow it (owner, 10 Dec: "the name on the instance didn't change").
export function FieldRows<F extends FieldShape>({ fields, set, asks, what, locked, renamed }: { fields: F[]; set: (fields: F[]) => void; asks: FieldAsks; what: string; locked?: boolean; renamed?: (fields: F[], from: string, to: string) => void }) {
  const [open, setOpen] = useState<number | "new" | null>(null);
  const taken = (except?: number) => fields.filter((_, i) => i !== except).map((f) => f.name.toLowerCase());
  const move = (n: number, by: number) => {
    const next = [...fields];
    const [f] = next.splice(n, 1);
    next.splice(n + by, 0, f);
    set(next);
  };
  const save = (n: number | "new") => (f: FieldShape): string | void => {
    if (taken(n === "new" ? undefined : n).includes(f.name.toLowerCase())) return `There's a field called ${f.name} already.`;
    // Only the parts this place has are kept (a network type's field has no other names).
    const kept = { ...(n === "new" ? {} : fields[n]), ...f } as F;
    for (const k of ["about", "otherNames", "words", "choices", "byDirection", "measures"] as const) if (!(k in f)) delete (kept as FieldShape)[k];
    const next = n === "new" ? [...fields, kept] : fields.map((g, i) => (i === n ? kept : g));
    if (n !== "new" && renamed && fields[n].name !== kept.name) return renamed(next, fields[n].name, kept.name);
    set(next);
  };
  return (
    <>
      <ul className="list field-rows">
        {fields.map((f, n) => (
          <li key={`${f.name}-${n}`} className="ordered-row">
            <button className="field-row-open" disabled={locked} onClick={() => setOpen(n)}>
              <span className="title">{f.name}</span>
              <span className="sub">{fieldSummary(f) || "no hint, any value"}</span>
            </button>
            {!locked && (
              <span className="row-buttons">
                <button className="link" disabled={n === 0} onClick={() => move(n, -1)} aria-label="Up">↑</button>
                <button className="link" disabled={n === fields.length - 1} onClick={() => move(n, 1)} aria-label="Down">↓</button>
                <button className="link remove-x" onClick={() => set(fields.filter((_, i) => i !== n))} aria-label="Remove">✕</button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {!locked && <div className="buttons"><button onClick={() => setOpen("new")}>+ Add a field</button></div>}
      {open !== null && (
        <FieldPopup
          title={open === "new" ? `A new field for ${what}` : `${fields[open].name}, on ${what}`}
          start={open === "new" ? undefined : fields[open]}
          asks={asks}
          onSave={save(open)}
          onRemove={open === "new" ? undefined : () => set(fields.filter((_, i) => i !== open))}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
