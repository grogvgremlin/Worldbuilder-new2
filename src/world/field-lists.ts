// Lists of fields, for consistency (owner, 11 Dec): "for consistency it would be good to have lists of
// fields that would come up in the 'add a new field'. Packages of fields as well for use across
// template."
//   - the world's fields: every field defined on its item templates, features, network types and field
//     packages, each name once, so a new field can be one already used (same name, hint, words, allowed
//     values) rather than a near miss ("pace" beside "Pace");
//   - field packages: a named list of fields, added to a template, feature or network type in one go.
//     Copied in, as a starting list; a field already there by name is left as it is.
// Build log "11 Dec 2026: World — field lists and packages; template values in line; preset rows".

import type { FieldPackage, Item, KindField } from "../items/items";
import { newKey } from "./world";

// A field as it can be defined anywhere (a network type's field can also run each way, or measure).
export type FieldDef = KindField & { byDirection?: boolean; measures?: boolean };
export type KnownField = { field: FieldDef; where: string[] }; // where: the names of what has it

export function fieldPackagesIn(items: Item[], world: string): FieldPackage[] {
  return items.filter((i): i is FieldPackage => i.kind === "field-package" && i.world === world).sort((a, b) => a.name.localeCompare(b.name));
}

// Each field defined in the world, by name (any case) once: as first defined (packages first, then
// templates, features and network types), with everything that has it.
export function knownFields(items: Item[], world: string): KnownField[] {
  const out = new Map<string, KnownField>();
  const add = (fields: FieldDef[] | undefined, where: string) => {
    for (const f of fields ?? []) {
      const id = f.name.trim().toLowerCase();
      if (!id) continue;
      const got = out.get(id);
      if (got) !got.where.includes(where) && got.where.push(where);
      else out.set(id, { field: f, where: [where] });
    }
  };
  for (const p of fieldPackagesIn(items, world)) add(p.fields, p.name);
  for (const i of items) {
    if (!("world" in i) || i.world !== world) continue;
    if (i.kind === "thing-kind") add(i.fields, i.name);
    if (i.kind === "feature") add(i.fields, i.name);
    if (i.kind === "link-kind") add(i.fields, i.name);
  }
  return [...out.values()].sort((a, b) => a.field.name.localeCompare(b.field.name));
}

// Adds fields to a list: those not there by name (any case) are added at the end, copied; those there
// already are left. Says which were left.
export function addFields<F extends FieldDef>(fields: F[], more: FieldDef[]): { fields: F[]; skipped: string[] } {
  const have = new Set(fields.map((f) => f.name.trim().toLowerCase()));
  const added: F[] = [];
  const skipped: string[] = [];
  for (const f of more) {
    const id = f.name.trim().toLowerCase();
    if (have.has(id)) skipped.push(f.name);
    else (have.add(id), added.push(structuredClone(f) as F));
  }
  return { fields: [...fields, ...added], skipped };
}

// A new field package, named, with these fields to start (empty: none).
export function newFieldPackage(items: Item[], world: string, name: string, fields: KindField[] = []): FieldPackage {
  return { key: newKey(items, world, "field-package", name || "fields"), kind: "field-package", world, name, fields: structuredClone(fields) };
}
