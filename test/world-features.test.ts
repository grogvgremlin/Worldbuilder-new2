// World: features, presets and packages (owner, 4–5 Dec; build log "5 Dec 2026: World — features
// design", and "6 Dec 2026: World — F1a, the stored shape"). A feature is what an item has (walls),
// with fields; a preset is a feature with values filled in (stone walls); a package lists features
// and presets. They're activated, not copied: a change reaches every item they're on. An item can
// switch one off, or set its own values (a difference, with Revert); relink drops differences;
// detach makes a local copy.
import { describe, expect, it } from "vitest";
import type { Item, Thing, ThingKind } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { newFeature, newThing, newThingKind, newWorld, thingKindsIn } from "../src/world/world";
import { activateFeature, detachFeature, differencesFrom, featuresOf, featuresUnder, relinkTo, removeFeature, revertFeature, setFeatureOn, setFeatureValue } from "../src/world/features";

const W = "mine";

function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const defences = newFeature(items, W, "Defences", "group"); items = [...items, defences];
  const walls = newFeature(items, W, "Walls", "feature", { in: defences.key, fields: [{ name: "material" }, { name: "height" }] }); items = [...items, walls];
  const gate = newFeature(items, W, "Gatehouse", "feature", { in: defences.key, fields: [{ name: "guards" }] }); items = [...items, gate];
  const barracks = newFeature(items, W, "Barracks", "feature", { fields: [{ name: "beds" }] }); items = [...items, barracks];
  const stone = newFeature(items, W, "Stone walls", "preset", { of: walls.key, values: [{ field: "material", value: "stone" }, { field: "height", value: "8" }] }); items = [...items, stone];
  const wooden = newFeature(items, W, "Palisade", "preset", { of: walls.key, values: [{ field: "material", value: "wood" }] }); items = [...items, wooden];
  const fortified = newFeature(items, W, "Fortified town", "package", { has: [stone.key, gate.key] }); items = [...items, fortified];
  const town = newThing(items, W, "Grenzstadt", [place]); items = [...items, town];
  return { items, place, walls: walls.key, gate: gate.key, barracks: barracks.key, stone: stone.key, wooden: wooden.key, fortified: fortified.key, town: town.key, defences: defences.key };
}
const thing = (items: Item[], key: string) => items.find((i) => i.key === key) as Thing;
const shown = (items: Item[], holder: string) => featuresOf(items, holder).filter((f) => !f.off).map((f) => `${f.feature.name}: ${f.values.map((v) => `${v.field}=${v.value}${v.own ? "◆" : ""}`).join(", ")}`);

describe("the stored shape", () => {
  it("a feature, a preset, a package and a group are one sort of item, checked like the rest", () => {
    const w = setUp();
    for (const i of w.items.filter((i) => i.kind === "feature")) expect(ItemSchema.safeParse(i).success).toBe(true);
    expect(w.walls).toBe("mine.feature.walls");
  });
});

describe("activated, not copied", () => {
  it("a package on an item brings its presets' features with their values; a change to the preset reaches it", () => {
    const w = setUp();
    const items = activateFeature(w.items, w.town, w.fortified).items;
    expect(thing(items, w.town).features).toEqual([w.fortified]);
    expect(shown(items, w.town)).toEqual(["Walls: material=stone, height=8", "Gatehouse: guards="]);
    const taller = items.map((i) => (i.key === w.stone ? { ...i, values: [{ field: "material", value: "stone" }, { field: "height", value: "12" }] } : i)) as Item[];
    expect(shown(taller, w.town)[0]).toBe("Walls: material=stone, height=12");
    expect(featuresUnder(items, w.fortified).map((f) => f.name)).toEqual(["Walls", "Gatehouse"]);
  });

  it("a kind is a template: its features reach its items, and a flavour's items too", () => {
    const w = setUp();
    let items = w.items.map((i) => (i.key === w.place ? { ...(i as ThingKind), features: [w.barracks] } : i)) as Item[];
    const city = newThingKind(items, W, "City", { flavourOf: w.place }); items = [...items, city];
    const nuln = newThing(items, W, "Nuln", [city.key]); items = [...items, nuln];
    expect(shown(items, nuln.key)).toEqual(["Barracks: beds="]);
    expect(featuresOf(items, nuln.key)[0].route).toEqual([w.place, w.barracks]);
    expect(shown(items, w.town)).toEqual(["Barracks: beds="]);
  });
});

describe("differences", () => {
  it("an item's own value is a difference (◆), and Revert takes the preset's again", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.fortified).items;
    items = setFeatureValue(items, w.town, w.walls, "height", "10");
    expect(shown(items, w.town)[0]).toBe("Walls: material=stone, height=10◆");
    expect(featuresOf(items, w.town)[0].values.find((v) => v.field === "height")!.inherited).toBe("8");
    expect(shown(revertFeature(items, w.town, w.walls, "height"), w.town)[0]).toBe("Walls: material=stone, height=8");
  });

  it("a feature brought by a package can be switched off on one item, and on again", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.fortified).items;
    items = setFeatureOn(items, w.town, w.gate, false);
    expect(shown(items, w.town)).toEqual(["Walls: material=stone, height=8"]);
    expect(thing(items, w.town).featuresOff).toEqual([w.gate]);
    expect(shown(setFeatureOn(items, w.town, w.gate, true), w.town)).toHaveLength(2);
  });

  it("switching off what was activated on its own takes it away", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.barracks).items;
    items = setFeatureOn(items, w.town, w.barracks, false);
    expect(thing(items, w.town).features ?? []).toEqual([]);
    expect(thing(items, w.town).featuresOff ?? []).toEqual([]);
  });
});

describe("relink and detach", () => {
  it("editing a preset lists the items that differ from it; relinking drops their differences", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.fortified).items;
    const other = newThing(items, W, "Kleindorf", [w.place]); items = [...items, other];
    items = activateFeature(items, other.key, w.stone).items;
    items = setFeatureValue(items, w.town, w.walls, "height", "10");
    expect(differencesFrom(items, w.stone)).toEqual([{ holder: w.town, features: [w.walls] }]);
    items = relinkTo(items, [w.town], w.stone);
    expect(differencesFrom(items, w.stone)).toEqual([]);
    expect(shown(items, w.town)[0]).toBe("Walls: material=stone, height=8");
  });

  it("detaching a package makes a local copy: its features on their own, the preset's values as the item's", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.fortified).items;
    items = setFeatureOn(items, w.town, w.gate, false);
    items = detachFeature(items, w.town, w.fortified);
    expect(thing(items, w.town).features).toEqual([w.walls]);
    expect(thing(items, w.town).featuresOff ?? []).toEqual([]);
    expect(shown(items, w.town)).toEqual(["Walls: material=stone◆, height=8◆"]);
    const taller = items.map((i) => (i.key === w.stone ? { ...i, values: [{ field: "height", value: "12" }] } : i)) as Item[];
    expect(shown(taller, w.town)[0]).toBe("Walls: material=stone◆, height=8◆"); // no longer follows
  });
});

describe("a clash asks", () => {
  it("a package bringing a feature already on is a clash until answered: keep the one there, or take the new one", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.wooden).items;
    const asked = activateFeature(items, w.town, w.fortified);
    expect(asked.clashes).toEqual([{ feature: w.walls, there: w.wooden }]);
    expect(asked.items).toBe(items); // nothing done yet
    const kept = activateFeature(items, w.town, w.fortified, "there").items;
    expect(shown(kept, w.town)).toEqual(["Walls: material=wood, height=", "Gatehouse: guards="]);
    expect(thing(kept, w.town).featuresOff).toEqual([`${w.fortified}>${w.walls}`]);
    const taken = activateFeature(items, w.town, w.fortified, "new").items;
    expect(shown(taken, w.town)).toEqual(["Walls: material=stone, height=8", "Gatehouse: guards="]);
    expect(thing(taken, w.town).featuresOff).toEqual([`${w.wooden}>${w.walls}`]);
  });
});

describe("removing", () => {
  it("a feature goes from packages and items, its presets with it; its values stay as one-off fields", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.fortified).items;
    items = setFeatureValue(items, w.town, w.walls, "height", "10");
    items = removeFeature(items, w.walls);
    expect(items.some((i) => i.key === w.stone || i.key === w.wooden)).toBe(false);
    expect((items.find((i) => i.key === w.fortified) as { has: string[] }).has).toEqual([w.gate]);
    expect(thing(items, w.town).fields).toEqual([{ field: "height", value: "10" }]);
    expect(shown(items, w.town)).toEqual(["Gatehouse: guards="]);
  });

  it("a group goes, its features moving up to its parent group", () => {
    const w = setUp();
    const items = removeFeature(w.items, w.defences);
    expect((items.find((i) => i.key === w.walls) as { in?: string }).in).toBeUndefined();
  });
});

// F1b, the viewer (mock-up 5 Dec): a feature shows the preset it came by ("stone walls (walls
// preset)"), and By type folds it under its group › sub-group.
describe("what the viewer reads", () => {
  it("a feature says which preset it came by, and which groups it sits in, from the top", () => {
    const w = setUp();
    const military = newFeature(w.items, W, "Military", "group");
    let items = [...w.items, military].map((i) => (i.key === w.defences ? { ...i, in: military.key } : i)) as Item[];
    items = activateFeature(items, w.town, w.fortified).items;
    items = activateFeature(items, w.town, w.barracks).items;
    const read = featuresOf(items, w.town);
    expect(read.map((f) => f.preset?.name ?? "")).toEqual(["Stone walls", "", ""]);
    expect(read.map((f) => f.groups.map((g) => g.name).join(" › "))).toEqual(["Military › Defences", "Military › Defences", ""]);
  });
});

describe("the viewer on a kind's card", () => {
  it("a flavour reads its parent kind's features, and can switch one off for itself and its items", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.place, w.fortified).items;
    const city = newThingKind(items, W, "City", { flavourOf: w.place }); items = [...items, city];
    const nuln = newThing(items, W, "Nuln", [city.key]); items = [...items, nuln];
    expect(featuresOf(items, city.key).map((f) => f.route[0])).toEqual([w.place, w.place]);
    items = setFeatureOn(items, city.key, w.gate, false);
    expect(shown(items, city.key)).toEqual(["Walls: material=stone, height=8"]);
    expect(shown(items, nuln.key)).toEqual(["Walls: material=stone, height=8"]); // linked all the way down
    expect(shown(items, w.town)).toEqual(["Walls: material=stone, height=8", "Gatehouse: guards="]); // a plain place keeps it
  });

  it("a kind's switch-off doesn't touch what an item adds by hand", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.place, w.gate).items;
    items = setFeatureOn(items, w.place, w.gate, false);
    expect(shown(items, w.town)).toEqual([]);
    items = activateFeature(items, w.town, w.gate).items;
    expect(shown(items, w.town)).toEqual(["Gatehouse: guards="]);
  });
});

// A template's own values (owner, 6 Dec, answer to question 7): a kind sets a feature's values without
// a preset; its items and flavours read them, and an item's own still wins.
describe("a template's own values", () => {
  it("a kind's own value reaches its items and flavours, marked ◆ on the kind, and Revert drops it", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.place, w.stone).items;
    items = setFeatureValue(items, w.place, w.walls, "height", "10");
    expect(shown(items, w.place)).toEqual(["Walls: material=stone, height=10◆"]);
    const city = newThingKind(items, W, "City", { flavourOf: w.place }); items = [...items, city];
    const nuln = newThing(items, W, "Nuln", [city.key]); items = [...items, nuln];
    expect(shown(items, city.key)).toEqual(["Walls: material=stone, height=10"]);
    expect(shown(items, nuln.key)).toEqual(["Walls: material=stone, height=10"]);
    // An item's own value wins over the template's; what it would be without is the template's.
    items = setFeatureValue(items, nuln.key, w.walls, "height", "14");
    const read = featuresOf(items, nuln.key)[0].values.find((v) => v.field === "height")!;
    expect([read.value, read.own, read.inherited]).toEqual(["14", true, "10"]);
    // The nearer kind wins: the flavour's own over its parent's.
    items = setFeatureValue(items, city.key, w.walls, "material", "brick");
    expect(shown(items, city.key)).toEqual(["Walls: material=brick◆, height=10"]);
    expect(differencesFrom(items, w.stone).map((d) => d.holder).sort()).toEqual([city.key, nuln.key, w.place].sort());
    items = revertFeature(items, w.place, w.walls, "height");
    expect(shown(items, w.place)).toEqual(["Walls: material=stone, height=8"]);
    expect((items.find((i) => i.key === w.place) as ThingKind).values).toBeUndefined();
    expect(ItemSchema.safeParse(items.find((i) => i.key === city.key)).success).toBe(true);
  });
});

describe("a template's switch-off reaches its items; back on by hand is a difference (owner, 6 Dec)", () => {
  it("off on the template is off on the item; switched on there, it's own, a difference, and Revert takes it off again", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.place, w.barracks).items;
    const hamlet = newThingKind(items, W, "Hamlet", { flavourOf: w.place }); items = [...items, hamlet];
    const farm = newThing(items, W, "Hof", [hamlet.key]); items = [...items, farm];
    items = setFeatureOn(items, hamlet.key, w.barracks, false); // the flavour (a template) switches it off
    expect(featuresOf(items, farm.key).find((f) => f.feature.key === w.barracks)?.off).toBe(true);
    items = setFeatureOn(items, farm.key, w.barracks, true);
    const read = featuresOf(items, farm.key).find((f) => f.feature.key === w.barracks)!;
    expect(read.off).toBe(false);
    expect(read.backOn).toBe(hamlet.key);
    expect(differencesFrom(items, w.barracks).filter((d) => d.holder === farm.key)).toEqual([{ holder: farm.key, features: [w.barracks] }]);
    items = revertFeature(items, farm.key, w.barracks);
    expect(featuresOf(items, farm.key).find((f) => f.feature.key === w.barracks)?.off).toBe(true);
    expect(differencesFrom(items, w.barracks).filter((d) => d.holder === farm.key)).toEqual([]);
  });
});
