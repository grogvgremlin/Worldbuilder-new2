// An item template's values and presets (owner, 10 Dec: "Fields in item templates need to be able to
// take a preset"; asked which, "Both"). Its fields, its own and its parents', each with a value set on
// the template (its items read it until they set their own), and named presets of them (Peasant,
// Soldier) an item can pick. Core: src/world/template-values.ts.

import { useState } from "react";
import type { Item, ThingField, ThingKind } from "../../../items/items";
import { fieldsOffered, shownValue } from "../../../world/kinds";
import { addPreset, inheritedOnTemplate, removePreset, renamePreset, setPresetValue, setTemplateValue } from "../../../world/template-values";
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
    <CardFold card="thing-kind" id="values" title={`Values and presets${presets.length ? ` (${presets.length} preset${presets.length > 1 ? "s" : ""})` : ""}`}>
      <Locked editing={editing}>
        <p className="sub">A value here reaches every {kind.name.toLowerCase()} (and its flavours) until one sets its own. A preset is a set of values an item picks; changing it changes them all.</p>
        <div className="sub field-group">On the template</div>
        {fields.map(({ of, field }) => {
          const mine = valueIn(kind.values, of, field.name);
          const above = inheritedOnTemplate(data.items, kind, of, field.name);
          return (
            <div className="field" key={`${of}|${field.name}`}>
              <span className="label">{mine && above && <span className="diff-mark" title={`Differs: ${above.by} has "${shownValue({ field: field.name, value: above.value, word: above.word })}"`}>◆ </span>}{field.name}</span>
              <ValueBox value={mine} choices={field.choices} placeholder={above ? `${above.value} (from ${above.by})` : field.about ?? ""} onSave={(v) => save(setTemplateValue(data.items, kind.key, of, field.name, v))} />
              {mine && above && <button className="link" onClick={() => save(setTemplateValue(data.items, kind.key, of, field.name, ""))}>Revert</button>}
            </div>
          );
        })}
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
              {fields.map(({ of, field }) => {
                const v = valueIn(p.values, of, field.name);
                if (!editing && !v) return null;
                return (
                  <div className="field" key={`${of}|${field.name}`}>
                    <span className="label">{field.name}</span>
                    {editing ? <ValueBox value={v} choices={field.choices} placeholder="— (the template's)" onSave={(x) => save(setPresetValue(data.items, kind.key, p.name, of, field.name, x))} /> : <span>{v}</span>}
                  </div>
                );
              })}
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

// How many items picked this preset.
function usersOf(items: Item[], kind: string, preset: string): number {
  return items.filter((i) => i.kind === "thing" && i.presets?.some((p) => p.kind === kind && p.preset === preset)).length;
}
