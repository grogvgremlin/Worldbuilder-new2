// A feature named on the instance (owner, 7 Dec: "naming the feature on the instance"): any feature on
// an item or connector can have its own name there, not only a second copy. Its values are unchanged.
import { describe, expect, it } from "vitest";
import type { Feature, Item } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { activateFeature, featuresOf, setFeatureAlias, setFeatureName, setFeatureOn, setFeatureValue } from "../src/world/features";
import { quickAdd } from "../src/world/quick";
import { newWorld, newThing, thingKindsIn } from "../src/world/world";

const W = "mine";
function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const toll: Feature = { key: `${W}.feature.toll`, kind: "feature", world: W, form: "feature", name: "Toll house", fields: [{ name: "keeper" }] };
  const town = newThing(items, W, "Grenzstadt", [place]);
  items = [...items, toll, town];
  items = activateFeature(items, town.key, toll.key).items;
  items = setFeatureValue(items, town.key, toll.key, "keeper", "Fergie");
  return { items, town: town.key, toll: toll.key };
}

describe("a feature's own name here", () => {
  it("named, read with it; its values stay", () => {
    const w = setUp();
    const items = setFeatureName(w.items, w.town, w.toll, "Fergie's");
    const r = featuresOf(items, w.town)[0];
    expect([r.name, r.id, r.values.map((v) => v.value)]).toEqual(["Fergie's", w.toll, ["Fergie"]]);
    for (const i of items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("renamed, and blank takes it away", () => {
    const w = setUp();
    let items = setFeatureName(w.items, w.town, w.toll, "Fergie's");
    items = setFeatureName(items, w.town, w.toll, "Georgie's");
    expect(featuresOf(items, w.town)[0].name).toBe("Georgie's");
    items = setFeatureName(items, w.town, w.toll, "");
    expect(featuresOf(items, w.town)[0].name).toBeUndefined();
    expect((items.find((i) => i.key === w.town) as { featureNames?: unknown }).featureNames).toBeUndefined();
  });
});

// Owner (8 Dec): "if something is given a name, or is known by an alias, that's what should be shown on
// the card (jelly wharf · Jetty not port · jelly wharf); the feature should have the aliases to pick from
// when it's attached".
describe("which of its names a feature goes by here", () => {
  it("an alias is kept with the name, and its own name takes it away", () => {
    const w = setUp();
    let items = setFeatureAlias(w.items, w.town, w.toll, "Tollgate");
    expect([featuresOf(items, w.town)[0].as, featuresOf(items, w.town)[0].name]).toEqual(["Tollgate", undefined]);
    items = setFeatureName(items, w.town, w.toll, "Fergie's");
    expect([featuresOf(items, w.town)[0].as, featuresOf(items, w.town)[0].name]).toEqual(["Tollgate", "Fergie's"]);
    items = setFeatureAlias(items, w.town, w.toll, "Toll house");
    expect(featuresOf(items, w.town)[0].as).toBeUndefined();
    for (const i of items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("quick add by another of its names goes by that name", () => {
    const w = setUp();
    const items: Item[] = w.items.map((i) => (i.key === w.toll && i.kind === "feature" ? { ...i, otherNames: ["Tollgate"] } : i));
    const town = items.find((i) => i.key === w.town)!;
    const r = quickAdd(setFeatureOn(items, w.town, w.toll, false), W, `@${(town as { name: string }).name} +tollgate "Fergie's"`);
    expect(r.problems).toEqual([]);
    expect(featuresOf(r.items, w.town).map((f) => [f.name, f.as])).toEqual([["Fergie's", "Tollgate"]]);
  });
});
