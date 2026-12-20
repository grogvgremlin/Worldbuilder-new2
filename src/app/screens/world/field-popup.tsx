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

// Owner, 11 Dec: "lists of fields that would come up in the 'add a new field'. Packages of fields as
// well"; "Move setting a template value of a field in line with the name of the field … and allow it to
// be set in the pop up". A new field can start from one the world has already (`known`); FieldRows adds
// a package of fields in one go, and shows each field's value in line where the place has one
// (`values`). field-lists.ts.

import { useState } from "react";
import type { FieldPackage } from "../../../items/items";
import type { KnownField } from "../../../world/field-lists";
import { addFields } from "../../../world/field-lists";
import { ValueBox, asList } from "./text-box";
import { SuggestInput, useVariableSuggestions } from "./suggest-box";
import { counted } from "../../words";

// Everything a field can say; each place uses the parts it has.
export type FieldShape = { name: string; about?: string; otherNames?: string[]; words?: string[]; choices?: string[]; variables?: string[]; per?: "time" | "distance"; persists?: boolean; whilstHere?: boolean; unwind?: "left" | "given"; byDirection?: boolean; measures?: boolean };
// Which extra parts to ask for here.
// `changes`: a feature's field, whose values change numbers (owner, 13 Dec): flat or per time or distance;
// and, where it changes a running total (`totals`: their names), whether only whilst here, and how it's
// undone on leaving (owner, 15 Dec: "only shown if the 'whilst here' button is ticked").
type FieldAsks = { names?: boolean; eachWay?: boolean; measures?: boolean; value?: boolean; valueLabel?: string; changes?: boolean; totals?: string[] };

const joined = (list?: string[]) => (list ?? []).join(", ");
const FORMULA_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function FieldPopup({ title, start, asks, value, valueHint, known, taken, onSave, onRemove, onClose }: {
  title: string;
  start?: FieldShape;
  asks: FieldAsks;
  value?: string;
  valueHint?: string; // the value box's placeholder: what it reads now when blank
  known?: KnownField[]; // the world's fields, to start a new one from
  taken?: string[]; // names already in the list (not offered from `known`)
  onSave: (field: FieldShape, value?: string) => string | void | Promise<string | void>; // a problem back keeps it open
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(start?.name ?? "");
  const [about, setAbout] = useState(start?.about ?? "");
  const [otherNames, setOtherNames] = useState(joined(start?.otherNames));
  const [words, setWords] = useState(joined(start?.words));
  const [choices, setChoices] = useState(joined(start?.choices));
  const [variables, setVariables] = useState(joined(start?.variables));
  const [per, setPer] = useState(start?.per ?? "");
  const [whilst, setWhilst] = useState(!!start?.whilstHere);
  const [unwind, setUnwind] = useState(start?.unwind ?? "");
  const variableOptions = useVariableSuggestions()();
  const [byDirection, setByDirection] = useState(!!start?.byDirection);
  const [measures, setMeasures] = useState(!!start?.measures);
  const [val, setVal] = useState(value ?? "");
  const [problem, setProblem] = useState("");
  const allowed = asList(choices);
  // Whether it changes a running total: its name, or a variable it feeds, is one's.
  const totals = new Set((asks.totals ?? []).map((n) => n.toLowerCase()));
  const isTotal = [name, ...(asList(variables) ?? [])].some((n) => totals.has(n.trim().toLowerCase()));
  // Starting from one of the world's fields: its parts filled in, to keep or change.
  const fromKnown = (name: string) => {
    const f = known?.find((k) => k.field.name === name)?.field;
    if (!f) return;
    setName(f.name);
    setAbout(f.about ?? "");
    setOtherNames(joined(f.otherNames));
    setWords(joined(f.words));
    setChoices(joined(f.choices));
    setVariables(joined(f.variables));
    setByDirection(!!f.byDirection);
    setMeasures(!!f.measures);
  };
  const offered = (known ?? []).filter((k) => !(taken ?? []).includes(k.field.name.toLowerCase()));
  // The words the world's fields use, for each list part.
  const gather = (part: "otherNames" | "words" | "choices") => [...new Set((known ?? []).flatMap((k) => k.field[part] ?? []))].sort((a, b) => a.localeCompare(b));
  const words_ = { otherNames: gather("otherNames"), words: gather("words"), choices: gather("choices") };

  const save = async () => {
    // A name, a variable or both (owner, 13 Dec): with only a variable, it's shown by its first.
    const vars = asList(variables);
    if (!name.trim() && !vars) return setProblem("It needs a name, or a variable a model reads it as.");
    const bad = (vars ?? []).filter((v) => !FORMULA_NAME.test(v));
    if (bad.length) return setProblem(`${bad.join(", ")}: a variable is one word a formula can read (letters, digits and _).`);
    const field: FieldShape = { name: name.trim() || vars![0] };
    if (vars) field.variables = [...new Set(vars)];
    if (asks.changes && per) field.per = per as "time" | "distance";
    if (asks.changes && whilst && isTotal) {
      field.whilstHere = true;
      if (unwind) field.unwind = unwind as "left" | "given";
    }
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
        {!start && offered.length > 0 && (
          <label className="popup-field">
            <span className="label">One the world has</span>
            <select className="field-box" value="" onChange={(e) => fromKnown(e.target.value)}>
              <option value="">(a new one: fill in below)</option>
              {offered.map((k) => <option key={k.field.name} value={k.field.name}>{k.field.name}{k.field.about ? ` · ${k.field.about}` : ""} ({k.where.slice(0, 3).join(", ")}{k.where.length > 3 ? " …" : ""})</option>)}
            </select>
          </label>
        )}
        {/* As you type, the world's fields (owner, 12 Dec: "autocomplete in things like the add fields"): one taken fills in its parts. */}
        <label className="popup-field"><span className="label">Name</span><SuggestInput className="field-box" autoFocus={!start} value={name} setValue={setName} placeholder="depth" options={start ? [] : offered.map((k) => ({ label: k.field.name, note: [k.field.about, k.where.slice(0, 2).join(", ")].filter(Boolean).join(" · ") }))} onPick={fromKnown} /></label>
        <label className="popup-field"><span className="label">Hint</span><input className="field-box" value={about} onChange={(e) => setAbout(e.target.value)} placeholder="what goes in it (in fathoms)" /></label>
        {asks.names !== false && (
          <>
            <label className="popup-field"><span className="label">Also called</span><SuggestInput className="field-box" value={otherNames} setValue={setOtherNames} placeholder="draught, draft" list options={words_.otherNames} /></label>
            <label className="popup-field"><span className="label">Words</span><SuggestInput className="field-box" value={words} setValue={setWords} placeholder="shallow, deep (or a number)" list options={words_.words} /></label>
          </>
        )}
        {/* What a model reads it as (owner, 13 Dec: "another which is a model input, and autocomplete on that should bring up the model variables"). */}
        <label className="popup-field"><span className="label">Feeds</span><SuggestInput className="field-box" value={variables} setValue={setVariables} placeholder="a model's variable: weariness, tiredness" list options={variableOptions} /></label>
        {asks.changes && (
          <>
            <label className="popup-field">
              <span className="label">Changes</span>
              <select className="field-box" value={per} onChange={(e) => setPer(e.target.value)}>
                <option value="">once (flat)</option>
                <option value="time">per unit of time</option>
                <option value="distance">per unit covered (of length, or what the travel model is a rate of)</option>
              </select>
            </label>
            {isTotal && (
              <label className="choice">
                <input type="checkbox" checked={whilst} onChange={() => setWhilst(!whilst)} /> whilst here <span className="sub">· it changes a running total: undone on leaving (unticked, the change lasts)</span>
              </label>
            )}
            {isTotal && whilst && (
              <label className="popup-field">
                <span className="label">Undone by</span>
                <select className="field-box" value={unwind} onChange={(e) => setUnwind(e.target.value)}>
                  <option value="">as the journey and the running total say</option>
                  <option value="left">what's left of it (as if it never happened)</option>
                  <option value="given">the amount it gave</option>
                </select>
              </label>
            )}
            {start?.persists !== undefined && <p className="sub">⚠ Set to "{start.persists ? "persists" : "here only"}" before: no longer read. Saving clears it.</p>}
          </>
        )}
        <label className="popup-field"><span className="label">Allowed values</span><SuggestInput className="field-box" value={choices} setValue={setChoices} placeholder="a, b, c (blank: anything)" list options={words_.choices} /></label>
        {asks.eachWay && <label className="choice"><input type="checkbox" checked={byDirection} onChange={() => setByDirection(!byDirection)} /> each way: a value for each direction (speed uphill and down)</label>}
        {asks.measures && !byDirection && <label className="choice"><input type="checkbox" checked={measures} onChange={() => setMeasures(!measures)} /> measures position: a place along it is measured by this (length, elevation)</label>}
        {asks.value && !byDirection && (
          <label className="popup-field">
            <span className="label">{asks.valueLabel ?? "Value here"}</span>
            {allowed ? (
              <select className="field-box" value={val} onChange={(e) => setVal(e.target.value)}>
                <option value="">{valueHint ? `(${valueHint})` : "(none yet)"}</option>
                {allowed.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : <input className="field-box" value={val} onChange={(e) => setVal(e.target.value)} placeholder={valueHint ?? "(none yet)"} onKeyDown={(e) => e.key === "Enter" && save()} />}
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
    f.choices?.length ? counted(f.choices.length, "allowed value") : "",
    f.variables?.length ? `feeds ${f.variables.join(", ")}` : "",
    f.per ? `per unit of ${f.per}` : "",
    f.whilstHere ? `whilst here${f.unwind === "given" ? ", undone by the amount given" : f.unwind === "left" ? ", undone by what's left" : ""}` : "",
    f.byDirection ? "each way" : "",
    f.measures ? "measures position" : "",
  ].filter(Boolean).join(" · ");
}

// A template's, feature's or network type's fields, each a row that opens the pop-up; ↑ ↓ and ✕; and
// "+ Add a field". `set` gets the whole list back.
// `renamed`: called instead of `set` when a field's name changes, so the values filled in under the old
// name can follow it (owner, 10 Dec: "the name on the instance didn't change").
// `known`, `packages`: the world's fields and field packages, to add from. `values`: a value for each
// field here (a template's own value), shown in line and set in the pop-up too; `saveWithValue` gets the
// list, the name it had (when renamed) and the value, as one change.
type RowValues = {
  get: (name: string) => { value: string; hint?: string; diff?: string };
  put: (name: string, value: string) => void;
  label?: string;
};

export function FieldRows<F extends FieldShape>({ fields, set, asks, what, locked, renamed, known, packages, values, saveWithValue }: {
  fields: F[]; set: (fields: F[]) => void; asks: FieldAsks; what: string; locked?: boolean; renamed?: (fields: F[], from: string, to: string) => void;
  known?: KnownField[]; packages?: FieldPackage[]; values?: RowValues; saveWithValue?: (fields: F[], from: string | undefined, name: string, value: string) => void;
}) {
  const [open, setOpen] = useState<number | "new" | null>(null);
  const [note, setNote] = useState("");
  const addPackage = (key: string) => {
    const p = packages?.find((x) => x.key === key);
    if (!p) return;
    const done = addFields(fields, p.fields);
    set(done.fields);
    setNote(done.skipped.length ? `From ${p.name}: ${done.skipped.join(", ")} ${done.skipped.length === 1 ? "was" : "were"} here already, left as ${done.skipped.length === 1 ? "it was" : "they were"}.` : "");
  };
  const taken = (except?: number) => fields.filter((_, i) => i !== except).map((f) => f.name.toLowerCase());
  const move = (n: number, by: number) => {
    const next = [...fields];
    const [f] = next.splice(n, 1);
    next.splice(n + by, 0, f);
    set(next);
  };
  const save = (n: number | "new") => (f: FieldShape, value?: string): string | void => {
    if (taken(n === "new" ? undefined : n).includes(f.name.toLowerCase())) return `There's a field called ${f.name} already.`;
    // Only the parts this place has are kept (a network type's field has no other names).
    const kept = { ...(n === "new" ? {} : fields[n]), ...f } as F;
    for (const k of ["about", "otherNames", "words", "choices", "variables", "per", "persists", "whilstHere", "unwind", "byDirection", "measures"] as const) if (!(k in f)) delete (kept as FieldShape)[k];
    const next = n === "new" ? [...fields, kept] : fields.map((g, i) => (i === n ? kept : g));
    const from = n !== "new" && fields[n].name !== kept.name ? fields[n].name : undefined;
    if (values && saveWithValue && value !== undefined && value !== (n === "new" ? "" : values.get(fields[n].name).value)) return saveWithValue(next, from, kept.name, value);
    if (from && renamed) return renamed(next, from, kept.name);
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
            {values && <RowValue f={f} values={values} locked={locked} />}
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
      {!locked && (
        <div className="buttons">
          <button onClick={() => setOpen("new")}>+ Add a field</button>
          {packages && packages.length > 0 && (
            <select className="add-package" value="" onChange={(e) => addPackage(e.target.value)} aria-label="Add a package of fields">
              <option value="">+ Add a package of fields…</option>
              {packages.map((p) => <option key={p.key} value={p.key}>{p.name} ({p.fields.map((f) => f.name).join(", ") || "empty"})</option>)}
            </select>
          )}
        </div>
      )}
      {note && <p className="sub">{note}</p>}
      {open !== null && (
        <FieldPopup
          title={open === "new" ? `A new field for ${what}` : `${fields[open].name}, on ${what}`}
          start={open === "new" ? undefined : fields[open]}
          asks={values ? { ...asks, value: true, valueLabel: values.label } : asks}
          value={values && open !== "new" ? values.get(fields[open].name).value : undefined}
          valueHint={values && open !== "new" ? values.get(fields[open].name).hint : undefined}
          known={known}
          taken={fields.map((f) => f.name.toLowerCase())}
          onSave={save(open)}
          onRemove={open === "new" ? undefined : () => set(fields.filter((_, i) => i !== open))}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

// A field's value in line with its name (owner, 11 Dec): a box while editing, else the value as it reads.
function RowValue({ f, values, locked }: { f: FieldShape; values: RowValues; locked?: boolean }) {
  const { value, hint, diff } = values.get(f.name);
  if (locked) return <span className="row-value">{diff && value ? <span className="diff-mark" title={diff}>◆ </span> : null}{value || <span className="sub">{hint || "—"}</span>}</span>;
  return (
    <span className="row-value">
      {diff && value ? <span className="diff-mark" title={diff}>◆ </span> : null}
      <ValueBox field={f.name} value={value} choices={f.choices} placeholder={hint || "value"} onSave={(v) => values.put(f.name, v)} />
    </span>
  );
}
