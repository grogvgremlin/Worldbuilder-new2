// Stub features (owner, 7 Dec: "'Stub Features' by name also works for items"; "no to stubs and
// values"; made an item: "that should open the item card … if I upgrade one important old well I don't
// want to make all of them items").
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { addStubFeature, othersWithStub, removeStubFeature, stubFeatureToFeature, stubFeatureToItem, stubFeaturesOf } from "../src/world/stub-features";
import { featuresOf } from "../src/world/features";
import { featuresIn, newFeature } from "../src/world/world";
import { flagsIn } from "../src/world/kinds";
import { parentOf } from "../src/world/places";
import { newWorld, thingsIn } from "../src/world/world";

const W = "mine";
function setUp() {
  const items: Item[] = newWorld([], "Mine", "sample");
  const [town, village] = thingsIn(items, W).filter((t) => t.kinds.length).slice(-2);
  return { items, town: town.key, village: village.key, townName: town.name };
}

describe("stub features on items", () => {
  it("a name only, flagged as information; a second by the same name is refused", () => {
    const w = setUp();
    const added = addStubFeature(w.items, w.town, "Old well");
    expect(stubFeaturesOf(added.items, w.town)).toEqual(["Old well"]);
    expect(addStubFeature(added.items, w.town, "old WELL").problem).toMatch(/already here/);
    expect(flagsIn(added.items, W).some((f) => f.level === "info" && f.why === `${w.townName}: Old well is a stub feature (a name only)`)).toBe(true);
    for (const i of added.items) expect(ItemSchema.safeParse(i).success).toBe(true);
    expect(stubFeaturesOf(removeStubFeature(added.items, w.town, "Old well"), w.town)).toEqual([]);
  });

  it("made an item: a stub item, not put anywhere yet, and only that one", () => {
    const w = setUp();
    let items = addStubFeature(w.items, w.town, "Old well").items;
    items = addStubFeature(items, w.village, "Old well").items;
    const done = stubFeatureToItem(items, W, w.town, "Old well");
    const well = done.items.find((i): i is Thing => i.key === done.thing)!;
    expect([well.name, well.kinds]).toEqual(["Old well", []]);
    expect(parentOf(done.items, W, well.key)).toBeNull(); // no template: no tree takes it yet
    expect(stubFeaturesOf(done.items, w.town)).toEqual([]);
    expect(stubFeaturesOf(done.items, w.village)).toEqual(["Old well"]);
  });

  it("made a feature: a new feature on the item, and on the other items only when asked", () => {
    const w = setUp();
    let items = addStubFeature(w.items, w.town, "Temp").items;
    items = addStubFeature(items, w.village, "temp").items;
    expect(othersWithStub(items, W, w.town, "Temp").map((t) => t.key)).toEqual([w.village]);
    const one = stubFeatureToFeature(items, W, w.town, "Temp");
    expect(one.made).toBe(true);
    expect(featuresOf(one.items, w.town).map((f) => f.feature.name)).toEqual(["Temp"]);
    expect(stubFeaturesOf(one.items, w.town)).toEqual([]);
    expect(stubFeaturesOf(one.items, w.village)).toEqual(["temp"]);
    const both = stubFeatureToFeature(items, W, w.town, "Temp", [w.village]);
    expect(featuresOf(both.items, w.village).map((f) => f.feature.key)).toEqual([both.feature]);
    expect(stubFeaturesOf(both.items, w.village)).toEqual([]);
    expect(featuresIn(both.items, W, "feature").filter((f) => f.name === "Temp")).toHaveLength(1);
    for (const i of both.items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("a feature of that name already: that one is used, not a second", () => {
    const w = setUp();
    const well = newFeature(w.items, W, "Old well", "feature", { fields: [{ name: "depth" }] });
    const items = addStubFeature([...w.items, well], w.town, "old well").items;
    const done = stubFeatureToFeature(items, W, w.town, "old well");
    expect([done.feature, done.made]).toEqual([well.key, false]);
  });
});
