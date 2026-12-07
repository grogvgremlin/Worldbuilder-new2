// What sits along a connector without being an item (owner, 7 Dec: "we have a connection, we have sits
// on … qualitative, potentially give a distance, until they were nominated as an item"). An entry on a
// connection, a road or a stretch: a description and, if given, a position, placed as an item sitting
// there would be. Build log "7 Dec 2026: World — sits on, along a connector".
import { describe, expect, it } from "vitest";
import type { Feature, Item, LinkKind, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { addPartOf, join, makeLinkAThing, setLinkValue } from "../src/world/links";
import { addAlong, alongFeatureValues, alongName, alongOf, changeAlong, removeAlong, setAlongFeatureValue, setAlongValue, sitsAlongFeatures } from "../src/world/along";
import { fieldsAlong, measuresAlong, sittersOnStretch, sitsOn } from "../src/world/positions";
import { placeKindOf, promoteAlong } from "../src/world/along-promote";
import { featuresOf } from "../src/world/features";
import { flagsIn } from "../src/world/kinds";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const roadKind = { key: `${W}.kind.road`, kind: "thing-kind" as const, world: W, name: "Road", fields: [] };
  const thing = (name: string, kinds = [place]): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds, fields: [] });
  let items: Item[] = [...start, roadKind, ...["kleindorf", "heideck", "averheim"].map((n) => thing(n)), thing("aver", [roadKind.key])];
  const adjacent = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const route: LinkKind = { key: `${W}.link-kind.route`, kind: "link-kind", world: W, name: "route", reverseName: "part of", direction: "one-way", hierarchy: "links", endsDiffer: true, expectsFrom: [adjacent], expectsTo: [roadKind.key] };
  items = [...items, route];
  const first = join(items, W, key("kleindorf"), adjacent, key("heideck"));
  items = setLinkValue(first.items, first.link!, "distance", "10 miles");
  const second = join(items, W, key("heideck"), adjacent, key("averheim"));
  items = setLinkValue(second.items, second.link!, "distance", "12 miles");
  return { items, first: first.link!, second: second.link!, adjacent };
}
const distance = (items: Item[], whole: string) => measuresAlong(items, W, whole).find((m) => m.field === "distance")!;

describe("something along a single connection", () => {
  it("a description with no distance: on it, not placed, and not an item", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Fergie's toll house" });
    expect(alongOf(made.items, w.first).map((e) => e.text)).toEqual(["Fergie's toll house"]);
    expect(alongName(made.items, made.key)).toBe("Fergie's toll house");
    expect(made.items.filter((i) => i.kind === "thing").length).toBe(w.items.filter((i) => i.kind === "thing").length);
    for (const i of made.items.filter((i) => i.kind === "link")) expect(ItemSchema.safeParse(i).success).toBe(true);
    const s = distance(made.items, w.first).sitting.find((x) => x.place === made.key)!;
    expect(s.stretch).toBeUndefined();
    expect(s.flag).toBeUndefined();
  });

  it("with a distance from an end: placed on the connection, and on the Diagram at its share", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Fergie's toll house", measuredFrom: key("heideck") });
    const items = setAlongValue(made.items, made.key, "distance", "4");
    const s = distance(items, w.first).sitting.find((x) => x.place === made.key)!;
    expect(s.at).toBe(6); // 4 back from Heideck, the far end
    expect(sittersOnStretch(items, W, items.find((i) => i.key === w.first) as never).map((x) => [x.place, x.share])).toEqual([[made.key, 0.6]]);
  });

  it("past the end is flagged, by its description", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Old mill" });
    const items = setAlongValue(made.items, made.key, "distance", "15");
    expect(flagsIn(items, W).some((f) => f.level === "warn" && f.why.startsWith("Old mill is past the end"))).toBe(true);
  });

  it("changed and removed; what was measured from it goes back to the start", () => {
    const w = world();
    const a = addAlong(w.items, w.first, { text: "Shrine" });
    const b = addAlong(a.items, w.first, { text: "Well", measuredFrom: a.key });
    let items = changeAlong(b.items, a.key, { text: "Shrine of Taal" });
    expect(alongOf(items, w.first).map((e) => e.text)).toEqual(["Shrine of Taal", "Well"]);
    items = removeAlong(items, a.key);
    expect(alongOf(items, w.first)).toEqual([{ id: "2", text: "Well" }]);
    items = removeAlong(items, b.key);
    expect((items.find((i) => i.key === w.first) as { along?: unknown }).along).toBeUndefined();
  });
});

describe("something along a road or a stretch", () => {
  it("on a road: placed along the road, on the stretch it falls on", () => {
    const w = world();
    let items = addPartOf(w.items, w.first, key("aver")).items;
    items = addPartOf(items, w.second, key("aver")).items;
    const made = addAlong(items, key("aver"), { text: "Toll bridge", measuredFrom: key("kleindorf") });
    items = setAlongValue(made.items, made.key, "distance", "15");
    const s = distance(items, key("aver")).sitting.find((x) => x.place === made.key)!;
    // the road reads from Averheim (22 long): 15 from Kleindorf is 7 in, 5 past Heideck
    expect([s.at, s.stretch?.key, s.left]).toEqual([7, w.second, 5]);
  });

  it("on a plain stretch of a road: shown on the road too", () => {
    const w = world();
    let items = addPartOf(w.items, w.first, key("aver")).items;
    items = addPartOf(items, w.second, key("aver")).items;
    const made = addAlong(items, w.second, { text: "Ford", measuredFrom: key("heideck") });
    items = setAlongValue(made.items, made.key, "distance", "3");
    const s = distance(items, key("aver")).sitting.find((x) => x.place === made.key)!;
    expect([s.at, s.stretch?.key]).toEqual([9, w.second]); // 13 from Kleindorf; the road reads from Averheim
  });

  it("a stretch made an item: the link and its item share the same entries", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Ford" });
    const stood = makeLinkAThing(made.items, W, w.first, [`${W}.kind.road`]);
    expect(stood.problem).toBeUndefined();
    expect(alongOf(stood.items, stood.thing!).map((e) => e.text)).toEqual(["Ford"]);
    const added = addAlong(stood.items, stood.thing!, { text: "Ferry" });
    expect(alongOf(added.items, w.first).map((e) => e.text)).toEqual(["Ford", "Ferry"]);
  });
});

// Owner, 7 Dec: "'Fergies toll house' (desc) or feature: {toll house: {name: Fergies}} should both be
// viable … Features should have the option of 'sits on' … they would get distance values". One without
// it can still be on a connector as a whole; it just has no place along it.
describe("a feature sitting along a connector", () => {
  function withFeatures() {
    const w = world();
    const toll: Feature = { key: `${W}.feature.toll`, kind: "feature", world: W, form: "feature", name: "Toll house", sitsOn: true, fields: [{ name: "toll" }, { name: "keeper" }] };
    const cheap: Feature = { key: `${W}.feature.cheap`, kind: "feature", world: W, form: "preset", name: "Cheap toll house", of: toll.key, values: [{ field: "toll", value: "1d" }] };
    const ford: Feature = { key: `${W}.feature.ford`, kind: "feature", world: W, form: "feature", name: "Ford", for: "connectors" };
    return { ...w, items: [...w.items, toll, cheap, ford], toll: toll.key, cheap: cheap.key, ford: ford.key };
  }

  it("a feature with Sits along, its name and values, and a position", () => {
    const w = withFeatures();
    expect(sitsAlongFeatures(w.items, W).map((f) => f.name)).toEqual(["Toll house", "Cheap toll house"]);
    const made = addAlong(w.items, w.first, { feature: w.toll, text: "Fergie's", measuredFrom: key("kleindorf") });
    let items = setAlongFeatureValue(made.items, made.key, "keeper", "Fergie");
    items = setAlongValue(items, made.key, "distance", "3");
    expect(alongName(items, made.key)).toBe("Fergie's (Toll house)");
    expect(alongFeatureValues(items, alongOf(items, w.first)[0])).toEqual([{ field: "toll", value: "", own: false }, { field: "keeper", value: "Fergie", own: true }]);
    expect(distance(items, w.first).sitting.find((s) => s.place === made.key)?.at).toBe(3);
    for (const i of items.filter((i) => i.kind === "link")) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("a preset brings its values; one of its own wins; another feature drops them", () => {
    const w = withFeatures();
    const made = addAlong(w.items, w.first, { feature: w.cheap });
    expect(alongName(made.items, made.key)).toBe("Cheap toll house");
    expect(alongFeatureValues(made.items, alongOf(made.items, w.first)[0])[0]).toEqual({ field: "toll", value: "1d", own: false });
    let items = setAlongFeatureValue(made.items, made.key, "toll", "2d");
    expect(alongFeatureValues(items, alongOf(items, w.first)[0])[0]).toEqual({ field: "toll", value: "2d", own: true });
    items = changeAlong(items, made.key, { feature: w.toll });
    expect(alongOf(items, w.first)[0].values).toBeUndefined();
  });

  it("a feature without Sits along can't sit along it (it can still be on the connector as a whole)", () => {
    const w = withFeatures();
    expect(addAlong(w.items, w.first, { feature: w.ford }).problem).toMatch(/can't sit along/);
    const made = addAlong(w.items, w.first, { text: "Crossing" });
    expect(changeAlong(made.items, made.key, { feature: w.ford })).toBe(made.items);
  });
});

// Owner, 7 Dec: "If promoted to an item, the default would be a stub for the first and 'place' for the
// second." It then sits on what it sat along, at the same position, and the entry goes.
describe("something along a connector made an item", () => {
  function withSits() {
    const w = world();
    const sits: LinkKind = { key: `${W}.link-kind.sits`, kind: "link-kind", world: W, name: "sits on", direction: "one-way", hierarchy: "none", strictness: "warn" };
    const toll: Feature = { key: `${W}.feature.toll`, kind: "feature", world: W, form: "feature", name: "Toll house", sitsOn: true, fields: [{ name: "keeper" }] };
    let items: Item[] = [...w.items, sits, toll];
    items = addPartOf(items, w.first, key("aver")).items;
    items = addPartOf(items, w.second, key("aver")).items;
    return { ...w, items, sits: sits.key, toll: toll.key };
  }
  const thingNamed = (items: Item[], name: string) => items.find((i): i is Thing => i.kind === "thing" && i.name === name)!;

  it("a description on a road: a stub, sitting at the same place, flagged until it has a template", () => {
    const w = withSits();
    const made = addAlong(w.items, key("aver"), { text: "Fergie's toll house", measuredFrom: key("kleindorf") });
    const before = setAlongValue(made.items, made.key, "distance", "15");
    const done = promoteAlong(before, W, made.key, w.sits);
    expect(done.problem).toBeUndefined();
    const stub = thingNamed(done.items, "Fergie's toll house");
    expect(stub.kinds).toEqual([]);
    expect(alongOf(done.items, key("aver"))).toEqual([]);
    const s = distance(done.items, key("aver")).sitting.find((x) => x.place === stub.key)!;
    expect([s.at, s.stretch?.key]).toEqual([7, w.second]);
    expect(flagsIn(done.items, W).some((f) => f.level === "info" && f.why === "Fergie's toll house is a stub: give it an item template")).toBe(true);
    for (const i of done.items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("a feature: a place with the feature and its values", () => {
    const w = withSits();
    const made = addAlong(w.items, key("aver"), { feature: w.toll, text: "Fergie's" });
    const before = setAlongFeatureValue(made.items, made.key, "keeper", "Fergie");
    const done = promoteAlong(before, W, made.key, w.sits);
    const place = thingNamed(done.items, "Fergie's");
    expect(place.kinds).toEqual([placeKindOf(done.items, W)]);
    expect(featuresOf(done.items, place.key).map((f) => [f.feature.name, f.values.map((v) => v.value)])).toEqual([["Toll house", ["Fergie"]]]);
    expect(sitsOn(done.items, W, place.key).map((l) => l.to)).toEqual([key("aver")]);
    expect(featuresOf(done.items, place.key)[0].name).toBe("Fergie's"); // named on the instance (7 Dec)
  });

  it("on a single connection: sat on through its world item (made first); others measured from it follow it", () => {
    const w = withSits();
    const items0 = w.items.map((i) => (i.key === w.first ? { ...i, partOf: undefined } : i)) as Item[];
    const a = addAlong(items0, w.first, { text: "Mill" });
    const b = addAlong(a.items, w.first, { text: "Well", measuredFrom: a.key });
    // its network type has no usual item template: it has to be made a world item first
    expect(promoteAlong(b.items, W, a.key, w.sits).problem).toMatch(/make the connection a world item first/);
    const asItem = makeLinkAThing(b.items, W, w.first, [`${W}.kind.road`]).items;
    const done = promoteAlong(asItem, W, a.key, w.sits);
    expect(done.problem).toBeUndefined();
    const stood = (done.items.find((i) => i.key === w.first) as { asThing?: string }).asThing!;
    expect(stood).toBeTruthy();
    expect(sitsOn(done.items, W, done.thing!).map((l) => l.to)).toEqual([stood]);
    expect(alongOf(done.items, w.first)).toEqual([{ id: "2", text: "Well", measuredFrom: done.thing }]);
  });

  it("a link kind that doesn't run from it to the road is refused, and nothing changes", () => {
    const w = withSits();
    const made = addAlong(w.items, key("aver"), { text: "Shrine" });
    const route = `${W}.link-kind.route`;
    const done = promoteAlong(made.items, W, made.key, route);
    expect(done.problem).toBeTruthy();
    expect(done.items).toBe(made.items);
  });
});

// Owner, 7 Dec (screenshot: "Length 35% of the way from Kleindorf … can't be placed on
// new-world.link.kleindorf-road-2-averheim … lengths are missing"): the fields a position is measured
// by are ticked on the network type, any number of them ("wacky geometry, or just half way up
// elevation"); a share of one connection's way needs no length; and the connection is named.
describe("what a position is measured by", () => {
  const ticked = (w: ReturnType<typeof world>, fields: { name: string; measures?: boolean }[]) =>
    w.items.map((i) => (i.kind === "link-kind" && i.key === w.adjacent ? ({ ...i, fields } as Item) : i));

  it("the fields ticked on the network type, even with no values yet; others aren't", () => {
    const w = world();
    expect(fieldsAlong(w.items, W, w.first)).toEqual(["distance"]); // none ticked: as before
    const items = ticked(w, [{ name: "distance", measures: true }, { name: "elevation", measures: true }, { name: "toll" }]);
    expect(fieldsAlong(items, W, w.first)).toEqual(["distance", "elevation"]);
  });

  it("each ticked field places it by its own value: 4 miles in, halfway up", () => {
    const w = world();
    let items = ticked(w, [{ name: "distance", measures: true }, { name: "elevation", measures: true }]);
    items = setLinkValue(items, w.first, "elevation", "300");
    const made = addAlong(items, w.first, { text: "Shrine" });
    items = setAlongValue(made.items, made.key, "distance", "4");
    items = setAlongValue(items, made.key, "elevation", "1/2");
    const at = (field: string) => measuresAlong(items, W, w.first).find((m) => m.field === field)!.sitting.find((s) => s.place === made.key)!.at;
    expect([at("distance"), at("elevation")]).toEqual([4, 150]);
  });

  it("a share of one connection's way is placed with no length known", () => {
    const w = world();
    const items0 = w.items.map((i) => (i.key === w.first ? { ...i, fields: [] } : i)) as Item[];
    const made = addAlong(ticked({ ...w, items: items0 }, [{ name: "Length", measures: true }]), w.first, { text: "Georgie's", measuredFrom: key("kleindorf") });
    const items = setAlongValue(made.items, made.key, "Length", "35%");
    const s = measuresAlong(items, W, w.first)[0].sitting.find((x) => x.place === made.key)!;
    expect([s.flag, s.stretch?.key, s.share]).toEqual([undefined, w.first, 0.35]);
    expect(sittersOnStretch(items, W, items.find((i) => i.key === w.first) as never)[0].share).toBe(0.35);
  });

  it("a flag names the connection, not its key", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Old mill" });
    const items = setAlongValue(made.items, made.key, "distance", "15");
    expect(flagsIn(items, W).find((f) => f.why.startsWith("Old mill"))!.why).toContain("past the end of kleindorf – heideck: distance 15 from kleindorf");
  });
});
