// World: a word as well as, or instead of, the exact value (owner, 6 Dec: "fields and features should
// also take … qualitative descriptions as well as the current"): a field's definition lists its words
// (flat, hilly); an item's value can be a word, an exact value, or both ("40 miles", far).
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { newThingKind, newWorld, thingsIn } from "../src/world/world";
import { quickAdd } from "../src/world/quick";
import { shownValue } from "../src/world/kinds";

function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const W = "mine";
  const place = newThingKind(items, W, "Region", { fields: [{ name: "terrain", words: ["flat", "hilly"] }, { name: "size", words: ["small", "large"] }] });
  items = [...items, place];
  return { items, W, place };
}

describe("word values", () => {
  it("Quick add: a word from the field's list is kept as the word; anything else as the value", () => {
    const { items: start, W, place } = setUp();
    const done = quickAdd(start, W, "@Sylvania :Region {terrain: Hilly, size: 300 leagues}");
    expect(done.problems).toEqual([]);
    const s = thingsIn(done.items, W).find((t) => t.name === "Sylvania") as Thing;
    expect(s.fields).toEqual([
      { of: place.key, field: "terrain", value: "", word: "hilly" },
      { of: place.key, field: "size", value: "300 leagues" },
    ]);
    for (const i of done.items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("reads as the value, the word, or both", () => {
    expect(shownValue({ field: "size", value: "300 leagues", word: "large" })).toBe("300 leagues (large)");
    expect(shownValue({ field: "size", value: "", word: "large" })).toBe("large");
    expect(shownValue({ field: "size", value: "300 leagues" })).toBe("300 leagues");
  });
});
