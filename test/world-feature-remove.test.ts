// Removed and added again, a feature comes back as its feature, preset or package gives it (owner, 8 Dec:
// "removing, saving and reattaching a feature reattached it with its old values rather than empty …
// Likewise a package with presets. I assumed that it would come back per the defaults").
import { describe, expect, it } from "vitest";
import type { Feature, Item } from "../src/items/items";
import { activateFeature, featuresOf, setFeatureName, setFeatureOn, setFeatureValue } from "../src/world/features";
import { newWorld, newThing, thingKindsIn } from "../src/world/world";

const W = "mine";
function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const port: Feature = { key: `${W}.feature.port`, kind: "feature", world: W, form: "feature", name: "Port", fields: [{ name: "depth" }] };
  const walls: Feature = { key: `${W}.feature.walls`, kind: "feature", world: W, form: "feature", name: "Walls", fields: [{ name: "height" }, { name: "material" }] };
  const fortWalls: Feature = { key: `${W}.feature.fort-walls`, kind: "feature", world: W, form: "preset", name: "Fort walls", of: walls.key, values: [{ field: "height", value: "10" }, { field: "material", value: "stone" }] };
  const fort: Feature = { key: `${W}.feature.fort`, kind: "feature", world: W, form: "package", name: "Fort", has: [fortWalls.key] };
  const town = newThing(items, W, "Grenzstadt", [place]);
  items = [...items, port, walls, fortWalls, fort, town];
  return { items, town: town.key, port: port.key, walls: walls.key, fort: fort.key };
}
const read = (items: Item[], key: string) => featuresOf(items, key).filter((f) => !f.off).map((f) => `${f.name ?? f.feature.name}: ${f.values.filter((v) => v.value).map((v) => v.field + "=" + v.value).join(", ")}`);

describe("removed, then added again", () => {
  it("a feature comes back empty and unnamed", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.port).items;
    items = setFeatureValue(items, w.town, w.port, "depth", "3");
    items = setFeatureName(items, w.town, w.port, "Jelly Wharf");
    expect(read(items, w.town)).toEqual(["Jelly Wharf: depth=3"]);
    items = setFeatureOn(items, w.town, w.port, false);
    items = activateFeature(items, w.town, w.port).items;
    expect(read(items, w.town)).toEqual(["Port: "]);
  });

  it("a package comes back with its presets' values", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.fort).items;
    items = setFeatureValue(items, w.town, w.walls, "height", "4");
    expect(read(items, w.town)).toEqual(["Walls: height=4, material=stone"]);
    items = setFeatureOn(items, w.town, w.fort, false);
    items = activateFeature(items, w.town, w.fort).items;
    expect(read(items, w.town)).toEqual(["Walls: height=10, material=stone"]);
  });

  it("a value stays while something else here still brings the feature", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.walls).items;
    items = activateFeature(items, w.town, w.fort, "there").items;
    items = setFeatureValue(items, w.town, w.walls, "height", "4");
    items = setFeatureOn(items, w.town, w.fort, false);
    expect(read(items, w.town)).toEqual(["Walls: height=4"]);
  });
});
