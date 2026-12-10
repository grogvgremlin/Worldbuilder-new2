// Field lists and packages, and preset rows (owner, 11 Dec): "lists of fields that would come up in the
// 'add a new field'. Packages of fields as well for use across template"; presets set "individual rows
// … not preset if not there … those fields not there shouldn't get touched".
// src/world/field-lists.ts, src/world/template-values.ts.
import { describe, expect, it } from "vitest";
import type { Feature, Item, Thing, ThingKind } from "../src/items/items";
import { newWorld } from "../src/world/world";
import { addFields, fieldPackagesIn, knownFields, newFieldPackage } from "../src/world/field-lists";
import { addPreset, detachPreset, fieldValue, pickPreset, presetFields, presetRows, renameKindField, revertToPreset, setPresetRows, setPresetValue, setTemplateValue } from "../src/world/template-values";

const W = "mine";

// Person (walking pace, strength), Bob a Person; a feature Walls (height).
function world() {
  const person: ThingKind = { key: `${W}.kind.person`, kind: "thing-kind", world: W, name: "Person", fields: [{ name: "walking pace", about: "per unit time" }, { name: "strength" }] };
  const walls = { key: `${W}.feature.walls`, kind: "feature", world: W, name: "Walls", form: "feature", fields: [{ name: "height" }, { name: "Walking Pace" }] } as Feature;
  const bob: Thing = { key: `${W}.thing.bob`, kind: "thing", world: W, name: "Bob", kinds: [person.key], fields: [] };
  const items: Item[] = [...newWorld([], "Mine", "starter"), person, walls, bob];
  return { items, person: person.key, bob: bob.key };
}
const thing = (items: Item[], key: string) => items.find((i) => i.key === key) as Thing;
const kindOf = (items: Item[], key: string) => items.find((i) => i.key === key) as ThingKind;

describe("the world's fields", () => {
  it("lists each field once by name, with what has it, packages first", () => {
    const w = world();
    const pkg = newFieldPackage(w.items, W, "Movement", [{ name: "walking pace", about: "as the package says" }, { name: "range" }]);
    const known = knownFields([...w.items, pkg], W);
    const pace = known.find((k) => k.field.name.toLowerCase() === "walking pace")!;
    expect(pace.field.about).toBe("as the package says");
    expect(pace.where).toEqual(["Movement", "Person", "Walls"]);
    expect(known.map((k) => k.field.name)).toEqual(expect.arrayContaining(["height", "range", "strength"]));
    expect(known.filter((k) => k.field.name.toLowerCase() === "walking pace")).toHaveLength(1);
  });

  it("a package adds its fields, leaving those there already as they were", () => {
    const done = addFields([{ name: "Strength", about: "mine" }], [{ name: "strength", about: "theirs" }, { name: "range" }]);
    expect(done.fields).toEqual([{ name: "Strength", about: "mine" }, { name: "range" }]);
    expect(done.skipped).toEqual(["strength"]);
  });

  it("a package is the world's own, made from a template's fields as a copy", () => {
    const w = world();
    const pkg = newFieldPackage(w.items, W, "Person fields", kindOf(w.items, w.person).fields);
    expect(pkg.key).toBe(`${W}.fields.person-fields`);
    pkg.fields[0].name = "changed";
    expect(kindOf(w.items, w.person).fields[0].name).toBe("walking pace");
    expect(fieldPackagesIn([...w.items, pkg], W).map((p) => p.name)).toEqual(["Person fields"]);
  });
});

describe("a preset's rows", () => {
  function withPreset() {
    const w = world();
    let items = setTemplateValue(w.items, w.person, w.person, "walking pace", "10");
    items = setTemplateValue(items, w.person, w.person, "strength", "3");
    items = addPreset(items, w.person, "Soldier").items;
    items = items.map((i) => (i.key === w.bob ? pickPreset(i as Thing, w.person, "Soldier") : i));
    return { ...w, items };
  }
  const read = (items: Item[], bob: string, of: string, field: string) => fieldValue(items, thing(items, bob), of, field);

  it("sets only its rows: a field not among them reads on from the template", () => {
    const w = withPreset();
    const items = setPresetValue(w.items, w.person, "Soldier", w.person, "walking pace", "12");
    expect(read(items, w.bob, w.person, "walking pace")).toMatchObject({ value: "12", inherited: { from: "preset" } });
    expect(read(items, w.bob, w.person, "strength")).toMatchObject({ value: "3", inherited: { from: "template" } });
    // The template's strength changes: Bob follows, as the preset doesn't touch it.
    const later = setTemplateValue(items, w.person, w.person, "strength", "4");
    expect(read(later, w.bob, w.person, "strength").value).toBe("4");
  });

  it("Add all takes every field in, each at the value the template gives now; Remove all takes them out", () => {
    const w = withPreset();
    const start = (of: string, f: string) => kindOf(w.items, w.person).values?.find((v) => v.of === of && v.field === f)?.value ?? "";
    let items = setPresetRows(w.items, w.person, "Soldier", [`${w.person}|walking pace`, `${w.person}|strength`], start);
    expect(presetRows(kindOf(items, w.person).presets![0], w.person)).toEqual([`${w.person}|walking pace`, `${w.person}|strength`]);
    expect(read(items, w.bob, w.person, "strength")).toMatchObject({ value: "3", inherited: { from: "preset" } });
    // Now in the preset, it no longer follows the template.
    items = setTemplateValue(items, w.person, w.person, "strength", "4");
    expect(read(items, w.bob, w.person, "strength").value).toBe("3");
    items = setPresetRows(items, w.person, "Soldier", []);
    expect(kindOf(items, w.person).presets![0]).toMatchObject({ rows: [], values: [] });
    expect(read(items, w.bob, w.person, "strength")).toMatchObject({ value: "4", inherited: { from: "template" } });
  });

  it("a row can set a field blank", () => {
    const w = withPreset();
    const items = setPresetRows(w.items, w.person, "Soldier", [`${w.person}|strength`]);
    expect(read(items, w.bob, w.person, "strength")).toMatchObject({ value: "", inherited: { from: "preset" } });
  });

  it("an earlier preset's rows are the fields it has a value for", () => {
    const w = withPreset();
    const items = w.items.map((i) => (i.key === w.person ? { ...(i as ThingKind), presets: [{ name: "Soldier", values: [{ of: w.person, field: "strength", value: "5" }] }] } : i));
    expect(presetFields(items, w.person, "Soldier")).toEqual([{ of: w.person, field: "strength" }]);
    expect(read(items, w.bob, w.person, "walking pace").value).toBe("10");
    expect(read(items, w.bob, w.person, "strength").value).toBe("5");
  });

  it("revert and detach touch only its rows", () => {
    const w = withPreset();
    let items = setPresetValue(w.items, w.person, "Soldier", w.person, "strength", "5");
    items = items.map((i) => (i.key === w.bob ? { ...(i as Thing), fields: [{ of: w.person, field: "strength", value: "9" }, { of: w.person, field: "walking pace", value: "7" }] } : i));
    const reverted = revertToPreset(items, thing(items, w.bob), w.person);
    expect(reverted.fields).toEqual([{ of: w.person, field: "walking pace", value: "7" }]);
    const detached = detachPreset(items, { ...thing(items, w.bob), fields: [] }, w.person);
    expect(detached.fields).toEqual([{ of: w.person, field: "strength", value: "5" }]);
  });

  it("renaming a field renames its row", () => {
    const w = withPreset();
    let items = setPresetRows(w.items, w.person, "Soldier", [`${w.person}|strength`]);
    items = renameKindField(items, w.person, "strength", "might");
    expect(kindOf(items, w.person).presets![0].rows).toEqual([`${w.person}|might`]);
  });
});
