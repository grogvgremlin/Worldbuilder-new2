// Finding one item by its key: a world item, an item template, a connector, a model, an event template,
// an event; and any item's name. One small set of lookups, used everywhere (clean-up, 12 Dec: "find by
// key and kind" was hand-written in many places; rebuild/world-state-of-play.md §3.4).
// These read the stored item as it is. Where an item is read with its parents' settings (a link kind or a
// feature that's a flavour), use `linkKindOf` (links.ts) or `featureOf` (features.ts) instead.

import type { EventTemplate, Item, Link, Model, Thing, ThingKind, WorldEvent } from "../items/items";

// A world item (a place, a person, a road).
export function thingOf(items: Item[], key: string | undefined): Thing | undefined {
  return key ? items.find((i): i is Thing => i.kind === "thing" && i.key === key) : undefined;
}

// An item template.
export function thingKindOf(items: Item[], key: string | undefined): ThingKind | undefined {
  return key ? items.find((i): i is ThingKind => i.kind === "thing-kind" && i.key === key) : undefined;
}

// A link: a connector, or a link in a tree or group.
export function linkOf(items: Item[], key: string | undefined): Link | undefined {
  return key ? items.find((i): i is Link => i.kind === "link" && i.key === key) : undefined;
}

// A model, or a model package.
export function modelOf(items: Item[], key: string | undefined): Model | undefined {
  return key ? items.find((i): i is Model => i.kind === "model" && i.key === key) : undefined;
}

// An event template.
export function templateOf(items: Item[], key: string | undefined): EventTemplate | undefined {
  return key ? items.find((i): i is EventTemplate => i.kind === "event-template" && i.key === key) : undefined;
}

// An event.
export function eventOf(items: Item[], key: string | undefined): WorldEvent | undefined {
  return key ? items.find((i): i is WorldEvent => i.kind === "event" && i.key === key) : undefined;
}

// Any item's name by its key; `fallback` (the key itself, unless given) when there's no such item.
export function itemName(items: Item[], key: string | undefined, fallback = key ?? ""): string {
  return items.find((i) => i.key === key)?.name ?? fallback;
}
