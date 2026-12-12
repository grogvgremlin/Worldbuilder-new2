// Generic items (owner, 12 Dec: "item templates need the option to become generic stubs - for example for
// journeys, building a horse for every journey doesn't really work. likewise if you have tracking on items,
// 'horse' may end up in about 50 places at once (or if using limiters not in the place you need to use it)";
// the proposal agreed: "Yup, let's try that").
//   - An item template ticked generic (or a flavour of one, unless it says otherwise) can be picked
//     wherever an item is (what moves, transport): a horse, not Bessie.
//   - It's read as an item of that template with nothing of its own: the template's values, its preset-free
//     fields, its features' values. A named item (Bessie) still works as before.
//   - It's never placed, tracked or counted: it isn't a thing, so nothing that places or counts things sees
//     it, and any number of journeys can use it at once.
// Build log "12 Dec: generic items".

import type { Item, Thing, ThingKind } from "../items/items";
import { kindLine } from "./kinds";
import { thingKindsIn } from "./world";

// Whether a template is generic: its own tick, else the nearest template above it that says.
export function isGeneric(items: Item[], kind: ThingKind): boolean {
  return kindLine(items, kind.world, kind.key).find((k) => k.generic !== undefined)?.generic ?? false;
}

// The generic templates in a world, by name.
export function genericTemplates(items: Item[], world: string): ThingKind[] {
  return thingKindsIn(items, world).filter((k) => isGeneric(items, k)).sort((a, b) => a.name.localeCompare(b.name));
}

function kindOf(items: Item[], key: string | undefined): ThingKind | undefined {
  return key ? items.find((i): i is ThingKind => i.kind === "thing-kind" && i.key === key) : undefined;
}

// A generic template read as an item: one of that template with nothing of its own. Not stored.
export function standIn(kind: ThingKind): Thing {
  return { key: kind.key, kind: "thing", world: kind.world, name: kind.name, kinds: [kind.key], fields: [] };
}

// What a journey's what moves or transport names: the item, or a generic template read as one.
export function holderOf(items: Item[], key: string | undefined): Thing | undefined {
  if (!key) return undefined;
  const thing = items.find((i): i is Thing => i.kind === "thing" && i.key === key);
  if (thing) return thing;
  const kind = kindOf(items, key);
  return kind && isGeneric(items, kind) ? standIn(kind) : undefined;
}

// Whether a key names a generic template (not a placed item).
export function isGenericKey(items: Item[], key: string | undefined): boolean {
  const kind = kindOf(items, key);
  return !!kind && isGeneric(items, kind);
}
