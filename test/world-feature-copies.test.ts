// World: two of a feature (owner, 6 Dec: "a group may have more than one of each feature, eg 2
// gatehouses"; "two items one of which needs to be named … when hitting an instance and being kept,
// not in the package"). The first keeps the feature's name; a second is named on the item, with its
// own values; each can be switched off on its own.
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { newFeature, newThing, newWorld, thingKindsIn } from "../src/world/world";
import { activateFeature, addCopy, featuresOf, nameCopy, setFeatureOn, setFeatureValue } from "../src/world/features";
import { flagsIn } from "../src/world/kinds";

const W = "mine";

function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const gate = newFeature(items, W, "Gatehouse", "feature", { fields: [{ name: "guards" }] }); items = [...items, gate];
  const walls = newFeature(items, W, "Walls", "feature"); items = [...items, walls];
  const keep = newFeature(items, W, "Border keep", "package", { has: [gate.key, gate.key, walls.key] }); items = [...items, keep];
  const town = newFeature(items, W, "Market town", "package", { has: [gate.key] }); items = [...items, town];
  const grenz = newThing(items, W, "Grenzstadt", [place]); items = [...items, grenz];
  return { items, gate: gate.key, walls: walls.key, keep: keep.key, town: town.key, grenz: grenz.key };
}
const shown = (items: Item[], key: string) => featuresOf(items, key).map((f) => `${f.feature.name}${f.copy ? ` · ${f.copy}` : ""}${f.needsName ? " · needs a name" : ""}${f.off ? " (off)" : ""}${f.values.some((v) => v.value) ? ` ${f.values.map((v) => v.value).join(",")}` : ""}`);

describe("a package with two of one feature", () => {
  it("brings both; the second needs a name, on the item", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.grenz, w.keep).items;
    expect(shown(items, w.grenz)).toEqual(["Gatehouse", "Gatehouse · needs a name", "Walls"]);
    expect(flagsIn(items, W).filter((f) => f.item === w.grenz).map((f) => f.why)).toEqual(["Grenzstadt: a second Gatehouse needs a name"]);
    const second = featuresOf(items, w.grenz)[1];
    items = nameCopy(items, w.grenz, second, "South gate");
    expect(shown(items, w.grenz)).toEqual(["Gatehouse", "Gatehouse · South gate", "Walls"]);
    expect(flagsIn(items, W).filter((f) => f.item === w.grenz)).toEqual([]);
    for (const i of items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("each has its own values, and can be switched off on its own", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.grenz, w.keep).items;
    items = nameCopy(items, w.grenz, featuresOf(items, w.grenz)[1], "South gate");
    items = setFeatureValue(items, w.grenz, w.gate, "guards", "4");
    items = setFeatureValue(items, w.grenz, w.gate, "guards", "9", "South gate");
    expect(shown(items, w.grenz)).toEqual(["Gatehouse 4", "Gatehouse · South gate 9", "Walls"]);
    items = setFeatureOn(items, w.grenz, `${w.gate}#South gate`, false);
    expect(shown(items, w.grenz)).toEqual(["Gatehouse 4", "Gatehouse · South gate (off) 9", "Walls"]);
  });
});

describe("a clash kept both ways, and one more by hand", () => {
  it("keep both: the new one's copy is named, nothing switched off", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.grenz, w.town).items;
    const asked = activateFeature(items, w.grenz, w.keep);
    expect(asked.clashes.map((c) => c.feature)).toEqual([w.gate]);
    items = activateFeature(items, w.grenz, w.keep, "both", { [w.gate]: "North gate" }).items;
    expect(shown(items, w.grenz)).toEqual(["Gatehouse", "Gatehouse · North gate", "Gatehouse · needs a name", "Walls"]);
    expect((items.find((i) => i.key === w.grenz) as Thing).featuresOff ?? []).toEqual([]);
  });

  it("+ another: the same feature again, named", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.grenz, w.gate).items;
    items = addCopy(items, w.grenz, w.gate, "Water gate");
    expect(shown(items, w.grenz)).toEqual(["Gatehouse", "Gatehouse · Water gate"]);
    items = setFeatureOn(items, w.grenz, `${w.gate}#Water gate`, false); // one added by hand goes
    expect(shown(items, w.grenz)).toEqual(["Gatehouse"]);
  });
});
