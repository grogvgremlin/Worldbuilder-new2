// An item template's values and presets (owner, 10 Dec: "Fields in item templates need to be able to
// take a preset"; asked which, "Both"). Its fields, its own and its parents', each with a value set on
// the template (its items read it until they set their own), and named presets of them (Peasant,
// Soldier) an item can pick. Core: src/world/template-values.ts.
// Owner, 11 Dec: the template's own values moved in line with its fields ("Move setting a template value
// of a field in line with the name of the field"), so this fold is its presets. "The other presets
// should allow individual rows to be preset and not preset if not there - when setting it up add all,
// remove all and a drop down to select individual fields. those fields not there shouldn't get
// touched": each preset lists the rows it sets; a field not among them reads on from the template.

import { useState } from "react";
import type { Item, ThingField, ThingKind } from "../../../items/items";
import { fieldsOffered } from "../../../world/kinds";
import { addPreset, inheritedOnTemplate, presetRows, removePreset, renamePreset, setPresetRows, setPresetValue } from "../../../world/template-values";
import type { AppData } from "../../app-data";
import { CardFold } from "./card-fold";
import { Locked } from "./card-edit";
import { TextBox, ValueBox } from "./text-box";

const valueIn = (values: ThingField[] | undefined, of: string, field: string) => (values ?? []).find((v) => v.of === of && v.field === field && !v.copy)?.value ?? "";

export function TemplateValuesFold({ data, kind, editing, save }: { data: AppData; kind: ThingKind; editing: boolean; save: (items: Item[]) => Promise<unknown> }) {
  const [newName, setNewName] = useState("");
  const [problem, setProblem] = useState<string>();
  const fields = fieldsOffered(data.items, kind.world, kind.key).filter((f) => !f.hidden);
  const presets = kind.presets ?? [];
  if (fields.length === 0) return null;
  const add = async () => {
    const done = addPreset(data.items, kind.key, newName);
    setProblem(done.problem);
    if (!done.problem) (await save(done.items), setNewName(""));
  };
  const rename = async (from: string, to: string) => {
    const done = renamePreset(data.items, kind.key, from, to);
    setProblem(done.problem);
    if (!done.problem) await save(done.items);
  };

  return (
    <CardFold card="thing-kind" id="values" title={`Presets${presets.length ? ` (${presets.length})` : ""}`}>
      <Locked editing={editing}>
        <p className="sub">A preset is a set of values an item picks (Peasant, Soldier); changing it changes them all. It sets only its own rows: the other fields read on from the template (its values are set in line with its fields, above).</p>
        {/* Each preset laid out as a feature preset is (owner, 10 Dec: "look and feel like the feature
            one"): its name and "(Person preset)", who uses it, its values under it. */}
        {presets.length > 0 && (
        <details className="fold feature-box" open>
        <summary><span className="title">Presets</span><span className="sub"> · an item picks one; linked</span></summary>
        {presets.map((p) => {
          const users = usersOf(data.items, kind.key, p.name);
          return (
            <div key={p.name} className="feature-row">
              <div className="feature-name">
                {editing ? <TextBox className="field-box copy-name" value={p.name} placeholder="its name" onSave={(v) => v !== p.name && rename(p.name, v)} /> : <b>{p.name}</b>}
                <span className="sub"> ({kind.name} preset){users ? ` · on ${users} item${users > 1 ? "s" : ""}` : ""}</span>
                {editing && (
                  <span className="feature-actions">
                    <button className="link" onClick={() => confirm(`Remove the preset ${p.name}?${users ? ` ${users} item${users > 1 ? "s" : ""} go back to the template's values.` : ""}`) && save(removePreset(data.items, kind.key, p.name))}>Remove</button>
                  </span>
                )}
              </div>
              <PresetRows data={data} kind={kind} preset={p} fields={fields} editing={editing} save={save} />
            </div>
          );
        })}
        </details>
        )}
        {editing && (
          <div className="buttons">
            <input className="field-box preset-new" value={newName} placeholder="A new preset's name (Peasant)" onChange={(e) => setNewName(e.target.value)} />
            <button disabled={!newName.trim()} onClick={add}>+ Add a preset</button>
          </div>
        )}
        {problem && <p className="hint">{problem}</p>}
      </Locked>
    </CardFold>
  );
}

type Offered = ReturnType<typeof fieldsOffered>;
type Preset = NonNullable<ThingKind["presets"]>[number];

// A preset's rows: each field it sets, with its value (blank: it sets the field blank) and ✕; then Add
// all, Remove all, and one field at a time. A row added starts at the value the template gives now.
function PresetRows({ data, kind, preset: p, fields, editing, save }: { data: AppData; kind: ThingKind; preset: Preset; fields: Offered; editing: boolean; save: (items: Item[]) => Promise<unknown> }) {
  const rows = presetRows(p, kind.key);
  const idOf = (of: string, name: string) => `${of}|${name}`;
  const inRows = fields.filter(({ of, field }) => rows.includes(idOf(of, field.name)));
  const outside = fields.filter(({ of, field }) => !rows.includes(idOf(of, field.name)));
  // What the template gives now: its own value, else one above.
  const start = (of: string, name: string) => valueIn(kind.values, of, name) || inheritedOnTemplate(data.items, kind, of, name)?.value || "";
  const setRows = (next: string[]) => save(setPresetRows(data.items, kind.key, p.name, next, start));
  if (!editing) {
    if (inRows.length === 0) return <p className="sub">Sets no fields yet.</p>;
    return (
      <>
        {inRows.map(({ of, field }) => (
          <div className="field" key={idOf(of, field.name)}>
            <span className="label">{field.name}</span>
            <span>{valueIn(p.values, of, field.name) || <span className="sub">(blank)</span>}</span>
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      {inRows.length === 0 && <p className="sub">Sets no fields yet: add them below. Fields not here read on from the template.</p>}
      {inRows.map(({ of, field }) => (
        <div className="field preset-row" key={idOf(of, field.name)}>
          <span className="label">{field.name}</span>
          <ValueBox field={field.name} value={valueIn(p.values, of, field.name)} choices={field.choices} placeholder="(blank)" onSave={(x) => save(setPresetValue(data.items, kind.key, p.name, of, field.name, x))} />
          <button className="link" aria-label={`Take ${field.name} out of ${p.name}`} onClick={() => setRows(rows.filter((r) => r !== idOf(of, field.name)))}>✕</button>
        </div>
      ))}
      <div className="buttons preset-rows-buttons">
        {outside.length > 0 && (
          <select value="" aria-label={`Add a field to ${p.name}`} onChange={(e) => e.target.value && setRows([...rows, e.target.value])}>
            <option value="">+ A field…</option>
            {outside.map(({ of, field }) => <option key={idOf(of, field.name)} value={idOf(of, field.name)}>{field.name}</option>)}
          </select>
        )}
        {outside.length > 0 && <button onClick={() => setRows([...rows, ...outside.map(({ of, field }) => idOf(of, field.name))])}>Add all</button>}
        {inRows.length > 0 && <button onClick={() => setRows([])}>Remove all</button>}
      </div>
    </>
  );
}

// How many items picked this preset.
function usersOf(items: Item[], kind: string, preset: string): number {
  return items.filter((i) => i.kind === "thing" && i.presets?.some((p) => p.kind === kind && p.preset === preset)).length;
}
