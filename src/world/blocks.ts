// Blocks (owner, 20 Dec; build log "20 Dec: waits until, blocks, and conditions on what something is",
// point 2): a feature's own condition, Open when, the same kind of condition as Waits until. Where the
// traveller comes to it (a place's feature on arriving there, a connector's on setting off along it, a
// range's on reaching where it starts) it waits until it's open; one that can never open (it reads nothing
// that changes, such as what the traveller is) stops the journey there. journeys.ts works them out.

import type { Item } from "../items/items";
import { featureLine } from "./feature-flavours";
import { alongEntryOf, isAlongKey } from "./along";
import { featuresOf } from "./features";
import { linkOf, rememberedFor, storedFeature } from "./lookups";

// A feature's Open when: its own, else the nearest feature it's a flavour of (a preset: its feature's).
export function openWhenOf(items: Item[], key: string): string | undefined {
  const f = storedFeature(items, key);
  const start = f?.form === "preset" && f.of ? f.of : key;
  for (const x of [...(f && start !== key ? [f] : []), ...featureLine(items, start)]) if (x.openWhen?.trim()) return x.openWhen.trim();
  return undefined;
}

// Whether any feature in these items has one (most worlds: none, so nothing is cut or checked).
export function anyBlocks(items: Item[]): boolean {
  return rememberedFor(items, "any blocks", () => items.some((i) => i.kind === "feature" && !!i.openWhen?.trim()));
}

// Whether a span along a connector (an entry with a feature, or an item sitting as a range) has a feature
// with an Open when: where it starts is then where a section starts.
export function spanHasBlock(items: Item[], key: string): boolean {
  if (!anyBlocks(items)) return false;
  if (isAlongKey(key)) {
    const feature = alongEntryOf(items, key)?.feature;
    return !!feature && !!openWhenOf(items, feature);
  }
  const place = linkOf(items, key)?.from ?? key;
  return featuresOf(items, place).some((r) => !r.off && !!openWhenOf(items, r.feature.key));
}
