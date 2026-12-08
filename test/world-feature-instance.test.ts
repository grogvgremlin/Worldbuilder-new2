// A feature on one item with fields of its own, and promoting it (owner, 8 Dec: "add fields to the
// instance … specific to the card, and to be able to promote that to a feature of its own (likewise
// promoting presets)"; which promote: "Choose from the 3").
import { describe, expect, it } from "vitest";
import type { Feature, Item } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { activateFeature, addCopy, featuresOf, setFeatureName, setFeatureValue } from "../src/world/features";
import { setInstanceField, fieldToFeature, instanceToFeature, instanceToPreset, matchingPreset, usePreset } from "../src/world/feature-instance";
import { newWorld, newThing, thingKindsIn } from "../src/world/world";

const W = "mine";
function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const port: Feature = { key: `${W}.feature.port`, kind: "feature", world: W, form: "feature", name: "Port", on: ["items"], fields: [{ name: "depth" }] };
  const town = newThing(items, W, "Grenzstadt", [place]);
  const other = newThing(items, W, "Hafen", [place]);
  items = [...items, port, town, other];
  items = activateFeature(items, town.key, port.key).items;
  items = activateFeature(items, other.key, port.key).items;
  items = setFeatureValue(items, town.key, port.key, "depth", "3");
  return { items, town: town.key, other: other.key, port: port.key };
}
const first = (items: Item[], key: string) => featuresOf(items, key).filter((f) => !f.off)[0];
const read = (items: Item[], key: string) => featuresOf(items, key).filter((f) => !f.off).map((f) => `${f.name ?? f.feature.name}: ${f.values.map((v) => `${v.extra ? "+" : ""}${v.field}=${v.value}`).join(", ")}`);

describe("fields on one item's feature", () => {
  it("added here only, read back marked extra; a field it has already, or no value, is refused", () => {
    const w = setUp();
    const done = setInstanceField(w.items, w.town, first(w.items, w.town), { name: "berths", choices: ["4", "6"] }, "6");
    expect(read(done.items, w.town)).toEqual(["Port: depth=3, +berths=6"]);
    expect(first(done.items, w.town).values[1].def).toEqual({ name: "berths", choices: ["4", "6"] });
    expect(read(done.items, w.other)).toEqual(["Port: depth="]);
    expect(setInstanceField(done.items, w.town, first(done.items, w.town), { name: "Depth" }, "1").problem).toMatch(/already/);
    // A field with no value yet stays, defined.
    const empty = setInstanceField(done.items, w.town, first(done.items, w.town), { name: "cranes" }, "");
    expect(read(empty.items, w.town)).toEqual(["Port: depth=3, +berths=6, +cranes="]);
    // Renamed, its value follows.
    const renamed = setInstanceField(done.items, w.town, first(done.items, w.town), { name: "moorings" }, undefined, "berths");
    expect(read(renamed.items, w.town)).toEqual(["Port: depth=3, +moorings=6"]);
  });

  it("a field added here, added to the feature: everything it's on has it; the value here stays", () => {
    const w = setUp();
    let items = setInstanceField(w.items, w.town, first(w.items, w.town), { name: "berths", about: "how many ships" }, "6").items;
    items = fieldToFeature(items, w.town, first(items, w.town), "berths");
    expect(read(items, w.town)).toEqual(["Port: depth=3, berths=6"]);
    expect((items.find((i) => i.key === w.port) as Feature).fields).toEqual([{ name: "depth" }, { name: "berths", about: "how many ships" }]);
    expect(read(items, w.other)).toEqual(["Port: depth=, berths="]);
  });

  it("made a feature of its own: its fields and the ones added here, with its values and name", () => {
    const w = setUp();
    let items = setInstanceField(w.items, w.town, first(w.items, w.town), { name: "berths" }, "6").items;
    items = setFeatureName(items, w.town, w.port, "Jelly Wharf");
    const done = instanceToFeature(items, w.town, first(items, w.town), "Harbour");
    expect(done.problem).toBeUndefined();
    expect(read(done.items, w.town)).toEqual(["Jelly Wharf: depth=3, berths=6"]);
    expect(first(done.items, w.town).feature.name).toBe("Harbour");
    expect(read(done.items, w.other)).toEqual(["Port: depth="]);
    expect(instanceToFeature(items, w.town, first(items, w.town), "port").problem).toMatch(/already/);
    for (const i of done.items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("its values made a preset: by hand, it's that preset now; a field added here stays here", () => {
    const w = setUp();
    const items = setInstanceField(w.items, w.town, first(w.items, w.town), { name: "berths" }, "6").items;
    const done = instanceToPreset(items, w.town, first(items, w.town), "Deep port");
    expect(done.problem).toBeUndefined();
    const r = first(done.items, w.town);
    expect([r.preset?.name, r.values.map((v) => `${v.field}=${v.value}${v.own ? "◆" : ""}`)]).toEqual(["Deep port", ["depth=3", "berths=6◆"]]);
    expect(instanceToPreset(w.items, w.other, first(w.items, w.other), "Empty").problem).toMatch(/no values/);
  });

  // Owner (8 Dec): "They should be" (on a second copy and on templates); "if it matches a preset the
  // link should be offered".
  it("a second named copy made a feature: the first stays the old one", () => {
    const w = setUp();
    let items = addCopy(w.items, w.town, w.port, "South quay");
    const copy = featuresOf(items, w.town).find((f) => f.copy === "South quay")!;
    items = setFeatureValue(items, w.town, w.port, "depth", "8", "South quay");
    const done = instanceToFeature(items, w.town, featuresOf(items, w.town).find((f) => f.id === copy.id)!, "Dock");
    expect(done.problem).toBeUndefined();
    expect(read(done.items, w.town)).toEqual(["Port: depth=3", "South quay: depth=8"]);
    expect(featuresOf(done.items, w.town)[1].feature.name).toBe("Dock");
  });

  it("on an item template: made a preset, which the template then has", () => {
    const w = setUp();
    const kind = (w.items.find((i) => i.key === w.town) as { kinds: string[] }).kinds[0];
    let items = activateFeature(w.items, kind, w.port).items;
    items = setFeatureValue(items, kind, w.port, "depth", "5");
    const done = instanceToPreset(items, kind, first(items, kind), "Kind port");
    expect(done.problem).toBeUndefined();
    expect(first(done.items, kind).preset?.name).toBe("Kind port");
  });

  it("values matching a preset: offered, and used, keeping its name", () => {
    const w = setUp();
    const deep: Feature = { key: `${W}.feature.deep`, kind: "feature", world: W, form: "preset", name: "Deep port", of: w.port, values: [{ field: "depth", value: "3" }] };
    let items: Item[] = [...setFeatureName(w.items, w.town, w.port, "Jelly Wharf"), deep];
    const r = first(items, w.town);
    expect(matchingPreset(items, r)?.name).toBe("Deep port");
    expect(matchingPreset(items, first(items, w.other))).toBeUndefined();
    items = usePreset(items, w.town, r, deep.key);
    const now = first(items, w.town);
    expect([now.preset?.name, now.name, now.values.map((v) => `${v.field}=${v.value}${v.own ? "◆" : ""}`)]).toEqual(["Deep port", "Jelly Wharf", ["depth=3"]]);
    expect(matchingPreset(items, now)).toBeUndefined();
  });
});
