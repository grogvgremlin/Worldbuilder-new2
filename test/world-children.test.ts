// World: every card notes its child cards (owner, 6 Dec: "cards should note their child cards (all
// types)"): one reading, madeFromThis, gives each card's children by how they hang off it.
import { describe, expect, it } from "vitest";
import type { Item } from "../src/items/items";
import { newFeature, newLinkKind, newThing, newThingKind, newWorld, thingKindsIn, thingsIn } from "../src/world/world";
import { firstTree } from "../src/world/places";
import { cloneLinkKind } from "../src/world/kinds";
import { madeFromThis } from "../src/world/children";

const names = (items: Item[], keys: string[]) => keys.map((k) => items.find((i) => i.key === k)?.name);
const read = (items: Item[], key: string) => madeFromThis(items, key).map((g) => `${g.label}: ${names(items, g.keys).join(", ")}`);

describe("cards note their child cards", () => {
  it("an item: what's inside it in each tree, a group's members", () => {
    let items: Item[] = newWorld([], "New world", "sample");
    const W = items[0].key;
    const k = (n: string) => thingsIn(items, W).find((t) => t.name === n)!.key;
    expect(read(items, k("Wissenland"))[0]).toBe("Inside it · in: Nuln, Zweibrücken (west bank)");
    const holding = cloneLinkKind(items, W, firstTree(items, W)!, "holding", "none", false); items = holding.items;
    expect(read(items, k("Wissenland"))).toEqual(["Inside it · in: Nuln, Zweibrücken (west bank)"]);
    const groups = thingsIn(items, W).filter((t) => read(items, t.key).some((l) => l.startsWith("Members")));
    expect(groups.length).toBeGreaterThan(0);
  });

  it("an item template: its flavours and its items; a feature: its presets; a group: what's in it", () => {
    let items: Item[] = newWorld([], "Mine", "starter");
    const W = "mine";
    const place = thingKindsIn(items, W)[0].key;
    const city = newThingKind(items, W, "City", { flavourOf: place }); items = [...items, city];
    const port = newThingKind(items, W, "Port", { flavourOf: city.key }); items = [...items, port];
    const nuln = newThing(items, W, "Nuln", [city.key]); items = [...items, nuln];
    const hut = newThing(items, W, "Hut", [place]); items = [...items, hut];
    expect(read(items, place)).toEqual(["Flavours: City", "Items: Hut"]);
    expect(read(items, city.key)).toEqual(["Flavours: Port", "Items: Nuln"]);
    const defences = newFeature(items, W, "Defences", "group"); items = [...items, defences];
    const walls = newFeature(items, W, "Walls", "feature", { in: defences.key, fields: [{ name: "height" }] }); items = [...items, walls];
    const stone = newFeature(items, W, "Stone walls", "preset", { of: walls.key }); items = [...items, stone];
    const pack = newFeature(items, W, "Fort", "package", { has: [stone.key] }); items = [...items, pack];
    expect(read(items, defences.key)).toEqual(["In this group: Walls"]);
    expect(read(items, walls.key)).toEqual(["Presets: Stone walls"]);
    expect(read(items, pack.key)).toEqual(["In this package: Stone walls"]);
    expect(read(items, stone.key)).toEqual([]);
  });

  it("a link kind: its flavours and the trees derived from it", () => {
    let items: Item[] = newWorld([], "Mine", "starter");
    const W = "mine";
    const road = newLinkKind(items, W, "road", "none"); items = [...items, road];
    const paved = newLinkKind(items, W, "paved road", "none", { flavourOf: road.key }); items = [...items, paved];
    expect(read(items, road.key)).toEqual(["Flavours: paved road"]);
    const tree = firstTree(items, W)!;
    items = cloneLinkKind(items, W, tree, "holding", "none", true).items;
    expect(read(items, tree)).toEqual(["Derived from it: holding"]);
  });
});
