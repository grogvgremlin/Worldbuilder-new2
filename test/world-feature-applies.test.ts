// One sort of feature (owner, 7 Dec: "remove the distinction between connector and item feature …
// there's no reason something couldn't work for both … tick boxes"): on items, on connectors as a
// whole, either or both; a preset follows its feature; the earlier one-or-the-other still reads.
import { describe, expect, it } from "vitest";
import type { Feature, Item } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { appliesTo, withAppliesTo } from "../src/world/features";
import { quickAdd } from "../src/world/quick";
import { newWorld, newThing, thingKindsIn } from "../src/world/world";

const W = "mine";
const feature = (name: string, extra: Partial<Feature> = {}): Feature => ({ key: `${W}.feature.${name.toLowerCase()}`, kind: "feature", world: W, form: "feature", name, ...extra });

describe("where a feature can go", () => {
  it("the earlier shape: absent is items, connectors is connectors only", () => {
    const items: Item[] = [];
    expect([appliesTo(items, feature("Walls"), "items"), appliesTo(items, feature("Walls"), "connectors")]).toEqual([true, false]);
    expect([appliesTo(items, feature("Ford", { for: "connectors" }), "items"), appliesTo(items, feature("Ford", { for: "connectors" }), "connectors")]).toEqual([false, true]);
  });

  it("ticked both ways, it goes on either; unticked, neither; a preset follows its feature", () => {
    const bridge = feature("Bridge", { for: "connectors" });
    let items: Item[] = [bridge];
    const both = { ...bridge, ...withAppliesTo(items, bridge, "items", true) } as Feature;
    expect(both.on).toEqual(["items", "connectors"]);
    expect(both.for).toBeUndefined();
    expect(ItemSchema.safeParse(JSON.parse(JSON.stringify(both))).success).toBe(true);
    items = [both];
    const stone: Feature = { key: `${W}.feature.stone`, kind: "feature", world: W, form: "preset", name: "Stone bridge", of: both.key, for: "connectors" };
    expect(appliesTo([...items, stone], stone, "items")).toBe(true);
    const neither = { ...both, ...withAppliesTo(items, both, "items", false), ...withAppliesTo(items, { ...both, on: ["connectors"] }, "connectors", false) } as Feature;
    expect(neither.on).toEqual([]);
    expect(appliesTo([neither], neither, "items")).toBe(false);
  });

  it("quick add takes a feature ticked for items, whatever else it's on", () => {
    let items: Item[] = newWorld([], "Mine", "starter");
    const place = thingKindsIn(items, W)[0].key;
    items = [...items, feature("Bridge", { on: ["items", "connectors"] }), newThing(items, W, "Nuln", [place])];
    const r = quickAdd(items, W, "@Nuln +Bridge");
    expect(r.problems).toEqual([]);
    expect(r.readBack).toEqual(["Nuln: + Bridge"]);
  });
});
