// Autocomplete from what's in the world (owner, 12 Dec: "can we get autocomplete in things like the add
// fields and feature boxes as well?"). src/world/suggestions.ts.
import { describe, expect, it } from "vitest";
import type { Item } from "../src/items/items";
import { fieldWordsUsed, matching, valuesUsed } from "../src/world/suggestions";

const W = "w";
const items = [
  { key: "w.thing.a", kind: "thing", world: W, name: "A", kinds: [], fields: [{ field: "Material", value: "stone" }, { field: "height", value: "10" }] },
  { key: "w.thing.b", kind: "thing", world: W, name: "B", kinds: [], fields: [{ field: "material", value: "wood" }, { field: "material", of: "w.feature.walls", value: "stone" }] },
  { key: "w.feature.walls", kind: "feature", world: W, name: "Walls", fields: [{ name: "material", words: ["sturdy"], otherNames: ["made of"], choices: ["stone", "wood", "brick"] }], values: [{ field: "material", value: "brick" }] },
  { key: "x.thing.c", kind: "thing", world: "x", name: "C", kinds: [], fields: [{ field: "material", value: "glass" }] },
] as unknown as Item[];

describe("what's in the world, offered as you type", () => {
  it("a field's values, from items, features and their values, any case, most used first; this world only", () => {
    expect(valuesUsed(items, W, "material")).toEqual(["stone", "brick", "wood"]);
    expect(valuesUsed(items, W, "nothing")).toEqual([]);
  });

  it("the words the world's fields use", () => {
    expect(fieldWordsUsed(items, W, "otherNames")).toEqual(["made of"]);
    expect(fieldWordsUsed(items, W, "choices")).toEqual(["brick", "stone", "wood"]);
  });

  it("those starting with what's typed first, then those holding it; not what's there already", () => {
    expect(matching(["stone", "flagstone", "wood"], "st")).toEqual(["stone", "flagstone"]);
    expect(matching(["stone", "wood"], "", ["Stone"])).toEqual(["wood"]);
  });
});
