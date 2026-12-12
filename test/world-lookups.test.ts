// One item by its key and kind, and any item's name (src/world/lookups.ts; clean-up, 12 Dec).

import { describe, expect, it } from "vitest";
import type { Item, Link, Model, Thing, ThingKind } from "../src/items/items";
import { itemName, linkOf, modelOf, thingKindOf, thingOf } from "../src/world/lookups";

const W = "mine";
const place: ThingKind = { key: `${W}.kind.place`, kind: "thing-kind", world: W, name: "Place", fields: [] };
const nuln: Thing = { key: `${W}.thing.nuln`, kind: "thing", world: W, name: "Nuln", kinds: [place.key], fields: [] };
const road: Link = { key: `${W}.link.1`, kind: "link", world: W, name: "", from: nuln.key, linkKind: `${W}.link-kind.road`, to: nuln.key };
const speed: Model = { key: `${W}.model.speed`, kind: "model", world: W, name: "Speed", measure: "length", rate: "9", inputs: [] };
const items: Item[] = [place, nuln, road, speed];

describe("lookups", () => {
  it("finds an item of the kind asked for, and nothing of another kind under the same key", () => {
    expect(thingOf(items, nuln.key)?.name).toBe("Nuln");
    expect(thingKindOf(items, place.key)?.name).toBe("Place");
    expect(linkOf(items, road.key)?.from).toBe(nuln.key);
    expect(modelOf(items, speed.key)?.name).toBe("Speed");
    expect(thingOf(items, place.key)).toBeUndefined();
    expect(modelOf(items, nuln.key)).toBeUndefined();
  });

  it("no key, or a key that isn't there: nothing", () => {
    expect(thingOf(items, undefined)).toBeUndefined();
    expect(thingOf(items, "")).toBeUndefined();
    expect(linkOf(items, `${W}.link.2`)).toBeUndefined();
  });

  it("a name by key: the key itself, or the fallback given, when there's no such item", () => {
    expect(itemName(items, nuln.key)).toBe("Nuln");
    expect(itemName(items, "gone")).toBe("gone");
    expect(itemName(items, "gone", "?")).toBe("?");
    expect(itemName(items, undefined, "Its template")).toBe("Its template");
  });
});
