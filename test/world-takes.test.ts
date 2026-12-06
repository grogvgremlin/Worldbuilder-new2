// World: what an item may take (F2; owner, 5 Dec: "features sit in groups and sub-groups. A kind
// allows groups, each strict or warn. Precludes: a condition rules out other features. Each rule is
// set to strict or warn"). Value conditions wait for F3's condition language.
import { describe, expect, it } from "vitest";
import type { Feature, Item, ThingKind } from "../src/items/items";
import { newFeature, newThing, newThingKind, newWorld, thingKindsIn } from "../src/world/world";
import { activateFeature, featureMisfits } from "../src/world/features";
import { flagsIn } from "../src/world/kinds";

const W = "mine";

function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const defences = newFeature(items, W, "Defences", "group"); items = [...items, defences];
  const towers = newFeature(items, W, "Towers", "group", { in: defences.key }); items = [...items, towers];
  const walls = newFeature(items, W, "Walls", "feature", { in: defences.key }); items = [...items, walls];
  const keep = newFeature(items, W, "Keep", "feature", { in: towers.key }); items = [...items, keep];
  const faith = newFeature(items, W, "Faith", "group"); items = [...items, faith];
  const temple = newFeature(items, W, "Temple", "feature", { in: faith.key }); items = [...items, temple];
  const shrine = newFeature(items, W, "Shrine", "feature", { in: faith.key }); items = [...items, shrine];
  const market = newFeature(items, W, "Market", "feature"); items = [...items, market];
  const hamlet = newThingKind(items, W, "Hamlet", { flavourOf: place }); items = [...items, hamlet];
  const town = newThing(items, W, "Grenzstadt", [place]); items = [...items, town];
  const farm = newThing(items, W, "Hof", [hamlet.key]); items = [...items, farm];
  return { items, place, hamlet: hamlet.key, defences: defences.key, walls: walls.key, keep: keep.key, faith: faith.key, temple: temple.key, shrine: shrine.key, market: market.key, town: town.key, farm: farm.key };
}
const withKind = (items: Item[], key: string, change: Partial<ThingKind>) => items.map((i) => (i.key === key ? ({ ...i, ...change } as Item) : i));
const withFeature = (items: Item[], key: string, change: Partial<Feature>) => items.map((i) => (i.key === key ? ({ ...i, ...change } as Item) : i));

describe("a kind allows groups", () => {
  it("strict: a feature outside the allowed groups is refused; one in a sub-group is taken", () => {
    const w = setUp();
    const items = withKind(w.items, w.place, { featuresAllowed: { groups: [w.defences] } });
    const refused = activateFeature(items, w.town, w.temple);
    expect(refused.items).toBe(items);
    expect(refused.refused.map((m) => m.feature)).toEqual([w.temple]);
    expect(refused.refused[0].why).toBe("Temple isn't in what Place takes (Defences)");
    expect(activateFeature(items, w.town, w.keep).refused).toEqual([]); // Towers sits in Defences
    expect(activateFeature(items, w.town, w.market).refused.length).toBe(1); // in no group
  });

  it("warn: it's taken, and flagged", () => {
    const w = setUp();
    const items = withKind(w.items, w.place, { featuresAllowed: { groups: [w.defences], warn: true } });
    const done = activateFeature(items, w.town, w.temple);
    expect(done.refused).toEqual([]);
    expect(featureMisfits(done.items, w.town).map((m) => [m.feature, m.strict])).toEqual([[w.temple, false]]);
    expect(flagsIn(done.items, W).filter((f) => f.item === w.town).map((f) => [f.level, f.why])).toEqual([["warn", "Grenzstadt: Temple isn't in what Place takes (Defences)"]]);
  });

  it("a flavour reads its parent's, unless it sets its own; a kind's own activation is checked too", () => {
    const w = setUp();
    let items = withKind(w.items, w.place, { featuresAllowed: { groups: [w.defences] } });
    expect(activateFeature(items, w.farm, w.temple).refused.length).toBe(1);
    expect(activateFeature(items, w.hamlet, w.temple).refused.length).toBe(1);
    items = withKind(items, w.hamlet, { featuresAllowed: { groups: [w.faith] } });
    expect(activateFeature(items, w.farm, w.temple).refused).toEqual([]);
    expect(activateFeature(items, w.farm, w.walls).refused.length).toBe(1);
  });

  it("a rule added later flags what's already on, strict ones as breaks", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.town, w.temple).items;
    items = withKind(items, w.place, { featuresAllowed: { groups: [w.defences] } });
    expect(flagsIn(items, W).filter((f) => f.item === w.town).map((f) => f.level)).toEqual(["break"]);
  });
});

describe("a feature rules others out", () => {
  it("strict, either way round: a feature or a whole group", () => {
    const w = setUp();
    let items = withFeature(w.items, w.temple, { precludes: [{ feature: w.shrine }] });
    items = activateFeature(items, w.town, w.temple).items;
    const refused = activateFeature(items, w.town, w.shrine);
    expect(refused.items).toBe(items);
    expect(refused.refused.map((m) => [m.feature, m.why])).toEqual([[w.shrine, "Temple rules out Shrine"]]);
    const byGroup = withFeature(w.items, w.market, { precludes: [{ feature: w.defences }] });
    expect(activateFeature(activateFeature(byGroup, w.town, w.keep).items, w.town, w.market).refused.map((m) => m.why)).toEqual(["Market rules out Keep"]);
  });

  it("warn: both go on, flagged once", () => {
    const w = setUp();
    let items = withFeature(w.items, w.temple, { precludes: [{ feature: w.shrine, warn: true }] });
    items = activateFeature(items, w.town, w.temple).items;
    const done = activateFeature(items, w.town, w.shrine);
    expect(done.refused).toEqual([]);
    expect(flagsIn(done.items, W).filter((f) => f.item === w.town).map((f) => [f.level, f.why])).toEqual([["warn", "Grenzstadt: Temple rules out Shrine"]]);
  });

  it("one switched off doesn't count", () => {
    const w = setUp();
    let items = withFeature(w.items, w.temple, { precludes: [{ feature: w.shrine, warn: true }] });
    items = activateFeature(activateFeature(items, w.town, w.temple).items, w.town, w.shrine).items;
    items = items.map((i) => (i.key === w.town ? ({ ...i, featuresOff: [w.temple] } as Item) : i));
    expect(featureMisfits(items, w.town)).toEqual([]);
  });
});
