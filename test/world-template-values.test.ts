// Values and presets on item templates, and renaming a template's field (owner, 10 Dec).
// src/world/template-values.ts.

import { describe, expect, it } from "vitest";
import { ThingKind, type Item, type Thing } from "../src/items/items";
import { newWorld } from "../src/world/world";
import { addPreset, fieldValue, pickPreset, presetsOffered, removePreset, renameKindField, renamePreset, setPresetValue, setTemplateValue, valueByName } from "../src/world/template-values";

const W = "mine";

// Person (walking pace), Soldier a flavour of Person; Bob a Person, Hans a Soldier.
function world() {
  const person: ThingKind = { key: `${W}.kind.person`, kind: "thing-kind", world: W, name: "Person", fields: [{ name: "walking pace" }] };
  const soldier: ThingKind = { key: `${W}.kind.soldier`, kind: "thing-kind", world: W, name: "Soldier", flavourOf: person.key, fields: [] };
  const bob: Thing = { key: `${W}.thing.bob`, kind: "thing", world: W, name: "Bob", kinds: [person.key], fields: [] };
  const hans: Thing = { key: `${W}.thing.hans`, kind: "thing", world: W, name: "Hans", kinds: [soldier.key], fields: [] };
  const items: Item[] = [...newWorld([], "Mine", "starter"), person, soldier, bob, hans];
  return { items, person: person.key, soldier: soldier.key, bob: bob.key, hans: hans.key };
}

const thing = (items: Item[], key: string) => items.find((i) => i.key === key) as Thing;
const pace = (items: Item[], key: string, of: string) => fieldValue(items, thing(items, key), of, "walking pace");

describe("a value on the template", () => {
  it("reaches its items and its flavours' items, as the template's, until they set their own", () => {
    const w = world();
    const items = setTemplateValue(w.items, w.person, w.person, "walking pace", "10");
    expect(pace(items, w.bob, w.person)).toMatchObject({ value: "10", own: false, inherited: { from: "template", by: "Person" } });
    expect(pace(items, w.hans, w.person)).toMatchObject({ value: "10", own: false });
    const own = items.map((i) => (i.key === w.bob ? { ...(i as Thing), fields: [{ of: w.person, field: "walking pace", value: "7" }] } : i));
    expect(pace(own, w.bob, w.person)).toMatchObject({ value: "7", own: true, inherited: { value: "10" } });
  });

  it("a flavour can set its own; the nearest template wins", () => {
    const w = world();
    let items = setTemplateValue(w.items, w.person, w.person, "walking pace", "10");
    items = setTemplateValue(items, w.soldier, w.person, "walking pace", "12");
    expect(pace(items, w.hans, w.person)).toMatchObject({ value: "12", inherited: { by: "Soldier" } });
    expect(pace(items, w.bob, w.person).value).toBe("10");
    // Blank removes it: back to Person's.
    expect(pace(setTemplateValue(items, w.soldier, w.person, "walking pace", ""), w.hans, w.person).value).toBe("10");
  });
});

describe("presets of a template's fields", () => {
  it("an item picks one and reads it, linked; it wins over the template's value", () => {
    const w = world();
    let items = setTemplateValue(w.items, w.person, w.person, "walking pace", "10");
    items = addPreset(items, w.person, "Peasant").items;
    items = setPresetValue(items, w.person, "Peasant", w.person, "walking pace", "8");
    expect(presetsOffered(items, thing(items, w.hans)).map((p) => p.name)).toEqual(["Peasant"]);
    items = items.map((i) => (i.key === w.bob ? pickPreset(i as Thing, w.person, "Peasant") : i));
    expect(pace(items, w.bob, w.person)).toMatchObject({ value: "8", inherited: { from: "preset", preset: "Peasant" } });
    // Changing the preset changes every item that picked it.
    items = setPresetValue(items, w.person, "Peasant", w.person, "walking pace", "9");
    expect(pace(items, w.bob, w.person).value).toBe("9");
    // Its own value still wins.
    const own = items.map((i) => (i.key === w.bob ? { ...(i as Thing), fields: [{ of: w.person, field: "walking pace", value: "7" }] } : i));
    expect(pace(own, w.bob, w.person).value).toBe("7");
  });

  it("renaming a preset keeps the items on it; removing it sends them back to the template's value", () => {
    const w = world();
    let items = setTemplateValue(w.items, w.person, w.person, "walking pace", "10");
    items = addPreset(items, w.person, "Peasant").items;
    expect(addPreset(items, w.person, "peasant").problem).toMatch(/already/);
    items = setPresetValue(items, w.person, "Peasant", w.person, "walking pace", "8");
    items = items.map((i) => (i.key === w.bob ? pickPreset(i as Thing, w.person, "Peasant") : i));
    items = renamePreset(items, w.person, "Peasant", "Farmer").items;
    expect(thing(items, w.bob).presets).toEqual([{ kind: w.person, preset: "Farmer" }]);
    expect(pace(items, w.bob, w.person).value).toBe("8");
    items = removePreset(items, w.person, "Farmer");
    expect(thing(items, w.bob).presets).toBeUndefined();
    expect(pace(items, w.bob, w.person).value).toBe("10");
  });

  it("journeys read the value by the field's name, whichever way it comes", () => {
    const w = world();
    let items = setTemplateValue(w.items, w.person, w.person, "walking pace", "10");
    expect(valueByName(items, thing(items, w.bob), "Walking Pace")).toBe("10");
    items = addPreset(items, w.person, "Soldier").items;
    items = setPresetValue(items, w.person, "Soldier", w.person, "walking pace", "12");
    items = items.map((i) => (i.key === w.bob ? pickPreset(i as Thing, w.person, "Soldier") : i));
    expect(valueByName(items, thing(items, w.bob), "walking pace")).toBe("12");
  });
});

describe("renaming a template's field", () => {
  it("carries the values filled in under the old name (owner, 10 Dec: the name on the instance didn't change)", () => {
    const w = world();
    let items = setTemplateValue(w.items, w.person, w.person, "walking pace", "10");
    items = addPreset(items, w.person, "Peasant").items;
    items = setPresetValue(items, w.person, "Peasant", w.person, "walking pace", "8");
    items = items.map((i) => (i.key === w.bob ? { ...(i as Thing), fields: [{ of: w.person, field: "walking pace", value: "7" }], fieldsHidden: [`${w.person}|walking pace`] } : i));
    items = renameKindField(items, w.person, "walking pace", "Walking pace");
    const person = items.find((i) => i.key === w.person) as ThingKind;
    expect(person.fields.map((f) => f.name)).toEqual(["Walking pace"]);
    expect(person.values).toEqual([{ of: w.person, field: "Walking pace", value: "10" }]);
    expect(person.presets?.[0].values[0].field).toBe("Walking pace");
    expect(thing(items, w.bob).fields).toEqual([{ of: w.person, field: "Walking pace", value: "7" }]);
    expect(thing(items, w.bob).fieldsHidden).toEqual([`${w.person}|Walking pace`]);
    expect(ThingKind.parse(person)).toBeTruthy();
  });
});

describe("a picked preset, as a feature preset", () => {
  it("Revert all goes back to the preset; Detach keeps its values as the item's own and stops following", async () => {
    const { revertToPreset, detachPreset } = await import("../src/world/template-values");
    const w = world();
    let items = addPreset(w.items, w.person, "Peasant").items;
    items = setPresetValue(items, w.person, "Peasant", w.person, "walking pace", "8");
    items = items.map((i) => (i.key === w.bob ? { ...pickPreset(i as Thing, w.person, "Peasant"), fields: [{ of: w.person, field: "walking pace", value: "7" }] } : i));
    expect(revertToPreset(items, thing(items, w.bob), w.person).fields).toEqual([]);
    const reverted = items.map((i) => (i.key === w.bob ? revertToPreset(items, i as Thing, w.person) : i));
    const detached = detachPreset(reverted, thing(reverted, w.bob), w.person);
    expect(detached.presets).toBeUndefined();
    expect(detached.fields).toEqual([{ of: w.person, field: "walking pace", value: "8" }]);
  });
});
