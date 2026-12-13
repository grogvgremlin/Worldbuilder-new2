// Variables on fields (owner, 13 Dec): a field has its name, the qualitative one, and optionally the
// variables a model reads it as ("a direct alias one - so 'weariness,tiredness' is a valid input and a
// model which has either would pick it up"; "either or both name/variable fields should be fillable";
// "Name only can still be read by model"; "This all isn't just connectors but feature type stuff in
// general"). A model input that reads a name reads every field with that name or that variable.
// The world's variables are one list, the one formulae use (owner: "A new variable name in a feature
// should be added to whatever list is used by formulae so that other features and formula can pick it
// up"): worked out and remembered per list of items, not stored (agreed 13 Dec).
// Build log "13 Dec: modifiers at every level, variables on features, persistence, spans".

import type { Item, KindField } from "../items/items";
import { rememberedFor } from "./lookups";

type Holder = { name: string; fields: KindField[] };

// Every field definition in the world: templates, features, network types, field packages, and the
// fields an item or connector defines for itself.
function fieldHoldersIn(items: Item[], world: string): Holder[] {
  const out: Holder[] = [];
  for (const i of items) {
    if (!("world" in i) || i.world !== world) continue;
    if (i.kind === "thing-kind" || i.kind === "feature" || i.kind === "link-kind" || i.kind === "field-package") out.push({ name: i.name, fields: i.fields ?? [] });
    if ((i.kind === "thing" || i.kind === "link") && i.fieldDefs?.length) out.push({ name: i.kind === "thing" ? i.name : "a connector", fields: i.fieldDefs });
  }
  return out;
}

// The variables a field is read as, as typed ("weariness, tiredness").
export function variablesOf(field: { variables?: string[] }): string[] {
  return (field.variables ?? []).map((v) => v.trim()).filter(Boolean);
}

// Each variable on a field in the world (any case, once), with the field names that carry it and where.
export function fieldVariablesIn(items: Item[], world: string): { name: string; fields: string[]; where: string[] }[] {
  return rememberedFor(items, `field variables|${world}`, () => {
    const out = new Map<string, { name: string; fields: string[]; where: string[] }>();
    for (const h of fieldHoldersIn(items, world)) {
      for (const f of h.fields) {
        for (const v of variablesOf(f)) {
          const id = v.toLowerCase();
          const got = out.get(id) ?? { name: v, fields: [], where: [] };
          if (!got.fields.some((x) => x.toLowerCase() === f.name.trim().toLowerCase())) got.fields.push(f.name.trim());
          if (!got.where.includes(h.name)) got.where.push(h.name);
          out.set(id, got);
        }
      }
    }
    return [...out.values()];
  });
}

// The field names to look for when a model reads these names: each name, then every field read as it.
export function fieldsReadAs(items: Item[], world: string | undefined, names: string[]): string[] {
  const out = [...names];
  if (!world) return out;
  const vars = fieldVariablesIn(items, world);
  for (const n of names) {
    const hit = vars.find((v) => v.name.toLowerCase() === n.trim().toLowerCase());
    for (const f of hit?.fields ?? []) if (!out.some((x) => x.toLowerCase() === f.toLowerCase())) out.push(f);
  }
  return out;
}
