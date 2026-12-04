// World: Quick add (owner, 3 Dec; build log "3 Dec 2026: World — Quick add"): lines of text into items,
// kinds and links, read back first; any problem blocks the build.
import { describe, expect, it } from "vitest";
import type { Item, Link, Thing, ThingKind } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linksIn, newLinkKind, newWorld, thingKindsIn, thingsIn } from "../src/world/world";
import { parentOf } from "../src/world/places";
import { quickAdd } from "../src/world/quick";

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

    expect(r.readBack.filter((l) => l.startsWith("NEW"))).toEqual(["NEW Market Cross (Place)", "NEW kind market (flavour of Place; goods, vendors)", "NEW Fish Stall (market)"]);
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
      ["@Nowhere", /line 1: nothing called "Nowhere": a new item needs a :kind/],
      ["@Thing :fortress", /line 1: no kind called "fortress"/],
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
