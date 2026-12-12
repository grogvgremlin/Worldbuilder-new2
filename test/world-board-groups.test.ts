// Boards on every Kinds list (owner, 12 Dec): "Packages gets the board view as well. Same for events and
// models … start with the same viewing templates that we currently have"; feature types "the same sort of
// thing" as template groups, a feature in several; "allow it to select multiple".
// src/world/board-groups.ts; featureTypes / setFeatureTypes in src/world/features.ts.
import { describe, expect, it } from "vitest";
import type { Feature, Item, Sandbox } from "../src/items/items";
import { newFeature, newWorld } from "../src/world/world";
import { addGroup, addToGroup, groupsOn, removeFromGroup, removeGroup, setGroupsOf } from "../src/world/board-groups";
import { kindGroupsOf } from "../src/world/kind-groups";
import { featuresOf, featureTypes, removeFeature, setFeatureTypes } from "../src/world/features";
import { newModel } from "../src/world/journeys";

const W = "mine";
const sandbox = (items: Item[]) => items.find((i): i is Sandbox => i.kind === "sandbox" && i.key === W)!;

describe("groups on the other boards", () => {
  it("are kept per board, apart from the template groups, and go when empty", () => {
    let items: Item[] = [...newWorld([], "Mine", "blank"), newModel([], W, "Speed"), newModel([], W, "Weariness")];
    const speed = `${W}.model.speed`;
    const made = addGroup(items, W, "models", "Travel");
    items = addToGroup(made.items, W, "models", made.key!, [speed, speed]);
    expect(groupsOn(items, W, "models")).toEqual([{ key: made.key, name: "Travel", kinds: [speed] }]);
    expect(groupsOn(items, W, "events")).toEqual([]);
    expect(kindGroupsOf(items, W)).toEqual([]);
    expect(addGroup(items, W, "models", "travel").problem).toMatch(/already/);
    items = removeFromGroup(items, W, "models", made.key!, speed);
    expect(groupsOn(items, W, "models")[0].kinds).toEqual([]);
    items = removeGroup(items, W, "models", made.key!);
    expect(sandbox(items).boardGroups).toBeUndefined();
  });

  it("set from a card: in each chosen group, out of the others", () => {
    let items: Item[] = [...newWorld([], "Mine", "blank"), newModel([], W, "Speed")];
    const speed = `${W}.model.speed`;
    const a = addGroup(items, W, "models", "A");
    const b = addGroup(a.items, W, "models", "B");
    items = setGroupsOf(b.items, W, "models", speed, [a.key!, b.key!]);
    expect(groupsOn(items, W, "models").map((g) => g.kinds)).toEqual([[speed], [speed]]);
    items = setGroupsOf(items, W, "models", speed, [b.key!]);
    expect(groupsOn(items, W, "models").map((g) => g.kinds)).toEqual([[], [speed]]);
  });
});

describe("feature types: a feature of several", () => {
  it("takes `in` then `alsoIn`; is found under each; a type removed comes off", () => {
    const start = newWorld([], "Mine", "blank");
    const defence = newFeature(start, W, "Defences", "group");
    const faith = newFeature([...start, defence], W, "Faith", "group");
    const wall = newFeature([...start, defence, faith], W, "Temple wall", "feature", { on: ["items"] });
    let items: Item[] = [...start, defence, faith, wall];
    items = setFeatureTypes(items, wall.key, [defence.key, faith.key]);
    const read = () => items.find((i): i is Feature => i.key === wall.key)!;
    expect(read().in).toBe(defence.key);
    expect(read().alsoIn).toEqual([faith.key]);
    expect(featureTypes(read())).toEqual([defence.key, faith.key]);
    items = removeFeature(items, faith.key);
    expect(featureTypes(read())).toEqual([defence.key]);
    expect(read().alsoIn).toBeUndefined();
    items = setFeatureTypes(items, wall.key, []);
    expect(read().in).toBeUndefined();
  });

  it("an item with the feature carries every type it's of (rules naming a type reach it)", () => {
    const start = newWorld([], "Mine", "blank");
    const defence = newFeature(start, W, "Defences", "group");
    const faith = newFeature([...start, defence], W, "Faith", "group");
    const wall = newFeature([...start, defence, faith], W, "Temple wall", "feature", { on: ["items"], in: defence.key, alsoIn: [faith.key] });
    const kindKey = `${W}.kind.temple`;
    const items: Item[] = [...start, defence, faith, wall, { key: kindKey, kind: "thing-kind", world: W, name: "Temple", fields: [], features: [wall.key] }];
    const on = featuresOf(items, kindKey)[0];
    expect(on.groups.map((g) => g.name).sort()).toEqual(["Defences", "Faith"]);
  });
});
