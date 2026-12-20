// Flavours of features (owner, 10 Dec: "Gate house a subclass of wall"): src/world/feature-flavours.ts,
// read through features.ts and journeys.ts.

import { describe, expect, it } from "vitest";
import type { Feature, Item, Thing } from "../src/items/items";
import { newFeature, newThing, newWorld } from "../src/world/world";
import { featureFieldsOffered, featureLineKeys, makeFeatureItsOwn, setFeatureFlavourOf } from "../src/world/feature-flavours";
import { activateFeature, appliesTo, featuresOf } from "../src/world/features";
import { featureOf } from "../src/world/feature-flavours";
import { featuresAtNode } from "../src/world/journey-inputs";

const W = "mine";

// Walls (height, material; in Defences, on items and connectors), Gate house a flavour of it (gate width;
// material hidden), Moat rules out Walls. Middenheim has a gate house.
function world() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const add = <T extends Item>(i: T) => ((items = [...items, i]), i);
  const defences = add(newFeature(items, W, "Defences", "group"));
  const walls = add(newFeature(items, W, "Walls", "feature", { in: defences.key, on: ["items", "connectors"], fields: [{ name: "height" }, { name: "material" }] }));
  const gate = add(newFeature(items, W, "Gate house", "feature", { flavourOf: walls.key, fields: [{ name: "gate width" }], fieldsHidden: [`${walls.key}|material`] }));
  const moat = add(newFeature(items, W, "Moat", "feature", { precludes: [{ feature: walls.key }] }));
  const town = add(newThing(items, W, "Middenheim", [], { features: [gate.key] }));
  return { items, defences: defences.key, walls: walls.key, gate: gate.key, moat: moat.key, town: town.key };
}

describe("a flavour of a feature", () => {
  it("has its parent's fields, less those hidden, and its own; its parent's type and where it goes", () => {
    const w = world();
    const read = featureOf(w.items, w.gate)!;
    expect(read.fields?.map((f) => f.name)).toEqual(["height", "gate width"]);
    expect(read.in).toBe(w.defences);
    expect(appliesTo(w.items, read, "connectors")).toBe(true);
    expect(featureFieldsOffered(w.items, w.gate).map((o) => `${o.field.name}${o.inherited ? " (inherited)" : ""}${o.hidden ? " (hidden)" : ""}`)).toEqual(["height (inherited)", "material (inherited) (hidden)", "gate width"]);
  });

  it("is filled in on an item like any feature, its values its own", () => {
    const w = world();
    const read = featuresOf(w.items, w.town)[0];
    expect(read.feature.key).toBe(w.gate);
    expect(read.values.map((v) => v.field)).toEqual(["height", "gate width"]);
  });

  it("is taken wherever its parent is named: a rule against walls rules out the gate house", () => {
    const w = world();
    const done = activateFeature(w.items, w.town, w.moat);
    expect(done.refused.map((m) => m.why)).toEqual(["Moat rules out Gate house"]);
    expect(featureLineKeys(w.items, w.gate)).toEqual([w.gate, w.walls]);
  });

  it("walls switched off on a journey's item type switch the gate house off", () => {
    const w = world();
    const at = featuresAtNode(w.items, w.town, { keys: [w.walls], above: "item type" });
    expect(at.map((f) => [f.name, f.off, f.offBy])).toEqual([["Gate house", true, "item type"]]);
  });

  it("can't be a flavour of itself or of its own flavour", () => {
    const w = world();
    expect(setFeatureFlavourOf(w.items, w.walls, w.gate).problem).toMatch(/already a flavour/);
    expect(setFeatureFlavourOf(w.items, w.gate, w.gate).problem).toMatch(/itself/);
    expect(setFeatureFlavourOf(w.items, w.gate, w.defences).problem).toMatch(/only a feature/);
  });

  it("made its own: its fields, type and where it goes copied in; items keep their values", () => {
    const w = world();
    let items = w.items.map((i) => (i.key === w.town ? { ...(i as Thing), fields: [{ of: w.gate, field: "height", value: "40" }] } : i));
    items = makeFeatureItsOwn(items, w.gate);
    const own = items.find((i) => i.key === w.gate) as Feature;
    expect(own.flavourOf).toBeUndefined();
    expect(own.fields?.map((f) => f.name)).toEqual(["height", "gate width"]);
    expect(own.in).toBe(w.defences);
    expect(own.on).toEqual(["items", "connectors"]);
    // Walls changing no longer reaches it.
    items = items.map((i) => (i.key === w.walls ? { ...(i as Feature), fields: [...((i as Feature).fields ?? []), { name: "towers" }] } : i));
    expect(featuresOf(items, w.town)[0].values.map((v) => [v.field, v.value])).toEqual([["height", "40"], ["gate width", ""]]);
  });
});
