// World F4: features on connectors (owner, 6 Dec: "the available options can be shown on the connector
// template, the specific ones are chosen on the connection itself (and rolled across to an item)"), and
// where a connector joins an item (build log 5 Dec, F4: "a connector kind has a slot of the features it
// may join at, with a default, which can be none … puts the chosen feature at the end").
import { describe, expect, it } from "vitest";
import type { Item, Link, LinkKind } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { newFeature, newLink, newLinkKind, newThing, newWorld, thingKindsIn } from "../src/world/world";
import { activateFeature, featuresOf, joinsAt, joinsHere, setFeatureValue, usualJoin } from "../src/world/features";

const W = "mine";

function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const ford = newFeature(items, W, "Ford", "feature", { for: "connectors", fields: [{ name: "depth" }] }); items = [...items, ford];
  const bridge = newFeature(items, W, "Bridge", "feature", { for: "connectors" }); items = [...items, bridge];
  const toll = newFeature(items, W, "Toll", "feature", { for: "connectors" }); items = [...items, toll];
  const jetty = newFeature(items, W, "Jetty", "feature"); items = [...items, jetty];
  const wharf = newFeature(items, W, "Wharf", "feature"); items = [...items, wharf];
  const river = newLinkKind(items, W, "river", "none", { connectorFeatures: [ford.key, bridge.key], joinsAt: { features: [jetty.key, wharf.key], default: jetty.key } }); items = [...items, river];
  const town = newThing(items, W, "Grenzstadt", [place]); items = [...items, town];
  const village = newThing(items, W, "Kleindorf", [place]); items = [...items, village];
  const city = newThing(items, W, "Averheim", [place]); items = [...items, city];
  const north = newLink(items, W, town.key, river.key, village.key); items = [...items, north];
  const south = newLink(items, W, town.key, river.key, city.key); items = [...items, south];
  return { items, ford: ford.key, bridge: bridge.key, toll: toll.key, jetty: jetty.key, wharf: wharf.key, river: river.key, town: town.key, village: village.key, city: city.key, north: north.key, south: south.key };
}
const on = (items: Item[], key: string) => featuresOf(items, key).filter((f) => !f.off).map((f) => f.feature.name);
const withLink = (items: Item[], key: string, change: Partial<Link>) => items.map((i) => (i.key === key ? ({ ...i, ...change } as Item) : i));

describe("features on a connector", () => {
  it("the network type offers them; the connection takes one of them, with its values", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.north, w.ford).items;
    items = setFeatureValue(items, w.north, w.ford, "depth", "knee-deep");
    expect(featuresOf(items, w.north).map((f) => [f.feature.name, f.values.map((v) => v.value)])).toEqual([["Ford", ["knee-deep"]]]);
    for (const i of items.filter((i) => i.kind === "link" || i.kind === "link-kind")) expect(ItemSchema.safeParse(i).success).toBe(true);
    expect(on(items, w.south)).toEqual([]); // chosen per connection: the network type activates nothing
  });

  it("one the network type doesn't offer is refused", () => {
    const w = setUp();
    const refused = activateFeature(w.items, w.north, w.toll);
    expect(refused.refused.map((m) => m.why)).toEqual(["Toll isn't in what river takes (Ford, Bridge)"]);
    // a flavour of the network type offers its parent's, unless it sets its own
    const brook = newLinkKind(w.items, W, "brook", "none", { flavourOf: w.river }) as LinkKind;
    let items = [...w.items, brook];
    const l = newLink(items, W, w.village, brook.key, w.city); items = [...items, l];
    expect(activateFeature(items, l.key, w.bridge).refused).toEqual([]);
    expect(activateFeature(items, l.key, w.toll).refused.length).toBe(1);
  });
});

describe("where a connector joins an item", () => {
  it("the network type's default, unless the connection chooses another, or none", () => {
    const w = setUp();
    expect(joinsAt(w.items, w.north, "from")).toBe(w.jetty);
    const items = withLink(w.items, w.north, { fromAt: w.wharf, toAt: "" });
    expect(joinsAt(items, w.north, "from")).toBe(w.wharf);
    expect(joinsAt(items, w.north, "to")).toBeUndefined();
  });

  it("the chosen feature is on the item at that end; one wharf takes the river both ways", () => {
    const w = setUp();
    const items = withLink(withLink(w.items, w.north, { fromAt: w.wharf }), w.south, { fromAt: w.wharf });
    expect(on(items, w.town)).toEqual(["Wharf"]);
    expect(featuresOf(items, w.town)[0].route[0]).toBe(w.north);
    expect(on(items, w.village)).toEqual(["Jetty"]);
  });
});

describe("rolled across to its world item", () => {
  it("an item that stands for a connector shows the connector's features", () => {
    const w = setUp();
    let items = activateFeature(w.items, w.north, w.bridge).items;
    const stood = newThing(items, W, "Kleinbrücke", [thingKindsIn(items, W)[0].key]); items = [...items, stood];
    items = withLink(items, w.north, { asThing: stood.key });
    expect(on(items, stood.key)).toEqual(["Bridge"]);
    expect(featuresOf(items, stood.key)[0].route[0]).toBe(w.north);
  });
});

describe("the viewer's Connectors view (F5)", () => {
  it("each feature an item is joined at, with the connectors joining there; one wharf, the river both ways", () => {
    const w = setUp();
    const items = withLink(withLink(w.items, w.north, { fromAt: w.wharf }), w.south, { fromAt: w.wharf });
    expect(joinsHere(items, w.town)).toEqual([{ feature: w.wharf, links: [w.north, w.south] }]);
    expect(joinsHere(items, w.village)).toEqual([{ feature: w.jetty, links: [w.north] }]);
    expect(joinsHere(withLink(items, w.north, { toAt: "" }), w.village)).toEqual([]);
  });
});

// Owner, 6 Dec: ticking one feature a connector joins at should be enough for it to appear: with only
// one ticked and no usual set, that one is the usual; "nothing" can still be chosen as the usual.
describe("one feature to join at is the usual", () => {
  const withJoins = (items: Item[], river: string, joins: LinkKind["joinsAt"]) => items.map((i) => (i.key === river ? ({ ...i, joinsAt: joins } as Item) : i));

  it("one ticked, no usual set: a connector joins at it, and the item has it", () => {
    const w = setUp();
    const items = withJoins(w.items, w.river, { features: [w.wharf] });
    expect(usualJoin({ features: [w.wharf] })).toBe(w.wharf);
    expect(joinsAt(items, w.south, "to")).toBe(w.wharf);
    expect(on(items, w.city)).toEqual(["Wharf"]);
  });

  it("nothing chosen as the usual: none, even with one ticked", () => {
    const w = setUp();
    const items = withJoins(w.items, w.river, { features: [w.wharf], default: "" });
    expect(joinsAt(items, w.south, "to")).toBeUndefined();
    expect(ItemSchema.safeParse(items.find((i) => i.key === w.river)).success).toBe(true);
  });

  it("two ticked and no usual set: none, until a connector chooses", () => {
    const w = setUp();
    const items = withJoins(w.items, w.river, { features: [w.jetty, w.wharf] });
    expect(joinsAt(items, w.south, "to")).toBeUndefined();
    expect(joinsAt(withLink(items, w.south, { toAt: w.wharf }), w.south, "to")).toBe(w.wharf);
  });
});
