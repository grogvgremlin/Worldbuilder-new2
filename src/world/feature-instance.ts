// A feature on one item (or connector) with fields of its own, and promoting what's there (owner, 8 Dec:
// "be able to add fields to the instance of the feature as well (ie specific to the card), and to be
// able to promote that to a feature of its own (likewise promoting presets)"; asked which promote:
// "Choose from the 3"):
//   - a field here added to the feature, for everything it's on;
//   - this one made a new feature (its fields and the ones added here), which it then is;
//   - its values made a new preset of the feature, which it then is when added by hand.
// All three on a second named copy and on item templates too, and an existing preset with the same
// values offered (owner, 8 Dec: "They should be … Equally if it matches a preset the link should be
// offered").
// An extra field is kept as one of the holder's own values for the feature, with a field the feature
// doesn't have; features.ts valuesOf reads it back marked `extra`.
// Build log "8 Dec 2026: World — features on the instance".

import type { Feature, Item } from "../items/items";
import { activateFeature, setFeatureAlias, setFeatureName, setFeatureOn, setFeatureValue, type FeatureRead } from "./features";
import { featuresIn, newFeature } from "./world";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A field for this one only, with its value (a field with nothing in it isn't kept).
export function addInstanceField(items: Item[], holderKey: string, read: FeatureRead, field: string, value: string): { items: Item[]; problem?: string } {
  const name = field.trim();
  if (!name) return { items, problem: "the field needs a name" };
  if (!value.trim()) return { items, problem: `${name} needs a value here` };
  if (read.values.some((v) => same(v.field, name))) return { items, problem: `${read.feature.name} already has ${name}` };
  return { items: setFeatureValue(items, holderKey, read.feature.key, name, value.trim(), read.copy) };
}

// A field added here becomes one of the feature's own, for everything it's on; its value here stays.
export function fieldToFeature(items: Item[], featureKey: string, field: string): Item[] {
  return items.map((i) => (i.kind === "feature" && i.key === featureKey && !(i.fields ?? []).some((f) => same(f.name, field)) ? { ...i, fields: [...(i.fields ?? []), { name: field }] } : i));
}

// Whether this one was added here by hand (its feature or preset), rather than by a template or package.
export function byHand(items: Item[], holderKey: string, read: FeatureRead): string | undefined {
  const holder = items.find((i) => i.key === holderKey) as { features?: string[] } | undefined;
  return (holder?.features ?? []).includes(read.route[0]) && read.route.length <= 2 ? read.route[0] : undefined;
}

// Takes this one off: by hand, it goes; brought by a template or package, it's switched off here. A
// named copy by its own id.
function takeOff(items: Item[], holderKey: string, read: FeatureRead): Item[] {
  if (read.copy) return setFeatureOn(items, holderKey, read.id, false);
  const top = byHand(items, holderKey, read);
  return top ? setFeatureOn(items, holderKey, top, false) : setFeatureOn(items, holderKey, read.feature.key, false);
}

function nameTaken(items: Item[], world: string, name: string): boolean {
  return featuresIn(items, world).some((f) => f.form !== "group" && same(f.name, name));
}

// This one made a feature of its own: the feature's fields and the ones added here, in its type, going
// where it goes. Here, the old one comes off and the new one goes on with the values it had (its name
// here kept). Its key back.
export function instanceToFeature(items: Item[], holderKey: string, read: FeatureRead, name: string): { items: Item[]; feature?: string; problem?: string } {
  const clean = name.trim();
  const old = read.feature;
  if (!clean) return { items, problem: "the new feature needs a name" };
  if (nameTaken(items, old.world, clean)) return { items, problem: `there's a feature called ${clean} already` };
  const fields = [...(old.fields ?? []), ...read.values.filter((v) => v.extra).map((v) => ({ name: v.field }))];
  const made: Feature = newFeature(items, old.world, clean, "feature", { fields, ...(old.in ? { in: old.in } : {}), ...(old.on ? { on: old.on } : old.for ? { for: old.for } : {}) });
  let out = takeOff([...items, made], holderKey, read);
  const done = activateFeature(out, holderKey, made.key);
  if (done.refused.length) return { items, problem: `it can't go here: ${done.refused.map((m) => m.why).join("; ")}` };
  out = done.items;
  for (const v of read.values.filter((x) => x.value)) out = setFeatureValue(out, holderKey, made.key, v.field, v.value);
  const named = read.name ?? read.copy;
  if (named) out = setFeatureName(out, holderKey, made.key, named);
  return { items: out, feature: made.key };
}

// Its values made a new preset of the feature (the feature's own fields only: one added here stays
// here). Added by hand, this one then is that preset; brought by a template or package, it stays as it
// is. Its key back.
export function instanceToPreset(items: Item[], holderKey: string, read: FeatureRead, name: string): { items: Item[]; preset?: string; problem?: string } {
  const clean = name.trim();
  const feature = read.feature;
  if (!clean) return { items, problem: "the new preset needs a name" };
  if (nameTaken(items, feature.world, clean)) return { items, problem: `there's a feature or preset called ${clean} already` };
  const values = read.values.filter((v) => !v.extra && v.value).map((v) => ({ field: v.field, value: v.value }));
  if (!values.length) return { items, problem: "there are no values to make a preset of" };
  const made: Feature = newFeature(items, feature.world, clean, "preset", { of: feature.key, values });
  const out: Item[] = [...items, made];
  if (!byHand(items, holderKey, read)) return { items: out, preset: made.key };
  return { items: becomePreset(out, holderKey, read, made.key), preset: made.key };
}

// A preset of the feature with exactly the values this one has (fields added here aside), other than the
// one it already is.
export function matchingPreset(items: Item[], read: FeatureRead): Feature | undefined {
  const mine = read.values.filter((v) => !v.extra && v.value).map((v) => `${v.field}=${v.value}`).sort().join("|");
  if (!mine) return undefined;
  return featuresIn(items, read.feature.world, "preset").find((p) => p.of === read.feature.key && p.key !== read.preset?.key && (p.values ?? []).filter((v) => v.value).map((v) => `${v.field}=${v.value}`).sort().join("|") === mine);
}

// This one (added by hand) is then that preset: its values come from it; fields added here, its name
// and what it goes by stay.
export function usePreset(items: Item[], holderKey: string, read: FeatureRead, preset: string): Item[] {
  return byHand(items, holderKey, read) ? becomePreset(items, holderKey, read, preset) : items;
}

function becomePreset(items: Item[], holderKey: string, read: FeatureRead, preset: string): Item[] {
  const feature = read.feature.key;
  let out = takeOff(items, holderKey, read);
  // A second copy goes back on as a second copy, by the same name.
  out = read.copy ? activateFeature(out, holderKey, preset, "both", { [feature]: read.copy }).items : activateFeature(out, holderKey, preset).items;
  for (const v of read.values.filter((x) => x.extra)) out = setFeatureValue(out, holderKey, feature, v.field, v.value, read.copy);
  if (read.name) out = setFeatureName(out, holderKey, feature, read.name);
  if (read.as) out = setFeatureAlias(out, holderKey, feature, read.as);
  return out;
}
