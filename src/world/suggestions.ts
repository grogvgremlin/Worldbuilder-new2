// What's already in the world, offered as you type (owner, 12 Dec: "can we get autocomplete in things like
// the add fields and feature boxes as well?"), as the formula box and Quick add offer names:
//   - a field's values: every value given for a field of that name anywhere in the world (items, features
//     on items, templates' and presets' values, connectors), most used first;
//   - the words a field's parts use: its other names, its words, its allowed values, from the world's fields.
// Only offered: nothing is changed by it.

import type { Item } from "../items/items";
import { knownFields } from "./field-lists";

// Each stored { field | name, value } pair in the world's items, wherever it sits, by field name (any case).
function valuePairs(items: Item[], world: string): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  const add = (field: string, value: string) => {
    const f = field.trim().toLowerCase();
    const v = value.trim();
    if (!f || !v) return;
    const seen = out.get(f) ?? new Map<string, number>();
    seen.set(v, (seen.get(v) ?? 0) + 1);
    out.set(f, seen);
  };
  const walk = (x: unknown, depth: number) => {
    if (depth > 6 || !x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach((y) => walk(y, depth + 1));
    const o = x as Record<string, unknown>;
    const name = typeof o.field === "string" ? o.field : undefined;
    if (name && typeof o.value === "string") add(name, o.value);
    for (const v of Object.values(o)) if (v && typeof v === "object") walk(v, depth + 1);
  };
  for (const i of items) if ("world" in i && i.world === world && (i.kind === "thing" || i.kind === "link" || i.kind === "thing-kind" || i.kind === "feature" || i.kind === "link-kind")) walk(i, 0);
  return out;
}

const cache = new WeakMap<Item[], Map<string, Map<string, Map<string, number>>>>();

// The values given for a field of this name in the world, most used first.
export function valuesUsed(items: Item[], world: string, field: string): string[] {
  let byWorld = cache.get(items);
  if (!byWorld) cache.set(items, (byWorld = new Map()));
  let pairs = byWorld.get(world);
  if (!pairs) byWorld.set(world, (pairs = valuePairs(items, world)));
  const seen = pairs.get(field.trim().toLowerCase());
  return seen ? [...seen.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v) : [];
}

// The words the world's fields use for one part: other names, words or allowed values.
export function fieldWordsUsed(items: Item[], world: string, part: "otherNames" | "words" | "choices"): string[] {
  const out = new Set<string>();
  for (const k of knownFields(items, world)) for (const w of k.field[part] ?? []) out.add(w);
  return [...out].sort((a, b) => a.localeCompare(b));
}

// The options for what's typed: those starting with it first, then those holding it; not what's typed
// itself, nor (for a list) what's in the list already.
export function matching(options: string[], typed: string, already: string[] = [], max = 10): string[] {
  const t = typed.trim().toLowerCase();
  const have = new Set(already.map((a) => a.trim().toLowerCase()));
  const free = options.filter((o) => o.toLowerCase() !== t && !have.has(o.toLowerCase()));
  const starts = free.filter((o) => o.toLowerCase().startsWith(t));
  const holds = t ? free.filter((o) => !o.toLowerCase().startsWith(t) && o.toLowerCase().includes(t)) : [];
  return [...starts, ...holds].slice(0, max);
}
