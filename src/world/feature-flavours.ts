// Flavours of features (owner, 10 Dec: "should be able to subclass other features like items (e.g. Gate
// house a subclass of wall), adjustments, promotion to its own thing, etc. should follow the same pattern
// as other stuff"). As item templates' flavours (kinds.ts):
//   - a flavour has its parent's fields as well as its own; it can hide one that doesn't apply here
//     (`fieldsHidden`, "parent|field") and add its own;
//   - unless it says otherwise it takes its parent's type (`in`), where it goes (`on`) and whether it
//     sits along connectors;
//   - whatever names the parent takes the flavour too: a rule against walls rules out a gatehouse, and
//     walls switched off on a journey switch the gatehouse off;
//   - Make it its own: its fields (inherited and its own) copied in, and no longer a flavour.
// Its values on an item are its own (`of` the flavour's key), so nothing moves when it becomes its own.
// Build log "10 Dec 2026: World — what moves, transport types, feature flavours".

import type { Feature, Item, KindField } from "../items/items";
import { storedFeature } from "./lookups";

// A feature as read: a flavour with its parent's fields and sits-along. Never saved back as is.
export function featureOf(items: Item[], key: string): Feature | undefined {
  const f = storedFeature(items, key);
  return f && featureAsRead(items, f);
}

// A feature and the features it's a flavour of, from itself up: Gate house, Wall. A loop stops there.
export function featureLine(items: Item[], key: string): Feature[] {
  const line: Feature[] = [];
  for (let f = storedFeature(items, key); f && !line.includes(f); f = f.flavourOf ? storedFeature(items, f.flavourOf) : undefined) line.push(f);
  return line;
}

// The keys a feature (or a preset, by its feature) counts as: itself and what it's a flavour of.
export function featureLineKeys(items: Item[], key: string): string[] {
  const f = storedFeature(items, key);
  const start = f?.form === "preset" && f.of ? f.of : key;
  const line = featureLine(items, start).map((x) => x.key);
  return [...new Set([key, ...line])];
}

// Its flavours, at any depth.
export function featureFlavours(items: Item[], key: string): Feature[] {
  return items.filter((i): i is Feature => i.kind === "feature" && i.key !== key && featureLine(items, i.key).slice(1).some((a) => a.key === key));
}

// The fields a feature offers, its parents' first, each with the feature it comes from. `hidden`: hidden
// here, or by a flavour between (still listed, so it can be shown again).
type OfferedField = { of: string; field: KindField; inherited: boolean; hidden: boolean };
export function featureFieldsOffered(items: Item[], key: string): OfferedField[] {
  const line = featureLine(items, key);
  const hiddenBelow = (of: string, id: string) => line.slice(0, line.findIndex((f) => f.key === of)).some((f) => f.fieldsHidden?.includes(id));
  return [...line].reverse().flatMap((f) => (f.fields ?? []).map((field) => ({ of: f.key, field, inherited: f.key !== key, hidden: hiddenBelow(f.key, `${f.key}|${field.name}`) })));
}

// The fields it has, as read: not hidden, one of each name (the nearest wins), its parents' first.
function fieldsAsRead(items: Item[], key: string): KindField[] {
  const shown = featureFieldsOffered(items, key).filter((o) => !o.hidden);
  const out: KindField[] = [];
  for (const o of shown) {
    const at = out.findIndex((f) => f.name.trim().toLowerCase() === o.field.name.trim().toLowerCase());
    if (at >= 0) out[at] = o.field;
    else out.push(o.field);
  }
  return out;
}

// A feature as it's read everywhere: a flavour with its parents' fields, and their type, where it goes
// and sits-along unless it has its own. Anything else as stored. Never saved back as it is.
export function featureAsRead(items: Item[], feature: Feature): Feature {
  if (feature.form !== "feature" || !feature.flavourOf) return feature;
  const parent = storedFeature(items, feature.flavourOf);
  if (!parent || featureLine(items, feature.key).length < 2) return feature;
  const above = featureAsRead(items, parent);
  const fields = fieldsAsRead(items, feature.key);
  const goes = feature.on || feature.for ? {} : { ...(above.on ? { on: above.on } : {}), ...(above.for ? { for: above.for } : {}) };
  return {
    ...feature,
    ...goes,
    ...(fields.length ? { fields } : { fields: undefined }),
    ...(feature.in === undefined && above.in ? { in: above.in, ...(above.alsoIn ? { alsoIn: above.alsoIn } : {}) } : {}),
    ...(feature.sitsOn === undefined && above.sitsOn ? { sitsOn: true } : {}),
    ...(feature.sitsAs === undefined && above.sitsAs ? { sitsAs: above.sitsAs } : {}),
  };
}

// Makes it a flavour of `parent` (or of nothing). Refused if that would make a loop, or the parent isn't
// a feature.
export function setFeatureFlavourOf(items: Item[], key: string, parent: string | null): { items: Item[]; problem?: string } {
  if (parent === key) return { items, problem: "a feature can't be a flavour of itself" };
  if (parent && storedFeature(items, parent)?.form !== "feature") return { items, problem: "only a feature can have flavours" };
  if (parent && featureLine(items, parent).some((f) => f.key === key)) return { items, problem: "that feature is already a flavour of this one" };
  return { items: items.map((i) => (i.kind === "feature" && i.key === key ? tidy({ ...i, flavourOf: parent ?? undefined, ...(parent ? {} : { fieldsHidden: undefined }) }) : i)) };
}

// Make it its own: what it read from its parents copied in (fields, type, where it goes, sits along),
// and no longer a flavour. Its values on items stay (they're already its own).
export function makeFeatureItsOwn(items: Item[], key: string): Item[] {
  const f = storedFeature(items, key);
  if (!f?.flavourOf) return items;
  const read = featureAsRead(items, f);
  const own: Feature = tidy({ ...read, flavourOf: undefined, fieldsHidden: undefined });
  return items.map((i) => (i.kind === "feature" && i.key === key ? own : i));
}

function tidy(f: Feature): Feature {
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)) as Feature;
}
