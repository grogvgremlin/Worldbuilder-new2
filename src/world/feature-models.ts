// Models on features (owner, 15 Dec: "This is more about putting models on features … wherever something
// interacts - the weariness example, but also a feature that reacts differently depending on how fast you
// travel through it"; build log "15 Dec: the traveller's models, and models on features", point 5).
//
// A feature can name a during model for a variable ("weariness: Marsh weariness"). It's used whilst the
// traveller is inside it; on leaving, the traveller's own model is used again (the running total carries
// on from where it is: the whilst-here and unwind rules, #296, still apply to the feature's values).
//   - Inside: on a connector it's on (or the part of it a range covers, which is then a section of its own),
//     across a place with a size, at a place it's on (arriving and waiting there). A point along a leg
//     that isn't a stop acts over the leg, as its values do.
//   - Over the leg's own model and settings; switch the feature off on the event not to use it.
//   - A travel model on a feature reads the speed the traveller would have there by its name (`speed`, or
//     what the leg's own model gives): "pace = speed * 0.5" halves it inside the marsh.
// Features carry during models only. A preset reads its feature's; a flavour its parents' after its own.

import type { Item, Model } from "../items/items";
import { featureLine } from "./feature-flavours";
import { modelOf } from "./lookups";
import { variableOf } from "./journey-models";
import { namedModels } from "./traveller-models";
import { alongEntryOf } from "./along";
import { isAlongKey } from "./along";
import { featuresOf } from "./features";
import { linkOf } from "./lookups";
import { rememberedFor } from "./lookups";

// A feature's during models, by variable: its own, then those it's a flavour of (a preset: its feature's).
export function featureDuringModels(items: Item[], key: string): Model[] {
  const f = items.find((i) => i.kind === "feature" && i.key === key);
  if (!f || f.kind !== "feature") return [];
  const line = [...(f.form === "preset" ? [f] : []), ...featureLine(items, f.form === "preset" && f.of ? f.of : key)];
  const out: Model[] = [];
  for (const x of line) for (const k of namedModels(x, "during")) {
    const m = modelOf(items, k);
    const v = m && variableOf(m);
    if (m && v && !out.some((o) => variableOf(o) === v)) out.push(m);
  }
  return out;
}

// Whether any feature in the items names a model (so sections need cutting at ranges): remembered.
export function anyFeatureModels(items: Item[]): boolean {
  return rememberedFor(items, "any feature models", () => items.some((i) => i.kind === "feature" && namedModels(i, "during").length > 0));
}

// The models used inside, by variable, from the features acting there (nearest first: the first wins), each
// with the feature's name.
export type Inside = Map<string, { model: Model; from: string }>;
export function insideModels(items: Item[], features: { key: string; name: string; off: boolean }[]): Inside {
  const out: Inside = new Map();
  for (const f of features) {
    if (f.off) continue;
    for (const m of featureDuringModels(items, f.key)) {
      const v = variableOf(m)!;
      if (!out.has(v)) out.set(v, { model: m, from: f.name });
    }
  }
  return out;
}

// Whether a span along a connector (an entry with a feature, or an item sitting as a range) has a feature
// naming a model: its inside is then a section of its own.
export function spanHasModels(items: Item[], key: string): boolean {
  if (!anyFeatureModels(items)) return false;
  if (isAlongKey(key)) {
    const feature = alongEntryOf(items, key)?.feature;
    return !!feature && featureDuringModels(items, feature).length > 0;
  }
  const place = linkOf(items, key)?.from ?? key;
  return featuresOf(items, place).some((r) => !r.off && featureDuringModels(items, r.feature.key).length > 0);
}
