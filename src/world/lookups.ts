// Finding one item by its key: a world item, an item template, a connector, a model, an event template,
// an event; and any item's name. One small set of lookups, used everywhere (clean-up, 12 Dec: "find by
// key and kind" was hand-written in many places; rebuild/world-state-of-play.md §3.4).
// These read the stored item as it is. Where an item is read with its parents' settings (a link kind or a
// feature that's a flavour), use `linkKindOf` (links.ts) or `featureOf` (features.ts) instead.

import type { EventTemplate, Feature, Item, Link, LinkKind, Model, Sandbox, Thing, ThingKind, WorldEvent } from "../items/items";

// --- Remembered per list of items (large worlds, 13 Dec) ---------------------------------------------
// A large world (500 places, 1,000 roads) took seconds to draw on a phone: the same lists and finds
// were worked out again for every box and every link. The items are never changed in place (each
// change makes a new list), so what's worked out from one list holds while that list does. Kept beside
// the list itself, so it goes when the list goes. A list grown in place (push) starts afresh.
const memory = new WeakMap<Item[], { length: number; values: Map<string, unknown> }>();

export function rememberedFor<T>(items: Item[], id: string, work: () => T): T {
  let held = memory.get(items);
  if (!held || held.length !== items.length) {
    held = { length: items.length, values: new Map() };
    memory.set(items, held);
  }
  if (held.values.has(id)) return held.values.get(id) as T;
  const value = work();
  held.values.set(id, value);
  return value;
}

// Every item with each key (a key is one item's, but nothing stops two sorts sharing one).
function byKey(items: Item[]): Map<string, Item[]> {
  return rememberedFor(items, "by key", () => {
    const out = new Map<string, Item[]>();
    for (const i of items) out.set(i.key, [...(out.get(i.key) ?? []), i]);
    return out;
  });
}

// The first item with this key, of this sort; with `world`, only if it's in that world (clean-up, 20 Dec:
// "the world's list, find by key" was written out by hand in many places).
function keyed<T extends Item>(items: Item[], key: string | undefined, kind: Item["kind"], world?: string): T | undefined {
  const found = key ? (byKey(items).get(key)?.find((i) => i.kind === kind) as T | undefined) : undefined;
  return world === undefined || (found as { world?: string } | undefined)?.world === world ? found : undefined;
}

// A world item (a place, a person, a road).
export function thingOf(items: Item[], key: string | undefined, world?: string): Thing | undefined {
  return keyed<Thing>(items, key, "thing", world);
}

// An item template.
export function thingKindOf(items: Item[], key: string | undefined, world?: string): ThingKind | undefined {
  return keyed<ThingKind>(items, key, "thing-kind", world);
}

// A link: a connector, or a link in a tree or group.
export function linkOf(items: Item[], key: string | undefined, world?: string): Link | undefined {
  return keyed<Link>(items, key, "link", world);
}

// A model, or a model package.
export function modelOf(items: Item[], key: string | undefined): Model | undefined {
  return keyed<Model>(items, key, "model");
}

// An event template.
export function templateOf(items: Item[], key: string | undefined): EventTemplate | undefined {
  return keyed<EventTemplate>(items, key, "event-template");
}

// An event.
export function eventOf(items: Item[], key: string | undefined): WorldEvent | undefined {
  return keyed<WorldEvent>(items, key, "event");
}

// A link kind (a tree, a group kind, a network type) as stored; `linkKindOf` (links.ts) reads its parents'.
export function storedLinkKind(items: Item[], key: string | undefined, world?: string): LinkKind | undefined {
  return keyed<LinkKind>(items, key, "link-kind", world);
}

// A feature as stored; `featureOf` (feature-flavours.ts) reads its parents'.
export function storedFeature(items: Item[], key: string | undefined): Feature | undefined {
  return keyed<Feature>(items, key, "feature");
}

// A sandbox (a world, or a Lists pick-up sandbox); `worldOf` (world.ts) only a world.
export function sandboxOf(items: Item[], key: string | undefined): Sandbox | undefined {
  return keyed<Sandbox>(items, key, "sandbox");
}

// Any item by its key, whatever its sort (the first, if two sorts share one).
export function itemOf(items: Item[], key: string | undefined): Item | undefined {
  return key !== undefined ? byKey(items).get(key)?.[0] : undefined;
}

// Any item's name by its key; `fallback` (the key itself, unless given) when there's no such item.
export function itemName(items: Item[], key: string | undefined, fallback = key ?? ""): string {
  return itemOf(items, key)?.name ?? fallback;
}
