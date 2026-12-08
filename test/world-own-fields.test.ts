// Fields of an item's or connector's own, defined there (owner, 8 Dec: "a standard 'add a field' pop up
// with the raft of things asked for"): hint, other names, words and allowed values, kept with the field
// before it has a value.
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { ownFieldDefs, removeOwnField, setOwnField } from "../src/world/own-fields";
import { newWorld, newThing, thingKindsIn } from "../src/world/world";

const W = "mine";
function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const town = newThing(items, W, "Grenzstadt", [thingKindsIn(items, W)[0].key]);
  items = [...items, town];
  return { items, town: town.key };
}
const thing = (items: Item[], key: string) => items.find((i) => i.key === key) as Thing;

describe("an item's own fields, defined", () => {
  it("added with its hint and allowed values, before any value; a name already there is refused", () => {
    const w = setUp();
    const done = setOwnField(w.items, w.town, { name: "market day", about: "which day", choices: ["Mon", "Wed"] }, undefined, []);
    expect(ownFieldDefs(done.items, w.town)).toEqual([{ name: "market day", about: "which day", choices: ["Mon", "Wed"] }]);
    expect(setOwnField(done.items, w.town, { name: "Market Day" }, undefined, ["market day"]).problem).toMatch(/already/);
    for (const i of done.items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("renamed, its value follows; removed, its value goes", () => {
    const w = setUp();
    let items = setOwnField(w.items, w.town, { name: "market day" }, undefined, []).items;
    items = items.map((i) => (i.key === w.town && i.kind === "thing" ? { ...i, fields: [...i.fields, { field: "market day", value: "Wed" }] } : i));
    items = setOwnField(items, w.town, { name: "fair day" }, "market day", ["market day"]).items;
    expect(thing(items, w.town).fields).toEqual([{ field: "fair day", value: "Wed" }]);
    items = removeOwnField(items, w.town, "fair day");
    expect([thing(items, w.town).fields, thing(items, w.town).fieldDefs]).toEqual([[], undefined]);
  });
});

describe("a connector's own fields, defined", () => {
  it("shown before a value, with each way and its allowed values; removed with its values", async () => {
    const { newLinkKind } = await import("../src/world/world");
    const { join, fieldsOfLink, setLinkValue, removeLinkField } = await import("../src/world/links");
    let items: Item[] = newWorld([], "Mine", "starter");
    const place = thingKindsIn(items, W)[0].key;
    const a = newThing(items, W, "Alder", [place]); items = [...items, a];
    const b = newThing(items, W, "Birch", [place]); items = [...items, b];
    const road = newLinkKind(items, W, "lane", "none"); items = [...items, road];
    const made = join(items, W, a.key, road.key, b.key);
    items = made.items;
    const link = made.link!;
    items = setOwnField(items, link, { name: "toll", choices: ["1d", "2d"] }, undefined, []).items;
    items = setOwnField(items, link, { name: "speed", byDirection: true }, undefined, []).items;
    const read = () => fieldsOfLink(items, items.find((i) => i.key === link) as never).map((f) => `${f.name}${f.byDirection ? " (each way)" : ""}${f.choices ? ` [${f.choices.join(",")}]` : ""}`);
    expect(read()).toEqual(["toll [1d,2d]", "speed (each way)"]);
    items = setLinkValue(items, link, "toll", "2d");
    items = removeLinkField(items, link, "toll");
    expect(read()).toEqual(["speed (each way)"]);
    for (const i of items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });
});
