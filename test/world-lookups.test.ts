// One item by its key and kind, and any item's name (src/world/lookups.ts; clean-up, 12 Dec).

import { describe, expect, it } from "vitest";
import type { Feature, Item, Link, LinkKind, Model, Sandbox, Thing, ThingKind } from "../src/items/items";
import { itemName, itemOf, linkOf, modelOf, sandboxOf, storedFeature, storedLinkKind, thingKindOf, thingOf } from "../src/world/lookups";
import { inWorld, sortedByName, worldOf } from "../src/world/world";
import { firstPerVariable } from "../src/world/traveller-models";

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

  // Clean-up, 20 Dec: the stored link kind, feature and sandbox, and any item by key, found the same way.
  it("a link kind, feature or sandbox as stored, and any item by key", () => {
    const tree: LinkKind = { key: `${W}.link-kind.road`, kind: "link-kind", world: W, name: "Road", hierarchy: "none" } as LinkKind;
    const marsh: Feature = { key: `${W}.feature.marsh`, kind: "feature", world: W, name: "Marsh", form: "feature" } as Feature;
    const sandbox: Sandbox = { key: W, kind: "sandbox", name: "Mine", world: true } as Sandbox;
    const pickUp: Sandbox = { key: "lists", kind: "sandbox", name: "Lists" } as Sandbox;
    const all: Item[] = [...items, tree, marsh, sandbox, pickUp];
    expect(storedLinkKind(all, tree.key)?.name).toBe("Road");
    expect(storedFeature(all, marsh.key)?.name).toBe("Marsh");
    expect(storedFeature(all, tree.key)).toBeUndefined();
    expect(sandboxOf(all, "lists")?.name).toBe("Lists");
    expect(worldOf(all, W)?.name).toBe("Mine");
    expect(worldOf(all, "lists")).toBeUndefined(); // a sandbox that isn't a world
    expect(itemOf(all, nuln.key)?.kind).toBe("thing");
    expect(itemOf(all, undefined)).toBeUndefined();
  });

  it("one model per variable, the first holder naming it winning", () => {
    const tiring: Model = { key: `${W}.model.tiring`, kind: "model", world: W, name: "Tiring", measure: "carried", carries: "weariness", rate: "1", inputs: [] };
    const dwarfTiring: Model = { ...tiring, key: `${W}.model.dwarf-tiring`, name: "Dwarf tiring" };
    const all: Item[] = [...items, tiring, dwarfTiring];
    const got = firstPerVariable(all, [{ name: "Bob", keys: [dwarfTiring.key] }, { name: "Dwarf", keys: [tiring.key, speed.key, "missing"] }]);
    expect(got.map((t) => [t.variable, t.model.name, t.from])).toEqual([["weariness", "Dwarf tiring", "Bob"], ["how fast", "Speed", "Dwarf"]]);
  });

  it("with a world, only an item in that world", () => {
    expect(thingOf(items, nuln.key, W)?.name).toBe("Nuln");
    expect(thingOf(items, nuln.key, "elsewhere")).toBeUndefined();
    expect(linkOf(items, road.key, "elsewhere")).toBeUndefined();
    expect(thingKindOf(items, place.key, W)?.name).toBe("Place");
  });

  it("a world's items of one sort, frozen and shared; sorted by name as a copy", () => {
    const other: Thing = { ...nuln, key: "far.thing.altdorf", world: "far", name: "Altdorf" };
    const all: Item[] = [...items, other, { ...nuln, key: `${W}.thing.averheim`, name: "Averheim" }];
    const things = inWorld(all, W, "thing");
    expect(things.map((t) => t.name)).toEqual(["Nuln", "Averheim"]);
    expect(inWorld(all, W, "thing")).toBe(things); // remembered
    expect(Object.isFrozen(things)).toBe(true);
    expect(inWorld(all, "far", "thing").map((t) => t.name)).toEqual(["Altdorf"]);
    expect(inWorld(all, W, "event")).toEqual([]);
    expect(sortedByName(things).map((t) => t.name)).toEqual(["Averheim", "Nuln"]);
  });
});
