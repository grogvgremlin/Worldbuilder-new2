// Values set on item templates, and named presets for a template's fields (owner, 10 Dec: "Fields in
// item templates need to be able to take a preset"; asked which, "Both"):
//   - a value on the template itself (Person: walking pace 10): its items show it as the template's
//     until they set their own (◆, Revert); a flavour can set its own, the nearest template winning;
//   - named presets of a template's fields (Peasant: walking pace 8; Soldier: walking pace 12): an item
//     picks one and reads its values, linked, so changing the preset changes them all.
// What an item reads for one of its templates' fields: its own value, else the preset it picked, else
// the nearest template's value.
// Stored like a feature's values on a template (features.ts): `ThingKind.values`, with `of` the
// template whose field it is (a feature's values have `of` the feature). Presets in
// `ThingKind.presets`; the one an item picked in `Thing.presets`.
// A preset's rows (owner, 11 Dec: "individual rows to be preset and not preset if not there … those
// fields not there shouldn't get touched"): the fields it sets, each "of|field", even to blank; a field
// not among them reads on from the template.
// Also renaming a template's field (owner, 10 Dec: "I changed a field … and the name on the instance
// didn't change"): the values filled in under the old name follow it.

import type { Item, Thing, ThingField, ThingKind } from "../items/items";
import { kindLine } from "./kinds";

export type TemplateValue = { value: string; word?: string; from: "preset" | "template"; by: string; preset?: string };
export type FieldValue = { value: string; word?: string; own: boolean; inherited?: TemplateValue };

function kindsOf(items: Item[]): Map<string, ThingKind> {
  return new Map(items.filter((i): i is ThingKind => i.kind === "thing-kind").map((k) => [k.key, k]));
}

// An item's templates and their lines, nearest first, each once.
function templatesAbove(items: Item[], thing: Thing): ThingKind[] {
  const out: ThingKind[] = [];
  for (const k of thing.kinds) for (const line of kindLine(items, thing.world, k)) if (!out.includes(line)) out.push(line);
  return out;
}

function valueIn(values: ThingField[] | undefined, of: string, field: string): ThingField | undefined {
  return (values ?? []).find((v) => v.of === of && v.field === field && !v.copy);
}

type Preset = NonNullable<ThingKind["presets"]>[number];

// A preset's rows: its own list, else (an earlier preset) the fields it has a value for.
export function presetRows(preset: Preset, kind: string): string[] {
  if (preset.rows) return preset.rows;
  return preset.values.filter((v) => (v.value || v.word) && !v.copy).map((v) => `${v.of ?? kind}|${v.field}`);
}

// The presets an item can pick: those of its templates and the templates they're flavours of.
export function presetsOffered(items: Item[], thing: Thing): { kind: ThingKind; name: string }[] {
  return templatesAbove(items, thing).flatMap((k) => (k.presets ?? []).map((p) => ({ kind: k, name: p.name })));
}

// The preset an item picked on one template, if that template still has it.
export function presetPicked(items: Item[], thing: Thing, kind: string): string | undefined {
  const name = thing.presets?.find((p) => p.kind === kind)?.preset;
  return name && kindsOf(items).get(kind)?.presets?.some((p) => p.name === name) ? name : undefined;
}

// What an item inherits for a template's field: a preset it picked, else the nearest template's value.
export function inheritedValue(items: Item[], thing: Thing, of: string, field: string): TemplateValue | undefined {
  const above = templatesAbove(items, thing);
  for (const k of above) {
    const picked = presetPicked(items, thing, k.key);
    const p = picked ? k.presets?.find((x) => x.name === picked) : undefined;
    if (p && presetRows(p, k.key).includes(`${of}|${field}`)) {
      const v = valueIn(p.values, of, field);
      return { value: v?.value ?? "", ...(v?.word ? { word: v.word } : {}), from: "preset", by: k.name, preset: picked };
    }
  }
  return templateValue(above, of, field);
}

// What a template inherits for a field from the templates it's a flavour of (not counting its own).
export function inheritedOnTemplate(items: Item[], kind: ThingKind, of: string, field: string): TemplateValue | undefined {
  return templateValue(kindLine(items, kind.world, kind.key).slice(1), of, field);
}

function templateValue(line: ThingKind[], of: string, field: string): TemplateValue | undefined {
  for (const k of line) {
    const v = valueIn(k.values, of, field);
    if (v && (v.value || v.word)) return { value: v.value, ...(v.word ? { word: v.word } : {}), from: "template", by: k.name };
  }
  return undefined;
}

// One of an item's templates' fields as it reads: its own value, else what it inherits.
export function fieldValue(items: Item[], thing: Thing, of: string, field: string): FieldValue {
  const mine = valueIn(thing.fields, of, field);
  const inherited = inheritedValue(items, thing, of, field);
  if (mine && (mine.value || mine.word)) return { value: mine.value, ...(mine.word ? { word: mine.word } : {}), own: true, ...(inherited ? { inherited } : {}) };
  return inherited ? { value: inherited.value, ...(inherited.word ? { word: inherited.word } : {}), own: false, inherited } : { value: "", own: false };
}

// A field by its name, as journeys and models read it (any case): the item's own first (any template,
// or none), then what it inherits for its templates' fields.
export function valueByName(items: Item[], thing: Thing, name: string): string | undefined {
  const same = (a: string) => a.trim().toLowerCase() === name.trim().toLowerCase();
  const own = thing.fields.find((f) => same(f.field) && !f.copy && f.value);
  if (own) return own.value;
  for (const k of templatesAbove(items, thing)) {
    for (const f of k.fields) {
      if (!same(f.name)) continue;
      const v = inheritedValue(items, thing, k.key, f.name);
      if (v?.value) return v.value;
    }
  }
  return undefined;
}

// --- Changing them ------------------------------------------------------------------------------

function withKind(items: Item[], key: string, change: (k: ThingKind) => ThingKind): Item[] {
  return items.map((i) => (i.kind === "thing-kind" && i.key === key ? tidyKind(change(i)) : i));
}

function tidyKind(k: ThingKind): ThingKind {
  const out = { ...k };
  if (out.values && out.values.length === 0) delete out.values;
  if (out.presets && out.presets.length === 0) delete out.presets;
  return out;
}

function setIn(values: ThingField[] | undefined, of: string, field: string, value: string): ThingField[] {
  const rest = (values ?? []).filter((v) => !(v.of === of && v.field === field && !v.copy));
  return value.trim() ? [...rest, { of, field, value: value.trim() }] : rest;
}

// A value on the template (`kind`) for a field (`of` the template it's from); blank removes it.
export function setTemplateValue(items: Item[], kind: string, of: string, field: string, value: string): Item[] {
  return withKind(items, kind, (k) => ({ ...k, values: setIn(k.values, of, field, value) }));
}

// A new preset on a template, named; refused if it has one by that name.
export function addPreset(items: Item[], kind: string, name: string): { items: Item[]; problem?: string } {
  const k = kindsOf(items).get(kind);
  if (!name.trim()) return { items, problem: "A preset needs a name." };
  if (k?.presets?.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())) return { items, problem: `There's a preset called ${name.trim()} already.` };
  return { items: withKind(items, kind, (x) => ({ ...x, presets: [...(x.presets ?? []), { name: name.trim(), values: [] }] })) };
}

// A preset's value for a field: the field becomes one of its rows (blank: it sets the field blank).
export function setPresetValue(items: Item[], kind: string, preset: string, of: string, field: string, value: string): Item[] {
  const id = `${of}|${field}`;
  return withKind(items, kind, (k) => ({ ...k, presets: (k.presets ?? []).map((p) => {
    if (p.name !== preset) return p;
    const rows = presetRows(p, kind);
    return { ...p, values: setIn(p.values, of, field, value), rows: rows.includes(id) ? rows : [...rows, id] };
  }) }));
}

// A preset's rows set (Add all, Remove all, one added or taken off): a row added starts at the value
// it reads now (`start`), so nothing changes until it's changed; a row taken off goes with its value.
export function setPresetRows(items: Item[], kind: string, preset: string, rows: string[], start: (of: string, field: string) => string = () => ""): Item[] {
  return withKind(items, kind, (k) => ({ ...k, presets: (k.presets ?? []).map((p) => {
    if (p.name !== preset) return p;
    const before = presetRows(p, kind);
    let values = p.values.filter((v) => v.copy || rows.includes(`${v.of ?? kind}|${v.field}`));
    for (const id of rows.filter((r) => !before.includes(r))) {
      const [of, field] = splitRow(id);
      values = setIn(values, of, field, start(of, field));
    }
    return { ...p, values, rows };
  }) }));
}

export function splitRow(id: string): [string, string] {
  const at = id.indexOf("|");
  return [id.slice(0, at), id.slice(at + 1)];
}

// Renames a preset; the items that picked it follow.
export function renamePreset(items: Item[], kind: string, from: string, to: string): { items: Item[]; problem?: string } {
  const name = to.trim();
  if (!name) return { items, problem: "A preset needs a name." };
  if (name !== from && kindsOf(items).get(kind)?.presets?.some((p) => p.name.toLowerCase() === name.toLowerCase())) return { items, problem: `There's a preset called ${name} already.` };
  const next = withKind(items, kind, (k) => ({ ...k, presets: (k.presets ?? []).map((p) => (p.name === from ? { ...p, name } : p)) }));
  return { items: next.map((i) => (i.kind === "thing" && i.presets?.some((p) => p.kind === kind && p.preset === from) ? { ...i, presets: i.presets.map((p) => (p.kind === kind && p.preset === from ? { ...p, preset: name } : p)) } : i)) };
}

// Removes a preset; the items that picked it go back to the template's values.
export function removePreset(items: Item[], kind: string, name: string): Item[] {
  const next = withKind(items, kind, (k) => ({ ...k, presets: (k.presets ?? []).filter((p) => p.name !== name) }));
  return next.map((i) => (i.kind === "thing" && i.presets?.some((p) => p.kind === kind && p.preset === name) ? pickedOn(i, kind, undefined) : i));
}

// The preset an item picks on one of its templates (none: back to the template's values).
export function pickPreset(thing: Thing, kind: string, preset: string | undefined): Thing {
  return pickedOn(thing, kind, preset);
}

function pickedOn(thing: Thing, kind: string, preset: string | undefined): Thing {
  const rest = (thing.presets ?? []).filter((p) => p.kind !== kind);
  const next = preset ? [...rest, { kind, preset }] : rest;
  const out = { ...thing, presets: next };
  if (next.length === 0) delete (out as Partial<Thing>).presets;
  return out;
}

// Renames a template's field; the values filled in under the old name follow it: its items' values,
// the values and presets of it and its flavours, and the fields hidden by name.
export function renameKindField(items: Item[], kind: string, from: string, to: string): Item[] {
  if (from === to) return items;
  const fix = (values: ThingField[] | undefined) => values?.map((v) => (v.of === kind && v.field === from ? { ...v, field: to } : v));
  const fixHidden = (hidden: string[] | undefined) => hidden?.map((h) => (h === `${kind}|${from}` ? `${kind}|${to}` : h));
  return items.map((i) => {
    if (i.kind === "thing-kind") {
      const fields = i.key === kind ? i.fields.map((f) => (f.name === from ? { ...f, name: to } : f)) : i.fields;
      return tidyUndefined({ ...i, fields, values: fix(i.values), presets: i.presets?.map((p) => tidyUndefined({ ...p, values: fix(p.values) ?? [], rows: fixHidden(p.rows) })), fieldsHidden: fixHidden(i.fieldsHidden) });
    }
    if (i.kind === "thing") return tidyUndefined({ ...i, fields: fix(i.fields) ?? [], fieldsHidden: fixHidden(i.fieldsHidden) });
    return i;
  });
}

function tidyUndefined<T extends object>(item: T): T {
  const out = { ...item } as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as T;
}

// The fields a preset sets (its rows), each { of, field }.
export function presetFields(items: Item[], kind: string, preset: string): { of: string; field: string }[] {
  const p = kindsOf(items).get(kind)?.presets?.find((x) => x.name === preset);
  return p ? presetRows(p, kind).map((id) => splitRow(id)).map(([of, field]) => ({ of, field })) : [];
}

// Back to the preset's values: the item's own values for the fields it sets go (as Revert all on a
// feature preset).
export function revertToPreset(items: Item[], thing: Thing, kind: string): Thing {
  const picked = presetPicked(items, thing, kind);
  if (!picked) return thing;
  const set = new Set(presetFields(items, kind, picked).map((f) => `${f.of}|${f.field}`));
  return { ...thing, fields: thing.fields.filter((f) => f.copy || !set.has(`${f.of}|${f.field}`)) };
}

// Detach (as a feature preset's Detach, owner 8 Dec): the preset's values become the item's own and it
// no longer follows the preset.
export function detachPreset(items: Item[], thing: Thing, kind: string): Thing {
  const picked = presetPicked(items, thing, kind);
  if (!picked) return thing;
  const fields = [...thing.fields];
  for (const { of, field } of presetFields(items, kind, picked)) {
    if (valueIn(fields, of, field)?.value) continue;
    const v = fieldValue(items, thing, of, field);
    fields.push({ of, field, value: v.value, ...(v.word ? { word: v.word } : {}) });
  }
  return pickedOn({ ...thing, fields }, kind, undefined);
}
