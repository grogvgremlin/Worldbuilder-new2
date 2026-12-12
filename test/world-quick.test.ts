// World: Quick add (owner, 3 Dec; build log "3 Dec 2026: World — Quick add"): lines of text into items,
// kinds and links, read back first; any problem blocks the build.
import { describe, expect, it } from "vitest";
import type { Item, Link, Thing, ThingKind } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linksIn, newFeature, newLinkKind, newWorld, thingKindsIn, thingsIn } from "../src/world/world";
import { featuresOf } from "../src/world/features";
import { parentOf } from "../src/world/places";
import { quickAdd, quickSuggestions } from "../src/world/quick";
import { isInScope, firstTree as firstTreeOf } from "../src/world/places";

const W = "averland-borders";
const thing = (items: Item[], name: string) => thingsIn(items, W).find((t) => t.name === name)!;

// The sample, with a road network (and, for the clash, a road tree).
function sample(roadTree = false): Item[] {
  let items = newWorld([], "Averland borders", "sample");
  items = [...items, newLinkKind(items, W, "road", "none")];
  if (roadTree) items = [...items, newLinkKind(items, W, "road", "one parent")];
  return items;
}
const roadKey = (items: Item[]) => items.find((i) => i.kind === "link-kind" && i.name === "road" && i.hierarchy === "none")!.key;

describe("Quick add", () => {
  it("the owner's example: new items, a new kind with fields, links with fields, tags, indents", () => {
    const items = sample();
    const text = [
      "@Market Cross :place",
      "  ~road {length: 12} @Averheim",
      "    ~road @Kleindorf",
      "  ~road @Fish Stall :market<place: goods, vendors> {goods: bread, fish} #to check",
      "  ~in @Averland",
    ].join("\n");
    const r = quickAdd(items, W, text);
    expect(r.problems).toEqual([]);
    const after = r.items;
    for (const i of after) expect(ItemSchema.safeParse(i).success).toBe(true);

    const cross = thing(after, "Market Cross");
    const stall = thing(after, "Fish Stall");
    const market = thingKindsIn(after, W).find((k) => k.name === "market") as ThingKind;
    expect(market.flavourOf).toBe(thingKindsIn(items, W)[0].key);
    expect(market.fields.map((f) => f.name)).toEqual(["goods", "vendors"]);
    expect(stall.kinds).toEqual([market.key]);
    expect(stall.fields).toEqual([{ of: market.key, field: "goods", value: "bread, fish" }]);
    expect(stall.tags).toEqual(["to check"]);

    const roads = linksIn(after, W).filter((l) => l.linkKind === roadKey(after));
    const pairs = roads.map((l) => `${l.from}>${l.to}`);
    expect(pairs).toContain(`${cross.key}>${thing(after, "Averheim").key}`);
    expect(pairs).toContain(`${thing(after, "Averheim").key}>${thing(after, "Kleindorf").key}`); // the double indent
    expect(pairs).toContain(`${cross.key}>${stall.key}`);
    const toAverheim = roads.find((l) => l.to === thing(after, "Averheim").key) as Link;
    expect(toAverheim.fields).toEqual([{ field: "length", value: "12" }]);

    const tree = items.find((i) => i.kind === "link-kind" && i.name === "in")!.key;
    expect(parentOf(after, W, cross.key, tree)).toBe(thing(after, "Averland").key);

    expect(r.readBack.filter((l) => l.startsWith("NEW"))).toEqual(["NEW Market Cross (Place)", "NEW item template market (flavour of Place; goods, vendors)", "NEW Fish Stall (market)"]);
    expect(items.length).toBeLessThan(after.length); // the original is left alone
  });

  it("the other-way name swaps the ends: ~holds", () => {
    const items = sample();
    const r = quickAdd(items, W, "@Averland\n  ~holds @Hamlet :place");
    expect(r.problems).toEqual([]);
    const tree = items.find((i) => i.kind === "link-kind" && i.name === "in")!.key;
    expect(parentOf(r.items, W, thing(r.items, "Hamlet").key, tree)).toBe(thing(r.items, "Averland").key);
  });

  it("a name used again means the same new item", () => {
    const r = quickAdd(sample(), W, "@Hamlet :place\n@Mill :place\n  ~road @hamlet");
    expect(r.problems).toEqual([]);
    expect(thingsIn(r.items, W).filter((t) => t.name === "Hamlet")).toHaveLength(1);
  });

  it("a road tree and a road network: a clash, settled with [network]", () => {
    const items = sample(true);
    expect(quickAdd(items, W, "@Averheim\n  ~road @Kleindorf").problems[0]).toMatch(/line 2: "road" names 2 link kinds/);
    const r = quickAdd(items, W, "@Averheim\n  ~road[network] @Kleindorf");
    expect(r.problems).toEqual([]);
    expect(linksIn(r.items, W).some((l) => l.linkKind === roadKey(items))).toBe(true);
  });

  it("problems block the build, with line numbers", () => {
    const items = sample();
    const cases: [string, RegExp][] = [
      ["@Nowhere", /line 1: nothing called "Nowhere": a new item needs a :template/],
      ["@Thing :fortress", /line 1: no item template called "fortress"/],
      ["@Averheim\n  ~ferry @Nuln", /line 2: no link kind called "ferry"/],
      ["~road @Nuln", /line 1: a link needs an @item on a line above it/],
      ["@Averheim\n  road @Nuln", /line 2: start with @item or ~link/],
      ["@Averheim {length 12}", /needs a field name/],
      ["@Zweibrücken", /^$/], // one item, nothing to do: no problem
    ];
    for (const [text, problem] of cases) {
      const r = quickAdd(items, W, text);
      if (problem.source === "^$") expect(r.problems).toEqual([]);
      else {
        expect(r.problems.join("\n")).toMatch(problem);
        expect(r.items).toBe(items);
      }
    }
  });

  it("from an item's card: lines can start with ~", () => {
    const items = sample();
    const r = quickAdd(items, W, "~road @Nuln\n~road @Wurtbad", thing(items, "Averheim").key);
    expect(r.problems).toEqual([]);
    expect(linksIn(r.items, W).filter((l) => l.from === thing(items, "Averheim").key && l.linkKind === roadKey(items))).toHaveLength(2);
  });

  it("an existing item gets its fields and tags; a matching :kind narrows the search", () => {
    const items = sample();
    const r = quickAdd(items, W, "@Averheim :place {population: 9000} #capital");
    expect(r.problems).toEqual([]);
    const averheim = thing(r.items, "Averheim") as Thing;
    expect(averheim.fields).toContainEqual({ field: "population", value: "9000" });
    expect(averheim.fields.length).toBe(thing(items, "Averheim").fields.length + 1);
    expect(averheim.tags).toEqual(["capital"]);
    expect(r.readBack).toEqual(["Averheim: population 9000; #capital"]);
  });
});

describe("Quick add: several kinds (features)", () => {
  it("a new item with several kinds; an existing item gets the kinds it lacks", () => {
    const items = sample();
    const text = "@Minas Tirith :place :market<: goods> :fort<: walls>\n@Averheim :fort {walls: stone}";
    const r = quickAdd(items, W, text);
    expect(r.problems).toEqual([]);
    const kindKey = (name: string) => thingKindsIn(r.items, W).find((k) => k.name === name)!.key;
    expect(thing(r.items, "Minas Tirith").kinds).toEqual([thingKindsIn(items, W)[0].key, kindKey("market"), kindKey("fort")]);
    const averheim = thing(r.items, "Averheim");
    expect(averheim.kinds).toContain(kindKey("fort"));
    expect(averheim.fields).toContainEqual({ of: kindKey("fort"), field: "walls", value: "stone" });
    expect(thingsIn(r.items, W).filter((t) => t.name === "Averheim")).toHaveLength(1); // not a second Averheim
    expect(r.readBack).toContain("Averheim: + fort");
  });
});

describe("Quick add from an item's card (owner, 6 Dec: it made items everywhere and wouldn't change the item)", () => {
  const averheimOf = (items: Item[]) => thing(items, "Averheim");

  it("a line of only kinds, fields and tags changes the card's item", () => {
    const items = sample();
    const start = averheimOf(items).key;
    const r = quickAdd(items, W, "{population: 500} #capital\n:place", start);
    expect(r.problems).toEqual([]);
    const after = averheimOf(r.items);
    expect(after.fields).toContainEqual(expect.objectContaining({ field: "population", value: "500" }));
    expect(after.tags).toContain("capital");
    expect(thingsIn(r.items, W)).toHaveLength(thingsIn(items, W).length); // nothing new
  });

  it("indented under an item, such a line changes that item (anywhere, not only on a card)", () => {
    const items = sample();
    const r = quickAdd(items, W, "@Market Cross :place\n  {goods: bread}\n  #to check");
    expect(r.problems).toEqual([]);
    const cross = thing(r.items, "Market Cross");
    expect(cross.fields).toContainEqual(expect.objectContaining({ field: "goods", value: "bread" }));
    expect(cross.tags).toEqual(["to check"]);
  });

  it("at the left edge with no card, such a line is a problem", () => {
    const r = quickAdd(sample(), W, "{population: 500}");
    expect(r.problems[0]).toMatch(/line 1/);
  });

  it("on a card, a new item with no link from it is refused: it would sit on its own", () => {
    const items = sample();
    const r = quickAdd(items, W, "@Market :place", averheimOf(items).key);
    expect(r.problems[0]).toMatch(/line 1: .*Market.*~/);
    expect(r.items).toBe(items);
    // An existing item can still be changed by name, and a linked new one is made.
    expect(quickAdd(items, W, "@Averland #border", averheimOf(items).key).problems).toEqual([]);
    expect(quickAdd(items, W, "~adjacent to @Market :place", averheimOf(items).key).problems).toEqual([]);
  });

  it("a link that's there already is noted, not a problem", () => {
    const items = sample();
    const r = quickAdd(items, W, "~in @Averland\n{population: 500}", averheimOf(items).key);
    expect(r.problems).toEqual([]);
    expect(r.readBack.some((l) => /already/.test(l))).toBe(true);
    expect(linksIn(r.items, W)).toHaveLength(linksIn(items, W).length);
  });
});

describe("Quick add, the owner's 6 Dec notes", () => {
  it("the world as a parent: ~in @<the world's name> puts an item at the top", () => {
    const items = sample();
    const r = quickAdd(items, W, "@Ostland :place\n  ~in @Averland borders");
    expect(r.problems).toEqual([]);
    const ostland = thing(r.items, "Ostland");
    expect(parentOf(r.items, W, ostland.key)).toBeNull();
    expect(isInScope(r.items, W, ostland.key, firstTreeOf(r.items, W))).toBe(true);
    // An item already inside something moves to the top.
    const moved = quickAdd(items, W, "@Averheim\n  ~in @Averland borders");
    expect(moved.problems).toEqual([]);
    expect(parentOf(moved.items, W, thing(items, "Averheim").key)).toBeNull();
    // Not a network's end.
    expect(quickAdd(items, W, "@Averheim\n  ~road @Averland borders").problems[0]).toMatch(/world/);
  });

  it("a colon at the end of a link's name is ignored", () => {
    const items = sample();
    const r = quickAdd(items, W, "@Ostland :place\n  ~in: @Averland");
    expect(r.problems).toEqual([]);
    expect(parentOf(r.items, W, thing(r.items, "Ostland").key)).toBe(thing(items, "Averland").key);
  });

  it("a kind on its own line makes the kind only; a later line can use it as a parent (both ways round)", () => {
    for (const text of [
      ":Region<place>\n:County<Region>\n@Keltsell: place\n  ~in @County of Keltenwald: County",
      ":Region<place>\n@Keltsell: place\n  ~in @County of Keltenwald: County<Region>",
    ]) {
      const items = sample();
      const r = quickAdd(items, W, text);
      expect(r.problems).toEqual([]);
      const kinds = thingKindsIn(r.items, W);
      const region = kinds.find((k) => k.name === "Region")!;
      const county = kinds.find((k) => k.name === "County")!;
      expect(region.flavourOf).toBe(thingKindsIn(items, W)[0].key);
      expect(county.flavourOf).toBe(region.key);
      expect(thing(r.items, "County of Keltenwald").kinds).toEqual([county.key]);
      expect(parentOf(r.items, W, thing(r.items, "Keltsell").key)).toBe(thing(r.items, "County of Keltenwald").key);
      expect(thingsIn(r.items, W).some((t) => t.name === "Region" || t.name === "this")).toBe(false);
    }
  });

  it("suggestions: a kind's flavours come under it; inside < > the kinds to be a flavour of; the world's name with @", () => {
    let items = sample();
    items = quickAdd(items, W, ":Settlement<>\n:City<Settlement>\n:Town<Settlement>").items;
    const after = (text: string) => quickSuggestions(items, W, text, text.length).map((s) => s.label);
    const kinds = after("@X :Sett");
    expect(kinds.slice(0, 3)).toEqual(["Settlement", "City · Settlement", "Town · Settlement"]);
    expect(after(":Hamlet<Se")).toContain("Settlement");
    expect(after("@X\n  ~in @Averland b")).toContain("Averland borders (the world)");
  });
});

// F1 (owner, 5 Dec: "Quick add gets +feature"): +name activates a feature, preset or package by name.
describe("Quick add: +feature", () => {
  function withFeatures(): Item[] {
    let items = sample();
    const walls = newFeature(items, W, "walls", "feature", { fields: [{ name: "material" }, { name: "height" }] }); items = [...items, walls];
    const stone = newFeature(items, W, "stone walls", "preset", { of: walls.key, values: [{ field: "material", value: "stone" }] }); items = [...items, stone];
    const market = newFeature(items, W, "market", "feature", { fields: [{ name: "goods" }] }); items = [...items, market];
    items = [...items, newFeature(items, W, "market town", "package", { has: [market.key, stone.key] })];
    items = [...items, newFeature(items, W, "wooden walls", "preset", { of: walls.key, values: [{ field: "material", value: "wood" }] })];
    return items;
  }
  const on = (items: Item[], name: string) => featuresOf(items, thing(items, name).key).filter((f) => !f.off).map((f) => `${f.feature.name}: ${f.values.map((v) => `${v.field}=${v.value}${v.own ? "◆" : ""}`).join(", ")}`);

  it("a package on a new item, and a value for one of its features goes to that feature", () => {
    const r = quickAdd(withFeatures(), W, "@Grenzstadt2 :place +market town {height: 4, goods: fish}");
    expect(r.problems).toEqual([]);
    expect(on(r.items, "Grenzstadt2")).toEqual(["market: goods=fish◆", "walls: material=stone, height=4◆"]);
    expect(r.readBack).toContain("Grenzstadt2: + 📦 market town");
  });

  it("a change line on an existing item; a name that isn't a feature is a stub; a clash is a problem", () => {
    const items = withFeatures();
    expect(quickAdd(items, W, "@Averheim\n  +market +stone walls").problems).toEqual([]);
    const stub = quickAdd(items, W, "@Averheim +Old well");
    expect(stub.problems).toEqual([]);
    expect(stub.readBack).toContain("Averheim: + Old well (a stub)");
    expect((stub.items.find((i) => i.kind === "thing" && i.name === "Averheim") as { stubFeatures?: string[] }).stubFeatures).toEqual(["Old well"]);
    expect(quickAdd(stub.items, W, "@Averheim +old well").readBack).toContain("Averheim: + old well (a stub, already)");
    const once = quickAdd(items, W, "@Averheim +market town").items;
    expect(quickAdd(once, W, "@Averheim +wooden walls").problems[0]).toMatch(/^line 1: wooden walls brings walls, already on from market town/);
    expect(quickAdd(once, W, "@Averheim +market town").readBack).toContain("Averheim: + 📦 market town (already)");
  });

  it("the strip offers features after +", () => {
    expect(quickSuggestions(withFeatures(), W, "@Averheim +mar", 14).map((s) => s.label)).toEqual(["market", "📦 market town", "mar (a stub: a name only)"]);
    expect(quickSuggestions(withFeatures(), W, "@Averheim +market", 17).map((s) => s.label)).toEqual(["market", "📦 market town"]);
  });
});

// Owner (8 Dec): "I can't populate values for features in quick add?" … "How about the name as well. And
// creating a new one properly using <>".
describe("Quick add: feature values, names and new features", () => {
  function setUp(): Item[] {
    let items = sample();
    const defences = newFeature(items, W, "defences", "group", { on: ["items"] }); items = [...items, defences];
    const walls = newFeature(items, W, "walls", "feature", { on: ["items"], fields: [{ name: "material" }, { name: "height" }] }); items = [...items, walls];
    items = [...items, newFeature(items, W, "gatehouse", "feature", { on: ["items"], fields: [{ name: "height" }] })];
    items = [...items, newFeature(items, W, "port", "feature", { on: ["items"], fields: [{ name: "depth" }] })];
    return items;
  }
  const on = (items: Item[], name: string) => featuresOf(items, thing(items, name).key).filter((f) => !f.off).map((f) => `${f.name ?? f.feature.name}: ${f.values.filter((v) => v.value).map((v) => `${v.field}=${v.value}`).join(", ")}`);

  it("values go to the feature; a field two features share is named with its feature", () => {
    const items = setUp();
    const r = quickAdd(items, W, "@Averheim +walls {height: 10, material: stone}");
    expect(r.problems).toEqual([]);
    expect(on(r.items, "Averheim")).toEqual(["walls: material=stone, height=10"]);
    expect(r.readBack).toContain("Averheim: walls height 10; walls material stone");
    expect(quickAdd(items, W, "@Averheim +walls +gatehouse {height: 10}").problems).toEqual(["line 1: walls and gatehouse both have height: say which (walls.height or gatehouse.height)"]);
    const two = quickAdd(items, W, "@Averheim +walls +gatehouse {walls.height: 10, gatehouse.height: 6}");
    expect(two.problems).toEqual([]);
    expect(on(two.items, "Averheim")).toEqual(["walls: height=10", "gatehouse: height=6"]);
  });

  it("a name for the feature on this item, in quotes", () => {
    const r = quickAdd(setUp(), W, '@Averheim +port "Jelly Wharf" {depth: 3}');
    expect(r.problems).toEqual([]);
    expect(on(r.items, "Averheim")).toEqual(["Jelly Wharf: depth=3"]);
    expect(r.readBack).toContain('Averheim: + port "Jelly Wharf"');
    expect(quickAdd(setUp(), W, '@Averheim +Old well "Gran\'s"').problems[0]).toMatch(/isn't a feature, so it can't have a name/);
  });

  it("a new feature with <type: fields>, then used by name", () => {
    const r = quickAdd(setUp(), W, "@Averheim +toll house<defences: keeper, toll> {keeper: Fergie}\n@Kleindorf +toll house");
    expect(r.problems).toEqual([]);
    expect(r.readBack).toContain("NEW feature toll house (defences: keeper, toll)");
    expect(on(r.items, "Averheim")).toEqual(["toll house: keeper=Fergie"]);
    expect(on(r.items, "Kleindorf")).toEqual(["toll house: "]);
    const fieldsOnly = quickAdd(setUp(), W, "@Averheim +shrine<saint>");
    expect(fieldsOnly.readBack).toContain("NEW feature shrine (saint)");
    expect(quickAdd(setUp(), W, "@Averheim +walls<x>").problems).toEqual(['line 1: there\'s a feature called "walls" already: drop the < >']);
    expect(quickAdd(setUp(), W, "@Averheim +moat<water: depth>").problems).toEqual(['line 1: no type of feature called "water"']);
    for (const i of r.items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("the strip offers features' fields after {, and types inside a new feature's < >", () => {
    const items = setUp();
    // Only the fields of what's on the line (owner, 12 Dec): walls, not the gatehouse that isn't there.
    expect(quickSuggestions(items, W, "@Averheim +walls {hei", 21).map((s) => s.label)).toEqual(["height (walls)"]);
    expect(quickSuggestions(items, W, "@Averheim +walls +gatehouse {hei", 31).map((s) => s.label)).toEqual(["height (walls)", "height (gatehouse)"]);
    // Nothing known on the line yet: everything.
    expect(quickSuggestions(items, W, "@Somewhere new {hei", 19).map((s) => s.label)).toEqual(["height (walls)", "height (gatehouse)"]);
    expect(quickSuggestions(items, W, "@Averheim +toll house<def", 25).map((s) => s.label)).toEqual(["defences (a type of feature)"]);
  });
});

// Filtering (owner, 12 Dec: "is this showing every feature or just the ones available for the template?").
describe("Quick add: suggestions follow the line", () => {
  it("after {, a template's fields (and those of the templates it's a flavour of), not every template's", () => {
    let items = sample();
    items = quickAdd(items, W, ":Region<: ruler, terrain>\n:Province<Region: garrison>\n:Ship<: crew>").items;
    const after = (text: string) => quickSuggestions(items, W, text, text.length).map((s) => s.label);
    expect(after("@X :Province {")).toEqual(expect.arrayContaining(["ruler", "terrain", "garrison"]));
    expect(after("@X :Province {")).not.toContain("crew");
    expect(after("@X :Ship {")).toEqual(["crew"]);
  });

  it("a template written with < in place of : says so", () => {
    const r = quickAdd(sample(), W, "@test place <Province: {ruler: Bob}");
    expect(r.problems[0]).toMatch(/a template starts with a colon: write :Province/);
  });
});

